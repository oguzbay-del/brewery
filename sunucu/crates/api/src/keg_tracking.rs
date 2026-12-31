//! Keg tracking and returns: stage 9 of the plan (migration 0303). Kegs go to a customer with a
//! delivery and come back with a collection. The deposit ledger is append-only: a delivery is a
//! debit, a return is a credit. A loss needs the approval of a second person.
//!
//! An unexpected keg (collected from a customer who does not hold it, or already open at
//! another customer) changes nothing and goes to the review list. The list is the `container_event`
//! rows whose note starts with `review:`; a resolution is one more event.

use axum::{
    Router,
    extract::{Path, State},
    http::StatusCode,
    response::Response,
    routing::{get, post},
};
use chrono::{DateTime, Utc};
use db::AuditEvent;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::{AssertSqlSafe, FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    ApiResult, AppState, RequestContext, authenticated,
    authz::Permission,
    concurrency,
    error::{ApiJson, ApiQuery},
    idempotent,
    pagination::{ListParams, Page},
    shipments::{
        Paging, audit, conflict, db_error, ensure_ws, issue, not_found, optional, require_any,
        text,
    },
};

const VIEW: &[Permission] = &[Permission::FieldView, Permission::SalesView];
const MOVE: &[Permission] = &[Permission::ContainerStatus, Permission::DeliveryPerform];

/// Most kegs of one request.
const MAX_KEGS: usize = 500;

// --- states ----------------------------------------------------------------------------------

/// The state of a keg in the names of migration 0312. Older names map onto them.
pub(crate) fn normal(status: &str) -> &str {
    match status {
        "dirty" => "empty_dirty",
        "filled" => "full",
        "out" => "with_customer",
        "retired" => "scrapped",
        other => other,
    }
}

/// `container_event` still accepts only the old state names, so the columns take a value only
/// when it is one of them; the note always carries the full change.
fn event_status(status: &str) -> Option<&str> {
    matches!(status, "clean" | "maintenance").then_some(status)
}

/// A keg row under a lock.
#[derive(Debug, FromRow)]
pub(crate) struct Keg {
    pub id: Uuid,
    pub serial_number: String,
    pub status: String,
    pub package_type_id: Uuid,
}

pub(crate) async fn lock_keg(tx: &mut PgConnection, id: Uuid) -> ApiResult<Keg> {
    sqlx::query_as(
        "SELECT id, serial_number, status, package_type_id FROM container \
         WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(|| issue("/container_ids", "reference_not_found"))
}

/// Links of an event to the records of keg tracking and the keg card.
#[derive(Debug, Default, Clone, Copy)]
pub(crate) struct Links {
    pub customer: Option<Uuid>,
    pub position: Option<Uuid>,
    pub loss: Option<Uuid>,
    pub ledger: Option<Uuid>,
    pub wash: Option<Uuid>,
    pub maintenance: Option<Uuid>,
}

/// Changes the state of a keg (`to`) and writes its event. `to` `None` writes a note only.
pub(crate) async fn keg_event(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    keg: &Keg,
    to: Option<&str>,
    note: Option<&str>,
    links: Links,
) -> ApiResult<Uuid> {
    if let Some(to) = to {
        sqlx::query("UPDATE container SET status = $2, updated_by = $3 WHERE id = $1")
            .bind(keg.id)
            .bind(to)
            .bind(user)
            .execute(&mut *tx)
            .await
            .map_err(db_error)?;
    }
    let change = to.map(|to| format!("{}>{to}", keg.status));
    let note = match (change, note) {
        (Some(c), Some(n)) => Some(format!("{c} {n}")),
        (c, n) => c.or_else(|| n.map(str::to_owned)),
    };
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO container_event (id, workspace_id, container_id, container_serial_snapshot, \
             event_type, user_id, old_status, new_status, note, customer_id, \
             customer_container_position_id, container_loss_record_id, \
             customer_deposit_ledger_id, container_wash_record_id, \
             container_maintenance_record_id) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)",
    )
    .bind(id)
    .bind(ws)
    .bind(keg.id)
    .bind(&keg.serial_number)
    .bind(if to.is_some() { "status_changed" } else { "note" })
    .bind(user)
    .bind(to.and_then(|_| event_status(&keg.status)))
    .bind(to.and_then(event_status))
    .bind(note)
    .bind(links.customer)
    .bind(links.position)
    .bind(links.loss)
    .bind(links.ledger)
    .bind(links.wash)
    .bind(links.maintenance)
    .execute(tx)
    .await
    .map_err(db_error)?;
    Ok(id)
}

/// The finished product in the keg: the last fill that was not reversed.
async fn product_in(tx: &mut PgConnection, keg: Uuid) -> ApiResult<Option<Uuid>> {
    Ok(sqlx::query_scalar(
        "SELECT f.finished_product_id FROM container_lot_links k \
         JOIN finished_goods_lots f ON f.id = k.finished_goods_lot_id \
         WHERE k.container_id = $1 AND k.kind = 'fill' \
           AND NOT EXISTS (SELECT 1 FROM container_lot_links r WHERE r.reverses_id = k.id) \
         ORDER BY k.id DESC LIMIT 1",
    )
    .bind(keg)
    .fetch_optional(tx)
    .await?
    .flatten())
}

// --- deposit ---------------------------------------------------------------------------------

