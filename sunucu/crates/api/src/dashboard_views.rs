//! Dashboard layouts and saved views (API-GAP E56): the card layout of the Dashboard and Today
//! pages. Views are personal only (owner decision 2026-12-06, #994). Only Business mode edits the
//! layout; Home mode shows a fixed layout. The card set is the concept pane `pane-dz` (owner
//! decision 2026-12-20, #1341, SORU-KAYDI K44).
//!
//! Contract only. The handlers check the permission and answer `503`; storage, `ETag` handling and
//! tests come in a later step.

use axum::{
    Json, Router,
    extract::{Path, State},
    http::HeaderMap,
    response::Response,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    context::RequestContext,
    error::{ApiError, ApiJson, ApiResult, MergePatch},
};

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
#[derive(Debug, Clone, Copy, Deserialize, Serialize, ToSchema, PartialEq, Eq)]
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
    /// The card.
    pub card_type: CardType,
    /// Place of the card, from 0.
    pub position: i32,
    /// Options of the card. The shape depends on `card_type`.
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
    /// The cards in order.
    pub cards: Vec<DashboardCard>,
}

/// Merge patch of `dashboardview_update`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct DashboardViewPatch {
    /// New name.
    pub name: Option<String>,
    /// New cards. Replaces the whole list.
    pub cards: Option<Vec<DashboardCard>>,
    /// Whether the page opens with this view.
    pub is_default: Option<bool>,
}

fn view_example() -> Value {
    json!({
        "id": "0192f1c07a3b70008000000000000020", "name": "Brew day", "scope": "user",
        "page": "today",
        "cards": [{"card_type": "tasks", "position": 0, "config": {}}],
        "is_default": true, "version": 1
    })
}

/// Lists the saved views of the caller.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/dashboard-views",
    tag = "dashboard-views",
    operation_id = "dashboardview_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "The saved views", body = DashboardViewList,
        example = json!({"views": [view_example()]})))
)]
// contract only, see #991-#994
#[allow(clippy::unused_async)]
pub async fn dashboardview_list(
    State(_state): State<AppState>,
    _ctx: RequestContext,
) -> ApiResult<Json<DashboardViewList>> {
    // TODO(API-GAP E56): contract only.
    Err(ApiError::unavailable(60))
}

/// Creates a personal saved view. Only Business mode edits the layout.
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
// contract only, see #991-#994
#[allow(clippy::unused_async)]
pub async fn dashboardview_create(
    State(_state): State<AppState>,
    _ctx: RequestContext,
    ApiJson(_body): ApiJson<NewDashboardView>,
) -> ApiResult<Response> {
    // TODO(API-GAP E56): contract only.
    Err(ApiError::unavailable(60))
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
// contract only, see #991-#994
#[allow(clippy::unused_async)]
pub async fn dashboardview_update(
    State(_state): State<AppState>,
    _ctx: RequestContext,
    Path((_ws, _view_id)): Path<(Uuid, Uuid)>,
    _headers: HeaderMap,
    MergePatch(_patch): MergePatch<Value>,
) -> ApiResult<Response> {
    // TODO(API-GAP E56): contract only.
    Err(ApiError::unavailable(60))
}

/// Deletes a personal saved view.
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
// contract only, see #991-#994
#[allow(clippy::unused_async)]
pub async fn dashboardview_delete(
    State(_state): State<AppState>,
    _ctx: RequestContext,
    Path((_ws, _view_id)): Path<(Uuid, Uuid)>,
    _headers: HeaderMap,
) -> ApiResult<Response> {
    // TODO(API-GAP E56): contract only.
    Err(ApiError::unavailable(60))
}

/// No routes: contract only, see #991-#994 (owner decision 2026-12-04).
pub fn routes(_state: &AppState) -> Router<AppState> {
    Router::new()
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
