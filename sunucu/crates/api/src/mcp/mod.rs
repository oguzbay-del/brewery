//! Remote MCP server (M3, ADR-0015): one Streamable HTTP endpoint at `/mcp` (stateless; each
//! `POST` gets one JSON answer).
//!
//! Design:
//! - The endpoint accepts only an OAuth access token of the MCP resource (`OAUTH_MCP_RESOURCE`).
//! - A tool never reads the database itself. It runs a fixed plan of `/v1` operations. The plan
//!   sends each request in-process through the `/v1` router, with the same bearer token and the
//!   [`Dispatch`] marker. The `/v1` layers then check the token, the scope, the workspace gates,
//!   the module and the permission, as for any OAuth call. Publish, approve and delete are not
//!   in any plan, and the `/v1` allow list (`oauth::scopes`) refuses them too.
//! - Each successful write call writes one audit row, event `mcp.write`, channel `mcp`
//!   (ADR-0015 rule 5.1). A replayed write (same idempotency key) writes no second row.
//! - Write tools fail closed when Redis is not available (ADR-0015 rule 7).
//!
//! The protocol: JSON-RPC 2.0 with the methods `initialize`, `ping`, `tools/list` and
//! `tools/call`. Notifications get `202 Accepted`. Tool failures are results with `isError`.

pub mod tools;

use std::sync::Arc;

use axum::{
    Extension, Router,
    body::{Body, Bytes},
    extract::State,
    http::{HeaderMap, HeaderValue, Request, StatusCode, header},
    response::{IntoResponse, Response},
    routing::post,
};
use db::{ActorKind, AuditEvent, DbContext, NewAuditEntry};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tower::ServiceExt;
use uuid::Uuid;

use crate::{
    AppState,
    error::{ApiError, ErrorCode},
    oauth::OAuthBinding,
};
use tools::{IfMatch, Plan, Step, Tool, ToolFailure};

/// The protocol version this server answers with when the client asks for an unknown one.
const PROTOCOL_VERSION: &str = "2025-06-18";
/// Versions this server speaks.
const SUPPORTED_VERSIONS: &[&str] = &["2025-06-18", "2025-03-26"];
/// Largest `/v1` answer read into a tool result.
const MAX_REPLY_BYTES: usize = 4 * 1024 * 1024;

/// Marker that the MCP dispatcher puts on the requests it sends to the `/v1` router. Only server
/// code inserts it, so an HTTP client cannot reach the `/v1` handlers with an MCP token.
#[derive(Debug, Clone, Copy)]
pub struct Dispatch;

/// The `/v1` router used by the dispatcher (cheap to clone).
#[derive(Clone)]
struct Inner(Arc<Router>);

/// Routes of the MCP endpoint. Built by [`crate::build`] next to the module routes.
pub fn routes(state: &AppState) -> Router<AppState> {
    let inner = Inner(Arc::new(
        crate::modules::routes(state).with_state(state.clone()),
    ));
    Router::new()
        .route("/mcp", post(handle))
        .layer(Extension(inner))
}

/// `POST /mcp`: one JSON-RPC message.
async fn handle(
    State(state): State<AppState>,
    Extension(inner): Extension<Inner>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let identity = match state.auth.authenticate(&headers).await {
        Ok(identity) => identity,
        Err(e) => return e.into_response(),
    };
    let Some(binding) = identity.oauth.clone() else {
        return ApiError::new(ErrorCode::Unauthenticated).into_response();
    };
    if binding.resource != state.config.oauth.mcp_resource {
        return ApiError::new(ErrorCode::Unauthenticated).into_response();
    }
    let token = bearer_token(&headers);
    let Some(token) = token else {
        return ApiError::new(ErrorCode::Unauthenticated).into_response();
    };
    let message: Value = match serde_json::from_slice(&body) {
        Ok(v) => v,
        Err(_) => return rpc_error(&Value::Null, -32700, "parse error", StatusCode::BAD_REQUEST),
    };
    let Some(method) = message.get("method").and_then(Value::as_str) else {
        return rpc_error(
            message.get("id").unwrap_or(&Value::Null),
            -32600,
            "invalid request",
            StatusCode::BAD_REQUEST,
        );
    };
    let id = message.get("id").cloned();
    let Some(id) = id else {
        // A notification (for example `notifications/initialized`) has no answer.
        return StatusCode::ACCEPTED.into_response();
    };
    let params = message.get("params").cloned().unwrap_or(Value::Null);
    match method {
        "initialize" => rpc_result(&id, initialize_result(&params)),
        "ping" => rpc_result(&id, json!({})),
        "tools/list" => rpc_result(&id, json!({ "tools": tools::listing() })),
        "tools/call" => {
            let call = Caller {
                state: &state,
                inner: &inner.0,
                token: &token,
                user_id: identity.user_id,
                binding: &binding,
                rpc_id: &id,
            };
            call_tool(&call, &params).await
        }
        _ => rpc_error(&id, -32601, "method not found", StatusCode::OK),
    }
}