/// A deposit given in the request. The amount stays decimal text up to the database.
#[derive(Debug, Default, Clone)]
pub struct DepositOverride(Option<(String, String)>);

/// Decimal text with at most 15 digits before and 4 after the point, not negative.
pub(crate) fn decimal(field: &str, value: &str) -> ApiResult<String> {
    let value = value.trim();
    let (int, frac) = value.split_once('.').unwrap_or((value, "0"));
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    if digits(int) && int.len() <= 15 && digits(frac) && frac.len() <= 4 {
        Ok(value.to_owned())
    } else {
        Err(issue(field, "invalid_amount"))
    }
}

pub(crate) fn currency(field: &str, value: &str) -> ApiResult<String> {
    if value.len() == 3 && value.bytes().all(|b| b.is_ascii_uppercase()) {
        Ok(value.to_owned())
    } else {
        Err(issue(field, "must_be_iso_currency"))
    }
}

impl DepositOverride {
    pub(crate) fn parse(amount: Option<&str>, code: Option<&str>) -> ApiResult<Self> {
        match (amount, code) {
            (None, None) => Ok(Self(None)),
            (Some(a), Some(c)) => Ok(Self(Some((
                decimal("/deposit_amount", a)?,
                currency("/deposit_currency", c)?,
            )))),
            _ => Err(issue("/deposit_currency", "required_with_amount")),
        }
    }

    /// The deposit of a keg: the request, else the product card of its content, else a card of
    /// its package type. A zero deposit is no deposit.
    pub(crate) async fn of(
        &self,
        tx: &mut PgConnection,
        keg: &Keg,
        product: Option<Uuid>,
    ) -> ApiResult<Option<(String, String)>> {
        let found = match &self.0 {
            Some(d) => Some(d.clone()),
            None => sqlx::query_as(
                "SELECT deposit_amount::text, deposit_currency::text FROM finished_products \
                 WHERE deposit_amount IS NOT NULL AND deleted_at IS NULL \
                   AND (id = $1 OR ($1::uuid IS NULL AND package_type_id = $2)) \
                 ORDER BY id LIMIT 1",
            )
            .bind(product)
            .bind(keg.package_type_id)
            .fetch_optional(tx)
            .await?,
        };
        Ok(found.filter(|(a, _)| a.bytes().any(|b| matches!(b, b'1'..=b'9'))))
    }
}

/// One ledger row. `source` is `delivery`, `return`, `loss` or `opening`.
pub(crate) struct Entry<'a> {
    pub customer: Uuid,
    pub keg: Uuid,
    pub position: Option<Uuid>,
    pub direction: &'a str,
    pub source: &'a str,
    pub amount: &'a str,
    pub currency: &'a str,
    pub reference: Option<&'a str>,
}

pub(crate) async fn ledger(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    e: &Entry<'_>,
) -> ApiResult<Uuid> {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO customer_deposit_ledger (id, workspace_id, customer_id, container_id, \
             position_id, direction, source, amount, currency, reference, created_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::numeric, $9, $10, $11)",
    )
    .bind(id)
    .bind(ws)
    .bind(e.customer)
    .bind(e.keg)
    .bind(e.position)
    .bind(e.direction)
    .bind(e.source)
    .bind(e.amount)
    .bind(e.currency)
    .bind(e.reference)
    .bind(user)
    .execute(tx)
    .await
    .map_err(db_error)?;
    Ok(id)
}

/// Opens a position of a keg at a customer and books the deposit.
#[allow(clippy::too_many_arguments)]
pub(crate) async fn open_position(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    keg: &Keg,
    customer: Uuid,
    deposit: Option<&(String, String)>,
    source: &str,
    reference: Option<&str>,
) -> ApiResult<()> {
    let position = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO customer_container_positions (id, workspace_id, customer_id, container_id, \
             deposit_amount, deposit_currency, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5::numeric, $6, $7, $7)",
    )
    .bind(position)
    .bind(ws)
    .bind(customer)
    .bind(keg.id)
    .bind(deposit.map(|d| &d.0))
    .bind(deposit.map(|d| &d.1))
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let entry = match deposit {
        Some((amount, currency)) => Some(
            ledger(
                tx,
                ws,
                user,
                &Entry {
                    customer,
                    keg: keg.id,
                    position: Some(position),
                    direction: "debit",
                    source,
                    amount,
                    currency,
                    reference,
                },
            )
            .await?,
        ),
        None => None,
    };
    let links = Links {
        customer: Some(customer),
        position: Some(position),
        ledger: entry,
        ..Links::default()
    };
    keg_event(tx, ws, user, keg, Some("with_customer"), None, links).await?;
    Ok(())
}

// --- send and collect ------------------------------------------------------------------------

/// What happened to one keg.
#[derive(Debug, Serialize, ToSchema)]
pub struct KegResult {
    pub container_id: Uuid,
    /// `sent`, `returned`, `already_with_customer`, `already_returned` or `review`.
    pub result: String,
}

fn result(container_id: Uuid, result: &str) -> KegResult {
    KegResult {
        container_id,
        result: result.to_owned(),
    }
}

async fn check_customer(tx: &mut PgConnection, customer: Uuid) -> ApiResult<()> {
    let found: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM customers WHERE id = $1 AND deleted_at IS NULL)",
    )
    .bind(customer)
    .fetch_one(tx)
    .await?;
    if found {
        Ok(())
    } else {
        Err(issue("/customer_id", "reference_not_found"))
    }
}

