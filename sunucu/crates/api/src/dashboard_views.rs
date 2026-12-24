//! Dashboard layouts and saved views (API-GAP E56): the card layout of the Dashboard and Today
//! pages. Views are personal only (owner decision 2026-12-06, #994). Only Business mode edits the
//! layout; Home mode shows a fixed layout. The card set is the concept pane `pane-dz` (owner
//! decision 2026-12-20, #1341, SORU-KAYDI K44).
//!
//! Limits (owner decision 2026-12-06, #994): at most 10 views for each member; the user chooses
//! the default view (one for each page); the server checks the card options in full.

use std::collections::HashSet;

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, patch, post},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{Concurrency, check_if_match, record_response},
    context::RequestContext,
    error::{ApiError, ApiJson, ApiResult, ErrorCode, FieldIssue, MergePatch},
    library::{created_response, issue, not_found, workspace},
    notifications::member_id,
};

/// Most saved views of one member (owner decision 2026-12-06, #994).
pub const MAX_VIEWS: i64 = 10;
/// Most vessels on one fermentation chart card.
pub const MAX_CHART_VESSELS: usize = 10;
/// Permission that the tax period card needs (concept `pane-dz`: "Raporlar").
pub const TAX_CARD_PERMISSION: &str = "reports.export";

/// Who sees a view.
#[derive(Debug, Clone, Copy, Deserialize, Serialize, ToSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ViewScope {
    /// Only the caller. Needs no permission. Views are not shared with the workspace.
    User,
}

/// The page that a view lays out.
#[derive(Debug, Clone, Copy, Deserialize, Serialize, ToSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ViewPage {
    /// The Dashboard page.
    Dashboard,
    /// The Today page.
    Today,
}

/// The cards that a client may place. A closed list: the client cannot invent a card.
#[derive(Debug, Clone, Copy, Deserialize, Serialize, ToSchema, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum CardType {
    /// Tasks by time, for all batches (Görevler).
    Tasks,
    /// Late readings and late steps (Gecikenler).
    Overdue,
    /// Open alerts and the notes of the previous shift (Vardiya devri).
    ShiftHandover,
    /// Temperature and gravity summary of the vessels (Tanklar).
    Vessels,
    /// Alerts by priority (Uyarılar).
    Alerts,
    /// Recipe approvals and batch releases that wait (Onay bekleyenler).
    PendingApprovals,
    /// Fermentation chart of the selected vessels (Fermantasyon grafiği).
    FermentationChart,
    /// Vessel calendar for this week (Tank takvimi).
    TankCalendar,
    /// Ingredients with low stock (Stok azalanlar).
    LowStock,
    /// Tax period summary (Vergi dönemi). Needs the Reports permission.
    TaxPeriod,
}

/// One card of a view.
#[derive(Debug, Clone, Deserialize, Serialize, ToSchema)]
pub struct DashboardCard {
    /// The card. A card type occurs at most one time in a view.
    pub card_type: CardType,
    /// Place of the card, from 0. The positions of a view are `0..n`, each one time.
    pub position: i32,
    /// Options of the card. `fermentation_chart`: `{"vessel_ids": [..]}` (0..=10 vessels of the
    /// workspace). Every other card: `{}`.
    pub config: Value,
}

/// A saved view.
#[derive(Debug, Serialize, ToSchema)]
pub struct DashboardView {
    /// Identifier.
    pub id: Uuid,
    /// Name of the view.
    pub name: String,
    /// Who sees the view.
    pub scope: ViewScope,
    /// The page that the view lays out.
    pub page: ViewPage,
    /// The cards in order.
    pub cards: Vec<DashboardCard>,
    /// Whether the page opens with this view.
    pub is_default: bool,
    /// Version, also sent as `ETag`.
    pub version: i32,
}

#[derive(FromRow)]
struct ViewRow {
    id: Uuid,
    name: String,
    page: String,
    cards: Value,
    is_default: bool,
    version: i64,
}