fn bearer_token(headers: &HeaderMap) -> Option<String> {
    let value = headers.get(header::AUTHORIZATION)?.to_str().ok()?;
    let token = value.strip_prefix("Bearer ")?.trim();
    (!token.is_empty()).then(|| token.to_owned())
}

fn initialize_result(params: &Value) -> Value {
    let asked = params.get("protocolVersion").and_then(Value::as_str);
    let version = match asked {
        Some(v) if SUPPORTED_VERSIONS.contains(&v) => v,
        _ => PROTOCOL_VERSION,
    };
    json!({
        "protocolVersion": version,
        "capabilities": { "tools": { "listChanged": false } },
        "serverInfo": { "name": "gristora", "version": env!("CARGO_PKG_VERSION") },
    })
}

fn rpc_result(id: &Value, result: Value) -> Response {
    let mut envelope = json!({ "jsonrpc": "2.0", "id": id });
    envelope["result"] = result;
    json_response(StatusCode::OK, &envelope)
}

fn rpc_error(id: &Value, code: i64, message: &str, status: StatusCode) -> Response {
    json_response(
        status,
        &json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } }),
    )
}

fn json_response(status: StatusCode, body: &Value) -> Response {
    let mut response = (status, body.to_string()).into_response();
    response.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    );
    response
}

/// Result of a tool call: text content with the JSON, and the error flag.
fn tool_result(id: &Value, payload: &Value, is_error: bool) -> Response {
    rpc_result(
        id,
        json!({
            "content": [{ "type": "text", "text": payload.to_string() }],
            "isError": is_error,
        }),
    )
}

/// What a tool call needs from the request.
struct Caller<'a> {
    state: &'a AppState,
    inner: &'a Router,
    token: &'a str,
    user_id: Uuid,
    binding: &'a OAuthBinding,
    rpc_id: &'a Value,
}

async fn call_tool(call: &Caller<'_>, params: &Value) -> Response {
    let name = params
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let args = params
        .get("arguments")
        .cloned()
        .unwrap_or_else(|| json!({}));
    let Some(tool) = tools::find(name) else {
        // Unknown names include publish, approve and delete: they are not tools of this server.
        return rpc_error(call.rpc_id, -32602, "unknown tool", StatusCode::OK);
    };
    if !args.is_object() {
        return tool_failed(
            call,
            ToolFailure::new("validation_failed", "arguments must be an object"),
        );
    }
    if let Err(failure) = tools::check_scope(tool, &call.binding.scopes) {
        return tool_failed(call, failure);
    }
    if tool.write && !call.state.redis.ping().await {
        tracing::warn!("redis unavailable; MCP write tool refused (fail closed)");
        return tool_failed(
            call,
            ToolFailure::new(
                "service_unavailable",
                "write tools need Redis; try again later",
            ),
        );
    }
    let seed = seed_of(call.binding, call.rpc_id, tool.name);
    let plan = match tools::plan(tool, &args, call.binding.workspace_id, &seed) {
        Ok(plan) => plan,
        Err(failure) => return tool_failed(call, failure),
    };
    match run(call, tool, plan).await {
        Ok(value) => tool_result(call.rpc_id, &value, false),
        Err(failure) => tool_failed(call, failure),
    }
}

fn tool_failed(call: &Caller<'_>, failure: ToolFailure) -> Response {
    let mut payload = json!({});
    payload["error"] = serde_json::to_value(failure).unwrap_or(Value::Null);
    tool_result(call.rpc_id, &payload, true)
}

/// Seed of the idempotency keys and of the derived ids of one call. A repeated call (same
/// grant, same JSON-RPC id, same tool) gives the same keys, so `/v1` replays it.
fn seed_of(binding: &OAuthBinding, rpc_id: &Value, tool: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(binding.grant_id.as_bytes());
    hasher.update(b"|");
    hasher.update(rpc_id.to_string().as_bytes());
    hasher.update(b"|");
    hasher.update(tool.as_bytes());
    hex(&hasher.finalize())
}

fn hex(bytes: &[u8]) -> String {
    use std::fmt::Write;
    bytes
        .iter()
        .fold(String::with_capacity(bytes.len() * 2), |mut s, b| {
            let _ = write!(s, "{b:02x}");
            s
        })
}

/// One answer of a `/v1` request sent by the dispatcher.
struct Reply {
    status: StatusCode,
    headers: HeaderMap,
    body: Value,
}

