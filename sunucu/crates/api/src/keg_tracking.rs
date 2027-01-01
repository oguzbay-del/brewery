//! Kegs at the customers (PS9, #2271, migrations 0303 and 0312): the kegs of a trip one by one, the
//! time at the customer, deposits, returns, losses, maintenance, aging and the import of the
//! kegs that exist.
//!
//! A keg goes `clean`, `filled`, `allocated`, `on_vehicle`, `with_customer`, `returning`, `dirty`.
//! The shipment steps call the functions of this file, so a keg moves in the same transaction as
//! its package. One position is one stay of a keg at a customer. The delivery opens it and writes
//! the deposit as a debit; the return closes it and writes the same amount as a credit. A loss
//! gives no credit. The database keeps one open position for a keg and one debit and one credit
//! for a position, so a retry never books a movement twice. A deposit is a record only.
//!
//! The wash record is the CIP log (`cip_run`): a wash that passes makes a dirty keg clean.
//!
//! Row locks: after the locks of the shipment (`shipments.rs`), the kegs by id, then the positions.
//!
//! Who sees what (scope v2, section 7): a driver sees the kegs at the customers of the own open
//! stops and field sales sees those at its own customers. Only the sales roles see deposits. A role
//! without `sales.view` does not see which customer has the keg.
//!
//! TODO: the alert for a keg over the aging limit comes with the trade alerts (scope 2.9).

use std::collections::{BTreeMap, BTreeSet};

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, post},
};
use chrono::{DateTime, NaiveDate, NaiveTime, Utc};
use db::containers::ContainerStatus;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{self, Concurrency, check_if_match},
    containers::{
        self, Container, ContainerCard, check_card, code_hash, fetch_container, find_code,
        set_status,
    },
    context::RequestContext,
    customers::{
        MANAGE_PERMISSION, OFFICE_PERMISSION, VIEW_PERMISSION, audit_masked, one_of, own_only,
        parse_csv,
    },
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue},
    library::{created_response, id_cursor, issue, not_found, paging, sqlstate, workspace},
    pagination::{ListParams, Page},
    purchase_orders::reason_of,
    recipe_org::conflict,
    shipments::{Shipment, ShipmentLoad, ShipmentStop},
    trade_master::{audit, constraint_error, done, text},
};

const WAREHOUSE_PERMISSION: &str = "warehouse.manage";
const MANAGER_PERMISSION: &str = "workspace.manage";
const DEFAULT_AGING: [i32; 3] = [30, 60, 90];
const MAX_IMPORT_ROWS: usize = 500;
/// Movements in one statement.
const MAX_MOVEMENTS: i64 = 5000;
const KINDS: &[&str] = &["inspection", "repair", "part_replacement", "other"];
/// Free text of a loss; the audit chain says only that it changed.
const PERSONAL: &[&str] = &["reason", "decision_note", "customer_name"];
/// Full days of a position `p`.
const DAYS: &str = "greatest(floor(extract(epoch FROM coalesce(p.closed_at, now()) \
     - p.delivered_at) / 86400), 0)::int";
/// The customers `c` that the caller may see: `$1` is the sales person and `$2` the driver.
const SCOPE: &str = "(($1::uuid IS NULL AND $2::uuid IS NULL) OR c.sales_rep_id = $1 \
     OR EXISTS (SELECT 1 FROM shipment_stops t JOIN shipments s ON s.id = t.shipment_id \
         JOIN sales_orders o ON o.id = t.order_id WHERE o.customer_id = c.id \
           AND s.driver_id = $2 AND t.open AND t.deleted_at IS NULL))";

// --- representations ---------------------------------------------------------------------

/// A keg on a load line of a trip.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ShipmentKeg {
    /// Identifier of the scan.
    pub id: Uuid,
    /// Keg.
    pub container_id: Uuid,
    /// Serial number.
    pub serial_number: String,
    /// `loaded`, `delivered`, `returned` or `missing`.
    pub status: String,
}

/// An empty keg that the driver took back at a stop.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct StopReturn {
    /// Keg.
    pub container_id: Uuid,
    /// Serial number.
    pub serial_number: String,
    /// `good` or `damaged`.
    pub condition: String,
}

/// A keg: give the identifier or the scanned text.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct KegRef {
    /// Identifier of the keg.
    pub container_id: Option<Uuid>,
    /// The scanned text.
    pub code: Option<String>,
}

/// A keg that comes back: give the identifier or the scanned text.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct KegReturn {
    /// Identifier of the keg.
    pub container_id: Option<Uuid>,
    /// The scanned text.
    pub code: Option<String>,
    /// `good` (default) or `damaged`. A damaged keg goes to maintenance.
    #[serde(default = "good")]
    pub condition: String,
}

fn good() -> String {
    "good".to_owned()
}

/// Kegs that came back to the warehouse.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewKegReturns {
    /// 1 to 500 kegs. All of them are booked, or none.
    pub kegs: Vec<KegReturn>,
}

/// One stay of a keg at a customer.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct KegPosition {
    /// Identifier.
    pub id: Uuid,
    /// Keg.
    pub container_id: Uuid,
    /// Serial number.
    pub serial_number: String,
    /// Package type.
    pub package_type_name: String,
    /// Volume in litres.
    pub volume_l: f64,
    /// `own`, `leased` or `customer`.
    pub ownership: String,
    /// Customer; `null` without `sales.view`.
    pub customer_id: Option<Uuid>,
    /// Name of the customer; `null` without `sales.view`.
    pub customer_name: Option<String>,
    /// Finished-goods lot; `null` for an opening balance.
    pub lot_id: Option<Uuid>,
    /// Lot code.
    pub lot_code: Option<String>,
    /// Name of the product.
    pub product_name: Option<String>,
    /// Since when.
    pub delivered_at: DateTime<Utc>,
    /// Full days at the customer, until the return or until now.
    pub days: i32,
    /// `with_customer`, `returned` or `lost`.
    pub status: String,
    /// End of the stay.
    pub closed_at: Option<DateTime<Utc>>,
    /// `good` or `damaged`, for a returned keg.
    pub return_condition: Option<String>,
    /// Deposit; only for the sales roles.
    pub deposit_amount: Option<f64>,
    /// Currency of the deposit.
    pub deposit_currency: Option<String>,
}

/// Filter of the positions.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct PositionFilter {
    /// Only this customer. Needs `sales.view`.
    pub customer_id: Option<Uuid>,
    /// Only this keg (its history).
    pub container_id: Option<Uuid>,
    /// `with_customer`, `returned` or `lost`.
    pub status: Option<String>,
    /// Only stays of at least this number of days.
    pub min_days: Option<i32>,
}

/// Kegs in one band of days.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct KegBand {
    /// First day.
    pub from_day: i32,
    /// Last day; `null` for the last band.
    pub to_day: Option<i32>,
    /// Kegs.
    pub kegs: i64,
}

/// Deposits of a customer in one currency.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct DepositBalance {
    /// ISO currency.
    pub currency: String,
    /// Debits less credits.
    pub amount: f64,
}

/// The kegs and the deposits of a customer.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct KegBalance {
    /// Customer.
    pub customer_id: Uuid,
    /// Name of the customer.
    pub customer_name: String,
    /// Kegs that may be at the customer; `null` for no limit.
    pub keg_limit: Option<i32>,
    /// Kegs at the customer now.
    pub kegs: i64,
    /// Days of the keg that is there longest.
    pub oldest_days: Option<i32>,
    /// The kegs by age. The setting `aging_days` gives the bands.
    pub bands: Vec<KegBand>,
    /// Deposits that are open; `null` for a role that does not see them.
    pub deposits: Option<Vec<DepositBalance>>,
}

/// Filter of the balances.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct BalanceFilter {
    /// Only this customer.
    pub customer_id: Option<Uuid>,
    /// Only customers with a keg that is there for at least this number of days.
    pub min_days: Option<i32>,
}

/// Settings of the kegs.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct KegSettings {
    /// Limits of the aging bands in days, 1 to 6 rising numbers. Default 30, 60 and 90.
    pub aging_days: Vec<i32>,
}

/// Body of a CSV import of kegs.
#[derive(Debug, Deserialize, ToSchema)]
pub struct KegImport {
    /// CSV text with a header row and `,` or `;` between the cells, at most 500 kegs.
    /// `serial_number` and `package_type` (the name) are necessary. Optional: `connection_type`,
    /// `ownership`, `purchased_on`, `status` (`dirty` by default, `clean`, `maintenance`). For a
    /// keg at a customer: `customer_code`, `delivered_on`, `deposit_amount`, `deposit_currency`.
    pub csv: String,
    /// `true` checks the file and saves nothing.
    #[serde(default)]
    pub dry_run: bool,
}

/// Result of an import.
#[derive(Debug, Serialize, ToSchema)]
pub struct KegImportResult {
    /// Kegs in the file.
    pub rows: usize,
    /// Kegs that were saved: all or, for a dry run, none.
    pub created: usize,
}

/// A report that a keg is lost or damaged.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct KegLoss {
    /// Identifier.
    pub id: Uuid,
    /// Keg.
    pub container_id: Uuid,
    /// Serial number.
    pub serial_number: String,
    /// The customer that had the keg; `null` without `sales.view`.
    pub customer_id: Option<Uuid>,
    /// Name of the customer.
    pub customer_name: Option<String>,
    /// `lost` or `damaged`.
    pub kind: String,
    /// What happened.
    pub reason: String,
    /// `pending`, `approved` or `rejected`.
    pub status: String,
    /// When it was reported.
    pub created_at: DateTime<Utc>,
    /// Who reported it.
    pub created_by: Option<Uuid>,
    /// Who decided.
    pub decided_by: Option<Uuid>,
    /// When.
    pub decided_at: Option<DateTime<Utc>>,
    /// Note of the decision.
    pub decision_note: Option<String>,
    /// Version (`ETag`).
    pub version: i64,
}

