//! The remote MCP server at `/mcp` (ADR-0015, M3): a thin layer over `/v1`.
//!
//! - [`protocol`]: JSON-RPC, the modern and the legacy era. One JSON answer for each request;
//!   no stream and no session.
//! - [`tools`]: the 16 tools. [`dispatch`]: in-process calls of `/v1` operations.
//! - [`output`]: marked user text, no formulas, cost fields only with their scope.
//!
//! `/mcp` is not a REST operation, so the module has no operation rows and no `OpenAPI` paths.

// An `Err` is the finished HTTP answer.
#![allow(clippy::result_large_err)]

pub(crate) mod dispatch;
mod output;
mod protocol;
mod tools;

use std::sync::Arc;

use axum::{
    Extension, Json, Router,
    body::Bytes,
    extract::State,
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::post,
};
use db::{ActorKind, DbContext};
use serde_json::{Value, json};
use url::Url;

use self::{
    dispatch::Dispatcher,
    protocol::{Era, Failure, Message, Request, failure},
    tools::{Call, Tool, ToolError},
};
use crate::{
    AppState,
    context::{Identity, workspace_mode_and_paid},
    error::{ApiError, ErrorCode},
    modules,
    oauth::{self, OAuthBinding, scopes, verify},
    ratelimit::Slot,
};

/// Largest answer of a tool, in bytes of JSON.
const MAX_RESULT_BYTES: usize = 64 * 1024;
/// Limits of tool calls (ADR-0015 rule 7), per minute unless named.
const READ_LIMIT: u32 = 60;
const WRITE_LIMIT: u32 = 20;
const WRITE_DAY_LIMIT: u32 = 500;
const CALC_LIMIT: u32 = 30;
const WORKSPACE_LIMIT: u32 = 300;
const USER_LIMIT: u32 = 120;

fn routes(state: &AppState) -> Router<AppState> {
    let dispatcher = Arc::new(Dispatcher::new(state));
    Router::new()
        .route("/mcp", post(handle).get(not_allowed).delete(not_allowed))
        .layer(Extension(dispatcher))
}

async fn not_allowed() -> Response {
    (StatusCode::METHOD_NOT_ALLOWED, [(header::ALLOW, "POST")]).into_response()
}

impl IntoResponse for Failure {
    fn into_response(self) -> Response {
        (self.status, Json(self.body)).into_response()
    }
}

fn origin_of(address: &str) -> Option<String> {
    let origin = Url::parse(address).ok()?.origin();
    origin.is_tuple().then(|| origin.ascii_serialization())
}

/// A request without `Origin` (not a browser) passes. A browser must be on our web app or on
/// the MCP address itself.
fn origin_allowed(state: &AppState, headers: &HeaderMap) -> bool {
    headers.get(header::ORIGIN).is_none_or(|value| {
        value.to_str().ok().is_some_and(|origin| {
            [
                &state.config.auth.web_base_url,
                &state.config.oauth.mcp_resource,
            ]
            .iter()
            .any(|a| origin_of(a).as_deref() == Some(origin))
        })
    })
}

/// A `WWW-Authenticate` header that points at the resource metadata (RFC 9728).
fn challenge(state: &AppState, error: Option<&str>, scope: &str) -> HeaderValue {
    let base = origin_of(&state.config.oauth.mcp_resource).unwrap_or_default();
    let error = error
        .map(|e| format!("error=\"{e}\", "))
        .unwrap_or_default();
    let text = format!(
        "Bearer {error}resource_metadata=\"{base}/.well-known/oauth-protected-resource/mcp\", \
         scope=\"{scope}\""
    );
    HeaderValue::from_str(&text).unwrap_or_else(|_| HeaderValue::from_static("Bearer"))
}

fn unauthorized(state: &AppState) -> Response {
    let mut response = ApiError::new(ErrorCode::Unauthenticated).into_response();
    response.headers_mut().insert(
        header::WWW_AUTHENTICATE,
        challenge(state, None, &scopes::default_scopes().join(" ")),
    );
    response
}

/// The caller of an access token whose audience is MCP.
async fn authenticate(state: &AppState, headers: &HeaderMap) -> Result<Identity, Response> {
    let token = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split_once(' '))
        .filter(|(scheme, _)| scheme.eq_ignore_ascii_case("bearer"))
        .map(|(_, token)| token.trim())
        .filter(|t| verify::is_access_token(t));
    let Some(token) = token else {
        return Err(unauthorized(state));
    };
    match verify::authenticate(&state.db, token).await {
        Ok(identity)
            if identity
                .oauth
                .as_ref()
                .is_some_and(|b| b.resource == state.config.oauth.mcp_resource) =>
        {
            Ok(identity)
        }
        Ok(_) => Err(unauthorized(state)),
        Err(e) if e.code() == ErrorCode::Unauthenticated => Err(unauthorized(state)),
        Err(e) => Err(e.into_response()),
    }
}

