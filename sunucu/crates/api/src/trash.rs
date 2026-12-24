//! Recently deleted (T2.37): list the soft-deleted recipes, batches, ingredients and equipment
//! of the last 30 days, and restore them.
//!
//! The worker deletes a record for good 30 days after the soft delete
//! (`purge_expired_soft_deletes`, migration 0191). Until then the user can restore it. After
//! that, restore answers `409` (`restore_window_expired`). A record of another workspace is
//! invisible (row level security) and answers `404`.
//!
//! Each kind needs the write permission of its own endpoints: `recipe.edit` for recipes and
//! ingredients, `batch.plan` for batches, `settings.equipment` for equipment. The list shows
//! only the kinds the caller may restore.

use axum::{
    Json, Router,
    extract::{Path, State},
    routing::{get, post},
};
use chrono::{DateTime, Duration, Utc};
use db::{AuditEvent, NewAuditEntry};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    context::RequestContext,
    error::{ApiError, ApiQuery, ApiResult, ErrorCode, FieldIssue},
    library::{issue, not_found, sqlstate, workspace},
    pagination::{Cursor, ListParams, Page, SortSpec},
    recipe_org::conflict,
};

/// Days a deleted record can be restored.
pub const RESTORE_DAYS: i64 = 30;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
    Recipe,
    Batch,
    Ingredient,
    Equipment,
}

const KINDS: [Kind; 4] = [Kind::Recipe, Kind::Batch, Kind::Ingredient, Kind::Equipment];

impl Kind {
    const fn name(self) -> &'static str {
        match self {
            Self::Recipe => "recipe",
            Self::Batch => "batch",
            Self::Ingredient => "ingredient",
            Self::Equipment => "equipment",
        }
    }
    fn parse(s: &str) -> Option<Self> {
        KINDS.into_iter().find(|k| k.name() == s)
    }
    const fn table(self) -> &'static str {
        match self {
            Self::Recipe => "recipes",
            Self::Batch => "batches",
            Self::Ingredient => "ingredients",
            Self::Equipment => "equipment",
        }
    }
    const fn permission(self) -> &'static str {
        match self {
            Self::Recipe | Self::Ingredient => "recipe.edit",
            Self::Batch => "batch.plan",
            Self::Equipment => "settings.equipment",
        }
    }
    /// Library ingredients are shared and never deleted by a user.
    const fn scope(self) -> &'static str {
        match self {
            Self::Ingredient => {
                " AND workspace_id = (SELECT app_workspace_id()) AND source = 'user'"
            }
            _ => "",
        }
    }
}

/// A record in the trash.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct TrashItem {
    /// `recipe`, `batch`, `ingredient` or `equipment`.
    pub kind: String,
    /// Record id.
    pub id: Uuid,
    /// Name of the record.
    pub name: String,
    /// When the record was deleted.
    pub deleted_at: DateTime<Utc>,
    /// Last instant a restore works.
    pub restorable_until: DateTime<Utc>,
}

/// Filter of the trash list.
#[derive(Debug, Default, Clone, Deserialize, ToSchema)]
pub struct TrashFilter {
    /// Only this kind: `recipe`, `batch`, `ingredient` or `equipment`.
    pub kind: Option<String>,
}

/// Routes of this module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trash";
    crate::authenticated(
        state,
        Router::new().route(WS, get(trash_list)).route(
            &format!("{WS}/{{kind}}/{{id}}/restore"),
            post(trash_restore),
        ),
    )
}