/// Body of a loss report.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewKegLoss {
    /// Identifier of the keg.
    pub container_id: Option<Uuid>,
    /// The scanned text.
    pub code: Option<String>,
    /// `lost` or `damaged`.
    pub kind: String,
    /// 1 to 500 characters.
    pub reason: String,
}

/// The decision on a loss report.
#[derive(Debug, Deserialize, ToSchema)]
pub struct KegLossDecision {
    /// `approve` or `reject`.
    pub action: String,
    /// Up to 500 characters. Necessary for `reject`.
    pub note: Option<String>,
}

/// Filter of the loss reports.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct LossFilter {
    /// `pending`, `approved` or `rejected`.
    pub status: Option<String>,
    /// Only this keg.
    pub container_id: Option<Uuid>,
}

/// A maintenance of a keg.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct KegMaintenance {
    /// Identifier.
    pub id: Uuid,
    /// Keg.
    pub container_id: Uuid,
    /// `inspection`, `repair`, `part_replacement` or `other`.
    pub kind: String,
    /// What is wrong or what to do.
    pub description: String,
    /// What was done.
    pub result: Option<String>,
    /// Start.
    pub opened_at: DateTime<Utc>,
    /// End; `null` while the keg is in maintenance.
    pub closed_at: Option<DateTime<Utc>>,
    /// Version.
    pub version: i64,
}

/// Body of a new maintenance.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewKegMaintenance {
    /// `inspection`, `repair`, `part_replacement` or `other`.
    pub kind: String,
    /// 1 to 1000 characters.
    pub description: String,
}

/// End of a maintenance.
#[derive(Debug, Deserialize, ToSchema)]
pub struct KegMaintenanceEnd {
    /// What was done, 1 to 1000 characters.
    pub result: String,
}

/// Period of a statement.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct StatementFilter {
    /// First day (UTC). Default: 90 days before the last day.
    pub from: Option<NaiveDate>,
    /// Last day (UTC). Default: today.
    pub to: Option<NaiveDate>,
}

/// One movement of a statement.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct KegMovement {
    /// When.
    pub at: DateTime<Utc>,
    /// `opening`, `delivered`, `returned` or `lost`.
    pub kind: String,
    /// Serial number.
    pub serial_number: String,
    /// Lot code.
    pub lot_code: Option<String>,
    /// Deposit: more than zero is a debit, less than zero a credit.
    pub deposit_amount: Option<f64>,
    /// Currency of the deposit.
    pub deposit_currency: Option<String>,
}

/// A keg at the customer on the last day of a statement.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct StatementKeg {
    /// Serial number.
    pub serial_number: String,
    /// Package type.
    pub package_type_name: String,
    /// Lot code.
    pub lot_code: Option<String>,
    /// Since when.
    pub delivered_at: DateTime<Utc>,
    /// Full days until the end of the period or until now.
    pub days: i32,
}

/// Deposits of a statement in one currency.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct StatementDeposit {
    /// ISO currency.
    pub currency: String,
    /// Before the first day.
    pub opening: f64,
    /// Debits in the period.
    pub debit: f64,
    /// Credits in the period.
    pub credit: f64,
    /// After the last day.
    pub closing: f64,
}

/// The keg statement of a customer: opening + delivered - returned - lost = closing.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct KegStatement {
    /// Customer.
    pub customer_id: Uuid,
    /// Name of the customer.
    pub customer_name: String,
    /// First day.
    pub from: NaiveDate,
    /// Last day.
    pub to: NaiveDate,
    /// Kegs at the customer before the first day.
    pub opening_kegs: i64,
    /// Kegs that came in the period, with those of an opening balance.
    pub delivered: usize,
    /// Kegs that went back.
    pub returned: usize,
    /// Kegs that were lost.
    pub lost: usize,
    /// Kegs at the customer after the last day.
    pub closing_kegs: usize,
    /// The movements of the period.
    pub movements: Vec<KegMovement>,
    /// The kegs at the customer after the last day.
    pub kegs: Vec<StatementKeg>,
    /// Deposits; `null` for a role that does not see them.
    pub deposits: Option<Vec<StatementDeposit>>,
}

// --- permissions -------------------------------------------------------------------------

/// What the caller sees of the kegs at the customers.
pub(crate) struct Scope {
    /// Only the customers of this sales person.
    rep: Option<Uuid>,
    /// Only the customers of the open stops of this driver.
    driver: Option<Uuid>,
    /// Whether the caller sees the deposits.
    pub(crate) money: bool,
    /// Whether the caller sees the customers.
    names: bool,
}

impl Scope {
    fn of(ctx: &RequestContext) -> ApiResult<Self> {
        ctx.require(containers::READ_PERMISSION)?;
        let office = ctx.has_permission(OFFICE_PERMISSION);
        let sells = ctx.has_permission(MANAGE_PERMISSION);
        let driver = ctx.has_permission("delivery.perform")
            && !office
            && !ctx.has_permission(WAREHOUSE_PERMISSION);
        Ok(Self {
            rep: own_only(ctx),
            driver: driver.then_some(ctx.identity.user_id),
            money: office || sells,
            names: ctx.has_permission(VIEW_PERMISSION),
        })
    }

    /// The scope of the pages that are about a customer.
    pub(crate) fn customers(ctx: &RequestContext) -> ApiResult<Self> {
        ctx.require(VIEW_PERMISSION)?;
        Self::of(ctx)
    }

    fn all(&self) -> bool {
        self.rep.is_none() && self.driver.is_none()
    }
}

impl KegPosition {
    fn hide(&mut self, scope: &Scope) {
        if !scope.names {
            self.customer_id = None;
            self.customer_name = None;
        }
        if !scope.money {
            self.deposit_amount = None;
            self.deposit_currency = None;
        }
    }
}

impl KegLoss {
    fn hide(&mut self, scope: &Scope) {
        if !scope.names {
            self.customer_id = None;
            self.customer_name = None;
        }
    }
}

// --- kegs --------------------------------------------------------------------------------

/// The keg of a reference. The keg may not exist when the client gave the identifier.
async fn resolve(
    tx: &mut PgConnection,
    field: &str,
    id: Option<Uuid>,
    code: Option<&str>,
) -> ApiResult<Uuid> {
    match (id, code) {
        (Some(id), None) => Ok(id),
        (None, Some(code)) => {
            let hash = code_hash(code, &format!("{field}/code"))?;
            find_code(tx, &hash)
                .await?
                .and_then(|t| t.container_id)
                .ok_or_else(|| issue(&format!("{field}/code"), "reference_not_found"))
        }
        _ => Err(issue(
            &format!("{field}/container_id"),
            "give_container_id_or_code",
        )),
    }
}

async fn resolve_all(
    tx: &mut PgConnection,
    field: &str,
    refs: &[(Option<Uuid>, Option<&str>)],
) -> ApiResult<Vec<Uuid>> {
    let mut ids = Vec::with_capacity(refs.len());
    for (i, (id, code)) in refs.iter().enumerate() {
        let field = format!("{field}/{i}");
        let id = resolve(tx, &field, *id, *code).await?;
        if ids.contains(&id) {
            return Err(issue(&field, "duplicate"));
        }
        ids.push(id);
    }
    Ok(ids)
}

fn refs(kegs: &[KegRef]) -> Vec<(Option<Uuid>, Option<&str>)> {
    kegs.iter()
        .map(|k| (k.container_id, k.code.as_deref()))
        .collect()
}

fn return_refs(kegs: &[KegReturn]) -> Vec<(Option<Uuid>, Option<&str>)> {
    kegs.iter()
        .map(|k| (k.container_id, k.code.as_deref()))
        .collect()
}

/// Locks the kegs in the order of their ids. An unknown keg is missing in the result.
async fn lock_kegs(
    tx: &mut PgConnection,
    ids: impl IntoIterator<Item = Uuid>,
) -> ApiResult<BTreeMap<Uuid, Container>> {
    let mut kegs = BTreeMap::new();
    for id in ids.into_iter().collect::<BTreeSet<_>>() {
        match fetch_container(tx, id, true).await {
            Ok(keg) => {
                kegs.insert(id, keg);
            }
            Err(e) if e.code() == ErrorCode::NotFound => {}
            Err(e) => return Err(e),
        }
    }
    Ok(kegs)
}

async fn change(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    keg: &Container,
    status: ContainerStatus,
) -> ApiResult<Container> {
    set_status(tx, ctx, workspace(ctx)?, keg, status, None, None).await
}

fn after_return(condition: &str) -> ContainerStatus {
    if condition == "damaged" {
        ContainerStatus::Maintenance
    } else {
        ContainerStatus::Dirty
    }
}

// --- positions ---------------------------------------------------------------------------

struct Stay {
    customer: Uuid,
    keg: Uuid,
    lot: Option<Uuid>,
    delivery: Option<Uuid>,
    at: DateTime<Utc>,
    deposit: Option<(f64, String)>,
}

/// Opens the stay of a keg at a customer and writes its deposit as a debit.
async fn open_position(tx: &mut PgConnection, ctx: &RequestContext, stay: &Stay) -> ApiResult<()> {
    let id = Uuid::now_v7();
    let deposit = stay.deposit.as_ref().filter(|(amount, _)| *amount > 0.0);
    sqlx::query(
        "INSERT INTO customer_container_positions (id, workspace_id, customer_id, container_id, \
             lot_id, delivery_id, delivered_at, deposit_amount, deposit_currency, created_by, \
             updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::float8, $9, $10, $10)",
    )
    .bind(id)
    .bind(workspace(ctx)?)
    .bind(stay.customer)
    .bind(stay.keg)
    .bind(stay.lot)
    .bind(stay.delivery)
    .bind(stay.at)
    .bind(deposit.map(|(amount, _)| *amount))
    .bind(deposit.map(|(_, currency)| currency))
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/kegs", "keg_with_customer"),
        _ => constraint_error(e),
    })?;
    book(tx, ctx, id).await
}

