//! Change and delete of a package type of the workspace (E59, #2306). `containers.rs` lists and
//! creates the rows.
//!
//! A system row (`workspace_id IS NULL`) is read-only. The type and the volume of a used row do
//! not change, because fills, packaging runs and product cards get their litres from them. A row
//! in active use is not deleted. Old packaging records keep a deleted row.

use axum::{
    Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::patch,
};
use db::{AuditEvent, NewAuditEntry};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::PgConnection;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{self, Concurrency, check_if_match},
    containers::{
        CreatePackageType, PACKAGE_TYPE_SQL, PackageType, check_package_type, package_type_example,
    },
    context::RequestContext,
    error::{ApiError, ApiResult, ErrorCode, FieldIssue, MergePatch},
    library::{issue, not_found, sqlstate, workspace},
    recipe_org::conflict,
    trade_master::patched,
};

const MANAGE_PERMISSION: &str = "container.manage";
const WRITABLE: &[&str] = &[
    "kind",
    "name",
    "volume_l",
    "single_use",
    "material",
    "tare_kg",
];

/// Merge patch of a package type. A `null` clears `material` or `tare_kg`.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct PackageTypePatch {
    /// `bottle`, `can`, `keg` or `cask`. Fixed while the row is used.
    pub kind: Option<String>,
    /// Name (1 to 200 characters).
    pub name: Option<String>,
    /// Volume in litres (more than 0). Fixed while the row is used.
    pub volume_l: Option<f64>,
    /// The package is not reused.
    pub single_use: Option<bool>,
    /// Material (at most 100 characters).
    pub material: Option<String>,
    /// Empty weight in kg (0 or more).
    pub tare_kg: Option<f64>,
}

/// Any record that takes its litres from the package type.
const USED_SQL: &str = "SELECT \
     EXISTS (SELECT 1 FROM container WHERE package_type_id = $1 AND deleted_at IS NULL) \
     OR EXISTS (SELECT 1 FROM packaging_run_lines WHERE package_type_id = $1) \
     OR EXISTS (SELECT 1 FROM packaging_runs WHERE package_type_id = $1 AND deleted_at IS NULL) \
     OR EXISTS (SELECT 1 FROM finished_products WHERE package_type_id = $1 AND deleted_at IS NULL)";

/// A record that still needs the package type: a container that is not retired, a product card,
/// or a packaging run of a batch that is not finished.
const ACTIVE_SQL: &str = "SELECT \
     EXISTS (SELECT 1 FROM container WHERE package_type_id = $1 AND deleted_at IS NULL \
         AND status <> 'retired') \
     OR EXISTS (SELECT 1 FROM finished_products WHERE package_type_id = $1 AND deleted_at IS NULL) \
     OR EXISTS (SELECT 1 FROM packaging_runs r JOIN batches b ON b.id = r.batch_id \
         WHERE r.package_type_id = $1 AND r.deleted_at IS NULL \
         AND b.stage NOT IN ('completed', 'cancelled'))";

/// The row, locked until the end of the transaction. A system row is `403`.
async fn fetch(tx: &mut PgConnection, id: Uuid) -> ApiResult<PackageType> {
    let row: PackageType = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{PACKAGE_TYPE_SQL} WHERE id = $1 AND deleted_at IS NULL"
    )))
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    if row.system {
        return Err(ApiError::new(ErrorCode::Forbidden)
            .with_errors(vec![FieldIssue::new("/system", "read_only")]));
    }
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{PACKAGE_TYPE_SQL} WHERE id = $1 AND deleted_at IS NULL FOR UPDATE"
    )))
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

async fn exists(tx: &mut PgConnection, sql: &'static str, id: Uuid) -> ApiResult<bool> {
    Ok(sqlx::query_scalar(sql).bind(id).fetch_one(tx).await?)
}