/// The customer that holds the keg now.
pub(crate) async fn holder(tx: &mut PgConnection, keg: Uuid) -> ApiResult<Option<(Uuid, Uuid)>> {
    Ok(sqlx::query_as(
        "SELECT id, customer_id FROM customer_container_positions \
         WHERE container_id = $1 AND status = 'with_customer' AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(keg)
    .fetch_optional(tx)
    .await?)
}

/// Keg ids in lock order, each one time.
fn ordered(ids: &[Uuid]) -> ApiResult<Vec<Uuid>> {
    if ids.len() > MAX_KEGS {
        return Err(issue("/container_ids", "too_many"));
    }
    let mut ids = ids.to_vec();
    ids.sort_unstable();
    ids.dedup();
    Ok(ids)
}

/// Sends full kegs to a customer. A keg of another product than `products` is refused.
#[allow(clippy::too_many_arguments)]
pub(crate) async fn send(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    customer: Uuid,
    ids: &[Uuid],
    products: Option<&[Uuid]>,
    deposit: &DepositOverride,
    reference: Option<&str>,
) -> ApiResult<Vec<KegResult>> {
    let user = ctx.identity.user_id;
    let mut out = Vec::new();
    for id in ordered(ids)? {
        let keg = lock_keg(tx, id).await?;
        if let Some((_, other)) = holder(tx, id).await? {
            if other == customer {
                out.push(result(id, "already_with_customer"));
            } else {
                let links = Links {
                    customer: Some(customer),
                    ..Links::default()
                };
                let note = "review: sent_while_at_other_customer";
                keg_event(tx, ws, user, &keg, None, Some(note), links).await?;
                out.push(result(id, "review"));
            }
            continue;
        }
        if !matches!(normal(&keg.status), "full" | "allocated" | "on_vehicle") {
            return Err(conflict("/container_ids", "keg_not_full"));
        }
        let product = product_in(tx, id).await?;
        if let (Some(product), Some(expected)) = (product, products)
            && !expected.contains(&product)
        {
            return Err(conflict("/container_ids", "wrong_product"));
        }
        let amount = deposit.of(tx, &keg, product).await?;
        open_position(tx, ws, user, &keg, customer, amount.as_ref(), "delivery", reference)
            .await?;
        audit(tx, ctx, ws, AuditEvent::TradeStateChange, "container", id,
            json!({"customer_id": customer, "status": "with_customer"})).await?;
        out.push(result(id, "sent"));
    }
    Ok(out)
}

/// Takes empty kegs back from a customer and credits their deposit.
pub(crate) async fn collect(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    customer: Uuid,
    ids: &[Uuid],
    condition: Option<&str>,
) -> ApiResult<Vec<KegResult>> {
    let user = ctx.identity.user_id;
    let mut out = Vec::new();
    for id in ordered(ids)? {
        let keg = lock_keg(tx, id).await?;
        let position = holder(tx, id).await?;
        let Some((position, _)) = position.filter(|(_, c)| *c == customer) else {
            let returned: bool = sqlx::query_scalar(
                "SELECT coalesce((SELECT status = 'returned' AND customer_id = $2 \
                 FROM customer_container_positions WHERE container_id = $1 \
                 AND deleted_at IS NULL ORDER BY id DESC LIMIT 1), false)",
            )
            .bind(id)
            .bind(customer)
            .fetch_one(&mut *tx)
            .await?;
            if returned && normal(&keg.status) == "empty_dirty" {
                out.push(result(id, "already_returned"));
            } else {
                let links = Links {
                    customer: Some(customer),
                    ..Links::default()
                };
                keg_event(tx, ws, user, &keg, None, Some("review: unexpected_return"), links)
                    .await?;
                out.push(result(id, "review"));
            }
            continue;
        };
        let deposit: (Option<String>, Option<String>) = sqlx::query_as(
            "UPDATE customer_container_positions SET status = 'returned', closed_at = now(), \
                 returned_at = now(), return_condition = $2, updated_by = $3 WHERE id = $1 \
             RETURNING deposit_amount::text, deposit_currency::text",
        )
        .bind(position)
        .bind(condition)
        .bind(user)
        .fetch_one(&mut *tx)
        .await
        .map_err(db_error)?;
        let entry = match deposit {
            (Some(amount), Some(currency)) => Some(
                ledger(
                    tx,
                    ws,
                    user,
                    &Entry {
                        customer,
                        keg: id,
                        position: Some(position),
                        direction: "credit",
                        source: "return",
                        amount: &amount,
                        currency: &currency,
                        reference: None,
                    },
                )
                .await?,
            ),
            _ => None,
        };
        let links = Links {
            customer: Some(customer),
            position: Some(position),
            ledger: entry,
            ..Links::default()
        };
        keg_event(tx, ws, user, &keg, Some("empty_dirty"), None, links).await?;
        audit(tx, ctx, ws, AuditEvent::TradeStateChange, "container", id,
            json!({"customer_id": customer, "status": "empty_dirty"})).await?;
        out.push(result(id, "returned"));
    }
    Ok(out)
}

// --- shapes ----------------------------------------------------------------------------------

/// Body of `POST /keg-deliveries`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct SendKegs {
    pub customer_id: Uuid,
    pub container_ids: Vec<Uuid>,
    pub deposit_amount: Option<String>,
    pub deposit_currency: Option<String>,
    /// Delivery note number or other reference.
    pub reference: Option<String>,
}

