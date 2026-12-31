//! Workspace mode, Home or Business (E58; plan > Modlar).
//!
//! The mode belongs to the workspace and can change at any time. A change deletes nothing: the
//! module gate (`crate::context`) hides the Business records in Home and shows them again after
//! a change back. The change is one transaction that
//! - adds the preset roles that the new mode needs and the workspace never had;
//! - in Home, closes the open sessions of shared devices (the devices stay registered);
//! - retires the cached permissions (`authz_version`) and appends to the audit chain.
//!
//! Members and their roles stay, with one exception. A change from Home to Business ends the
//! shares that the owner made in Home (owner decision 2026-12-31): a Business member with a
//! record scope reaches routes that a friend must not see. The subscription does not change here: the plan and the mode
//! together decide which modules can write (`crate::modules::module_access_for_plan`), and a mode
//! change does not move the end of the trial: the first mode sets it (`workspaces.trial_mode`).

use std::sync::Arc;

use axum::{Extension, Router, extract::State, http::HeaderMap, response::Response, routing::get};
use db::{AuditEvent, NewAuditEntry};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::PgConnection;
use utoipa::ToSchema;
use uuid::Uuid;

use super::{
    AuthServices,
    shared_device::{close_device_sessions, forget_all, not_for_device},
    step_up::ProtectedAction,
};
use crate::{
    AppState, authenticated,
    authz::{Permission, seed_missing_roles},
    concurrency::{Concurrency, check_if_match, conditional_get, record_response},
    context::RequestContext,
    error::{ApiError, ApiJson, ApiResult, ErrorCode, FieldIssue},
};

/// Mode of a workspace.
#[derive(Debug, Serialize, ToSchema, sqlx::FromRow)]
pub struct WorkspaceModeResponse {
    /// `home` or `business`.
    pub mode: String,
    /// Active members other than the caller. They keep their access after a mode change.
    pub other_members: i64,
    /// Registered shared devices. They work only in Business mode.
    pub shared_devices: i64,
    /// Workspace version (`ETag`).
    pub version: i64,
}

/// Body of `PUT /v1/workspaces/{workspace_id}/mode`.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct WorkspaceModeSet {
    /// `home` or `business`.
    pub mode: String,
}

/// Reads the mode. A write locks the workspace row first, as role changes do.
async fn load(tx: &mut PgConnection, ws: Uuid, user: Uuid) -> ApiResult<WorkspaceModeResponse> {
    sqlx::query_as(
        "SELECT w.mode, w.version, \
                (SELECT count(*) FROM workspace_members m WHERE m.workspace_id = w.id \
                 AND m.user_id <> $2 AND m.status = 'active' AND m.deleted_at IS NULL) \
                    AS other_members, \
                (SELECT count(*) FROM shared_devices d WHERE d.workspace_id = w.id \
                 AND d.revoked_at IS NULL AND d.deleted_at IS NULL) AS shared_devices \
         FROM workspaces w WHERE w.id = $1 AND w.deleted_at IS NULL",
    )
    .bind(ws)
    .bind(user)
    .fetch_optional(tx)
    .await?
    .ok_or_else(|| ApiError::new(ErrorCode::NotFound))
}

fn workspace_of(ctx: &RequestContext) -> ApiResult<Uuid> {
    ctx.workspace_id
        .ok_or_else(|| ApiError::new(ErrorCode::NotFound))
}

/// Shows the workspace mode, and the members and shared devices that a mode change concerns.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/mode",
    tag = "workspaces",
    operation_id = "workspace_mode_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((
        status = 200,
        description = "Workspace mode",
        body = WorkspaceModeResponse,
        example = json!({"mode": "business", "other_members": 3, "shared_devices": 1, "version": 7})
    ))
)]
pub async fn workspace_mode_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require_permission(Permission::WorkspaceManage)?;
    let ws = workspace_of(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let current = load(&mut tx, ws, ctx.identity.user_id).await?;
    tx.commit().await?;
    Ok(conditional_get(&headers, current.version, &current))
}