/// Writes the deposit of a position: a debit while it is open, a credit when the keg came back.
async fn book(tx: &mut PgConnection, ctx: &RequestContext, position: Uuid) -> ApiResult<()> {
    sqlx::query(
        "INSERT INTO customer_deposit_ledger (id, workspace_id, customer_id, position_id, \
             direction, source, amount, currency, occurred_at, created_by) \
         SELECT $1, workspace_id, customer_id, id, \
             CASE status WHEN 'returned' THEN 'credit' ELSE 'debit' END, \
             CASE WHEN status = 'returned' THEN 'return' WHEN delivery_id IS NULL THEN 'opening' \
                 ELSE 'delivery' END, \
             deposit_amount, deposit_currency, coalesce(closed_at, delivered_at), $3 \
         FROM customer_container_positions WHERE id = $2 AND deposit_amount IS NOT NULL",
    )
    .bind(Uuid::now_v7())
    .bind(position)
    .bind(ctx.identity.user_id)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

/// The stay of a locked keg that is open, or that ended with a loss: position and customer.
async fn position_of(
    tx: &mut PgConnection,
    keg: Uuid,
    status: &str,
) -> ApiResult<Option<(Uuid, Uuid)>> {
    Ok(sqlx::query_as(
        "SELECT id, customer_id FROM customer_container_positions \
         WHERE container_id = $1 AND status = $2 ORDER BY delivered_at DESC, id DESC LIMIT 1",
    )
    .bind(keg)
    .bind(status)
    .fetch_optional(tx)
    .await?)
}

async fn close_position(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    position: Uuid,
    condition: &str,
    (at, delivery): (DateTime<Utc>, Option<Uuid>),
) -> ApiResult<()> {
    sqlx::query(
        "UPDATE customer_container_positions SET status = 'returned', \
             closed_at = greatest($2, delivered_at), return_condition = $3, \
             return_delivery_id = $4, updated_by = $5 WHERE id = $1",
    )
    .bind(position)
    .bind(at)
    .bind(condition)
    .bind(delivery)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    book(tx, ctx, position).await
}

// --- shipment steps ----------------------------------------------------------------------

/// The kegs of the load lines, for the answer of a trip.
pub(crate) async fn loaded(
    tx: &mut PgConnection,
    stops: &[Uuid],
) -> ApiResult<Vec<(Uuid, ShipmentKeg)>> {
    #[derive(FromRow)]
    struct Row {
        load_line_id: Uuid,
        #[sqlx(flatten)]
        keg: ShipmentKeg,
    }
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT x.load_line_id, x.id, x.container_id, k.serial_number, x.status \
         FROM shipment_kegs x JOIN container k ON k.id = x.container_id \
         JOIN shipment_load_lines l ON l.id = x.load_line_id \
         WHERE l.stop_id = ANY($1) AND x.status <> 'removed' ORDER BY k.serial_number, x.id",
    )
    .bind(stops)
    .fetch_all(tx)
    .await?;
    Ok(rows.into_iter().map(|r| (r.load_line_id, r.keg)).collect())
}

/// The empty kegs that were taken back at the stops.
pub(crate) async fn collected(
    tx: &mut PgConnection,
    stops: &[Uuid],
) -> ApiResult<Vec<(Uuid, StopReturn)>> {
    #[derive(FromRow)]
    struct Row {
        stop_id: Uuid,
        #[sqlx(flatten)]
        keg: StopReturn,
    }
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT d.stop_id, p.container_id, k.serial_number, p.return_condition AS condition \
         FROM customer_container_positions p JOIN deliveries d ON d.id = p.return_delivery_id \
         JOIN container k ON k.id = p.container_id \
         WHERE d.stop_id = ANY($1) ORDER BY k.serial_number, p.id",
    )
    .bind(stops)
    .fetch_all(tx)
    .await?;
    Ok(rows.into_iter().map(|r| (r.stop_id, r.keg)).collect())
}

/// Puts a filled keg on the load line of its lot. `false`: the keg is there already. The trip is
/// locked and loading.
pub(crate) async fn scan(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    stop: &ShipmentStop,
    body: &KegRef,
) -> ApiResult<bool> {
    let id = resolve(tx, "", body.container_id, body.code.as_deref()).await?;
    if stop
        .loads
        .iter()
        .any(|l| l.kegs.iter().any(|k| k.container_id == id))
    {
        return Ok(false);
    }
    let keg = lock_kegs(tx, [id])
        .await?
        .remove(&id)
        .ok_or_else(|| issue("/container_id", "reference_not_found"))?;
    if keg.status != "filled" {
        return Err(conflict("/container_id", "keg_not_full"));
    }
    let reported: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM container_loss_records \
             WHERE container_id = $1 AND status = 'pending')",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    if reported {
        return Err(conflict("/container_id", "report_pending"));
    }
    let lot: Option<(Uuid, Option<Uuid>)> = sqlx::query_as(
        "SELECT id, finished_product_id FROM finished_goods_lots \
         WHERE packaging_run_line_id = $1 AND deleted_at IS NULL",
    )
    .bind(keg.last_fill_line_id)
    .fetch_optional(&mut *tx)
    .await?;
    let (lot, product) = lot.ok_or_else(|| conflict("/container_id", "keg_without_lot"))?;
    let lines: Vec<&ShipmentLoad> = stop.loads.iter().filter(|l| l.lot_id == lot).collect();
    if lines.is_empty() {
        let ordered = stop
            .loads
            .iter()
            .map(|l| l.product_id)
            .chain(stop.lines.iter().map(|l| l.product_id))
            .any(|p| Some(p) == product);
        let code = if ordered {
            "lot_not_loaded"
        } else {
            "wrong_product"
        };
        return Err(conflict("/container_id", code));
    }
    let line = lines
        .iter()
        .find(|l| l.kegs.len() < usize::try_from(l.quantity).unwrap_or(0))
        .ok_or_else(|| conflict("/container_id", "more_than_loaded"))?;
    sqlx::query(
        "INSERT INTO shipment_kegs (id, workspace_id, load_line_id, container_id, created_by, \
             updated_by) VALUES ($1, $2, $3, $4, $5, $5)",
    )
    .bind(Uuid::now_v7())
    .bind(workspace(ctx)?)
    .bind(line.id)
    .bind(id)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    change(tx, ctx, &keg, ContainerStatus::Allocated).await?;
    Ok(true)
}

/// Gives the scans the status `to` and the kegs the status `status`.
async fn settle(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    kegs: &[&ShipmentKeg],
    to: Option<&str>,
    status: ContainerStatus,
) -> ApiResult<()> {
    if let Some(to) = to {
        let ids: Vec<Uuid> = kegs.iter().map(|k| k.id).collect();
        sqlx::query("UPDATE shipment_kegs SET status = $2, updated_by = $3 WHERE id = ANY($1)")
            .bind(ids)
            .bind(to)
            .bind(ctx.identity.user_id)
            .execute(&mut *tx)
            .await
            .map_err(constraint_error)?;
    }
    for keg in lock_kegs(tx, kegs.iter().map(|k| k.container_id))
        .await?
        .values()
    {
        change(tx, ctx, keg, status).await?;
    }
    Ok(())
}

/// Takes kegs out of a load that did not depart. They stay full.
pub(crate) async fn take_out(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    kegs: &[&ShipmentKeg],
) -> ApiResult<()> {
    settle(tx, ctx, kegs, Some("removed"), ContainerStatus::Filled).await
}

/// The kegs leave with the trip. The packages left the lots before: when a lot then has fewer
/// packages than kegs in the warehouse, a keg left without a scan.
pub(crate) async fn depart(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    stops: &[ShipmentStop],
) -> ApiResult<()> {
    let kegs: Vec<&ShipmentKeg> = stops
        .iter()
        .flat_map(|s| s.loads.iter().flat_map(|l| &l.kegs))
        .collect();
    settle(tx, ctx, &kegs, None, ContainerStatus::OnVehicle).await?;
    let lots: Vec<Uuid> = stops
        .iter()
        .flat_map(|s| s.loads.iter().map(|l| l.lot_id))
        .collect();
    let open: Option<Uuid> = sqlx::query_scalar(
        "SELECT g.id FROM finished_goods_lots g WHERE g.id = ANY($1) \
           AND (SELECT count(*) FROM container k WHERE k.last_fill_line_id = g.packaging_run_line_id \
                AND k.status IN ('filled', 'allocated') AND k.deleted_at IS NULL) > g.quantity \
         ORDER BY g.id LIMIT 1",
    )
    .bind(lots)
    .fetch_optional(tx)
    .await?;
    let stop = open.and_then(|lot| {
        stops
            .iter()
            .position(|s| s.loads.iter().any(|l| l.lot_id == lot))
    });
    match stop {
        Some(i) => Err(conflict(&format!("/stops/{i}"), "kegs_not_scanned")),
        None => Ok(()),
    }
}

/// The kegs of a line that go with `wanted` packages of the line. Without a choice of the client:
/// all of them when nothing else stays, none when `wanted` is zero. `rest` are the packages of the
/// line that do not go.
fn choose<'a>(
    field: &str,
    kegs: &[&'a ShipmentKeg],
    (wanted, rest): (i32, i32),
    chosen: &[Uuid],
) -> ApiResult<Vec<&'a ShipmentKeg>> {
    let go: Vec<&ShipmentKeg> = kegs
        .iter()
        .copied()
        .filter(|k| (rest == 0 && wanted > 0) || chosen.contains(&k.container_id))
        .collect();
    let most = |n: i32| usize::try_from(n).unwrap_or(0);
    if go.len() > most(wanted) || kegs.len() - go.len() > most(rest) {
        return Err(conflict(field, "keg_count_mismatch"));
    }
    Ok(go)
}

/// What a delivery says about the kegs.
pub(crate) struct Handover<'a> {
    /// The delivery and its time.
    pub(crate) delivery: (Uuid, DateTime<Utc>),
    /// Customer of the stop.
    pub(crate) customer: Uuid,
    /// The load lines with their delivered packages.
    pub(crate) lines: Vec<(&'a ShipmentLoad, i32)>,
    /// The delivered kegs that the client gave.
    pub(crate) kegs: &'a [KegRef],
    /// The empty kegs that the driver takes back.
    pub(crate) collected: &'a [KegReturn],
}