/// Body of `POST /keg-collections`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CollectKegs {
    pub customer_id: Uuid,
    pub container_ids: Vec<Uuid>,
    /// `good`, `damaged`, `dirty`, `other`.
    pub condition: Option<String>,
}

/// The answer of a send or a collection.
#[derive(Debug, Serialize, ToSchema)]
pub struct KegResults {
    pub items: Vec<KegResult>,
}

/// Deposit of one currency.
#[derive(Debug, Serialize, Deserialize, ToSchema)]
pub struct Money {
    /// Decimal text.
    pub amount: String,
    pub currency: String,
}

/// What a customer holds.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct CustomerBalance {
    pub customer_id: Uuid,
    pub customer_name: String,
    pub kegs: i64,
    pub oldest_delivered_at: Option<DateTime<Utc>>,
    /// Debits minus credits, per currency.
    #[sqlx(json)]
    pub deposits: Vec<Money>,
}

/// Query of the balance, aging and ledger lists.
#[derive(Debug, Deserialize)]
pub struct CustomerFilter {
    pub customer_id: Option<Uuid>,
    /// Aging limits in days, for example `30,60,90`.
    pub days: Option<String>,
}

/// One keg at a customer with its age.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct AgedKeg {
    pub id: Uuid,
    pub customer_id: Uuid,
    pub customer_name: String,
    pub container_id: Uuid,
    pub serial_number: String,
    pub delivered_at: DateTime<Utc>,
    pub days: i64,
    /// The largest limit that the age passes; `0` when it passes none.
    pub bucket: i64,
}

/// A page of aged kegs with the limits used and the count per limit.
#[derive(Debug, Serialize, ToSchema)]
pub struct Aging {
    pub limits: Vec<i64>,
    /// Kegs per bucket, first the kegs under the first limit.
    pub counts: Vec<i64>,
    pub items: Vec<AgedKeg>,
    pub next_cursor: Option<String>,
}

/// A deposit ledger row.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct DepositEntry {
    pub id: Uuid,
    pub customer_id: Uuid,
    pub container_id: Option<Uuid>,
    /// `debit` or `credit`.
    pub direction: String,
    pub source: String,
    pub amount: String,
    pub currency: String,
    pub occurred_at: DateTime<Utc>,
    pub reference: Option<String>,
}

/// A keg that needs a look.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct Review {
    /// Id of the event.
    pub id: Uuid,
    pub container_id: Option<Uuid>,
    pub serial_number: String,
    pub customer_id: Option<Uuid>,
    pub reason: String,
    pub occurred_at: DateTime<Utc>,
}

/// Body of `POST /keg-reviews/{id}/resolution`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct Resolution {
    pub note: String,
}

/// Body of `POST /keg-losses`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ReportLoss {
    pub container_id: Uuid,
    pub reason: String,
    pub charge_amount: Option<String>,
    pub charge_currency: Option<String>,
}

/// Body of `POST /keg-losses/{id}/rejection`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct RejectLoss {
    pub reason: String,
}

/// A loss report.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct Loss {
    pub id: Uuid,
    pub customer_id: Option<Uuid>,
    pub container_id: Uuid,
    pub lost_at: DateTime<Utc>,
    pub reason: String,
    pub charge_amount: Option<String>,
    pub charge_currency: Option<String>,
    pub charged: bool,
    /// `pending`, `approved`, `rejected`.
    pub approval_status: String,
    pub approved_by: Option<Uuid>,
    pub rejection_reason: Option<String>,
    pub version: i64,
}

const LOSS_SQL: &str = "SELECT id, customer_id, container_id, lost_at, reason, \
    charge_amount::text AS charge_amount, charge_currency::text AS charge_currency, charged, \
    approval_status, approved_by, rejection_reason, version \
    FROM container_loss_records WHERE deleted_at IS NULL";

// --- handlers --------------------------------------------------------------------------------

fn results_example(result: &str) -> serde_json::Value {
    json!({"items": [{"container_id": "0192f1c0-7a3b-7000-8000-000000000001", "result": result}]})
}

/// Sends kegs to a customer and books the deposit.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/keg-deliveries", tag = "keg-tracking",
    operation_id = "kegdelivery_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body(content = SendKegs, example = json!({
        "customer_id": "0192f1c0-7a3b-7000-8000-000000000002",
        "container_ids": ["0192f1c0-7a3b-7000-8000-000000000001"]})),
    responses((status = 200, description = "Result per keg", body = KegResults,
        example = results_example("sent"))))]
pub async fn kegdelivery_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiJson(body): ApiJson<SendKegs>,
) -> ApiResult<axum::Json<KegResults>> {
    ensure_ws(&ctx, ws)?;
    require_any(&ctx, MOVE)?;
    let deposit = DepositOverride::parse(
        body.deposit_amount.as_deref(),
        body.deposit_currency.as_deref(),
    )?;
    let reference = optional("/reference", body.reference.as_deref(), 200)?;
    let mut tx = ctx.begin(&state.db).await?;
    check_customer(&mut tx, body.customer_id).await?;
    let items = send(
        &mut tx,
        &ctx,
        ws,
        body.customer_id,
        &body.container_ids,
        None,
        &deposit,
        reference.as_deref(),
    )
    .await?;
    tx.commit().await?;
    Ok(axum::Json(KegResults { items }))
}