impl ViewRow {
    fn into_view(self) -> ApiResult<DashboardView> {
        let page = match self.page.as_str() {
            "dashboard" => ViewPage::Dashboard,
            _ => ViewPage::Today,
        };
        let cards: Vec<DashboardCard> = serde_json::from_value(self.cards).map_err(|e| {
            tracing::error!(error = %e, "stored dashboard cards");
            ApiError::new(ErrorCode::Internal)
        })?;
        Ok(DashboardView {
            id: self.id,
            name: self.name,
            scope: ViewScope::User,
            page,
            cards,
            is_default: self.is_default,
            version: i32::try_from(self.version).unwrap_or(i32::MAX),
        })
    }
}

const VIEW_COLUMNS: &str = "id, name, page, cards, is_default, version";

/// The saved views that the caller can see.
#[derive(Debug, Serialize, ToSchema)]
pub struct DashboardViewList {
    /// The views.
    pub views: Vec<DashboardView>,
}

/// Body of `dashboardview_create`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewDashboardView {
    /// Name of the view.
    pub name: String,
    /// Who sees the view.
    pub scope: ViewScope,
    /// The page that the view lays out.
    pub page: ViewPage,
    /// The cards in order, at most one of each card type.
    pub cards: Vec<DashboardCard>,
}

/// Merge patch of `dashboardview_update`. No field takes `null`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct DashboardViewPatch {
    /// New name.
    pub name: Option<String>,
    /// New cards. Replaces the whole list.
    pub cards: Option<Vec<DashboardCard>>,
    /// Whether the page opens with this view. `true` clears the default of the other views of
    /// the same page.
    pub is_default: Option<bool>,
}

fn page_name(page: ViewPage) -> &'static str {
    match page {
        ViewPage::Dashboard => "dashboard",
        ViewPage::Today => "today",
    }
}

fn check_name(name: &str) -> ApiResult<String> {
    let name = name.trim();
    if (1..=100).contains(&name.chars().count()) {
        Ok(name.to_owned())
    } else {
        Err(issue("/name", "length_out_of_range"))
    }
}

/// Checks the cards in full and returns them sorted by position.
async fn check_cards(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    mut cards: Vec<DashboardCard>,
) -> ApiResult<Vec<DashboardCard>> {
    let mut types = HashSet::new();
    let mut positions = HashSet::new();
    let n = i32::try_from(cards.len()).unwrap_or(i32::MAX);
    for (i, card) in cards.iter_mut().enumerate() {
        let at = |field: &str| format!("/cards/{i}/{field}");
        if !types.insert(card.card_type) {
            return Err(issue(&at("card_type"), "duplicate"));
        }
        if !(0..n).contains(&card.position) {
            return Err(issue(&at("position"), "out_of_range"));
        }
        if !positions.insert(card.position) {
            return Err(issue(&at("position"), "duplicate"));
        }
        let Some(config) = card.config.as_object() else {
            return Err(issue(&at("config"), "invalid_value"));
        };
        if card.card_type == CardType::TaxPeriod && !ctx.has_permission(TAX_CARD_PERMISSION) {
            return Err(ApiError::new(ErrorCode::Forbidden)
                .with_errors(vec![FieldIssue::new(at("card_type"), "not_allowed")]));
        }
        if card.card_type != CardType::FermentationChart {
            if let Some(key) = config.keys().next() {
                return Err(issue(&at(&format!("config/{key}")), "unknown_field"));
            }
            continue;
        }
        if let Some(key) = config.keys().find(|k| *k != "vessel_ids") {
            return Err(issue(&at(&format!("config/{key}")), "unknown_field"));
        }
        let ids: Vec<Uuid> = match config.get("vessel_ids") {
            None => Vec::new(),
            Some(v) => serde_json::from_value(v.clone())
                .map_err(|_| issue(&at("config/vessel_ids"), "invalid_value"))?,
        };
        if ids.len() > MAX_CHART_VESSELS {
            return Err(issue(&at("config/vessel_ids"), "too_many_items"));
        }
        let mut seen = HashSet::new();
        for (j, id) in ids.iter().enumerate() {
            if !seen.insert(*id) {
                return Err(issue(&at(&format!("config/vessel_ids/{j}")), "duplicate"));
            }
        }
        // RLS limits the vessels to the workspace of the request.
        let missing: Option<i32> = sqlx::query_scalar(
            "SELECT ord::int - 1 FROM unnest($1::uuid[]) WITH ORDINALITY AS t(vessel_id, ord)
             WHERE NOT EXISTS (SELECT 1 FROM vessels v WHERE v.id = t.vessel_id
                               AND v.deleted_at IS NULL)
             ORDER BY ord LIMIT 1",
        )
        .bind(&ids)
        .fetch_optional(&mut *tx)
        .await?;
        if let Some(j) = missing {
            return Err(issue(
                &at(&format!("config/vessel_ids/{j}")),
                "reference_not_found",
            ));
        }
        card.config = json!({"vessel_ids": ids});
    }
    cards.sort_by_key(|c| c.position);
    Ok(cards)
}