/// Takes the empty kegs and hands over the full ones. The trip and the order are locked.
pub(crate) async fn deliver(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    h: &Handover<'_>,
) -> ApiResult<()> {
    let chosen = resolve_all(tx, "/kegs", &refs(h.kegs)).await?;
    let back = resolve_all(tx, "/collected", &return_refs(h.collected)).await?;
    let on_board = |id: &Uuid| {
        h.lines
            .iter()
            .any(|(l, _)| l.kegs.iter().any(|k| k.container_id == *id))
    };
    if let Some(i) = chosen.iter().position(|id| !on_board(id)) {
        return Err(issue(&format!("/kegs/{i}"), "reference_not_found"));
    }
    let mut given = Vec::new();
    for (line, quantity) in &h.lines {
        let kegs: Vec<&ShipmentKeg> = line.kegs.iter().collect();
        let counts = (*quantity, line.quantity - quantity);
        for keg in choose("/kegs", &kegs, counts, &chosen)? {
            given.push((*line, keg));
        }
    }
    let full = given.iter().map(|(_, k)| k.container_id);
    let kegs = lock_kegs(tx, full.chain(back.iter().copied())).await?;
    let (delivery, at) = h.delivery;
    for (i, (id, r)) in back.iter().zip(h.collected).enumerate() {
        let field = format!("/collected/{i}");
        one_of(
            &format!("{field}/condition"),
            Some(&r.condition),
            &["good", "damaged"],
        )?;
        let keg = kegs
            .get(id)
            .ok_or_else(|| issue(&field, "reference_not_found"))?;
        match position_of(tx, *id, "with_customer").await? {
            None => return Err(conflict(&field, "keg_not_with_customer")),
            Some((_, customer)) if customer != h.customer => {
                return Err(conflict(&field, "keg_at_other_customer"));
            }
            Some((position, _)) => {
                close_position(tx, ctx, position, &r.condition, (at, Some(delivery))).await?;
            }
        }
        change(tx, ctx, keg, ContainerStatus::Returning).await?;
    }
    for (line, _) in h.lines.iter().filter(|(_, n)| *n > 0) {
        let deposit: Option<(f64, String)> = sqlx::query_as(
            "SELECT l.deposit_amount::float8, o.currency::text FROM sales_order_lines l \
             JOIN sales_orders o ON o.id = l.order_id \
             WHERE l.id = $1 AND l.deposit_amount IS NOT NULL",
        )
        .bind(line.order_line_id)
        .fetch_optional(&mut *tx)
        .await?;
        for (_, scan) in given.iter().filter(|(l, _)| l.id == line.id) {
            let own_keg = kegs
                .get(&scan.container_id)
                .is_some_and(|k| k.ownership == "customer");
            let stay = Stay {
                customer: h.customer,
                keg: scan.container_id,
                lot: Some(line.lot_id),
                delivery: Some(delivery),
                at,
                deposit: deposit.clone().filter(|_| !own_keg),
            };
            open_position(tx, ctx, &stay).await?;
        }
    }
    let given: Vec<&ShipmentKeg> = given.into_iter().map(|(_, k)| k).collect();
    settle(
        tx,
        ctx,
        &given,
        Some("delivered"),
        ContainerStatus::WithCustomer,
    )
    .await
}

/// Whether the stored kegs of a stop are those of the request. A request that names no delivered
/// keg leaves the choice to the server.
pub(crate) async fn same_kegs(
    tx: &mut PgConnection,
    stop: &ShipmentStop,
    kegs: &[KegRef],
    collected: &[KegReturn],
) -> ApiResult<bool> {
    let chosen: BTreeSet<Uuid> = resolve_all(tx, "/kegs", &refs(kegs))
        .await?
        .into_iter()
        .collect();
    let back: BTreeSet<Uuid> = resolve_all(tx, "/collected", &return_refs(collected))
        .await?
        .into_iter()
        .collect();
    let delivered: BTreeSet<Uuid> = stop
        .loads
        .iter()
        .flat_map(|l| &l.kegs)
        .filter(|k| k.status == "delivered")
        .map(|k| k.container_id)
        .collect();
    let stored: BTreeSet<Uuid> = stop.collected.iter().map(|k| k.container_id).collect();
    Ok((chosen.is_empty() || chosen.is_subset(&delivered)) && back == stored)
}

/// Counts the kegs at the end of a trip: a full keg goes to the warehouse, a missing one gets a
/// loss report, and an empty one goes to the wash or to maintenance. `lines` are the lines with
/// their returned packages.
pub(crate) async fn close_trip(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    trip: &Shipment,
    lines: &[(&ShipmentLoad, i32)],
    missing: &[KegRef],
    reason: Option<&str>,
) -> ApiResult<()> {
    let chosen = resolve_all(tx, "/missing_kegs", &refs(missing)).await?;
    let on_board = |l: &ShipmentLoad, id: &Uuid| {
        l.kegs
            .iter()
            .any(|k| k.status == "loaded" && k.container_id == *id)
    };
    if let Some(i) = chosen
        .iter()
        .position(|id| !lines.iter().any(|(l, _)| on_board(l, id)))
    {
        return Err(issue(&format!("/missing_kegs/{i}"), "reference_not_found"));
    }
    let (mut gone, mut full) = (Vec::new(), Vec::new());
    for (line, returned) in lines {
        let kegs: Vec<&ShipmentKeg> = line.kegs.iter().filter(|k| k.status == "loaded").collect();
        let missing = line.quantity - line.delivered_quantity - returned;
        let lost = choose("/missing_kegs", &kegs, (missing, *returned), &chosen)?;
        full.extend(
            kegs.iter()
                .filter(|k| !lost.iter().any(|l| l.id == k.id))
                .copied(),
        );
        gone.extend(lost);
    }
    // The last stay of the keg: an older one can be from a trip that was closed late.
    let empty: Vec<(Uuid, String)> = sqlx::query_as(
        "SELECT p.container_id, p.return_condition FROM customer_container_positions p \
         JOIN deliveries d ON d.id = p.return_delivery_id \
         JOIN shipment_stops t ON t.id = d.stop_id JOIN container k ON k.id = p.container_id \
         WHERE t.shipment_id = $1 AND k.status = 'returning' AND NOT EXISTS (SELECT 1 \
             FROM customer_container_positions n WHERE n.container_id = p.container_id \
               AND n.created_at > p.created_at)",
    )
    .bind(trip.id)
    .fetch_all(&mut *tx)
    .await?;
    let all = gone
        .iter()
        .chain(&full)
        .map(|k| k.container_id)
        .chain(empty.iter().map(|(id, _)| *id));
    let kegs = lock_kegs(tx, all).await?;
    settle(tx, ctx, &full, Some("returned"), ContainerStatus::Filled).await?;
    for scan in &gone {
        sqlx::query("UPDATE shipment_kegs SET status = 'missing', updated_by = $2 WHERE id = $1")
            .bind(scan.id)
            .bind(ctx.identity.user_id)
            .execute(&mut *tx)
            .await
            .map_err(constraint_error)?;
        if let Some(keg) = kegs.get(&scan.container_id) {
            report(tx, ctx, keg, None, ("lost", reason.unwrap_or("-"))).await?;
        }
    }
    for (id, condition) in &empty {
        if let Some(keg) = kegs.get(id).filter(|k| k.status == "returning") {
            change(tx, ctx, keg, after_return(condition)).await?;
        }
    }
    Ok(())
}

// --- losses ------------------------------------------------------------------------------

const LOSS_SELECT: &str = "SELECT l.id, l.container_id, k.serial_number, l.customer_id, \
     coalesce(c.trade_name, c.legal_name) AS customer_name, l.kind, l.reason, l.status, \
     l.created_at, l.created_by, l.decided_by, l.decided_at, l.decision_note, l.version \
     FROM container_loss_records l JOIN container k ON k.id = l.container_id \
     LEFT JOIN customers c ON c.id = l.customer_id";

async fn loss(tx: &mut PgConnection, id: Uuid) -> ApiResult<KegLoss> {
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{LOSS_SELECT} WHERE l.id = $1"
    )))
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

/// Saves a report. The keg is locked and `position` is its open stay with the customer.
async fn report(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    keg: &Container,
    position: Option<(Uuid, Uuid)>,
    (kind, reason): (&str, &str),
) -> ApiResult<KegLoss> {
    let (id, ws) = (Uuid::now_v7(), workspace(ctx)?);
    sqlx::query(
        "INSERT INTO container_loss_records (id, workspace_id, container_id, position_id, \
             customer_id, kind, keg_status, reason, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)",
    )
    .bind(id)
    .bind(ws)
    .bind(keg.id)
    .bind(position.map(|(p, _)| p))
    .bind(position.map(|(_, c)| c))
    .bind(kind)
    .bind(&keg.status)
    .bind(reason)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/container_id", "report_pending"),
        _ => constraint_error(e),
    })?;
    let row = loss(tx, id).await?;
    audit_masked(tx, ctx, (ws, id), ("keg_loss", PERSONAL), None, &row).await?;
    Ok(row)
}

/// Whether another member can decide on a report.
async fn other_manager(tx: &mut PgConnection, user: Uuid) -> ApiResult<bool> {
    Ok(sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM workspace_members m \
             JOIN role_assignments a ON a.workspace_id = m.workspace_id AND a.member_id = m.id \
             JOIN roles r ON r.id = a.role_id JOIN role_permissions p ON p.role_id = r.id \
             WHERE m.user_id <> $1 AND m.status = 'active' AND m.deleted_at IS NULL \
               AND a.deleted_at IS NULL AND a.scope_kind IS NULL AND r.deleted_at IS NULL \
               AND p.permission = $2)",
    )
    .bind(user)
    .bind(MANAGER_PERMISSION)
    .fetch_one(tx)
    .await?)
}