/// Changes the workspace mode. Needs `workspace.manage` and the second step. Nothing is deleted:
/// Business records are hidden in Home and come back with Business. A request for the current
/// mode changes nothing and succeeds, also with a stale `If-Match`, so a retry is safe.
#[utoipa::path(
    put,
    path = "/v1/workspaces/{workspace_id}/mode",
    tag = "workspaces",
    operation_id = "workspace_mode_set",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("If-Match" = String, Header, description = "Version `ETag` of the workspace mode")
    ),
    request_body = WorkspaceModeSet,
    responses((
        status = 200,
        description = "The mode after the change",
        body = WorkspaceModeResponse,
        example = json!({"mode": "home", "other_members": 3, "shared_devices": 1, "version": 8})
    ))
)]
pub async fn workspace_mode_set(
    State(state): State<AppState>,
    Extension(svc): Extension<Arc<AuthServices>>,
    ctx: RequestContext,
    headers: HeaderMap,
    ApiJson(req): ApiJson<WorkspaceModeSet>,
) -> ApiResult<Response> {
    ctx.require_permission(Permission::WorkspaceManage)?;
    not_for_device(&ctx)?;
    if !matches!(req.mode.as_str(), "home" | "business") {
        return Err(ApiError::validation(vec![FieldIssue::new(
            "/mode",
            "invalid_choice",
        )]));
    }
    svc.require_step_up(&ctx, ProtectedAction::WorkspaceMode)
        .await?;
    let ws = workspace_of(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    sqlx::query("SELECT id FROM workspaces WHERE id = $1 FOR UPDATE")
        .bind(ws)
        .fetch_optional(&mut *tx)
        .await?;
    let current = load(&mut tx, ws, user).await?;
    let precondition = check_if_match(Concurrency::Optimistic, &headers, current.version, || {
        serde_json::to_value(&current).unwrap_or(Value::Null)
    });
    match precondition {
        // The first try can succeed without its answer reaching the client.
        Err(e) if e.code() == ErrorCode::VersionMismatch && current.mode == req.mode => {}
        other => other?,
    }
    if current.mode == req.mode {
        tx.commit().await?;
        return Ok(record_response(
            axum::http::StatusCode::OK,
            current.version,
            &current,
        ));
    }

    sqlx::query(
        "UPDATE workspaces SET mode = $2, authz_version = authz_version + 1, updated_by = $3 \
         WHERE id = $1",
    )
    .bind(ws)
    .bind(&req.mode)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    let roles_added = seed_missing_roles(&mut tx, ws, &req.mode, user).await?;
    let shares_ended = if req.mode == "business" {
        end_home_shares(&mut tx, ws, user).await?
    } else {
        0
    };
    let closed = if req.mode == "home" {
        close_shared_sessions(&svc, &mut tx, ws).await?
    } else {
        Vec::new()
    };
    db::append_audit(
        &mut tx,
        ws,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(user),
            event: AuditEvent::WorkspaceModeChange,
            record_kind: "workspace".to_owned(),
            record_id: Some(ws),
            previous_value: Some(json!({"mode": current.mode})),
            new_value: Some(json!({
                "mode": req.mode, "roles_added": roles_added,
                "shared_sessions_closed": closed.len(), "home_shares_ended": shares_ended
            })),
            reason: None,
        },
    )
    .await?;
    let changed = load(&mut tx, ws, user).await?;
    tx.commit().await?;
    forget_all(&svc, &closed).await;
    tracing::info!(workspace_id = %ws, mode = %changed.mode, "workspace mode changed");
    Ok(record_response(
        axum::http::StatusCode::OK,
        changed.version,
        &changed,
    ))
}