/// A refusal of a gate: the problem code, as a JSON-RPC error.
fn refused(error: &ApiError) -> Response {
    let problem = error.problem();
    let status = StatusCode::from_u16(problem.status).unwrap_or(StatusCode::FORBIDDEN);
    let errors: Vec<Value> = problem
        .errors
        .iter()
        .map(|e| json!({"field": e.field, "code": e.code}))
        .collect();
    failure(
        status,
        &Value::Null,
        protocol::REFUSED,
        &problem.title,
        Some(json!({"code": problem.code.as_str(), "errors": errors})),
    )
    .into_response()
}

fn binding_of(identity: &Identity) -> Result<&OAuthBinding, Response> {
    identity
        .oauth
        .as_ref()
        .ok_or_else(|| ApiError::new(ErrorCode::Unauthenticated).into_response())
}

async fn handle(
    State(state): State<AppState>,
    Extension(dispatcher): Extension<Arc<Dispatcher>>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    match serve(&state, &dispatcher, &headers, &body).await {
        Ok(response) | Err(response) => response,
    }
}

/// Order: origin, token, gates, parse and version, method.
async fn serve(
    state: &AppState,
    dispatcher: &Dispatcher,
    headers: &HeaderMap,
    body: &[u8],
) -> Result<Response, Response> {
    if !origin_allowed(state, headers) {
        return Err(ApiError::new(ErrorCode::Forbidden).into_response());
    }
    let identity = authenticate(state, headers).await?;
    let binding = binding_of(&identity)?;
    verify::gate(state, binding)
        .await
        .map_err(|e| refused(&e))?;
    let request = match protocol::parse(headers, body).map_err(IntoResponse::into_response)? {
        Message::Accepted => return Ok(StatusCode::ACCEPTED.into_response()),
        Message::Request(request) => request,
    };
    let (result, cache) = match (request.method.as_str(), request.era) {
        ("initialize", Era::Legacy) => (protocol::initialize(&request.params), false),
        ("ping", Era::Legacy) => (json!({}), false),
        ("server/discover", Era::Modern) => (protocol::discover(), true),
        ("tools/list", _) => (
            list_tools(state, &identity)
                .await
                .map_err(|e| refused(&e))?,
            true,
        ),
        ("tools/call", _) => (
            call_tool(state, dispatcher, &identity, &request).await?,
            false,
        ),
        (_, era) => {
            // A legacy client reads `404` as a lost session.
            let status = if era == Era::Modern {
                StatusCode::NOT_FOUND
            } else {
                StatusCode::OK
            };
            return Err(failure(
                status,
                &request.id,
                protocol::METHOD_NOT_FOUND,
                "Method not found",
                None,
            )
            .into_response());
        }
    };
    Ok(Json(protocol::success(request.era, &request.id, result, cache)).into_response())
}

/// The tools whose module is on and whose permission the role has. A tool that only lacks a
/// scope stays, so the agent can ask for the scope.
async fn list_tools(state: &AppState, identity: &Identity) -> Result<Value, ApiError> {
    let workspace = identity
        .oauth
        .as_ref()
        .ok_or_else(|| ApiError::new(ErrorCode::Unauthenticated))?
        .workspace_id;
    let membership = state
        .auth
        .membership(identity, workspace)
        .await?
        .ok_or_else(|| ApiError::new(ErrorCode::NotFound))?;
    let ctx = DbContext {
        user_id: Some(identity.user_id),
        workspace_id: Some(workspace),
        actor_kind: ActorKind::User,
    };
    let (mode, paid, plan) = workspace_mode_and_paid(&state.db, &ctx, workspace).await?;
    let tools: Vec<Value> = tools::TOOLS
        .iter()
        .filter(|tool| {
            let access = modules::module_access_for_plan(tool.module, &mode, paid, plan.as_deref());
            let open = if tool.write {
                access == modules::ModuleAccess::Full
            } else {
                access != modules::ModuleAccess::Disabled
            };
            open && (membership.permissions.contains(tool.permission)
                || membership
                    .scoped
                    .iter()
                    .any(|g| g.permissions.contains(tool.permission)))
        })
        .map(tools::descriptor)
        .collect();
    Ok(json!({ "tools": tools }))
}