/// Books an approved report on the locked keg.
async fn write_off(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    keg: &Container,
    kind: &str,
    position: Option<Uuid>,
) -> ApiResult<()> {
    if kind == "damaged" {
        // A keg at a customer goes to maintenance when it comes back damaged.
        if position.is_none() && keg.status != "maintenance" {
            change(tx, ctx, keg, ContainerStatus::Maintenance).await?;
        }
        return Ok(());
    }
    if let Some(position) = position {
        sqlx::query(
            "UPDATE customer_container_positions SET status = 'lost', \
                 closed_at = greatest(now(), delivered_at), updated_by = $2 WHERE id = $1",
        )
        .bind(position)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    change(tx, ctx, keg, ContainerStatus::Lost).await?;
    Ok(())
}

// --- examples ----------------------------------------------------------------------------

fn position_example() -> Value {
    json!({
        "id": "0192f1c07a3b70008000000000000020",
        "container_id": "0192f1c07a3b7000800000000000001a", "serial_number": "KEG-0001",
        "package_type_name": "Keg 30 L", "volume_l": 30.0, "ownership": "own",
        "customer_id": "0192f1c07a3b7000800000000000000c", "customer_name": "The Example",
        "lot_id": "0192f1c07a3b70008000000000000014", "lot_code": "IPA-2701",
        "product_name": "House IPA 30 l keg", "delivered_at": "2027-01-12T10:15:00Z",
        "days": 34, "status": "with_customer", "closed_at": null, "return_condition": null,
        "deposit_amount": 30.0, "deposit_currency": "GBP"
    })
}

fn balance_example() -> Value {
    json!({
        "customer_id": "0192f1c07a3b7000800000000000000c", "customer_name": "The Example",
        "keg_limit": 20, "kegs": 9, "oldest_days": 71,
        "bands": [{"from_day": 0, "to_day": 30, "kegs": 6}, {"from_day": 31, "to_day": 60, "kegs": 2},
                  {"from_day": 61, "to_day": 90, "kegs": 1}, {"from_day": 91, "to_day": null, "kegs": 0}],
        "deposits": [{"currency": "GBP", "amount": 270.0}]
    })
}

fn loss_example() -> Value {
    json!({
        "id": "0192f1c07a3b70008000000000000021",
        "container_id": "0192f1c07a3b7000800000000000001a", "serial_number": "KEG-0001",
        "customer_id": "0192f1c07a3b7000800000000000000c", "customer_name": "The Example",
        "kind": "lost", "reason": "The bar closed", "status": "pending",
        "created_at": "2027-03-01T10:00:00Z",
        "created_by": "0192f1c07a3b7000800000000000000e", "decided_by": null,
        "decided_at": null, "decision_note": null, "version": 1
    })
}

fn maintenance_example() -> Value {
    json!({
        "id": "0192f1c07a3b70008000000000000022",
        "container_id": "0192f1c07a3b7000800000000000001a", "kind": "repair",
        "description": "The valve leaks", "result": null, "opened_at": "2027-03-01T10:00:00Z",
        "closed_at": null, "version": 1
    })
}

// --- endpoints: positions, balances, statement -------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/keg-positions",
    tag = "trade",
    operation_id = "kegposition_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        PositionFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`id` or `-id` (newest first, default)")
    ),
    responses((status = 200, description = "Which keg is or was at which customer, with which lot \
        and for how many days", body = Page<KegPosition>,
        example = json!({"items": [position_example()], "next_cursor": null})))
)]
pub async fn kegposition_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<PositionFilter>,
) -> ApiResult<Json<Page<KegPosition>>> {
    let scope = Scope::of(&ctx)?;
    if filter.customer_id.is_some() {
        ctx.require(VIEW_PERMISSION)?;
    }
    one_of(
        "status",
        filter.status.as_deref(),
        &["with_customer", "returned", "lost"],
    )?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT p.id, p.container_id, k.serial_number, y.name AS package_type_name, y.volume_l, \
             k.ownership, p.customer_id, coalesce(c.trade_name, c.legal_name) AS customer_name, \
             p.lot_id, g.lot_code, f.name AS product_name, p.delivered_at, {DAYS} AS days, \
             p.status, p.closed_at, p.return_condition, \
             p.deposit_amount::float8 AS deposit_amount, \
             p.deposit_currency::text AS deposit_currency \
         FROM customer_container_positions p JOIN customers c ON c.id = p.customer_id \
         JOIN container k ON k.id = p.container_id JOIN package_types y ON y.id = k.package_type_id \
         LEFT JOIN finished_goods_lots g ON g.id = p.lot_id \
         LEFT JOIN finished_products f ON f.id = g.finished_product_id \
         WHERE {SCOPE} AND ($3::uuid IS NULL OR p.customer_id = $3) \
           AND ($4::uuid IS NULL OR p.container_id = $4) AND ($5::text IS NULL OR p.status = $5) \
           AND ($6::int IS NULL OR {DAYS} >= $6) AND ($7::uuid IS NULL OR p.id {cmp} $7) \
         ORDER BY p.id {dir} LIMIT $8"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<KegPosition> = sqlx::query_as(sql)
        .bind(scope.rep)
        .bind(scope.driver)
        .bind(filter.customer_id)
        .bind(filter.container_id)
        .bind(filter.status)
        .bind(filter.min_days)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    for row in &mut rows {
        row.hide(&scope);
    }
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| id_cursor(r.id),
    )))
}

async fn aging(tx: &mut PgConnection) -> ApiResult<(KegSettings, i64)> {
    let row: Option<(Vec<i32>, i64)> =
        sqlx::query_as("SELECT aging_days, version FROM keg_settings WHERE deleted_at IS NULL")
            .fetch_optional(tx)
            .await?;
    let (aging_days, version) = row.unwrap_or_else(|| (DEFAULT_AGING.to_vec(), 0));
    Ok((KegSettings { aging_days }, version))
}

/// The bands of the limits, each with no kegs.
fn bands(limits: &[i32]) -> Vec<KegBand> {
    let starts = std::iter::once(0).chain(limits.iter().map(|d| d + 1));
    let ends = limits.iter().copied().map(Some).chain([None]);
    starts
        .zip(ends)
        .map(|(from_day, to_day)| KegBand {
            from_day,
            to_day,
            kegs: 0,
        })
        .collect()
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/keg-balances",
    tag = "trade",
    operation_id = "kegbalance_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        BalanceFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`id` (default) or `-id` of the customer")
    ),
    responses((status = 200, description = "The customers that have kegs or an open deposit, with \
        the kegs by age", body = Page<KegBalance>,
        example = json!({"items": [balance_example()], "next_cursor": null})))
)]
pub async fn kegbalance_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<BalanceFilter>,
) -> ApiResult<Json<Page<KegBalance>>> {
    let scope = Scope::customers(&ctx)?;
    let paging = paging(&params, &["id"], "id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT c.id, coalesce(c.trade_name, c.legal_name), c.keg_limit FROM customers c \
         WHERE {SCOPE} AND ($3::uuid IS NULL OR c.id = $3) \
           AND (EXISTS (SELECT 1 FROM customer_container_positions p WHERE p.customer_id = c.id \
                   AND p.status = 'with_customer' AND ($4::int IS NULL OR {DAYS} >= $4)) \
             OR ($4::int IS NULL AND $5 AND EXISTS (SELECT 1 FROM customer_deposit_ledger e \
                 WHERE e.customer_id = c.id GROUP BY e.currency \
                 HAVING sum(CASE e.direction WHEN 'debit' THEN e.amount ELSE -e.amount END) <> 0))) \
           AND ($6::uuid IS NULL OR c.id {cmp} $6) ORDER BY c.id {dir} LIMIT $7"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<(Uuid, String, Option<i32>)> = sqlx::query_as(sql)
        .bind(scope.rep)
        .bind(scope.driver)
        .bind(filter.customer_id)
        .bind(filter.min_days)
        .bind(scope.money)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    let limits = aging(&mut tx).await?.0.aging_days;
    let mut page: Vec<KegBalance> = rows
        .into_iter()
        .map(|(customer_id, customer_name, keg_limit)| KegBalance {
            customer_id,
            customer_name,
            keg_limit,
            kegs: 0,
            oldest_days: None,
            bands: bands(&limits),
            deposits: scope.money.then(Vec::new),
        })
        .collect();
    let ids: Vec<Uuid> = page.iter().map(|b| b.customer_id).collect();
    let counts: Vec<(Uuid, i32, i64, i32)> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT customer_id, width_bucket(days - 1, $2::int[]), count(*), max(days) \
         FROM (SELECT p.customer_id, {DAYS} AS days FROM customer_container_positions p \
             WHERE p.customer_id = ANY($1) AND p.status = 'with_customer') d GROUP BY 1, 2"
    )))
    .bind(&ids)
    .bind(&limits)
    .fetch_all(&mut *tx)
    .await?;
    let deposits: Vec<(Uuid, String, f64)> = if scope.money {
        sqlx::query_as(
            "SELECT customer_id, currency::text, sum(CASE direction WHEN 'debit' THEN amount \
                 ELSE -amount END)::float8 FROM customer_deposit_ledger \
             WHERE customer_id = ANY($1) GROUP BY 1, 2 \
             HAVING sum(CASE direction WHEN 'debit' THEN amount ELSE -amount END) <> 0 \
             ORDER BY 2",
        )
        .bind(&ids)
        .fetch_all(&mut *tx)
        .await?
    } else {
        Vec::new()
    };
    for row in &mut page {
        for (_, band, kegs, oldest) in counts.iter().filter(|c| c.0 == row.customer_id) {
            row.kegs += kegs;
            row.oldest_days = row.oldest_days.max(Some(*oldest));
            if let Some(b) = usize::try_from(*band)
                .ok()
                .and_then(|i| row.bands.get_mut(i))
            {
                b.kegs = *kegs;
            }
        }
        if let Some(list) = &mut row.deposits {
            list.extend(deposits.iter().filter(|d| d.0 == row.customer_id).map(
                |(_, currency, amount)| DepositBalance {
                    currency: currency.clone(),
                    amount: *amount,
                },
            ));
        }
    }
    Ok(Json(Page::from_rows(
        page,
        paging.limit,
        &paging.sort,
        |r| id_cursor(r.customer_id),
    )))
}