/// Takes empty kegs back and credits the deposit.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/keg-collections", tag = "keg-tracking",
    operation_id = "kegcollection_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body(content = CollectKegs, example = json!({
        "customer_id": "0192f1c0-7a3b-7000-8000-000000000002",
        "container_ids": ["0192f1c0-7a3b-7000-8000-000000000001"], "condition": "good"})),
    responses((status = 200, description = "Result per keg", body = KegResults,
        example = results_example("returned"))))]
pub async fn kegcollection_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiJson(body): ApiJson<CollectKegs>,
) -> ApiResult<axum::Json<KegResults>> {
    ensure_ws(&ctx, ws)?;
    require_any(&ctx, MOVE)?;
    let condition = body.condition.as_deref();
    if condition.is_some_and(|c| !matches!(c, "good" | "damaged" | "dirty" | "other")) {
        return Err(issue("/condition", "invalid_value"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    check_customer(&mut tx, body.customer_id).await?;
    let items = collect(
        &mut tx,
        &ctx,
        ws,
        body.customer_id,
        &body.container_ids,
        condition,
    )
    .await?;
    tx.commit().await?;
    Ok(axum::Json(KegResults { items }))
}

/// Kegs and deposit balance per customer.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/keg-balances", tag = "keg-tracking",
    operation_id = "kegbalance_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("customer_id" = Option<Uuid>, Query, description = "One customer"),
        ("limit" = Option<u32>, Query, description = "1..=200"),
        ("cursor" = Option<String>, Query, description = "Next page")),
    responses((status = 200, description = "Balances", body = Page<CustomerBalance>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn kegbalance_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<CustomerFilter>,
) -> ApiResult<axum::Json<Page<CustomerBalance>>> {
    ensure_ws(&ctx, ws)?;
    require_any(&ctx, VIEW)?;
    let paging = Paging::new(&params)?;
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<CustomerBalance> = sqlx::query_as(AssertSqlSafe(format!(
        "SELECT c.id AS customer_id, c.name AS customer_name, \
             (SELECT count(*) FROM customer_container_positions p WHERE p.customer_id = c.id \
                 AND p.status = 'with_customer' AND p.deleted_at IS NULL) AS kegs, \
             (SELECT min(p.delivered_at) FROM customer_container_positions p \
                 WHERE p.customer_id = c.id AND p.status = 'with_customer' \
                 AND p.deleted_at IS NULL) AS oldest_delivered_at, \
             coalesce((SELECT json_agg(json_build_object('amount', t.total, \
                 'currency', t.currency) ORDER BY t.currency) FROM (SELECT currency::text, \
                 sum(CASE direction WHEN 'debit' THEN amount ELSE -amount END)::text AS total \
                 FROM customer_deposit_ledger WHERE customer_id = c.id GROUP BY currency) t), \
                 '[]'::json) AS deposits \
         FROM customers c WHERE c.deleted_at IS NULL \
           AND (EXISTS (SELECT 1 FROM customer_container_positions p WHERE p.customer_id = c.id) \
             OR EXISTS (SELECT 1 FROM customer_deposit_ledger l WHERE l.customer_id = c.id)) \
           AND ($1::uuid IS NULL OR c.id = $1) \
           AND ($2::uuid IS NULL OR c.id {cmp} $2) ORDER BY c.id {dir} LIMIT $3"
    )))
    .bind(filter.customer_id)
    .bind(paging.after)
    .bind(paging.fetch())
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(axum::Json(paging.page(rows, |r| r.customer_id)))
}

fn limits(raw: Option<&str>) -> ApiResult<Vec<i64>> {
    let limits: Vec<i64> = raw
        .unwrap_or("30,60,90")
        .split(',')
        .map(|p| p.trim().parse().map_err(|_| issue("days", "invalid_value")))
        .collect::<ApiResult<_>>()?;
    let rising = limits.windows(2).all(|w| w[0] < w[1]);
    if limits.len() > 6 || !rising || limits.first().is_none_or(|d| *d <= 0) {
        return Err(issue("days", "invalid_value"));
    }
    Ok(limits)
}

/// Kegs at customers by age (default limits 30, 60 and 90 days).
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/keg-aging", tag = "keg-tracking",
    operation_id = "kegaging_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("customer_id" = Option<Uuid>, Query, description = "One customer"),
        ("days" = Option<String>, Query, description = "Rising limits, default `30,60,90`"),
        ("limit" = Option<u32>, Query, description = "1..=200"),
        ("cursor" = Option<String>, Query, description = "Next page")),
    responses((status = 200, description = "Aging", body = Aging,
        example = json!({"limits": [30, 60, 90], "counts": [1, 0, 0, 0], "items": [],
            "next_cursor": null}))))]
