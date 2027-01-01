//! Approval box of the purchasing and sales documents (#2280, scope v2 section 2.8): purchase
//! orders, sales orders with a reason (discount over the limit, blocked customer, no list price),
//! lost kegs and customer returns. The recipe versions stay in `GET /recipe-reviews`.
//!
//! The list only reads. A decision is the step of the document itself, which checks the rights and
//! the version again. Each kind shows only to a person who can take that decision.

use axum::{Json, Router, extract::State, routing::get};
use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::FromRow;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    context::RequestContext,
    customers::{own_only, require_view},
    error::{ApiError, ApiResult, ErrorCode},
    library::workspace,
};

/// Most entries of one kind. The oldest come first, so a decision makes room for the next.
const LIMIT: i64 = 200;

/// A document that waits for a decision.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct Approval {
    /// `purchase_order`, `sales_order`, `keg_loss` or `customer_return`.
    pub kind: String,
    /// Identifier of the document.
    pub id: Uuid,
    /// Document number; for a lost keg its serial number.
    pub number: String,
    /// Supplier or customer. `null` when there is none or the caller may not see it.
    pub party_name: Option<String>,
    /// Sales orders: `customer_blocked`, `discount_over_limit`, `no_list_price`. Lost kegs: `lost`
    /// or `damaged`. Empty for the others.
    pub reasons: Vec<String>,
    /// Who made the document.
    pub requested_by: Option<Uuid>,
    /// Name of that person; `null` when the person has none.
    pub requested_by_name: Option<String>,
    /// Since when it waits.
    pub requested_at: DateTime<Utc>,
}

/// The approval box.
#[derive(Debug, Serialize, ToSchema)]
pub struct ApprovalList {
    /// The documents, oldest first.
    pub items: Vec<Approval>,
}

/// Lists the purchasing and sales documents that the caller can decide.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/approvals",
    tag = "approvals",
    operation_id = "approval_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "The documents that wait for the caller, oldest first. \
        403 for a person who can decide no kind", body = ApprovalList,
        example = json!({"items": [{"kind": "sales_order",
            "id": "0192f1c07a3b7000800000000000000b", "number": "SS-2027-00012",
            "party_name": "Example Bar", "reasons": ["discount_over_limit"],
            "requested_by": "0192f1c07a3b7000800000000000000f", "requested_by_name": "Ada",
            "requested_at": "2027-01-02T09:00:00Z"}]})))
)]
pub async fn approval_list(
    State(state): State<AppState>,
    ctx: RequestContext,
) -> ApiResult<Json<ApprovalList>> {
    let all = |codes: &[&str]| codes.iter().all(|code| ctx.has_permission(code));
    let purchases = all(&["purchasing.approve", "purchasing.view", "cost.view"]);
    let sees_customers = require_view(&ctx).is_ok();
    let sales = sees_customers && all(&["sales.approve"]);
    let kegs = all(&["workspace.manage", "field.view"]);
    let returns = all(&["complaints.view", "complaints.manage", "complaints.return"]);
    if !(purchases || sales || kegs || returns) {
        return Err(ApiError::new(ErrorCode::Forbidden));
    }
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let items = sqlx::query_as(
        "SELECT a.*, n.display_name AS requested_by_name FROM ( \
             (SELECT 'purchase_order' AS kind, o.id, o.order_number AS number, \
                  s.legal_name AS party_name, '{}'::text[] AS reasons, \
                  o.created_by AS requested_by, o.updated_at AS requested_at \
              FROM purchase_orders o JOIN suppliers s ON s.id = o.supplier_id \
              WHERE $2 AND o.status = 'pending_approval' AND o.deleted_at IS NULL \
              ORDER BY o.updated_at, o.id LIMIT $7) \
             UNION ALL \
             (SELECT 'sales_order', o.id, o.order_number, c.legal_name, o.approval_reasons, \
                  o.created_by, o.updated_at \
              FROM sales_orders o JOIN customers c ON c.id = o.customer_id \
              WHERE $3 AND o.status = 'pending_approval' AND o.deleted_at IS NULL \
              ORDER BY o.updated_at, o.id LIMIT $7) \
             UNION ALL \
             (SELECT 'keg_loss', l.id, k.serial_number, CASE WHEN $6 THEN c.legal_name END, \
                  ARRAY[l.kind], l.created_by, l.created_at \
              FROM container_loss_records l JOIN container k ON k.id = l.container_id \
              LEFT JOIN customers c ON c.id = l.customer_id \
              WHERE $4 AND l.status = 'pending' AND l.deleted_at IS NULL \
              ORDER BY l.created_at, l.id LIMIT $7) \
             UNION ALL \
             (SELECT 'customer_return', r.id, r.number, CASE WHEN $6 THEN c.legal_name END, \
                  '{}', r.created_by, r.received_at \
              FROM customer_returns r JOIN customers c ON c.id = r.customer_id \
              WHERE $5 AND r.status = 'received' AND r.deleted_at IS NULL \
                AND ($8::uuid IS NULL OR r.created_by = $8 OR c.sales_rep_id = $8) \
              ORDER BY r.received_at, r.id LIMIT $7) \
         ) a LEFT JOIN workspace_member_names($1) n ON n.user_id = a.requested_by \
         ORDER BY a.requested_at, a.id",
    )
    .bind(ws)
    .bind(purchases)
    .bind(sales)
    .bind(kegs)
    .bind(returns)
    .bind(sees_customers)
    .bind(LIMIT)
    .bind(own_only(&ctx))
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(ApprovalList { items }))
}

/// The route of this module.
pub fn routes(state: &AppState) -> Router<AppState> {
    crate::authenticated(
        state,
        Router::new().route("/v1/workspaces/{ws}/trade/approvals", get(approval_list)),
    )
}

// --- registry entry ----------------------------------------------------------------------

mod spec {
    use crate::error::ErrorCode::{
        Forbidden, Internal, NotFound, RateLimited, Unauthenticated, Unavailable, UpgradeRequired,
    };
    use crate::openapi::{OperationSpec, file_op};

    pub(super) const OPERATIONS: &[OperationSpec] = &[file_op(
        "approval_list",
        None,
        None,
        &[
            Unauthenticated,
            Forbidden,
            NotFound,
            RateLimited,
            UpgradeRequired,
            Internal,
            Unavailable,
        ],
    )];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(approval_list),
    components(schemas(Approval, ApprovalList)),
    tags((name = "approvals", description = "Purchasing and sales documents that wait for a decision"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "approvals",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