/// Ends the recipe and batch shares that were made since the workspace entered Home: revokes the
/// open invitations, removes the scoped assignments, and removes a member who then holds no
/// assignment. A scope that is older than the Home period comes from Business and stays.
async fn end_home_shares(tx: &mut PgConnection, ws: Uuid, user: Uuid) -> ApiResult<usize> {
    // No earlier change means that the workspace has been in Home from the start.
    let since: chrono::DateTime<chrono::Utc> = sqlx::query_scalar(
        "SELECT COALESCE(max(created_at), 'epoch'::timestamptz) FROM audit_log \
         WHERE workspace_id = $1 AND action = 'workspace.mode_change' \
           AND new_value->>'mode' = 'home'",
    )
    .bind(ws)
    .fetch_one(&mut *tx)
    .await?;
    sqlx::query(
        "UPDATE invitations SET revoked_at = now(), updated_by = $3 \
         WHERE workspace_id = $1 AND scope_kind IN ('recipe', 'batch') AND created_at >= $2 \
           AND accepted_at IS NULL AND revoked_at IS NULL AND deleted_at IS NULL",
    )
    .bind(ws)
    .bind(since)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    let members: Vec<Uuid> = sqlx::query_scalar(
        "UPDATE role_assignments SET deleted_at = now(), updated_by = $3 \
         WHERE workspace_id = $1 AND scope_kind IN ('recipe', 'batch') AND created_at >= $2 \
           AND deleted_at IS NULL \
         RETURNING member_id",
    )
    .bind(ws)
    .bind(since)
    .bind(user)
    .fetch_all(&mut *tx)
    .await?;
    sqlx::query(
        "UPDATE workspace_members m SET deleted_at = now(), updated_by = $3 \
         WHERE m.workspace_id = $1 AND m.id = ANY($2) AND m.deleted_at IS NULL \
           AND NOT EXISTS (SELECT 1 FROM role_assignments a \
                           WHERE a.workspace_id = $1 AND a.member_id = m.id \
                             AND a.deleted_at IS NULL)",
    )
    .bind(ws)
    .bind(&members)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    Ok(members.len())
}

/// Closes the open user sessions on the shared devices of `ws` and returns their token hashes.
/// The device records stay, so the devices work again after a change back to Business.
async fn close_shared_sessions(
    svc: &AuthServices,
    tx: &mut PgConnection,
    ws: Uuid,
) -> ApiResult<Vec<Vec<u8>>> {
    let devices: Vec<Uuid> = sqlx::query_scalar(
        "SELECT id FROM shared_devices \
         WHERE workspace_id = $1 AND revoked_at IS NULL AND deleted_at IS NULL",
    )
    .bind(ws)
    .fetch_all(&mut *tx)
    .await?;
    let mut closed = Vec::new();
    for device in devices {
        closed.extend(close_device_sessions(svc, tx, device).await?);
    }
    Ok(closed)
}

/// The routes of this module.
pub fn routes(state: &AppState) -> Router<AppState> {
    // Without the auth services (see `AppState::with_auth_services`) these routes are off.
    if state.auth_services.is_none() {
        return Router::new();
    }
    authenticated(
        state,
        Router::new().route(
            "/v1/workspaces/{workspace_id}/mode",
            get(workspace_mode_get).put(workspace_mode_set),
        ),
    )
}

// --- registry entry ----------------------------------------------------------------------

/// Operation specs of this module (rows for `crate::openapi`).
mod spec {
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode::{
        Forbidden, Internal, MalformedRequest, NotFound, PreconditionRequired, RateLimited,
        StepUpRequired, Unauthenticated, UnsupportedMediaType, UpgradeRequired, ValidationFailed,
        VersionMismatch,
    };
    use crate::openapi::OperationSpec;

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        OperationSpec {
            operation_id: "workspace_mode_get",
            public: false,
            permission: Some("workspace.manage"),
            concurrency: None,
            errors: &[
                Unauthenticated,
                Forbidden,
                NotFound,
                UpgradeRequired,
                RateLimited,
                Internal,
            ],
        },
        OperationSpec {
            operation_id: "workspace_mode_set",
            public: false,
            permission: Some("workspace.manage"),
            concurrency: Some(Concurrency::Optimistic),
            errors: &[
                MalformedRequest,
                Unauthenticated,
                Forbidden,
                StepUpRequired,
                NotFound,
                VersionMismatch,
                UnsupportedMediaType,
                ValidationFailed,
                UpgradeRequired,
                PreconditionRequired,
                RateLimited,
                Internal,
            ],
        },
    ];
}

/// `OpenAPI` fragment of this module; `crate::openapi` merges it.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(workspace_mode_get, workspace_mode_set),
    components(schemas(WorkspaceModeResponse, WorkspaceModeSet))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "workspace_mode",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