/// Lists the records deleted in the last 30 days that the caller may restore.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trash",
    tag = "trash",
    operation_id = "trash_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("kind" = Option<String>, Query, description = "Only this kind"),
        ("limit" = Option<u32>, Query, description = "Page size (1..=200, default 50)"),
        ("cursor" = Option<String>, Query, description = "Opaque cursor from the previous page")
    ),
    responses((status = 200, description = "Deleted records", body = Page<TrashItem>,
        example = json!({"items": [{"kind": "recipe",
            "id": "0192f1c07a3b7000800000000000000a", "name": "House IPA",
            "deleted_at": "2026-11-20T10:00:00Z", "restorable_until": "2026-12-20T10:00:00Z"}],
            "next_cursor": null}))
    )
)]
pub async fn trash_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(page): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<TrashFilter>,
) -> ApiResult<Json<Page<TrashItem>>> {
    workspace(&ctx)?;
    let only = match filter.kind.as_deref() {
        None => None,
        Some(s) => Some(Kind::parse(s).ok_or_else(|| issue("kind", "invalid_value"))?),
    };
    let limit = page.limit()?;
    let sort = SortSpec {
        field: "deleted_at",
        descending: true,
    };
    let cursor = page.cursor(&sort)?;
    let (cursor_time, cursor_id) = match cursor {
        Some(cursor) => {
            let value = cursor.key.as_str().ok_or_else(|| {
                ApiError::new(ErrorCode::MalformedRequest)
                    .with_errors(vec![FieldIssue::new("cursor", "invalid_cursor")])
            })?;
            let time = DateTime::parse_from_rfc3339(value)
                .map_err(|_| {
                    ApiError::new(ErrorCode::MalformedRequest)
                        .with_errors(vec![FieldIssue::new("cursor", "invalid_cursor")])
                })?
                .with_timezone(&Utc);
            (Some(time), Some(cursor.id))
        }
        None => (None, None),
    };
    let parts: Vec<String> = KINDS
        .into_iter()
        .filter(|k| only.is_none_or(|o| o == *k) && ctx.has_permission(k.permission()))
        .map(|k| {
            format!(
                "SELECT '{kind}'::text AS kind, id, name, deleted_at, \
                    deleted_at + make_interval(days => {RESTORE_DAYS}) AS restorable_until \
                 FROM {table} WHERE deleted_at > now() - make_interval(days => {RESTORE_DAYS}){scope}",
                kind = k.name(),
                table = k.table(),
                scope = k.scope()
            )
        })
        .collect();
    if parts.is_empty() {
        return Ok(Json(Page {
            items: Vec::new(),
            next_cursor: None,
        }));
    }
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT * FROM ({}) t \
         WHERE ($2::timestamptz IS NULL OR deleted_at < $2::timestamptz \
                OR (deleted_at = $2::timestamptz AND id > $3::uuid)) \
         ORDER BY deleted_at DESC, id ASC LIMIT $1",
        parts.join(" UNION ALL ")
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<TrashItem> = sqlx::query_as(sql)
        .bind(i64::from(limit + 1))
        .bind(cursor_time)
        .bind(cursor_id)
        .fetch_all(&mut *tx)
        .await?;
    let page = Page::from_rows(rows, limit, &sort, |item| Cursor {
        key: json!(item.deleted_at.to_rfc3339()),
        id: item.id,
    });
    Ok(Json(page))
}

/// The occupancies that the deletion of batch `$1` ended: they end at the deletion time, or one
/// microsecond after their start when they started at or after it (`end_batch_occupancies`).
const ENDED_BY_DELETE: &str = "vessel_occupancies o
     JOIN batches b ON b.workspace_id = o.workspace_id AND b.id = o.batch_id
     WHERE b.id = $1 AND b.deleted_at IS NOT NULL AND o.status = 'actual' AND o.deleted_at IS NULL
       AND (upper(o.period) = b.deleted_at
            OR (lower(o.period) >= b.deleted_at
                AND upper(o.period) = lower(o.period) + interval '1 microsecond'))";

/// Locks the vessels that the deletion of the batch emptied, in id order.
async fn lock_ended_vessels(tx: &mut PgConnection, batch_id: Uuid) -> ApiResult<Vec<Uuid>> {
    Ok(sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
        "SELECT id FROM vessels
         WHERE id IN (SELECT o.vessel_id FROM {ENDED_BY_DELETE}) ORDER BY id FOR UPDATE"
    )))
    .bind(batch_id)
    .fetch_all(tx)
    .await?)
}

/// Gives a restored batch its vessels back: opens again the occupancies that the deletion ended.
/// A vessel with an open or a later occupancy stays with that one, and a vessel that was cleaned
/// after the end stays empty. As after a placement, the
/// worker then gets the event that gives held device readings to the batch.
async fn reopen_occupancies(
    tx: &mut PgConnection,
    ws: Uuid,
    batch_id: Uuid,
    locked: &[Uuid],
    user: Uuid,
) -> ApiResult<()> {
    let ended: Vec<(Uuid, Uuid)> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT o.id, o.vessel_id FROM {ENDED_BY_DELETE}"
    )))
    .bind(batch_id)
    .fetch_all(&mut *tx)
    .await?;
    // The deletion committed after the vessel locks: a lock now would reverse the lock order.
    if ended.iter().any(|(_, vessel)| !locked.contains(vessel)) {
        return Err(conflict("/id", "vessels_changed"));
    }
    for (occupancy, vessel) in ended {
        let reopened = sqlx::query(
            "UPDATE vessel_occupancies o
             SET period = tstzrange(lower(o.period), NULL, '[)'), updated_by = $2
             WHERE o.id = $1
               AND EXISTS (SELECT 1 FROM vessels v
                           WHERE v.id = o.vessel_id AND v.deleted_at IS NULL
                             AND (v.cleaned_at IS NULL OR v.cleaned_at <= upper(o.period)))
               AND NOT EXISTS (
                   SELECT 1 FROM vessel_occupancies x
                   WHERE x.vessel_id = o.vessel_id AND x.id <> o.id AND x.status = 'actual'
                     AND x.deleted_at IS NULL
                     AND x.period && tstzrange(upper(o.period), NULL, '[)'))",
        )
        .bind(occupancy)
        .bind(user)
        .execute(&mut *tx)
        .await?;
        if reopened.rows_affected() > 0 {
            devices::held::enqueue_occupancy(tx, ws, vessel).await?;
        }
    }
    Ok(())
}