/// The limits of one tool call. Without Redis no limit applies (writes are closed by the gate).
async fn limit(
    state: &AppState,
    identity: &Identity,
    binding: &OAuthBinding,
    tool: &Tool,
) -> Result<(), ApiError> {
    let slot = Slot::default();
    let client = format!("{}:{}", binding.client_pk, binding.workspace_id);
    let (class, per_minute) = if tool.write {
        ("mcp_write", WRITE_LIMIT)
    } else if tool.scope == "calc" {
        ("mcp_calc", CALC_LIMIT)
    } else {
        ("mcp_read", READ_LIMIT)
    };
    state.rate.check(&slot, class, &client, per_minute).await?;
    if tool.write {
        state
            .rate
            .check_window("mcp_write_day", &client, WRITE_DAY_LIMIT, 24 * 3600)
            .await?;
    }
    let workspace = binding.workspace_id.to_string();
    state
        .rate
        .check(&slot, "oauth_workspace", &workspace, WORKSPACE_LIMIT)
        .await?;
    let user = identity.user_id.to_string();
    state
        .rate
        .check(&slot, "oauth_user", &user, USER_LIMIT)
        .await
}

/// Seconds to wait, from a limiter error.
fn retry_after(error: ApiError) -> Option<u64> {
    error
        .into_response()
        .headers()
        .get(header::RETRY_AFTER)?
        .to_str()
        .ok()?
        .parse()
        .ok()
}

/// Whether cost fields may be in the answer: the scope and the permission of the role.
async fn shows_costs(state: &AppState, identity: &Identity, binding: &OAuthBinding) -> bool {
    binding.scopes.contains(scopes::COSTS_READ)
        && matches!(
            state.auth.membership(identity, binding.workspace_id).await,
            Ok(Some(m)) if m.permissions.contains("cost.view")
        )
}

async fn call_tool(
    state: &AppState,
    dispatcher: &Dispatcher,
    identity: &Identity,
    request: &Request,
) -> Result<Value, Response> {
    let binding: &oauth::OAuthBinding = binding_of(identity)?;
    let invalid = |message: &str| {
        failure(
            StatusCode::OK,
            &request.id,
            protocol::INVALID_PARAMS,
            message,
            None,
        )
        .into_response()
    };
    let tool = request
        .params
        .get("name")
        .and_then(Value::as_str)
        .and_then(tools::find)
        .ok_or_else(|| invalid("Unknown tool"))?;
    if !binding.scopes.contains(tool.scope) {
        log(tool, binding, "insufficient_scope");
        let mut response = failure(
            StatusCode::FORBIDDEN,
            &request.id,
            protocol::REFUSED,
            "Insufficient scope",
            Some(json!({"code": "insufficient_scope", "scope": tool.scope})),
        )
        .into_response();
        response.headers_mut().insert(
            header::WWW_AUTHENTICATE,
            challenge(state, Some("insufficient_scope"), tool.scope),
        );
        return Err(response);
    }
    let args = match request.params.get("arguments") {
        None | Some(Value::Null) => json!({}),
        Some(args) => args.clone(),
    };
    let outcome = if let Err(e) = limit(state, identity, binding, tool).await {
        let code = e.code();
        Err(ToolError::new(code.status(), code.as_str()).retry_after(retry_after(e)))
    } else {
        let call = Call {
            dispatcher,
            identity,
            tool,
            rpc_id: &request.id,
            args,
        };
        call.run().await
    };
    let outcome = match outcome {
        Err(e) if e.status == StatusCode::UNAUTHORIZED.as_u16() => {
            log(tool, binding, &e.code);
            return Err(unauthorized(state));
        }
        Err(e) => Err(e),
        Ok(value) => {
            let shaped = output::shape(value, shows_costs(state, identity, binding).await);
            if shaped.to_string().len() > MAX_RESULT_BYTES {
                Err(
                    ToolError::new(StatusCode::PAYLOAD_TOO_LARGE, "response_too_large")
                        .advice("Ask for a smaller page with `limit`."),
                )
            } else {
                Ok(shaped)
            }
        }
    };
    let (content, is_error) = match outcome {
        Ok(content) => {
            log(tool, binding, "ok");
            (content, false)
        }
        Err(e) => {
            log(tool, binding, &e.code);
            (e.content(), true)
        }
    };
    Ok(json!({
        "content": [{"type": "text", "text": content.to_string()}],
        "structuredContent": content,
        "isError": is_error,
    }))
}

/// One line per tool call. No arguments, token or user text.
fn log(tool: &Tool, binding: &OAuthBinding, outcome: &str) {
    tracing::info!(
        tool = tool.name,
        grant_id = %binding.grant_id,
        client_id = %binding.client_id,
        outcome,
        "mcp tool call"
    );
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi()]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "mcp",
    routes,
    operations: &[],
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
