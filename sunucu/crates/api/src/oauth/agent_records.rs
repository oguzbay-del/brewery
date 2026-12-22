//! What the agent of the caller added (M6): the source of the "From your agent" box on Home.
//! The audit trail is the only source, so there is no second list to keep in step.

use axum::{Json, extract::State};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use super::consent::{not_found, session_required};
use crate::{
    AppState,
    context::RequestContext,
    error::{ApiError, ApiQuery, ApiResult, ErrorCode, FieldIssue},
};

const DEFAULT_LIMIT: i64 = 10;
const MAX_LIMIT: i64 = 50;
/// Older writes are not news.
const DAYS: i32 = 30;

/// Query of the list.
#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct AgentRecordQuery {
    /// Largest number of items, 1 to 50.
    #[param(minimum = 1, maximum = 50, default = 10)]
    pub limit: Option<i64>,
}

/// What the agent did.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema, sqlx::Type)]
#[serde(rename_all = "snake_case")]
#[sqlx(type_name = "text", rename_all = "snake_case")]
pub enum AgentRecordKind {
    /// It made or changed a recipe version that is still a draft.
    DraftRecipe,
    /// It added measurements to a batch.
    Measurements,
}

/// One recipe or batch that the agent wrote to.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct AgentRecord {
    /// What the agent did.
    pub kind: AgentRecordKind,
    /// The recipe or the batch.
    pub record_id: Uuid,
    /// Name of the recipe; name or code of the batch.
    pub title: String,
    /// Name of the client of the last write. The client chose it; it is not verified.
    pub client_name: Option<String>,
    /// Number of write calls of the last 30 days. For measurements over MCP: the number of
    /// measurements.
    pub write_count: i64,
    /// The last write.
    pub last_write_at: DateTime<Utc>,
}

/// The list, newest first.
#[derive(Debug, Serialize, ToSchema)]
pub struct AgentRecords {
    /// Records of the last 30 days.
    pub items: Vec<AgentRecord>,
}

/// `GET /v1/workspaces/{ws}/agent-records`: what the agents of the caller added through MCP in
/// the last 30 days. A member sees only the records of their own agents. A draft leaves the
/// list when it is no longer a draft.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/agent-records",
    tag = "oauth",
    operation_id = "agent_record_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace id"), AgentRecordQuery),
    responses((status = 200, description = "Records that the agents of the caller wrote", body = AgentRecords,
        example = json!({"items": [{
            "kind": "draft_recipe", "record_id": "0192f1c07a3b7000800000000000000a",
            "title": "House IPA", "client_name": "Example Agent", "write_count": 2,
            "last_write_at": "2026-12-22T10:00:00Z"}]})))
)]
pub async fn agent_record_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(query): ApiQuery<AgentRecordQuery>,
) -> ApiResult<Json<AgentRecords>> {
    session_required(&ctx)?;
    ctx.require("recipe.view")?;
    let ws = ctx.workspace_id.ok_or_else(not_found)?;
    let limit = query.limit.unwrap_or(DEFAULT_LIMIT);
    if !(1..=MAX_LIMIT).contains(&limit) {
        return Err(ApiError::new(ErrorCode::ValidationFailed)
            .with_errors(vec![FieldIssue::new("/limit", "out_of_range")]));
    }
    let mut tx = ctx.begin(&state.db).await?;
    // A `recipe` row is the creation, which makes version 1.
    let items: Vec<AgentRecord> = sqlx::query_as(
        "WITH writes AS (
             SELECT record_kind, record_id, oauth_client_id, created_at
             FROM audit_log
             WHERE workspace_id = $1 AND actor_id = $2 AND action = 'oauth.write'
               AND via = 'mcp' AND created_at > now() - make_interval(days => $3)
         ), records AS (
             SELECT 'draft_recipe' AS kind, r.id AS record_id, r.name AS title,
                    w.oauth_client_id, w.created_at
             FROM writes w
             JOIN recipe_versions v ON v.workspace_id = $1 AND v.deleted_at IS NULL
                  AND v.status = 'draft'
                  AND ((w.record_kind = 'recipe_version' AND v.id = w.record_id)
                    OR (w.record_kind = 'recipe' AND v.recipe_id = w.record_id AND v.number = 1))
             JOIN recipes r ON r.workspace_id = $1 AND r.id = v.recipe_id
                  AND r.deleted_at IS NULL
             UNION ALL
             SELECT 'measurements', b.id, COALESCE(NULLIF(b.name, ''), b.code),
                    w.oauth_client_id, w.created_at
             FROM writes w
             JOIN batches b ON b.workspace_id = $1 AND b.id = w.record_id
                  AND b.deleted_at IS NULL
             WHERE w.record_kind = 'batch'
         ), grouped AS (
             SELECT kind, record_id, title, count(*) AS write_count,
                    max(created_at) AS last_write_at,
                    (array_agg(oauth_client_id ORDER BY created_at DESC))[1] AS client
             FROM records GROUP BY kind, record_id, title
         )
         SELECT g.kind, g.record_id, g.title, c.client_name, g.write_count, g.last_write_at
         FROM grouped g LEFT JOIN oauth_clients c ON c.id = g.client
         ORDER BY g.last_write_at DESC, g.record_id
         LIMIT $4",
    )
    .bind(ws)
    .bind(ctx.identity.user_id)
    .bind(DAYS)
    .bind(limit)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(AgentRecords { items }))
}