pub async fn kegaging_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<CustomerFilter>,
) -> ApiResult<axum::Json<Aging>> {
    ensure_ws(&ctx, ws)?;
    require_any(&ctx, VIEW)?;
    let limits = limits(filter.days.as_deref())?;
    let paging = Paging::new(&params)?;
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<AgedKeg> = sqlx::query_as(AssertSqlSafe(format!(
        "SELECT p.id, p.customer_id, c.name AS customer_name, p.container_id, k.serial_number, \
             p.delivered_at, a.days, \
             coalesce((SELECT max(x) FROM unnest($1::bigint[]) x WHERE a.days >= x), 0) AS bucket \
         FROM customer_container_positions p \
         JOIN customers c ON c.id = p.customer_id JOIN container k ON k.id = p.container_id \
         CROSS JOIN LATERAL (SELECT extract(day FROM now() - p.delivered_at)::bigint AS days) a \
         WHERE p.status = 'with_customer' AND p.deleted_at IS NULL \
           AND ($2::uuid IS NULL OR p.customer_id = $2) \
           AND ($3::uuid IS NULL OR p.id {cmp} $3) ORDER BY p.id {dir} LIMIT $4"
    )))
    .bind(&limits)
    .bind(filter.customer_id)
    .bind(paging.after)
    .bind(paging.fetch())
    .fetch_all(&mut *tx)
    .await?;
    let found: Vec<(i64, i64)> = sqlx::query_as(
        "SELECT (SELECT count(*) FROM unnest($1::bigint[]) x \
                 WHERE extract(day FROM now() - delivered_at) >= x), count(*) \
         FROM customer_container_positions \
         WHERE status = 'with_customer' AND deleted_at IS NULL \
           AND ($2::uuid IS NULL OR customer_id = $2) GROUP BY 1",
    )
    .bind(&limits)
    .bind(filter.customer_id)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    let counts = (0_i64..)
        .take(limits.len() + 1)
        .map(|i| found.iter().find(|f| f.0 == i).map_or(0, |f| f.1))
        .collect();
    let page = paging.page(rows, |r| r.id);
    Ok(axum::Json(Aging {
        limits,
        counts,
        items: page.items,
        next_cursor: page.next_cursor,
    }))
}

/// The deposit ledger.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/keg-deposits", tag = "keg-tracking",
    operation_id = "kegdeposit_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("customer_id" = Option<Uuid>, Query, description = "One customer"),
        ("limit" = Option<u32>, Query, description = "1..=200"),
        ("cursor" = Option<String>, Query, description = "Next page")),
    responses((status = 200, description = "Ledger rows", body = Page<DepositEntry>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn kegdeposit_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<CustomerFilter>,
) -> ApiResult<axum::Json<Page<DepositEntry>>> {
    ensure_ws(&ctx, ws)?;
    require_any(&ctx, VIEW)?;
    let paging = Paging::new(&params)?;
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<DepositEntry> = sqlx::query_as(AssertSqlSafe(format!(
        "SELECT id, customer_id, container_id, direction, source, amount::text AS amount, \
             currency::text AS currency, occurred_at, reference FROM customer_deposit_ledger \
         WHERE ($1::uuid IS NULL OR customer_id = $1) AND ($2::uuid IS NULL OR id {cmp} $2) \
         ORDER BY id {dir} LIMIT $3"
    )))
    .bind(filter.customer_id)
    .bind(paging.after)
    .bind(paging.fetch())
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(axum::Json(paging.page(rows, |r| r.id)))
}

/// Open entries of the review list.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/keg-reviews", tag = "keg-tracking",
    operation_id = "kegreview_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("limit" = Option<u32>, Query, description = "1..=200"),
        ("cursor" = Option<String>, Query, description = "Next page")),
    responses((status = 200, description = "Kegs to look at", body = Page<Review>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn kegreview_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiQuery(params): ApiQuery<ListParams>,
) -> ApiResult<axum::Json<Page<Review>>> {
    ensure_ws(&ctx, ws)?;
    require_any(&ctx, VIEW)?;
    let paging = Paging::new(&params)?;
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<Review> = sqlx::query_as(AssertSqlSafe(format!(
        "SELECT e.id, e.container_id, e.container_serial_snapshot AS serial_number, \
             e.customer_id, substring(e.note FROM 9) AS reason, e.occurred_at \
         FROM container_event e WHERE e.note LIKE 'review: %' \
           AND NOT EXISTS (SELECT 1 FROM container_event r \
               WHERE r.container_id = e.container_id \
                 AND r.note LIKE 'resolved:' || e.id::text || ' %') \
           AND ($1::uuid IS NULL OR e.id {cmp} $1) ORDER BY e.id {dir} LIMIT $2"
    )))
    .bind(paging.after)
    .bind(paging.fetch())
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(axum::Json(paging.page(rows, |r| r.id)))
}

/// Closes an entry of the review list with a note.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/keg-reviews/{id}/resolution",
    tag = "keg-tracking", operation_id = "kegreview_resolve",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Review entry")),
    request_body(content = Resolution, example = json!({"note": "Keg of the other brewery"})),
    responses((status = 204, description = "Resolved")))]