// A batch also gets the vessels back that the deletion emptied, when they are still free. This is
// a `//` comment: the doc comment below is part of the contract.
/// Restores a deleted record within 30 days of its deletion.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trash/{kind}/{id}/restore",
    tag = "trash",
    operation_id = "trash_restore",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("kind" = String, Path, description = "`recipe`, `batch`, `ingredient` or `equipment`"),
        ("id" = Uuid, Path, description = "Record")
    ),
    responses((status = 200, description = "The restored record", body = TrashItem,
        example = json!({"kind": "recipe", "id": "0192f1c07a3b7000800000000000000a",
            "name": "House IPA", "deleted_at": "2026-11-20T10:00:00Z",
            "restorable_until": "2026-12-20T10:00:00Z"}))
    )
)]
pub async fn trash_restore(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, kind, id)): Path<(Uuid, String, Uuid)>,
) -> ApiResult<Json<TrashItem>> {
    let ws = workspace(&ctx)?;
    let kind = Kind::parse(&kind).ok_or_else(not_found)?;
    ctx.require(kind.permission())?;
    let mut tx = ctx.begin(&state.db).await?;
    // Vessels before the batch: the lock order of a placement and a transfer.
    let locked = match kind {
        Kind::Batch => lock_ended_vessels(&mut tx, id).await?,
        _ => Vec::new(),
    };
    // Not deleted, of another workspace, or already gone for good: not found.
    let (name, deleted_at): (String, DateTime<Utc>) = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT name, deleted_at FROM {} WHERE id = $1 AND deleted_at IS NOT NULL{} FOR UPDATE",
        kind.table(),
        kind.scope()
    )))
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    let until = deleted_at + Duration::days(RESTORE_DAYS);
    if until <= Utc::now() {
        return Err(ApiError::new(ErrorCode::Conflict)
            .with_errors(vec![FieldIssue::new("/id", "restore_window_expired")]));
    }
    // Before the update: the reopen needs the deletion time of the record.
    if kind == Kind::Batch {
        reopen_occupancies(&mut tx, ws, id, &locked, ctx.identity.user_id).await?;
    }
    let version: i64 = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
        "UPDATE {} SET deleted_at = NULL, updated_by = $2 WHERE id = $1 RETURNING version",
        kind.table()
    )))
    .bind(id)
    .bind(ctx.identity.user_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23505") => {
            ApiError::new(ErrorCode::Conflict).with_errors(vec![FieldIssue::new("/", "taken")])
        }
        _ => e.into(),
    })?;
    db::append_audit(
        &mut tx,
        ws,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(ctx.identity.user_id),
            event: AuditEvent::TrashRestore,
            record_kind: kind.name().to_owned(),
            record_id: Some(id),
            previous_value: None,
            new_value: None,
            reason: None,
        },
    )
    .await?;
    db::outbox::enqueue(
        &mut tx,
        &db::outbox::NewOutboxEvent {
            topic: format!("{}.restored", kind.name()),
            workspace_id: Some(ws),
            entity: Some(db::outbox::Entity {
                kind: kind.name().to_owned(),
                id,
                version,
            }),
            data: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(Json(TrashItem {
        kind: kind.name().to_owned(),
        id,
        name,
        deleted_at,
        restorable_until: until,
    }))
}

// --- registry entry ----------------------------------------------------------------------

mod spec {
    use crate::error::ErrorCode::{
        Conflict, Forbidden, Internal, MalformedRequest, NotFound, RateLimited, Unauthenticated,
        Unavailable, UpgradeRequired, ValidationFailed,
    };
    use crate::openapi::{OperationSpec, file_op};

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op(
            "trash_list",
            None,
            None,
            &[
                MalformedRequest,
                Unauthenticated,
                NotFound,
                ValidationFailed,
                RateLimited,
                UpgradeRequired,
                Internal,
                Unavailable,
            ],
        ),
        file_op(
            "trash_restore",
            None,
            None,
            &[
                MalformedRequest,
                Unauthenticated,
                Forbidden,
                NotFound,
                Conflict,
                RateLimited,
                UpgradeRequired,
                Internal,
                Unavailable,
            ],
        ),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(trash_list, trash_restore),
    components(schemas(TrashItem, Page<TrashItem>)),
    tags((name = "trash", description = "Recently deleted records (30 days) and their restore"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "trash",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