/// The deposits of a customer by currency, from `start` to `end`.
async fn deposits_of(
    tx: &mut PgConnection,
    customer_id: Uuid,
    (start, end): (DateTime<Utc>, DateTime<Utc>),
) -> ApiResult<Vec<StatementDeposit>> {
    Ok(sqlx::query_as(
        "SELECT currency::text AS currency, \
             coalesce(sum(CASE direction WHEN 'debit' THEN amount ELSE -amount END) \
                 FILTER (WHERE occurred_at < $2), 0)::float8 AS opening, \
             coalesce(sum(amount) FILTER (WHERE occurred_at >= $2 AND direction = 'debit'), \
                 0)::float8 AS debit, \
             coalesce(sum(amount) FILTER (WHERE occurred_at >= $2 AND direction = 'credit'), \
                 0)::float8 AS credit, \
             sum(CASE direction WHEN 'debit' THEN amount ELSE -amount END)::float8 AS closing \
         FROM customer_deposit_ledger WHERE customer_id = $1 AND occurred_at < $3 \
         GROUP BY currency ORDER BY currency",
    )
    .bind(customer_id)
    .bind(start)
    .bind(end)
    .fetch_all(tx)
    .await?)
}

/// Reads the statement of a customer that the caller may see.
pub(crate) async fn statement(
    tx: &mut PgConnection,
    scope: &Scope,
    customer_id: Uuid,
    period: &StatementFilter,
) -> ApiResult<KegStatement> {
    let to = period.to.unwrap_or_else(|| Utc::now().date_naive());
    let from = period
        .from
        .or_else(|| to.checked_sub_days(chrono::Days::new(90)))
        .ok_or_else(|| issue("to", "out_of_range"))?;
    let days = (to - from).num_days();
    if !(0..=366).contains(&days) {
        return Err(issue("from", "out_of_range"));
    }
    let start = from.and_time(NaiveTime::MIN).and_utc();
    let end = to
        .succ_opt()
        .ok_or_else(|| issue("to", "out_of_range"))?
        .and_time(NaiveTime::MIN)
        .and_utc();
    let customer_name: String = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
        "SELECT coalesce(c.trade_name, c.legal_name) FROM customers c \
         WHERE {SCOPE} AND c.id = $3 AND c.deleted_at IS NULL"
    )))
    .bind(scope.rep)
    .bind(scope.driver)
    .bind(customer_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    let opening_kegs: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM customer_container_positions WHERE customer_id = $1 \
           AND delivered_at < $2 AND (closed_at IS NULL OR closed_at >= $2)",
    )
    .bind(customer_id)
    .bind(start)
    .fetch_one(&mut *tx)
    .await?;
    let mut movements: Vec<KegMovement> = sqlx::query_as(
        "SELECT m.at, m.kind, k.serial_number, g.lot_code, m.amount::float8 AS deposit_amount, \
             CASE WHEN m.amount IS NOT NULL THEN m.currency::text END AS deposit_currency \
         FROM (SELECT id, container_id, lot_id, delivered_at AS at, 0 AS part, \
                 CASE WHEN delivery_id IS NULL THEN 'opening' ELSE 'delivered' END AS kind, \
                 deposit_amount AS amount, deposit_currency AS currency \
             FROM customer_container_positions WHERE customer_id = $1 \
             UNION ALL SELECT id, container_id, lot_id, closed_at, 1, status, \
                 CASE status WHEN 'returned' THEN -deposit_amount END, deposit_currency \
             FROM customer_container_positions WHERE customer_id = $1 AND closed_at IS NOT NULL) m \
         JOIN container k ON k.id = m.container_id \
         LEFT JOIN finished_goods_lots g ON g.id = m.lot_id \
         WHERE m.at >= $2 AND m.at < $3 ORDER BY m.at, m.part, k.serial_number, m.id LIMIT $4",
    )
    .bind(customer_id)
    .bind(start)
    .bind(end)
    .bind(MAX_MOVEMENTS + 1)
    .fetch_all(&mut *tx)
    .await?;
    if i64::try_from(movements.len()).unwrap_or(i64::MAX) > MAX_MOVEMENTS {
        return Err(issue("from", "too_many_movements"));
    }
    let kegs: Vec<StatementKeg> = sqlx::query_as(
        "SELECT k.serial_number, y.name AS package_type_name, g.lot_code, p.delivered_at, \
             greatest(floor(extract(epoch FROM least(now(), $2) - p.delivered_at) / 86400), 0)::int \
                 AS days \
         FROM customer_container_positions p JOIN container k ON k.id = p.container_id \
         JOIN package_types y ON y.id = k.package_type_id \
         LEFT JOIN finished_goods_lots g ON g.id = p.lot_id \
         WHERE p.customer_id = $1 AND p.delivered_at < $2 \
           AND (p.closed_at IS NULL OR p.closed_at >= $2) ORDER BY p.delivered_at, k.serial_number",
    )
    .bind(customer_id)
    .bind(end)
    .fetch_all(&mut *tx)
    .await?;
    let deposits = if scope.money {
        Some(deposits_of(tx, customer_id, (start, end)).await?)
    } else {
        for m in &mut movements {
            m.deposit_amount = None;
            m.deposit_currency = None;
        }
        None
    };
    let count = |kind: &str| movements.iter().filter(|m| m.kind == kind).count();
    Ok(KegStatement {
        customer_id,
        customer_name,
        from,
        to,
        opening_kegs,
        delivered: count("delivered") + count("opening"),
        returned: count("returned"),
        lost: count("lost"),
        closing_kegs: kegs.len(),
        movements,
        kegs,
        deposits,
    })
}

// --- endpoints: settings -----------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/keg-settings",
    tag = "trade",
    operation_id = "kegsettings_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "The settings", body = KegSettings,
        example = json!({"aging_days": [30, 60, 90]})))
)]
pub async fn kegsettings_get(
    State(state): State<AppState>,
    ctx: RequestContext,
) -> ApiResult<Response> {
    ctx.require(containers::READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let (row, version) = aging(&mut tx).await?;
    Ok(concurrency::record_response(StatusCode::OK, version, &row))
}

#[utoipa::path(
    put,
    path = "/v1/workspaces/{workspace_id}/trade/keg-settings",
    tag = "trade",
    operation_id = "kegsettings_update",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = KegSettings,
    responses((status = 200, description = "The new settings", body = KegSettings,
        example = json!({"aging_days": [30, 60, 90]})))
)]
pub async fn kegsettings_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    headers: HeaderMap,
    ApiJson(body): ApiJson<KegSettings>,
) -> ApiResult<Response> {
    ctx.require(MANAGER_PERMISSION)?;
    let days = &body.aging_days;
    if !(1..=6).contains(&days.len())
        || days.iter().any(|d| !(1..=3650).contains(d))
        || !days.is_sorted_by(|a, b| a < b)
    {
        return Err(issue("/aging_days", "invalid_value"));
    }
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let (before, version) = aging(&mut tx).await?;
    check_if_match(Concurrency::FieldLww, &headers, version, || json!(before))?;
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO keg_settings (id, workspace_id, aging_days, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $4) ON CONFLICT (workspace_id) DO UPDATE \
             SET aging_days = excluded.aging_days, updated_by = excluded.updated_by RETURNING id",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(days)
    .bind(ctx.identity.user_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let (row, version) = aging(&mut tx).await?;
    audit(&mut tx, &ctx, ws, "keg_settings", id, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(StatusCode::OK, version, &row))
}

// --- endpoints: returns and import -------------------------------------------------------

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/keg-returns",
    tag = "trade",
    operation_id = "kegreturn_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewKegReturns,
    responses((status = 201, description = "The kegs are in the warehouse. A keg at a customer, on \
        the way back or lost is booked in; its deposit gets a credit one time",
        body = [Container], example = json!([])))
)]
pub async fn kegreturn_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewKegReturns>,
) -> ApiResult<Response> {
    ctx.require(containers::MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    crate::ensure_bulk_len("/kegs", body.kegs.len())?;
    for (i, k) in body.kegs.iter().enumerate() {
        one_of(
            &format!("/kegs/{i}/condition"),
            Some(&k.condition),
            &["good", "damaged"],
        )?;
    }
    let mut tx = ctx.begin(&state.db).await?;
    let ids = resolve_all(&mut tx, "/kegs", &return_refs(&body.kegs)).await?;
    let kegs = lock_kegs(&mut tx, ids.iter().copied()).await?;
    let mut rows = Vec::with_capacity(ids.len());
    for (i, (id, r)) in ids.iter().zip(&body.kegs).enumerate() {
        let field = format!("/kegs/{i}");
        let keg = kegs
            .get(id)
            .ok_or_else(|| issue(&field, "reference_not_found"))?;
        let stay = match keg.status.as_str() {
            "with_customer" | "lost" => position_of(&mut tx, *id, &keg.status).await?,
            "returning" => None,
            _ => return Err(conflict(&field, "keg_not_out")),
        };
        if let Some((position, _)) = stay {
            let when = (Utc::now(), None);
            close_position(&mut tx, &ctx, position, &r.condition, when).await?;
        }
        rows.push(change(&mut tx, &ctx, keg, after_return(&r.condition)).await?);
    }
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/keg-positions"),
        1,
        &rows,
    ))
}

/// The cells of one import row by column.
struct ImportRow<'a>(BTreeMap<&'a str, String>);

impl ImportRow<'_> {
    fn text(&self, column: &str) -> Option<&str> {
        self.0.get(column).map(String::as_str)
    }

    fn necessary(&self, column: &str) -> ApiResult<&str> {
        self.text(column)
            .ok_or_else(|| issue(&format!("/{column}"), "required"))
    }

    fn parsed<T: std::str::FromStr>(&self, column: &str) -> ApiResult<Option<T>> {
        self.text(column)
            .map(str::parse)
            .transpose()
            .map_err(|_| issue(&format!("/{column}"), "invalid_value"))
    }
}