pub async fn kegreview_resolve(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<Resolution>,
) -> ApiResult<StatusCode> {
    ensure_ws(&ctx, ws)?;
    require_any(&ctx, &[Permission::ContainerManage, Permission::WarehouseManage])?;
    let note = text("/note", &body.note, 500)?;
    let mut tx = ctx.begin(&state.db).await?;
    let container: Uuid = sqlx::query_scalar(
        "SELECT container_id FROM container_event WHERE id = $1 AND note LIKE 'review: %' \
         AND container_id IS NOT NULL",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    let keg = lock_keg(&mut tx, container).await?;
    let note = format!("resolved:{id} {note}");
    keg_event(&mut tx, ws, ctx.identity.user_id, &keg, None, Some(&note), Links::default())
        .await?;
    audit(&mut tx, &ctx, ws, AuditEvent::TradeUpdate, "container_review", id,
        json!({"resolved": true})).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

fn loss_example(status: &str) -> serde_json::Value {
    json!({"id": "0192f1c0-7a3b-7000-8000-000000000003", "customer_id": null,
        "container_id": "0192f1c0-7a3b-7000-8000-000000000001",
        "lost_at": "2026-12-30T10:00:00Z", "reason": "Not found at the bar",
        "charge_amount": "80.0000", "charge_currency": "EUR", "charged": false,
        "approval_status": status, "approved_by": null, "rejection_reason": null, "version": 1})
}

/// Loss reports.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/keg-losses", tag = "keg-tracking",
    operation_id = "kegloss_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("limit" = Option<u32>, Query, description = "1..=200"),
        ("cursor" = Option<String>, Query, description = "Next page")),
    responses((status = 200, description = "Loss reports", body = Page<Loss>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn kegloss_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiQuery(params): ApiQuery<ListParams>,
) -> ApiResult<axum::Json<Page<Loss>>> {
    ensure_ws(&ctx, ws)?;
    require_any(&ctx, VIEW)?;
    let paging = Paging::new(&params)?;
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<Loss> = sqlx::query_as(AssertSqlSafe(format!(
        "{LOSS_SQL} AND ($1::uuid IS NULL OR id {cmp} $1) ORDER BY id {dir} LIMIT $2"
    )))
    .bind(paging.after)
    .bind(paging.fetch())
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(axum::Json(paging.page(rows, |r| r.id)))
}

/// Reports a lost or destroyed keg. Nothing changes until a second person approves.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/keg-losses", tag = "keg-tracking",
    operation_id = "kegloss_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body(content = ReportLoss, example = json!({
        "container_id": "0192f1c0-7a3b-7000-8000-000000000001",
        "reason": "Not found at the bar"})),
    responses((status = 201, description = "Waiting for approval", body = Loss,
        example = loss_example("pending"))))]
pub async fn kegloss_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiJson(body): ApiJson<ReportLoss>,
) -> ApiResult<Response> {
    ensure_ws(&ctx, ws)?;
    require_any(&ctx, MOVE)?;
    let user = ctx.identity.user_id;
    let reason = text("/reason", &body.reason, 200)?;
    let charge = DepositOverride::parse(
        body.charge_amount.as_deref(),
        body.charge_currency.as_deref(),
    )?;
    let mut tx = ctx.begin(&state.db).await?;
    let keg = lock_keg(&mut tx, body.container_id).await?;
    if matches!(normal(&keg.status), "lost" | "scrapped") {
        return Err(conflict("/container_id", "keg_closed"));
    }
    let waiting: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM container_loss_records WHERE container_id = $1 \
         AND approval_status = 'pending' AND deleted_at IS NULL)",
    )
    .bind(keg.id)
    .fetch_one(&mut *tx)
    .await?;
    if waiting {
        return Err(conflict("/container_id", "loss_already_reported"));
    }
    let position = holder(&mut tx, keg.id).await?;
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO container_loss_records (id, workspace_id, customer_id, container_id, \
             position_id, reason, charge_amount, charge_currency, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7::numeric, $8, $9, $9)",
    )
    .bind(id)
    .bind(ws)
    .bind(position.map(|p| p.1))
    .bind(keg.id)
    .bind(position.map(|p| p.0))
    .bind(&reason)
    .bind(charge.0.as_ref().map(|c| &c.0))
    .bind(charge.0.as_ref().map(|c| &c.1))
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let links = Links {
        customer: position.map(|p| p.1),
        loss: Some(id),
        ..Links::default()
    };
    keg_event(&mut tx, ws, user, &keg, None, Some("loss_reported"), links).await?;
    let loss: Loss = sqlx::query_as(AssertSqlSafe(format!("{LOSS_SQL} AND id = $1")))
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    audit(&mut tx, &ctx, ws, AuditEvent::TradeCreate, "container_loss", id,
        json!({"container_id": keg.id})).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(StatusCode::CREATED, loss.version, &loss))
}