/// Refuses a workspace that is not in Business mode. The layout editor (owner decision
/// 2026-12-06, #994) and the deviation records (#1001) use it.
pub(crate) async fn require_business(tx: &mut PgConnection, ws: Uuid) -> ApiResult<()> {
    let mode: String = sqlx::query_scalar("SELECT mode FROM workspaces WHERE id = $1")
        .bind(ws)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)?;
    if mode == "business" {
        Ok(())
    } else {
        Err(ApiError::new(ErrorCode::Forbidden)
            .with_errors(vec![FieldIssue::new("/", "business_only")]))
    }
}

/// One writer at a time for each member (transaction advisory lock). Every write takes it before
/// it reads: the view limit holds, a request with an old `If-Match` reads the new version (412)
/// and not a lost update, and two requests that set different default views do not both pass
/// the clear step (no `500` from `dashboard_views_default_idx`).
async fn lock_member(tx: &mut PgConnection, member: Uuid) -> ApiResult<()> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))")
        .bind(member)
        .execute(tx)
        .await?;
    Ok(())
}

async fn read_view(tx: &mut PgConnection, member: Uuid, id: Uuid) -> ApiResult<ViewRow> {
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {VIEW_COLUMNS} FROM dashboard_views
         WHERE id = $1 AND member_id = $2 AND deleted_at IS NULL"
    ));
    sqlx::query_as(sql)
        .bind(id)
        .bind(member)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

async fn clear_default(
    tx: &mut PgConnection,
    member: Uuid,
    page: &str,
    keep: Uuid,
    user: Uuid,
) -> ApiResult<()> {
    sqlx::query(
        "UPDATE dashboard_views SET is_default = false, updated_by = $4
         WHERE member_id = $1 AND page = $2 AND id <> $3 AND is_default AND deleted_at IS NULL",
    )
    .bind(member)
    .bind(page)
    .bind(keep)
    .bind(user)
    .execute(tx)
    .await?;
    Ok(())
}

fn view_example() -> Value {
    json!({
        "id": "0192f1c07a3b70008000000000000020", "name": "Brew day", "scope": "user",
        "page": "today",
        "cards": [{"card_type": "tasks", "position": 0, "config": {}}],
        "is_default": true, "version": 1
    })
}