/// Sends one request through the `/v1` router, as the MCP caller.
async fn send(
    call: &Caller<'_>,
    step: &Step,
    idempotency_key: Option<&str>,
    if_match: Option<&str>,
) -> Result<Reply, ToolFailure> {
    let mut builder = Request::builder()
        .method(step.method.clone())
        .uri(step.uri())
        .header(header::AUTHORIZATION, format!("Bearer {}", call.token));
    if let Some(key) = idempotency_key {
        builder = builder.header("Idempotency-Key", key);
    }
    if let Some(etag) = if_match {
        builder = builder.header(header::IF_MATCH, etag);
    }
    let bytes = match &step.body {
        Some(body) => {
            builder = builder.header(header::CONTENT_TYPE, "application/json");
            serde_json::to_vec(body).map_err(|_| ToolFailure::new("validation_failed", "body"))?
        }
        None => Vec::new(),
    };
    let mut request = builder
        .body(Body::from(bytes))
        .map_err(|_| ToolFailure::new("internal", "request could not be built"))?;
    request.extensions_mut().insert(Dispatch);
    let response = match call.inner.clone().oneshot(request).await {
        Ok(response) => response,
        Err(never) => match never {},
    };
    let status = response.status();
    let headers = response.headers().clone();
    let bytes = axum::body::to_bytes(response.into_body(), MAX_REPLY_BYTES)
        .await
        .map_err(|_| ToolFailure::new("internal", "reply too large"))?;
    let body = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap_or(Value::Null)
    };
    Ok(Reply {
        status,
        headers,
        body,
    })
}

/// Runs the steps of a plan in order. Results are keyed by step label.
async fn run(call: &Caller<'_>, tool: &Tool, plan: Plan) -> Result<Value, ToolFailure> {
    let mut results = serde_json::Map::new();
    let mut etags: Vec<(&'static str, String)> = Vec::new();
    for step in &plan.steps {
        let key = step.method_is_unsafe().then(|| {
            seed_of(
                call.binding,
                call.rpc_id,
                &format!("{}:{}", tool.name, step.label),
            )
        });
        let if_match = match &step.if_match {
            None => None,
            Some(IfMatch::Given(tag)) => Some(tag.clone()),
            Some(IfMatch::FromStep(label)) => Some(
                etags
                    .iter()
                    .find(|(l, _)| l == label)
                    .map(|(_, tag)| tag.clone())
                    .ok_or_else(|| ToolFailure::new("precondition_required", "no version tag"))?,
            ),
        };
        let reply = send(call, step, key.as_deref(), if_match.as_deref()).await?;
        if !reply.status.is_success() {
            let code = reply
                .body
                .get("code")
                .and_then(Value::as_str)
                .unwrap_or("upstream_error")
                .to_owned();
            return Err(ToolFailure::new(
                code,
                format!("{} returned {}", step.operation, reply.status.as_u16()),
            ));
        }
        if let Some(tag) = reply
            .headers
            .get(header::ETAG)
            .and_then(|v| v.to_str().ok())
        {
            etags.push((step.label, tag.to_owned()));
        }
        if step.write {
            let replayed = reply
                .headers
                .get("idempotent-replayed")
                .and_then(|v| v.to_str().ok())
                == Some("true");
            if !replayed {
                audit_write(call, tool, step, &reply.body).await?;
            }
        }
        results.insert(step.label.to_owned(), reply.body);
    }
    Ok(Value::Object(results))
}

/// Writes the `mcp.write` audit row of a successful write call, in its own transaction.
async fn audit_write(
    call: &Caller<'_>,
    tool: &Tool,
    step: &Step,
    body: &Value,
) -> Result<(), ToolFailure> {
    let ws = call.binding.workspace_id;
    let ctx = DbContext {
        user_id: Some(call.user_id),
        workspace_id: Some(ws),
        actor_kind: ActorKind::User,
    };
    let fail = |e: &dyn std::fmt::Display| {
        tracing::error!(error = %e, "MCP audit row could not be written");
        ToolFailure::new(
            "audit_failed",
            "the change was not recorded; contact support",
        )
    };
    let record_id = body
        .get("id")
        .and_then(Value::as_str)
        .and_then(|s| Uuid::parse_str(s).ok());
    let entry = NewAuditEntry {
        actor_kind: ActorKind::User,
        actor_id: Some(call.user_id),
        event: AuditEvent::McpWrite,
        record_kind: tool.record_kind.to_owned(),
        record_id,
        previous_value: None,
        new_value: Some(json!({
            "tool": tool.name,
            "operation": step.operation,
            "client_id": call.binding.client_id,
            "scope": tool.scope,
        })),
        reason: None,
    };
    let mut tx = db::begin(&call.state.db, &ctx)
        .await
        .map_err(|e| fail(&e))?;
    db::set_audit_channel(
        &mut tx,
        "mcp",
        Some(call.binding.client_pk),
        Some(call.binding.grant_id),
        Some(tool.scope),
    )
    .await
    .map_err(|e| fail(&e))?;
    db::append_audit(&mut tx, ws, &entry)
        .await
        .map_err(|e| fail(&e))?;
    tx.commit().await.map_err(|e| fail(&e))?;
    Ok(())
}