/// Approves or rejects a waiting loss. The reporter cannot decide.
async fn decide(
    state: &AppState,
    ctx: &RequestContext,
    ws: Uuid,
    id: Uuid,
    rejection: Option<String>,
) -> ApiResult<axum::Json<Loss>> {
    ensure_ws(ctx, ws)?;
    require_any(ctx, &[Permission::SalesApprove, Permission::UsersManage])?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let row: (Uuid, Option<Uuid>, Option<Uuid>, Option<Uuid>, String) = sqlx::query_as(
        "SELECT container_id, customer_id, position_id, created_by, approval_status \
         FROM container_loss_records WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    let (container, customer, position, reporter, status) = row;
    if status != "pending" {
        return Err(conflict("/approval_status", "already_decided"));
    }
    if reporter == Some(user) {
        return Err(conflict("/approved_by", "own_report"));
    }
    let approve = rejection.is_none();
    sqlx::query(
        "UPDATE container_loss_records SET approval_status = $2, approved_by = $3, \
             approved_at = now(), rejection_reason = $4, updated_by = $3 WHERE id = $1",
    )
    .bind(id)
    .bind(if approve { "approved" } else { "rejected" })
    .bind(user)
    .bind(&rejection)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    if approve {
        let keg = lock_keg(&mut tx, container).await?;
        let mut links = Links {
            customer,
            position,
            loss: Some(id),
            ..Links::default()
        };
        // The keg may have come back after the report.
        let open = holder(&mut tx, container).await?.map(|p| p.0);
        if position.is_some() && open == position {
            sqlx::query(
                "UPDATE customer_container_positions SET status = 'lost', closed_at = now(), \
                     updated_by = $2 WHERE id = $1",
            )
            .bind(position)
            .bind(user)
            .execute(&mut *tx)
            .await
            .map_err(db_error)?;
            let charge: (Option<String>, Option<String>) = sqlx::query_as(
                "SELECT charge_amount::text, charge_currency::text \
                 FROM container_loss_records WHERE id = $1 AND charge_amount > 0 \
                 UNION ALL SELECT NULL, NULL LIMIT 1",
            )
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
            if let (Some(customer), (Some(amount), Some(currency))) = (customer, charge) {
                let entry = Entry {
                    customer,
                    keg: container,
                    position,
                    direction: "debit",
                    source: "loss",
                    amount: &amount,
                    currency: &currency,
                    reference: None,
                };
                links.ledger = Some(ledger(&mut tx, ws, user, &entry).await?);
                sqlx::query("UPDATE container_loss_records SET charged = true WHERE id = $1")
                    .bind(id)
                    .execute(&mut *tx)
                    .await?;
            }
        }
        keg_event(&mut tx, ws, user, &keg, Some("lost"), None, links).await?;
    }
    let loss: Loss = sqlx::query_as(AssertSqlSafe(format!("{LOSS_SQL} AND id = $1")))
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    audit(&mut tx, ctx, ws, AuditEvent::TradeStateChange, "container_loss", id,
        json!({"approval_status": loss.approval_status})).await?;
    tx.commit().await?;
    Ok(axum::Json(loss))
}

/// Approves a loss: the keg is lost and the charge goes to the ledger.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/keg-losses/{id}/approval",
    tag = "keg-tracking", operation_id = "kegloss_approve",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Loss report")),
    responses((status = 200, description = "Approved", body = Loss,
        example = loss_example("approved"))))]
pub async fn kegloss_approve(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<axum::Json<Loss>> {
    decide(&state, &ctx, ws, id, None).await
}

/// Rejects a loss.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/keg-losses/{id}/rejection",
    tag = "keg-tracking", operation_id = "kegloss_reject",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Loss report")),
    request_body(content = RejectLoss, example = json!({"reason": "Keg was found"})),
    responses((status = 200, description = "Rejected", body = Loss,
        example = loss_example("rejected"))))]
pub async fn kegloss_reject(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<RejectLoss>,
) -> ApiResult<axum::Json<Loss>> {
    let reason = text("/reason", &body.reason, 500)?;
    decide(&state, &ctx, ws, id, Some(reason)).await
}

// --- registry entry ----------------------------------------------------------------------

fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}";
    let creates = idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/keg-deliveries"), post(kegdelivery_create))
            .route(&format!("{WS}/keg-collections"), post(kegcollection_create))
            .route(&format!("{WS}/keg-losses"), post(kegloss_create))
            .route(&format!("{WS}/keg-losses/{{id}}/approval"), post(kegloss_approve))
            .route(&format!("{WS}/keg-losses/{{id}}/rejection"), post(kegloss_reject))
            .route(&format!("{WS}/keg-reviews/{{id}}/resolution"), post(kegreview_resolve)),
    );
    let others = Router::new()
        .route(&format!("{WS}/keg-balances"), get(kegbalance_list))
        .route(&format!("{WS}/keg-aging"), get(kegaging_list))
        .route(&format!("{WS}/keg-deposits"), get(kegdeposit_list))
        .route(&format!("{WS}/keg-reviews"), get(kegreview_list))
        .route(&format!("{WS}/keg-losses"), get(kegloss_list));
    authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency::Append;
    use crate::openapi::{OperationSpec, file_op};
    use crate::shipments::spec::{CREATE, READ};

    const VIEW: Option<&str> = Some("field.view");
    const MOVE: Option<&str> = Some("container.status");
    const APPROVE: Option<&str> = Some("sales.approve");

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("kegdelivery_create", MOVE, Some(Append), CREATE),
        file_op("kegcollection_create", MOVE, Some(Append), CREATE),
        file_op("kegbalance_list", VIEW, None, READ),
        file_op("kegaging_list", VIEW, None, READ),
        file_op("kegdeposit_list", VIEW, None, READ),
        file_op("kegreview_list", VIEW, None, READ),
        file_op("kegreview_resolve", Some("container.manage"), Some(Append), CREATE),
        file_op("kegloss_list", VIEW, None, READ),
        file_op("kegloss_create", MOVE, Some(Append), CREATE),
        file_op("kegloss_approve", APPROVE, Some(Append), CREATE),
        file_op("kegloss_reject", APPROVE, Some(Append), CREATE),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        kegdelivery_create,
        kegcollection_create,
        kegbalance_list,
        kegaging_list,
        kegdeposit_list,
        kegreview_list,
        kegreview_resolve,
        kegloss_list,
        kegloss_create,
        kegloss_approve,
        kegloss_reject
    ),
    tags((name = "keg-tracking", description = "Kegs at customers, deposits, aging and losses"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "keg_tracking",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