/// Lists the saved views of the caller, by page, oldest first.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/dashboard-views",
    tag = "dashboard-views",
    operation_id = "dashboardview_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "The saved views", body = DashboardViewList,
        example = json!({"views": [view_example()]})))
)]
pub async fn dashboardview_list(
    State(state): State<AppState>,
    ctx: RequestContext,
) -> ApiResult<Json<DashboardViewList>> {
    workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let member = member_id(&mut tx, &ctx).await?;
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {VIEW_COLUMNS} FROM dashboard_views WHERE member_id = $1 AND deleted_at IS NULL
         ORDER BY page, id"
    ));
    let rows: Vec<ViewRow> = sqlx::query_as(sql).bind(member).fetch_all(&mut *tx).await?;
    let views = rows
        .into_iter()
        .map(ViewRow::into_view)
        .collect::<ApiResult<Vec<_>>>()?;
    Ok(Json(DashboardViewList { views }))
}

/// Creates a personal saved view (not the default). Only Business mode edits the layout.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/dashboard-views",
    tag = "dashboard-views",
    operation_id = "dashboardview_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewDashboardView,
    responses((status = 201, description = "The new view", body = DashboardView,
        example = json!(view_example())))
)]
pub async fn dashboardview_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewDashboardView>,
) -> ApiResult<Response> {
    let ws = workspace(&ctx)?;
    let name = check_name(&body.name)?;
    let mut tx = ctx.begin(&state.db).await?;
    require_business(&mut tx, ws).await?;
    let member = member_id(&mut tx, &ctx).await?;
    let cards = check_cards(&mut tx, &ctx, body.cards).await?;
    lock_member(&mut tx, member).await?;
    let count: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM dashboard_views WHERE member_id = $1 AND deleted_at IS NULL",
    )
    .bind(member)
    .fetch_one(&mut *tx)
    .await?;
    if count >= MAX_VIEWS {
        return Err(issue("/", "too_many_items"));
    }
    let sql = sqlx::AssertSqlSafe(format!(
        "INSERT INTO dashboard_views (id, workspace_id, member_id, name, page, cards, created_by,
             updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING {VIEW_COLUMNS}"
    ));
    let row: ViewRow = sqlx::query_as(sql)
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(member)
        .bind(&name)
        .bind(page_name(body.page))
        .bind(json!(cards))
        .bind(ctx.identity.user_id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    let version = row.version;
    let view = row.into_view()?;
    let location = format!("/v1/workspaces/{ws}/dashboard-views/{}", view.id);
    Ok(created_response(&location, version, &view))
}

/// Reads the merge patch. Unknown fields and `null` are errors.
fn parse_patch(raw: Value) -> ApiResult<DashboardViewPatch> {
    let Some(obj) = raw.as_object() else {
        return Err(issue("/", "invalid_value"));
    };
    for (key, value) in obj {
        if !["name", "cards", "is_default"].contains(&key.as_str()) {
            return Err(issue(&format!("/{key}"), "unknown_field"));
        }
        if value.is_null() {
            return Err(issue(&format!("/{key}"), "invalid_value"));
        }
    }
    serde_json::from_value(raw).map_err(|_| issue("/", "invalid_value"))
}

/// Changes a personal saved view (merge patch). Only Business mode edits the layout.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/dashboard-views/{view_id}",
    tag = "dashboard-views",
    operation_id = "dashboardview_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("view_id" = Uuid, Path, description = "Saved view"),
        ("If-Match" = String, Header, description = "Version `ETag` of the view")
    ),
    request_body(content = DashboardViewPatch, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated view", body = DashboardView,
        example = json!(view_example())))
)]
pub async fn dashboardview_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, view_id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(raw): MergePatch<Value>,
) -> ApiResult<Response> {
    workspace(&ctx)?;
    let patch = parse_patch(raw)?;
    let name = patch.name.as_deref().map(check_name).transpose()?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    require_business(&mut tx, ws).await?;
    let member = member_id(&mut tx, &ctx).await?;
    lock_member(&mut tx, member).await?;
    let current = read_view(&mut tx, member, view_id).await?;
    let version = current.version;
    let page = current.page.clone();
    let current = current.into_view()?;
    check_if_match(Concurrency::Optimistic, &headers, version, || {
        json!(current)
    })?;
    let cards = match patch.cards {
        Some(cards) => Some(json!(check_cards(&mut tx, &ctx, cards).await?)),
        None => None,
    };
    if patch.is_default == Some(true) {
        clear_default(&mut tx, member, &page, view_id, user).await?;
    }
    let sql = sqlx::AssertSqlSafe(format!(
        "UPDATE dashboard_views SET name = COALESCE($3, name), cards = COALESCE($4, cards),
             is_default = COALESCE($5, is_default), updated_by = $6
         WHERE id = $1 AND member_id = $2 AND deleted_at IS NULL RETURNING {VIEW_COLUMNS}"
    ));
    let row: ViewRow = sqlx::query_as(sql)
        .bind(view_id)
        .bind(member)
        .bind(&name)
        .bind(&cards)
        .bind(patch.is_default)
        .bind(user)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    tx.commit().await?;
    let version = row.version;
    Ok(record_response(StatusCode::OK, version, &row.into_view()?))
}