async fn record(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    before: &PackageType,
    after: Option<&PackageType>,
) -> ApiResult<()> {
    let (event, topic) = match after {
        Some(_) => (AuditEvent::RecordUpdate, "package_type.updated"),
        None => (AuditEvent::RecordDelete, "package_type.deleted"),
    };
    db::append_audit(
        tx,
        ws,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(ctx.identity.user_id),
            event,
            record_kind: "package_type".to_owned(),
            record_id: Some(before.id),
            previous_value: Some(json!(before)),
            new_value: after.map(|r| json!(r)),
            reason: None,
        },
    )
    .await?;
    db::outbox::enqueue(
        tx,
        &db::outbox::NewOutboxEvent {
            topic: topic.to_owned(),
            workspace_id: Some(ws),
            entity: Some(db::outbox::Entity {
                kind: "package_type".to_owned(),
                id: before.id,
                version: after.map_or(before.version + 1, |r| r.version),
            }),
            data: None,
        },
    )
    .await?;
    Ok(())
}

/// Changes a package type of the workspace. A system row is read-only. The type and the volume of
/// a row that a container, a packaging record or a product card uses do not change (`409`).
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/package-types/{id}",
    tag = "containers",
    operation_id = "package_type_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Package type"),
        ("If-Match" = String, Header, description = "Version `ETag` of the package type")
    ),
    request_body(content = PackageTypePatch, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated package type", body = PackageType,
        example = json!(package_type_example())))
)]
pub async fn package_type_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(changes): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = fetch(&mut tx, id).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    let body: CreatePackageType = patched(&before, WRITABLE, &changes)?;
    check_package_type(&body)?;
    let fixed = if body.kind != before.kind {
        Some("/kind")
    } else if body.volume_l.total_cmp(&before.volume_l).is_ne() {
        Some("/volume_l")
    } else {
        None
    };
    if let Some(field) = fixed
        && exists(&mut tx, USED_SQL, id).await?
    {
        return Err(conflict(field, "package_type_in_use"));
    }
    sqlx::query(
        "UPDATE package_types SET kind = $2, name = $3, volume_l = $4, single_use = $5, \
             material = $6, tare_kg = $7, updated_by = $8 WHERE id = $1",
    )
    .bind(id)
    .bind(&body.kind)
    .bind(&body.name)
    .bind(body.volume_l)
    .bind(body.single_use.unwrap_or(false))
    .bind(&body.material)
    .bind(body.tare_kg)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23514" | "22003" | "22P02") => issue("/", "constraint_violated"),
        _ => ApiError::from(e),
    })?;
    let row = fetch(&mut tx, id).await?;
    record(&mut tx, &ctx, ws, &before, Some(&row)).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

/// Deletes a package type of the workspace (soft delete). Old packaging records keep it. A row
/// with a container that is not retired, with a product card or with an open packaging run stays
/// (`409`).
#[utoipa::path(
    delete,
    path = "/v1/workspaces/{workspace_id}/package-types/{id}",
    tag = "containers",
    operation_id = "package_type_delete",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Package type"),
        ("If-Match" = String, Header, description = "Version `ETag` of the package type")
    ),
    responses((status = 204, description = "Deleted"))
)]
pub async fn package_type_delete(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = fetch(&mut tx, id).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    if exists(&mut tx, ACTIVE_SQL, id).await? {
        return Err(conflict("/", "package_type_in_use"));
    }
    sqlx::query("UPDATE package_types SET deleted_at = now(), updated_by = $2 WHERE id = $1")
        .bind(id)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await?;
    record(&mut tx, &ctx, ws, &before, None).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    crate::authenticated(
        state,
        Router::new().route(
            "/v1/workspaces/{ws}/package-types/{id}",
            patch(package_type_update).delete(package_type_delete),
        ),
    )
}

mod spec {
    use super::MANAGE_PERMISSION;
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, Internal, MalformedRequest, NotFound, PayloadTooLarge,
        PreconditionRequired, RateLimited, Unauthenticated, Unavailable, UnsupportedMediaType,
        UpgradeRequired, ValidationFailed, VersionMismatch,
    };
    use crate::openapi::{OperationSpec, file_op};

    const UPDATE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        VersionMismatch,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        PreconditionRequired,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    const DELETE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        VersionMismatch,
        PreconditionRequired,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op(
            "package_type_update",
            Some(MANAGE_PERMISSION),
            Some(Concurrency::Optimistic),
            UPDATE,
        ),
        file_op(
            "package_type_delete",
            Some(MANAGE_PERMISSION),
            Some(Concurrency::Optimistic),
            DELETE,
        ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(package_type_update, package_type_delete),
    components(schemas(PackageTypePatch))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "package_types",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