const IMPORT_COLUMNS: &[&str] = &[
    "serial_number",
    "package_type",
    "connection_type",
    "ownership",
    "purchased_on",
    "status",
    "customer_code",
    "delivered_on",
    "deposit_amount",
    "deposit_currency",
];

/// The stay of an imported keg at its customer, without the keg.
async fn import_stay(
    tx: &mut PgConnection,
    scope: &Scope,
    row: &ImportRow<'_>,
    card: &ContainerCard,
) -> ApiResult<Option<Stay>> {
    let Some(code) = row.text("customer_code") else {
        for column in ["delivered_on", "deposit_amount", "deposit_currency"] {
            if row.text(column).is_some() {
                return Err(issue("/customer_code", "required"));
            }
        }
        return Ok(None);
    };
    if !scope.names {
        return Err(ApiError::new(ErrorCode::Forbidden));
    }
    let customer: Uuid = sqlx::query_scalar(
        "SELECT id FROM customers WHERE lower(code) = lower($1) AND deleted_at IS NULL",
    )
    .bind(code)
    .fetch_optional(tx)
    .await?
    .ok_or_else(|| issue("/customer_code", "reference_not_found"))?;
    let day: NaiveDate = row
        .parsed("delivered_on")?
        .ok_or_else(|| issue("/delivered_on", "required"))?;
    if day > Utc::now().date_naive() {
        return Err(issue("/delivered_on", "out_of_range"));
    }
    let amount: Option<f64> = row.parsed("deposit_amount")?;
    let deposit = match (amount, row.text("deposit_currency")) {
        (None, None) => None,
        (Some(a), Some(c)) => {
            if !scope.money || card.ownership == "customer" {
                return Err(issue("/deposit_amount", "not_allowed"));
            }
            if !(0.0..1e12).contains(&a) {
                return Err(issue("/deposit_amount", "out_of_range"));
            }
            if c.len() != 3 || !c.bytes().all(|b| b.is_ascii_uppercase()) {
                return Err(issue("/deposit_currency", "invalid_value"));
            }
            Some((a, c.to_owned()))
        }
        (None, _) => return Err(issue("/deposit_amount", "required")),
        (_, None) => return Err(issue("/deposit_currency", "required")),
    };
    Ok(Some(Stay {
        customer,
        keg: Uuid::nil(),
        lot: None,
        delivery: None,
        at: day.and_time(NaiveTime::MIN).and_utc(),
        deposit,
    }))
}

async fn import_keg(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    scope: &Scope,
    row: &ImportRow<'_>,
) -> ApiResult<()> {
    let serial = row.necessary("serial_number")?;
    if serial.chars().count() > 100 {
        return Err(issue("/serial_number", "invalid_length"));
    }
    let types: Vec<Uuid> = sqlx::query_scalar(
        "SELECT id FROM package_types WHERE lower(name) = lower($1) AND deleted_at IS NULL \
           AND NOT single_use ORDER BY workspace_id IS NULL LIMIT 1",
    )
    .bind(row.necessary("package_type")?)
    .fetch_all(&mut *tx)
    .await?;
    let package = types
        .first()
        .ok_or_else(|| issue("/package_type", "reference_not_found"))?;
    let card = ContainerCard {
        connection_type: row.text("connection_type").map(str::to_lowercase),
        ownership: row.text("ownership").unwrap_or("own").to_lowercase(),
        purchased_on: row.parsed("purchased_on")?,
    };
    check_card(&card)?;
    let status = row.text("status");
    one_of("/status", status, &["clean", "dirty", "maintenance"])?;
    let stay = import_stay(tx, scope, row, &card).await?;
    let status = match (&stay, status) {
        (Some(_), Some(_)) => return Err(issue("/status", "not_allowed")),
        (Some(_), None) => "with_customer",
        (None, status) => status.unwrap_or("dirty"),
    };
    let (id, ws) = (Uuid::now_v7(), workspace(ctx)?);
    sqlx::query(
        "INSERT INTO container (id, workspace_id, serial_number, package_type_id, status, \
             connection_type, ownership, purchased_on, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)",
    )
    .bind(id)
    .bind(ws)
    .bind(serial)
    .bind(package)
    .bind(status)
    .bind(&card.connection_type)
    .bind(&card.ownership)
    .bind(card.purchased_on)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/serial_number", "already_exists"),
        _ => constraint_error(e),
    })?;
    if let Some(stay) = stay {
        open_position(tx, ctx, &Stay { keg: id, ..stay }).await?;
    }
    let keg = fetch_container(tx, id, false).await?;
    audit(tx, ctx, ws, "container", id, None, &keg).await
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/kegs/import",
    tag = "trade",
    operation_id = "keg_import",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = KegImport,
    responses((status = 200, description = "All kegs were saved with their opening balances, or \
        checked for a dry run. A problem in one row saves nothing; its field is \
        `/csv/{line}/{column}`. Print the labels after the import", body = KegImportResult,
        example = json!({"rows": 40, "created": 40})))
)]
pub async fn keg_import(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<KegImport>,
) -> ApiResult<Json<KegImportResult>> {
    ctx.require(containers::MANAGE_PERMISSION)?;
    let scope = Scope::of(&ctx)?;
    let mut rows = parse_csv(&body.csv)?.into_iter();
    let (_, header) = rows.next().ok_or_else(|| issue("/csv", "required"))?;
    let columns: Vec<String> = header.iter().map(|c| c.trim().to_lowercase()).collect();
    for (i, column) in columns.iter().enumerate() {
        if !IMPORT_COLUMNS.contains(&column.as_str()) || columns.iter().take(i).any(|c| c == column)
        {
            return Err(ApiError::validation(vec![
                FieldIssue::new("/csv/1", "unknown_column")
                    .with_params(json!({"column": i.saturating_add(1)})),
            ]));
        }
    }
    let count = rows.len();
    if count == 0 {
        return Err(issue("/csv", "required"));
    }
    if count > MAX_IMPORT_ROWS {
        return Err(ApiError::validation(vec![
            FieldIssue::new("/csv", "too_many").with_params(json!({"max": MAX_IMPORT_ROWS})),
        ]));
    }
    let mut tx = ctx.begin(&state.db).await?;
    for (line, cells) in rows {
        let at = format!("/csv/{line}");
        if cells.len() > columns.len() {
            return Err(issue(&at, "too_many_cells"));
        }
        let row = ImportRow(
            columns
                .iter()
                .map(String::as_str)
                .zip(cells.iter().map(|c| c.trim().to_owned()))
                .filter(|(_, c)| !c.is_empty())
                .collect(),
        );
        import_keg(&mut tx, &ctx, &scope, &row)
            .await
            .map_err(|e| e.at(&at))?;
    }
    if body.dry_run {
        tx.rollback().await?;
    } else {
        tx.commit().await?;
    }
    Ok(Json(KegImportResult {
        rows: count,
        created: if body.dry_run { 0 } else { count },
    }))
}