/// Deletes a personal saved view. Only Business mode edits the layout.
#[utoipa::path(
    delete,
    path = "/v1/workspaces/{workspace_id}/dashboard-views/{view_id}",
    tag = "dashboard-views",
    operation_id = "dashboardview_delete",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("view_id" = Uuid, Path, description = "Saved view"),
        ("If-Match" = String, Header, description = "Version `ETag` of the view")
    ),
    responses((status = 204, description = "Deleted"))
)]
pub async fn dashboardview_delete(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, view_id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    require_business(&mut tx, ws).await?;
    let member = member_id(&mut tx, &ctx).await?;
    lock_member(&mut tx, member).await?;
    let current = read_view(&mut tx, member, view_id).await?;
    let version = current.version;
    let current = current.into_view()?;
    check_if_match(Concurrency::Optimistic, &headers, version, || {
        json!(current)
    })?;
    sqlx::query(
        "UPDATE dashboard_views SET deleted_at = now(), is_default = false, updated_by = $3
         WHERE id = $1 AND member_id = $2 AND deleted_at IS NULL",
    )
    .bind(view_id)
    .bind(member)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

/// Routes of this module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}";
    let creates = crate::idempotent(
        state,
        Router::new().route(&format!("{WS}/dashboard-views"), post(dashboardview_create)),
    );
    let others = Router::new()
        .route(&format!("{WS}/dashboard-views"), get(dashboardview_list))
        .route(
            &format!("{WS}/dashboard-views/{{view_id}}"),
            patch(dashboardview_update).delete(dashboardview_delete),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, IdempotencyInProgress, IdempotencyMismatch, Internal,
        MalformedRequest, NotFound, PayloadTooLarge, PreconditionRequired, RateLimited,
        Unauthenticated, Unavailable, UnsupportedMediaType, UpgradeRequired, ValidationFailed,
        VersionMismatch,
    };
    use crate::openapi::{OperationSpec, file_op};

    const READ: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    const CREATE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        IdempotencyInProgress,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        IdempotencyMismatch,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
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

    // Permission `none`: personal views need no permission code.
    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("dashboardview_list", None, None, READ),
        file_op(
            "dashboardview_create",
            None,
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op(
            "dashboardview_update",
            None,
            Some(Concurrency::Optimistic),
            UPDATE,
        ),
        file_op(
            "dashboardview_delete",
            None,
            Some(Concurrency::Optimistic),
            UPDATE,
        ),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        dashboardview_list,
        dashboardview_create,
        dashboardview_update,
        dashboardview_delete
    ),
    components(schemas(
        ViewScope,
        ViewPage,
        CardType,
        DashboardCard,
        DashboardView,
        DashboardViewList,
        NewDashboardView,
        DashboardViewPatch
    )),
    tags((name = "dashboard-views", description = "Saved dashboard and Today layouts, personal or shared with the workspace"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "dashboard_views",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