// --- endpoints: losses -------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/keg-losses",
    tag = "trade",
    operation_id = "kegloss_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        LossFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`id` or `-id` (newest first, default)")
    ),
    responses((status = 200, description = "The loss and damage reports", body = Page<KegLoss>,
        example = json!({"items": [loss_example()], "next_cursor": null})))
)]
pub async fn kegloss_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<LossFilter>,
) -> ApiResult<Json<Page<KegLoss>>> {
    let scope = Scope::of(&ctx)?;
    one_of(
        "status",
        filter.status.as_deref(),
        &["pending", "approved", "rejected"],
    )?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{LOSS_SELECT} WHERE ({SCOPE} OR l.created_by = $2) \
           AND ($3::text IS NULL OR l.status = $3) AND ($4::uuid IS NULL OR l.container_id = $4) \
           AND ($5::uuid IS NULL OR l.id {cmp} $5) ORDER BY l.id {dir} LIMIT $6"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<KegLoss> = sqlx::query_as(sql)
        .bind(scope.rep)
        .bind(scope.driver)
        .bind(filter.status)
        .bind(filter.container_id)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    for row in &mut rows {
        row.hide(&scope);
    }
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| id_cursor(r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/keg-losses",
    tag = "trade",
    operation_id = "kegloss_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewKegLoss,
    responses((status = 201, description = "The report. Nothing changes until a manager approves \
        it. The count at the end of a trip reports the kegs of the trip", body = KegLoss,
        example = json!(loss_example())))
)]
pub async fn kegloss_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewKegLoss>,
) -> ApiResult<Response> {
    ctx.require(containers::STATUS_PERMISSION)?;
    let scope = Scope::of(&ctx)?;
    one_of("/kind", Some(&body.kind), &["lost", "damaged"])?;
    let reason = reason_of(Some(&body.reason))?;
    let mut tx = ctx.begin(&state.db).await?;
    let id = resolve(&mut tx, "", body.container_id, body.code.as_deref()).await?;
    let unknown = || issue("/container_id", "reference_not_found");
    let keg = lock_kegs(&mut tx, [id])
        .await?
        .remove(&id)
        .ok_or_else(unknown)?;
    let stay = position_of(&mut tx, id, "with_customer").await?;
    if !scope.all() {
        let visible: bool = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
            "SELECT EXISTS (SELECT 1 FROM customers c WHERE {SCOPE} AND c.id = $3)"
        )))
        .bind(scope.rep)
        .bind(scope.driver)
        .bind(stay.map(|(_, customer)| customer))
        .fetch_one(&mut *tx)
        .await?;
        if !visible {
            return Err(unknown());
        }
    }
    match keg.status.as_str() {
        "allocated" | "on_vehicle" => return Err(conflict("/container_id", "keg_on_shipment")),
        "lost" | "retired" => return Err(conflict("/container_id", "keg_not_in_use")),
        "returning" if body.kind == "damaged" => {
            return Err(conflict("/container_id", "use_keg_return"));
        }
        _ => {}
    }
    let mut row = report(&mut tx, &ctx, &keg, stay, (&body.kind, reason)).await?;
    tx.commit().await?;
    row.hide(&scope);
    Ok(created_response(
        &format!("/v1/workspaces/{}/trade/keg-losses", workspace(&ctx)?),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/keg-losses/{id}/decision",
    tag = "trade",
    operation_id = "kegloss_decide",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Report")
    ),
    request_body = KegLossDecision,
    responses((status = 200, description = "The report with the decision. An approved loss ends \
        the stay at the customer and gives no credit; an approved damage sends a keg in the \
        warehouse to maintenance", body = KegLoss, example = json!(loss_example())))
)]
pub async fn kegloss_decide(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<KegLossDecision>,
) -> ApiResult<Response> {
    ctx.require(MANAGER_PERMISSION)?;
    let scope = Scope::of(&ctx)?;
    one_of("/action", Some(&body.action), &["approve", "reject"])?;
    let mut issues = Vec::new();
    if let Some(note) = &body.note {
        text(&mut issues, "/note", note, 500);
    }
    done(issues)?;
    let approve = body.action == "approve";
    if !approve && body.note.is_none() {
        return Err(issue("/note", "required"));
    }
    let (ws, user) = (workspace(&ctx)?, ctx.identity.user_id);
    let mut tx = ctx.begin(&state.db).await?;
    // The keg first, as in the other steps.
    let container = loss(&mut tx, id).await?.container_id;
    let keg = fetch_container(&mut tx, container, true).await?;
    let (keg_status, position): (String, Option<Uuid>) = sqlx::query_as(
        "SELECT keg_status, position_id FROM container_loss_records WHERE id = $1 FOR UPDATE",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    let before = loss(&mut tx, id).await?;
    if before.status != "pending" {
        return Err(conflict("/status", "already_decided"));
    }
    if approve {
        if before.created_by == Some(user) && other_manager(&mut tx, user).await? {
            return Err(conflict("/action", "own_report"));
        }
        let stay = position_of(&mut tx, keg.id, "with_customer").await?;
        if keg.status != keg_status || stay.map(|(p, _)| p) != position {
            return Err(conflict("/action", "keg_moved"));
        }
        write_off(&mut tx, &ctx, &keg, &before.kind, position).await?;
    } else if keg_status == "on_vehicle" && keg.status == "on_vehicle" {
        // The count of a closed trip missed the keg, but it is in the warehouse.
        change(&mut tx, &ctx, &keg, ContainerStatus::Filled).await?;
    }
    sqlx::query(
        "UPDATE container_loss_records SET status = $2, decided_by = $3, decided_at = now(), \
             decision_note = $4, updated_by = $3 WHERE id = $1",
    )
    .bind(id)
    .bind(if approve { "approved" } else { "rejected" })
    .bind(user)
    .bind(body.note.as_deref().map(str::trim))
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let mut row = loss(&mut tx, id).await?;
    let kind = ("keg_loss", PERSONAL);
    audit_masked(&mut tx, &ctx, (ws, id), kind, Some(&before), &row).await?;
    tx.commit().await?;
    row.hide(&scope);
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

// --- endpoints: maintenance --------------------------------------------------------------

const MAINTENANCE: &str = "SELECT id, container_id, kind, description, result, opened_at, \
     closed_at, version FROM container_maintenance_records";

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/containers/{id}/maintenance",
    tag = "containers",
    operation_id = "kegmaintenance_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Container")
    ),
    responses((status = 200, description = "The last 200 maintenances, newest first",
        body = [KegMaintenance], example = json!([maintenance_example()])))
)]
pub async fn kegmaintenance_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Vec<KegMaintenance>>> {
    ctx.require(containers::READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    fetch_container(&mut tx, id, false).await?;
    let rows = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{MAINTENANCE} WHERE container_id = $1 ORDER BY opened_at DESC, id DESC LIMIT 200"
    )))
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(rows))
}

async fn maintenance(tx: &mut PgConnection, id: Uuid) -> ApiResult<KegMaintenance> {
    Ok(
        sqlx::query_as(sqlx::AssertSqlSafe(format!("{MAINTENANCE} WHERE id = $1")))
            .bind(id)
            .fetch_one(tx)
            .await?,
    )
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/containers/{id}/maintenance",
    tag = "containers",
    operation_id = "kegmaintenance_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Container")
    ),
    request_body = NewKegMaintenance,
    responses((status = 201, description = "The maintenance. The empty container is in \
        maintenance and takes no fill", body = KegMaintenance,
        example = json!(maintenance_example())))
)]
pub async fn kegmaintenance_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewKegMaintenance>,
) -> ApiResult<Response> {
    ctx.require(containers::MANAGE_PERMISSION)?;
    one_of("/kind", Some(&body.kind), KINDS)?;
    let mut issues = Vec::new();
    text(&mut issues, "/description", &body.description, 1000);
    done(issues)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let keg = fetch_container(&mut tx, id, true).await?;
    match keg.status.as_str() {
        "maintenance" => {}
        "clean" | "dirty" => {
            change(&mut tx, &ctx, &keg, ContainerStatus::Maintenance).await?;
        }
        _ => return Err(conflict("/status", "not_allowed_in_status")),
    }
    let record = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO container_maintenance_records (id, workspace_id, container_id, kind, \
             description, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $6)",
    )
    .bind(record)
    .bind(ws)
    .bind(id)
    .bind(&body.kind)
    .bind(body.description.trim())
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/status", "maintenance_open"),
        _ => constraint_error(e),
    })?;
    let row = maintenance(&mut tx, record).await?;
    audit(&mut tx, &ctx, ws, "keg_maintenance", record, None, &row).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/containers/{id}/maintenance"),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/containers/{id}/maintenance/close",
    tag = "containers",
    operation_id = "kegmaintenance_close",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Container")
    ),
    request_body = KegMaintenanceEnd,
    responses((status = 200, description = "The closed maintenance. The container is dirty and \
        needs a wash", body = KegMaintenance, example = json!(maintenance_example())))
)]
pub async fn kegmaintenance_close(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<KegMaintenanceEnd>,
) -> ApiResult<Response> {
    ctx.require(containers::MANAGE_PERMISSION)?;
    let mut issues = Vec::new();
    text(&mut issues, "/result", &body.result, 1000);
    done(issues)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let keg = fetch_container(&mut tx, id, true).await?;
    let before: KegMaintenance = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{MAINTENANCE} WHERE container_id = $1 AND closed_at IS NULL"
    )))
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| conflict("/status", "no_open_maintenance"))?;
    sqlx::query(
        "UPDATE container_maintenance_records SET closed_at = now(), result = $2, updated_by = $3 \
         WHERE id = $1",
    )
    .bind(before.id)
    .bind(body.result.trim())
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    change(&mut tx, &ctx, &keg, ContainerStatus::Dirty).await?;
    let row = maintenance(&mut tx, before.id).await?;
    let kind = "keg_maintenance";
    audit(&mut tx, &ctx, ws, kind, row.id, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/trade/keg-returns"), post(kegreturn_create))
            .route(&format!("{WS}/trade/kegs/import"), post(keg_import))
            .route(&format!("{WS}/trade/keg-losses"), post(kegloss_create))
            .route(
                &format!("{WS}/containers/{{id}}/maintenance"),
                post(kegmaintenance_create),
            ),
    );
    let others = Router::new()
        .route(&format!("{WS}/trade/keg-positions"), get(kegposition_list))
        .route(&format!("{WS}/trade/keg-balances"), get(kegbalance_list))
        .route(
            &format!("{WS}/trade/keg-settings"),
            get(kegsettings_get).put(kegsettings_update),
        )
        .route(&format!("{WS}/trade/keg-losses"), get(kegloss_list))
        .route(
            &format!("{WS}/trade/keg-losses/{{id}}/decision"),
            post(kegloss_decide),
        )
        .route(
            &format!("{WS}/containers/{{id}}/maintenance"),
            get(kegmaintenance_list),
        )
        .route(
            &format!("{WS}/containers/{{id}}/maintenance/close"),
            post(kegmaintenance_close),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::containers::{MANAGE_PERMISSION, READ_PERMISSION, STATUS_PERMISSION};
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ, UPDATE};

    const VIEW: Option<&str> = Some(READ_PERMISSION);
    const MANAGE: Option<&str> = Some(MANAGE_PERMISSION);
    const MANAGER: Option<&str> = Some(super::MANAGER_PERMISSION);
    const LWW: Option<Concurrency> = Some(Concurrency::FieldLww);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("kegposition_list", VIEW, None, READ),
        file_op("kegbalance_list", VIEW, None, READ),
        file_op("kegsettings_get", VIEW, None, READ),
        file_op("kegsettings_update", MANAGER, LWW, UPDATE),
        file_op("kegreturn_create", MANAGE, None, CREATE),
        file_op("keg_import", MANAGE, None, CREATE),
        file_op("kegloss_list", VIEW, None, READ),
        file_op("kegloss_create", Some(STATUS_PERMISSION), None, CREATE),
        file_op("kegloss_decide", MANAGER, None, UPDATE),
        file_op("kegmaintenance_list", VIEW, None, READ),
        file_op("kegmaintenance_create", MANAGE, None, CREATE),
        file_op("kegmaintenance_close", MANAGE, None, UPDATE),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        kegposition_list,
        kegbalance_list,
        kegsettings_get,
        kegsettings_update,
        kegreturn_create,
        keg_import,
        kegloss_list,
        kegloss_create,
        kegloss_decide,
        kegmaintenance_list,
        kegmaintenance_create,
        kegmaintenance_close
    ),
    components(schemas(
        KegPosition,
        KegBalance,
        KegBand,
        DepositBalance,
        KegSettings,
        NewKegReturns,
        KegImport,
        KegImportResult,
        KegLoss,
        NewKegLoss,
        KegLossDecision,
        KegMaintenance,
        NewKegMaintenance,
        KegMaintenanceEnd
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "keg_tracking",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
