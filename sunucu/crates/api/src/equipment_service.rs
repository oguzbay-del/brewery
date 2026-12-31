//! Customer equipment and tap service (scope 2.17, issue #2278, migration `0308`).
//!
//! An equipment card (cooler, tower, tap, CO2 cylinder, regulator) is assigned to a customer with
//! a signed handover row and comes back with a second one. Line cleaning plans have an interval;
//! a plan is overdue when its due time passed or when it has no cleaning yet. A service ticket
//! moves `open` > `assigned` > `visited` > `resolved` > `closed`, one step at a time. Visits keep
//! the work done, the parts and the customer signature.
//!
//! Signature and photo are file identifiers that the client sends. There is no table to check
//! them against (see the note on `customer_equipment_handovers` in the migration).
//!
//! Permissions: `service.view` reads, `service.manage` writes. Cost fields need `cost.view`.
//! The product module is Production.

#![allow(clippy::too_many_lines)]

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, patch, post},
};
use chrono::{DateTime, Duration, NaiveDate, Utc};
use db::{AuditEvent, NewAuditEntry};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{self, Concurrency},
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue, MergePatch},
    library::{created_response, id_cursor, issue, merge, not_found, paging, sqlstate, workspace},
    pagination::{ListParams, Page},
    recipe_org::conflict,
};

/// Permission that reads equipment, plans, tickets and visits.
pub const VIEW_PERMISSION: &str = "service.view";
/// Permission that writes them.
pub const MANAGE_PERMISSION: &str = "service.manage";

const KINDS: &[&str] = &[
    "refrigerator",
    "tower",
    "faucet",
    "co2_cylinder",
    "regulator",
    "other",
];
const STATUSES: &[&str] = &[
    "in_stock",
    "assigned",
    "maintenance",
    "returned",
    "retired",
    "lost",
];
const LINE_KINDS: &[&str] = &["beer_line", "water_line", "gas_line", "other"];
const PRIORITIES: &[&str] = &["low", "normal", "high", "urgent"];
const TICKET_STATUSES: &[&str] = &["open", "assigned", "visited", "resolved", "closed"];
const VISIT_KINDS: &[&str] = &["service", "cleaning", "inspection", "installation", "other"];
const OUTCOMES: &[&str] = &["resolved", "pending", "not_resolved", "other"];
const PARTS_MAX: usize = 100;

// --- representations ----------------------------------------------------------------------

/// An equipment card.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Equipment {
    /// Identifier.
    pub id: Uuid,
    /// `refrigerator`, `tower`, `faucet`, `co2_cylinder`, `regulator`, `other`.
    pub kind: String,
    /// Card code; unique in the workspace.
    pub code: String,
    /// Name.
    pub name: String,
    /// Manufacturer.
    pub manufacturer: Option<String>,
    /// Model.
    pub model: Option<String>,
    /// Serial number.
    pub serial_number: Option<String>,
    /// Text of the QR label.
    pub qr_code: String,
    /// `in_stock`, `assigned`, `maintenance`, `returned`, `retired`, `lost`.
    pub status: String,
    /// Purchase cost as a decimal string (needs `cost.view`).
    pub purchase_cost: Option<String>,
    /// Currency of the cost.
    pub cost_currency: Option<String>,
    /// Purchase date.
    pub purchased_on: Option<NaiveDate>,
    /// Warranty end.
    pub warranty_until: Option<NaiveDate>,
    /// Active card.
    pub active: bool,
    /// Notes.
    pub notes: Option<String>,
    /// Customer of the open assignment.
    pub customer_id: Option<Uuid>,
    /// Created at.
    pub created_at: DateTime<Utc>,
    /// Updated at.
    pub updated_at: DateTime<Utc>,
    /// Record version (`ETag`).
    pub version: i64,
}

const EQUIPMENT_SQL: &str = "SELECT e.id, e.kind, e.code, e.name, e.manufacturer, e.model, \
    e.serial_number, e.qr_code, e.status, e.purchase_cost::text AS purchase_cost, \
    e.cost_currency::text AS cost_currency, e.purchased_on, e.warranty_until, e.active, e.notes, \
    a.customer_id, e.created_at, e.updated_at, e.version \
    FROM customer_equipment e LEFT JOIN customer_equipment_assignments a \
      ON a.workspace_id = e.workspace_id AND a.equipment_id = e.id \
     AND a.returned_at IS NULL AND a.deleted_at IS NULL \
    WHERE e.deleted_at IS NULL";

/// A signed handover row (assignment or return).
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Handover {
    /// Identifier.
    pub id: Uuid,
    /// The assignment.
    pub assignment_id: Uuid,
    /// `assign` or `return`.
    pub kind: String,
    /// Record number.
    pub record_no: Option<String>,
    /// When.
    pub handed_over_at: DateTime<Utc>,
    /// The person who signed.
    pub signer_name: String,
    /// File of the signature.
    pub signature_file_id: Option<Uuid>,
    /// File of the photo.
    pub photo_file_id: Option<Uuid>,
    /// Notes.
    pub notes: Option<String>,
}

/// One assignment of a card to a customer.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Assignment {
    /// Identifier.
    pub id: Uuid,
    /// The card.
    pub equipment_id: Uuid,
    /// The customer.
    pub customer_id: Uuid,
    /// Delivery point.
    pub delivery_point_id: Option<Uuid>,
    /// Assignment number.
    pub assignment_no: Option<String>,
    /// Start.
    pub assigned_at: DateTime<Utc>,
    /// End; `null` while the customer holds the equipment.
    pub returned_at: Option<DateTime<Utc>>,
    /// Condition at hand-out.
    pub condition_on_out: Option<String>,
    /// Condition at return.
    pub condition_on_in: Option<String>,
    /// Notes.
    pub notes: Option<String>,
}

const ASSIGNMENT_SQL: &str = "SELECT id, equipment_id, customer_id, delivery_point_id, \
    assignment_no, assigned_at, returned_at, condition_on_out, condition_on_in, notes \
    FROM customer_equipment_assignments WHERE deleted_at IS NULL";

const HANDOVER_SQL: &str = "SELECT id, assignment_id, kind, record_no, handed_over_at, \
    signer_name, signature_file_id, photo_file_id, notes FROM customer_equipment_handovers";

/// A card with its assignment history.
#[derive(Debug, Serialize, ToSchema)]
pub struct EquipmentDetail {
    /// The card.
    pub equipment: Equipment,
    /// Assignments, newest first (at most 100).
    pub assignments: Vec<Assignment>,
    /// Signed handover rows of those assignments.
    pub handovers: Vec<Handover>,
}

/// The result of an assignment or a return.
#[derive(Debug, Serialize, ToSchema)]
pub struct HandoverResult {
    /// The card after the change.
    pub equipment: Equipment,
    /// The assignment.
    pub assignment: Assignment,
    /// The signed row.
    pub handover: Handover,
}

/// A line cleaning plan.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct CleaningPlan {
    /// Identifier.
    pub id: Uuid,
    /// The customer.
    pub customer_id: Uuid,
    /// Delivery point.
    pub delivery_point_id: Option<Uuid>,
    /// Equipment on the line.
    pub equipment_id: Option<Uuid>,
    /// Plan code.
    pub code: String,
    /// Name.
    pub name: String,
    /// `beer_line`, `water_line`, `gas_line`, `other`.
    pub line_kind: String,
    /// Days between two cleanings.
    pub interval_days: i32,
    /// Latest cleaning.
    pub last_cleaned_at: Option<DateTime<Utc>>,
    /// Next due time; `null` before the first cleaning or when inactive.
    pub next_due_on: Option<DateTime<Utc>>,
    /// The plan is active and the due time passed or there is no cleaning yet.
    pub overdue: bool,
    /// Active plan.
    pub active: bool,
    /// Notes.
    pub notes: Option<String>,
    /// Record version (`ETag`).
    pub version: i64,
}

const OVERDUE_SQL: &str = "(active AND (next_due_on IS NULL OR next_due_on < now()))";

const PLAN_SQL: &str = "SELECT id, customer_id, delivery_point_id, equipment_id, code, name, \
    line_kind, interval_days, last_cleaned_at, next_due_on, \
    (active AND (next_due_on IS NULL OR next_due_on < now())) AS overdue, active, notes, version \
    FROM line_cleaning_plans WHERE deleted_at IS NULL";

/// One done cleaning.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct CleaningRecord {
    /// Identifier.
    pub id: Uuid,
    /// The plan.
    pub plan_id: Uuid,
    /// Visit in which it was done.
    pub visit_id: Option<Uuid>,
    /// When.
    pub performed_at: DateTime<Utc>,
    /// Who.
    pub performed_by: Option<Uuid>,
    /// Duration.
    pub duration_minutes: Option<i32>,
    /// Cleaning solution.
    pub solution: Option<String>,
    /// Notes.
    pub notes: Option<String>,
}

const RECORD_SQL: &str = "SELECT id, plan_id, visit_id, performed_at, performed_by, \
    duration_minutes, solution, notes FROM line_cleaning_records WHERE deleted_at IS NULL";

/// Response of a cleaning record create.
#[derive(Debug, Serialize, ToSchema)]
pub struct CleaningResult {
    /// The record.
    pub record: CleaningRecord,
    /// The plan with its new due time.
    pub plan: CleaningPlan,
}

/// A service ticket.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ServiceTicket {
    /// Identifier.
    pub id: Uuid,
    /// Ticket number.
    pub ticket_no: Option<String>,
    /// The customer.
    pub customer_id: Uuid,
    /// Delivery point.
    pub delivery_point_id: Option<Uuid>,
    /// Equipment.
    pub equipment_id: Option<Uuid>,
    /// `open`, `assigned`, `visited`, `resolved`, `closed`.
    pub status: String,
    /// `low`, `normal`, `high`, `urgent`.
    pub priority: String,
    /// Subject.
    pub subject: String,
    /// Description.
    pub description: Option<String>,
    /// Assignee.
    pub assigned_to: Option<Uuid>,
    /// Opened.
    pub opened_at: DateTime<Utc>,
    /// Assigned.
    pub assigned_at: Option<DateTime<Utc>>,
    /// Visited.
    pub visited_at: Option<DateTime<Utc>>,
    /// Resolved.
    pub resolved_at: Option<DateTime<Utc>>,
    /// Closed.
    pub closed_at: Option<DateTime<Utc>>,
    /// Resolution text.
    pub resolution: Option<String>,
    /// Record version (`ETag`).
    pub version: i64,
}

const TICKET_SQL: &str = "SELECT id, ticket_no, customer_id, delivery_point_id, equipment_id, \
    status, priority, subject, description, assigned_to, opened_at, assigned_at, visited_at, \
    resolved_at, closed_at, resolution, version FROM service_tickets WHERE deleted_at IS NULL";

/// One row of the history of a ticket.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct TicketEvent {
    /// Identifier.
    pub id: Uuid,
    /// `opened`, `assigned`, `visited`, `resolved`, `closed`, `note`.
    pub kind: String,
    /// Status before.
    pub from_status: Option<String>,
    /// Status after.
    pub to_status: Option<String>,
    /// Note.
    pub note: Option<String>,
    /// When.
    pub occurred_at: DateTime<Utc>,
    /// Who.
    pub occurred_by: Option<Uuid>,
}

/// A ticket with its events and visits.
#[derive(Debug, Serialize, ToSchema)]
pub struct TicketDetail {
    /// The ticket.
    pub ticket: ServiceTicket,
    /// Events, oldest first (at most 200).
    pub events: Vec<TicketEvent>,
    /// Visits, newest first (at most 100).
    pub visits: Vec<ServiceVisit>,
}

/// A visit.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ServiceVisit {
    /// Identifier.
    pub id: Uuid,
    /// Ticket, if the visit answers one.
    pub ticket_id: Option<Uuid>,
    /// The customer.
    pub customer_id: Uuid,
    /// Delivery point.
    pub delivery_point_id: Option<Uuid>,
    /// Equipment.
    pub equipment_id: Option<Uuid>,
    /// `service`, `cleaning`, `inspection`, `installation`, `other`.
    pub kind: String,
    /// When.
    pub visited_at: DateTime<Utc>,
    /// Who.
    pub visited_by: Option<Uuid>,
    /// Work done.
    pub work_done: String,
    /// `resolved`, `pending`, `not_resolved`, `other`.
    pub outcome: Option<String>,
    /// Person who signed.
    pub signer_name: Option<String>,
    /// File of the signature.
    pub signature_file_id: Option<Uuid>,
    /// File of the photo.
    pub photo_file_id: Option<Uuid>,
    /// Notes.
    pub notes: Option<String>,
}

const VISIT_SQL: &str = "SELECT id, ticket_id, customer_id, delivery_point_id, equipment_id, \
    kind, visited_at, visited_by, work_done, outcome, signer_name, signature_file_id, \
    photo_file_id, notes FROM service_visits WHERE deleted_at IS NULL";

/// A part used in a visit.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct VisitPart {
    /// Identifier.
    pub id: Uuid,
    /// Name.
    pub name: String,
    /// Finished product card.
    pub product_id: Option<Uuid>,
    /// Quantity.
    pub quantity: f64,
    /// Unit.
    pub unit: String,
    /// Unit cost as a decimal string (needs `cost.view`).
    pub unit_cost: Option<String>,
    /// Currency of the cost.
    pub cost_currency: Option<String>,
}

/// A visit with its parts.
#[derive(Debug, Serialize, ToSchema)]
pub struct VisitDetail {
    /// The visit.
    pub visit: ServiceVisit,
    /// Parts used.
    pub parts: Vec<VisitPart>,
}

// --- requests -----------------------------------------------------------------------------

/// Fields of an equipment card. `PATCH` applies a JSON Merge Patch to these.
#[derive(Debug, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct EquipmentBody {
    /// Kind.
    pub kind: String,
    /// Code.
    pub code: String,
    /// Name.
    pub name: Option<String>,
    /// Manufacturer.
    pub manufacturer: Option<String>,
    /// Model.
    pub model: Option<String>,
    /// Serial number.
    pub serial_number: Option<String>,
    /// QR label text; made by the server when absent.
    pub qr_code: Option<String>,
    /// Status. A client cannot set `assigned`; use the assign route.
    pub status: Option<String>,
    /// Purchase cost as a decimal string.
    pub purchase_cost: Option<String>,
    /// Currency of the cost.
    pub cost_currency: Option<String>,
    /// Purchase date.
    pub purchased_on: Option<NaiveDate>,
    /// Warranty end.
    pub warranty_until: Option<NaiveDate>,
    /// Active card; default true.
    pub active: Option<bool>,
    /// Notes.
    pub notes: Option<String>,
}

/// Body of the assign route.
#[derive(Debug, Deserialize, ToSchema)]
pub struct AssignBody {
    /// The customer.
    pub customer_id: Uuid,
    /// Delivery point of that customer.
    pub delivery_point_id: Option<Uuid>,
    /// Person who signs the handover.
    pub signer_name: String,
    /// File of the signature.
    pub signature_file_id: Uuid,
    /// File of a photo.
    pub photo_file_id: Option<Uuid>,
    /// Condition of the equipment.
    pub condition: Option<String>,
    /// Notes.
    pub notes: Option<String>,
}

/// Body of the return route.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ReturnBody {
    /// Person who signs.
    pub signer_name: String,
    /// File of the signature.
    pub signature_file_id: Option<Uuid>,
    /// File of a photo.
    pub photo_file_id: Option<Uuid>,
    /// Condition of the equipment.
    pub condition: Option<String>,
    /// Notes.
    pub notes: Option<String>,
    /// Card status after the return: `in_stock` (default), `returned`, `maintenance`,
    /// `retired`, `lost`.
    pub status: Option<String>,
}

/// Fields of a cleaning plan. `PATCH` applies a JSON Merge Patch to these.
#[derive(Debug, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CleaningPlanBody {
    /// Customer (cannot change).
    pub customer_id: Uuid,
    /// Delivery point.
    pub delivery_point_id: Option<Uuid>,
    /// Equipment.
    pub equipment_id: Option<Uuid>,
    /// Code.
    pub code: String,
    /// Name.
    pub name: Option<String>,
    /// Line kind; default `beer_line`.
    pub line_kind: Option<String>,
    /// Interval in days, 1..=365; default 14.
    pub interval_days: Option<i32>,
    /// Active; default true.
    pub active: Option<bool>,
    /// Notes.
    pub notes: Option<String>,
}

/// Body of a cleaning record.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CleaningRecordBody {
    /// When; default now.
    pub performed_at: Option<DateTime<Utc>>,
    /// Visit in which it was done.
    pub visit_id: Option<Uuid>,
    /// Duration.
    pub duration_minutes: Option<i32>,
    /// Solution.
    pub solution: Option<String>,
    /// Notes.
    pub notes: Option<String>,
}

/// Body of `POST /service-tickets`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct TicketBody {
    /// The customer.
    pub customer_id: Uuid,
    /// Delivery point.
    pub delivery_point_id: Option<Uuid>,
    /// Equipment.
    pub equipment_id: Option<Uuid>,
    /// Priority; default `normal`.
    pub priority: Option<String>,
    /// Subject.
    pub subject: String,
    /// Description.
    pub description: Option<String>,
}

/// Body of the ticket status route.
#[derive(Debug, Deserialize, ToSchema)]
pub struct TicketStatusBody {
    /// The next status.
    pub status: String,
    /// Assignee; required for `assigned`.
    pub assigned_to: Option<Uuid>,
    /// Resolution text; required for `resolved`.
    pub resolution: Option<String>,
    /// Note.
    pub note: Option<String>,
}

/// Body of the ticket note route.
#[derive(Debug, Deserialize, ToSchema)]
pub struct TicketNoteBody {
    /// Note.
    pub note: String,
}

/// A part of a visit body.
#[derive(Debug, Deserialize, ToSchema)]
pub struct VisitPartBody {
    /// Name.
    pub name: String,
    /// Finished product card.
    pub product_id: Option<Uuid>,
    /// Quantity; default 1.
    pub quantity: Option<f64>,
    /// Unit; default `count`.
    pub unit: Option<String>,
    /// Unit cost as a decimal string.
    pub unit_cost: Option<String>,
    /// Currency of the cost.
    pub cost_currency: Option<String>,
}

/// Body of `POST /service-visits`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct VisitBody {
    /// Ticket that the visit answers. The ticket must be `assigned` or `visited`.
    pub ticket_id: Option<Uuid>,
    /// The customer.
    pub customer_id: Uuid,
    /// Delivery point.
    pub delivery_point_id: Option<Uuid>,
    /// Equipment.
    pub equipment_id: Option<Uuid>,
    /// Kind; default `service`.
    pub kind: Option<String>,
    /// When; default now.
    pub visited_at: Option<DateTime<Utc>>,
    /// Work done.
    pub work_done: String,
    /// Outcome.
    pub outcome: Option<String>,
    /// Person who signed.
    pub signer_name: Option<String>,
    /// File of the signature.
    pub signature_file_id: Option<Uuid>,
    /// File of a photo.
    pub photo_file_id: Option<Uuid>,
    /// Notes.
    pub notes: Option<String>,
    /// Parts used.
    #[serde(default)]
    pub parts: Vec<VisitPartBody>,
}

/// Filter of the equipment list.
#[derive(Debug, Default, Deserialize)]
pub struct EquipmentFilter {
    kind: Option<String>,
    status: Option<String>,
    customer_id: Option<Uuid>,
    qr_code: Option<String>,
    active: Option<bool>,
    q: Option<String>,
}

/// Filter of the cleaning plan list.
#[derive(Debug, Default, Deserialize)]
pub struct PlanFilter {
    customer_id: Option<Uuid>,
    overdue: Option<bool>,
}

/// Filter of the ticket list.
#[derive(Debug, Default, Deserialize)]
pub struct TicketFilter {
    status: Option<String>,
    priority: Option<String>,
    customer_id: Option<Uuid>,
    assigned_to: Option<Uuid>,
}

/// Filter of the visit list.
#[derive(Debug, Default, Deserialize)]
pub struct VisitFilter {
    customer_id: Option<Uuid>,
    ticket_id: Option<Uuid>,
    equipment_id: Option<Uuid>,
}

// --- helpers ------------------------------------------------------------------------------

/// Trimmed required text with a length limit.
pub(crate) fn text_req(field: &str, value: &str, max: usize) -> ApiResult<String> {
    let value = value.trim();
    if value.is_empty() {
        return Err(issue(field, "required"));
    }
    if value.chars().count() > max {
        return Err(issue(field, "too_long"));
    }
    Ok(value.to_owned())
}

/// Trimmed optional text; empty becomes `None`.
pub(crate) fn text_opt(field: &str, value: Option<&str>, max: usize) -> ApiResult<Option<String>> {
    match value.map(str::trim).filter(|v| !v.is_empty()) {
        Some(v) if v.chars().count() > max => Err(issue(field, "too_long")),
        v => Ok(v.map(str::to_owned)),
    }
}

/// The value must be in the list.
pub(crate) fn one_of(field: &str, value: &str, allowed: &[&str]) -> ApiResult<()> {
    if allowed.contains(&value) {
        Ok(())
    } else {
        Err(issue(field, "invalid_value"))
    }
}

/// Applies a JSON Merge Patch to the current writable fields of a record.
pub(crate) fn patched<T: Serialize + DeserializeOwned>(
    current: &T,
    patch: &Value,
) -> ApiResult<T> {
    let mut value = serde_json::to_value(current).map_err(|e| {
        tracing::error!(error = %e, "record serialization failed");
        ApiError::new(ErrorCode::Internal)
    })?;
    merge(&mut value, patch);
    serde_json::from_value(value).map_err(|_| issue("/", "invalid"))
}

/// Maps database errors of the writes to API errors.
pub(crate) fn write_error(e: sqlx::Error) -> ApiError {
    match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/", "already_exists"),
        Some("23000") => conflict("/status", "not_allowed"),
        Some("23514" | "22003" | "22P02") => issue("/", "constraint_violated"),
        Some("23503") => issue("/", "reference_not_found"),
        _ => e.into(),
    }
}

/// One audit row in the caller's transaction. `new` must not hold personal data.
pub(crate) async fn audit(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    event: AuditEvent,
    record_kind: &str,
    record_id: Uuid,
    new: Value,
) -> ApiResult<()> {
    let ws = workspace(ctx)?;
    db::append_audit(
        tx,
        ws,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(ctx.identity.user_id),
            event,
            record_kind: record_kind.to_owned(),
            record_id: Some(record_id),
            previous_value: None,
            new_value: Some(new),
            reason: None,
        },
    )
    .await?;
    Ok(())
}

/// The user must be an active member of the workspace.
pub(crate) async fn ensure_member(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    field: &str,
) -> ApiResult<()> {
    let found: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM workspace_members WHERE workspace_id = $1 AND user_id = $2 \
             AND status = 'active' AND deleted_at IS NULL)",
    )
    .bind(ws)
    .bind(user)
    .fetch_one(tx)
    .await?;
    if found {
        Ok(())
    } else {
        Err(issue(field, "reference_not_found"))
    }
}

/// Next document number of the workspace, such as `SRV-2026-00001`.
async fn next_number(tx: &mut PgConnection, ws: Uuid, prefix: &str) -> ApiResult<String> {
    let (year, number): (i32, i32) = sqlx::query_as(
        "INSERT INTO document_number_counters (id, workspace_id, doc_type, period_year, last_number) \
         VALUES ($1, $2, $3, extract(year FROM now() AT TIME ZONE 'UTC')::int, 1) \
         ON CONFLICT (workspace_id, doc_type, period_year) \
         DO UPDATE SET last_number = document_number_counters.last_number + 1 \
         RETURNING period_year, last_number",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(prefix)
    .fetch_one(tx)
    .await?;
    Ok(format!("{prefix}-{year}-{number:05}"))
}

/// A money value: up to 15 integer and 4 fraction digits, with a 3-letter currency.
fn money(
    cost: Option<&str>,
    currency: Option<&str>,
    field: &str,
) -> ApiResult<(Option<String>, Option<String>)> {
    match (cost, currency) {
        (None, None) => Ok((None, None)),
        (Some(cost), Some(currency)) => {
            let (int, frac) = cost.split_once('.').unwrap_or((cost, ""));
            if int.is_empty()
                || int.len() > 15
                || frac.len() > 4
                || !int.bytes().chain(frac.bytes()).all(|b| b.is_ascii_digit())
            {
                return Err(issue(field, "invalid_value"));
            }
            let currency = currency.to_ascii_uppercase();
            if currency.len() != 3 || !currency.bytes().all(|b| b.is_ascii_uppercase()) {
                return Err(issue("/cost_currency", "invalid_value"));
            }
            Ok((Some(cost.to_owned()), Some(currency)))
        }
        _ => Err(issue("/cost_currency", "required_with_cost")),
    }
}

/// The customer exists and, if named, the delivery point and equipment fit it.
async fn check_site(
    tx: &mut PgConnection,
    customer: Uuid,
    point: Option<Uuid>,
    equipment: Option<Uuid>,
) -> ApiResult<()> {
    let found: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM customers WHERE id = $1 AND deleted_at IS NULL)",
    )
    .bind(customer)
    .fetch_one(&mut *tx)
    .await?;
    if !found {
        return Err(issue("/customer_id", "reference_not_found"));
    }
    if let Some(point) = point {
        let found: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM customer_delivery_points \
                 WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL)",
        )
        .bind(point)
        .bind(customer)
        .fetch_one(&mut *tx)
        .await?;
        if !found {
            return Err(issue("/delivery_point_id", "reference_not_found"));
        }
    }
    if let Some(equipment) = equipment {
        let card = fetch_equipment(tx, equipment, false)
            .await
            .map_err(|_| issue("/equipment_id", "reference_not_found"))?;
        if card.customer_id.is_some_and(|holder| holder != customer) {
            return Err(issue("/equipment_id", "held_by_another_customer"));
        }
    }
    Ok(())
}

async fn fetch_equipment(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<Equipment> {
    let lock = if lock { " FOR UPDATE OF e" } else { "" };
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{EQUIPMENT_SQL} AND e.id = $1{lock}"
    )))
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

async fn fetch_plan(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<CleaningPlan> {
    let lock = if lock { " FOR UPDATE" } else { "" };
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{PLAN_SQL} AND id = $1{lock}"
    )))
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

async fn fetch_ticket(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<ServiceTicket> {
    let lock = if lock { " FOR UPDATE" } else { "" };
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{TICKET_SQL} AND id = $1{lock}"
    )))
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

// --- equipment ----------------------------------------------------------------------------

/// Checked values of an equipment body.
struct Card {
    body: EquipmentBody,
    qr: String,
    status: String,
}

fn check_card(body: EquipmentBody, id: Uuid) -> ApiResult<Card> {
    one_of("/kind", &body.kind, KINDS)?;
    let status = body.status.clone().unwrap_or_else(|| "in_stock".to_owned());
    one_of("/status", &status, STATUSES)?;
    let code = text_req("/code", &body.code, 100)?;
    let name = text_opt("/name", body.name.as_deref(), 200)?;
    let manufacturer = text_opt("/manufacturer", body.manufacturer.as_deref(), 200)?;
    let model = text_opt("/model", body.model.as_deref(), 200)?;
    let serial_number = text_opt("/serial_number", body.serial_number.as_deref(), 100)?;
    let qr = text_opt("/qr_code", body.qr_code.as_deref(), 100)?
        .unwrap_or_else(|| format!("EQ-{}", id.simple()));
    let (purchase_cost, cost_currency) = money(
        body.purchase_cost.as_deref(),
        body.cost_currency.as_deref(),
        "/purchase_cost",
    )?;
    let notes = text_opt("/notes", body.notes.as_deref(), 2000)?;
    Ok(Card {
        qr,
        status,
        body: EquipmentBody {
            code,
            name,
            manufacturer,
            model,
            serial_number,
            purchase_cost,
            cost_currency,
            notes,
            ..body
        },
    })
}

fn equipment_example() -> Value {
    json!({"id": "0192f1c0-7a3b-7000-8000-000000000001", "kind": "tower", "code": "T-001",
        "name": "Two tap tower", "qr_code": "EQ-0192", "status": "in_stock", "active": true,
        "created_at": "2026-12-30T10:00:00Z", "updated_at": "2026-12-30T10:00:00Z", "version": 1})
}

fn assignment_example() -> Value {
    json!({"id": "0192f1c0-7a3b-7000-8000-000000000002",
        "equipment_id": "0192f1c0-7a3b-7000-8000-000000000001",
        "customer_id": "0192f1c0-7a3b-7000-8000-000000000003", "assignment_no": "EQA-2026-00001",
        "assigned_at": "2026-12-30T10:00:00Z"})
}

fn handover_example() -> Value {
    json!({"id": "0192f1c0-7a3b-7000-8000-000000000004",
        "assignment_id": "0192f1c0-7a3b-7000-8000-000000000002", "kind": "assign",
        "record_no": "EQH-2026-00001", "handed_over_at": "2026-12-30T10:00:00Z",
        "signer_name": "A. Buyer",
        "signature_file_id": "0192f1c0-7a3b-7000-8000-000000000005"})
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/equipment", tag = "equipment-service",
    operation_id = "equipment_list",
    params(("workspace_id" = Uuid, Path), ("limit" = Option<u32>, Query),
        ("cursor" = Option<String>, Query), ("sort" = Option<String>, Query),
        ("kind" = Option<String>, Query), ("status" = Option<String>, Query),
        ("customer_id" = Option<Uuid>, Query), ("qr_code" = Option<String>, Query),
        ("active" = Option<bool>, Query), ("q" = Option<String>, Query)),
    responses((status = 200, description = "Equipment cards", body = Page<Equipment>,
        example = json!({"items": [equipment_example()], "next_cursor": null}))))]
/// Lists equipment cards.
pub async fn equipment_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<EquipmentFilter>,
) -> ApiResult<Json<Value>> {
    ctx.require(VIEW_PERMISSION)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{EQUIPMENT_SQL} AND ($1::text IS NULL OR e.kind = $1) \
           AND ($2::text IS NULL OR e.status = $2) \
           AND ($3::uuid IS NULL OR a.customer_id = $3) \
           AND ($4::text IS NULL OR e.qr_code = $4) \
           AND ($5::boolean IS NULL OR e.active = $5) \
           AND ($6::text IS NULL OR strpos(lower(e.code || ' ' || e.name || ' ' \
                || coalesce(e.serial_number, '')), lower($6)) > 0) \
           AND ($7::uuid IS NULL OR e.id {cmp} $7) \
         ORDER BY e.id {dir} LIMIT $8"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<Equipment> = sqlx::query_as(sql)
        .bind(&filter.kind)
        .bind(&filter.status)
        .bind(filter.customer_id)
        .bind(&filter.qr_code)
        .bind(filter.active)
        .bind(&filter.q)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    let page = Page::from_rows(rows, paging.limit, &paging.sort, |r| id_cursor(r.id));
    Ok(Json(ctx.redacted_json(&page)?))
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/equipment", tag = "equipment-service",
    operation_id = "equipment_create",
    params(("workspace_id" = Uuid, Path), ("Idempotency-Key" = String, Header)),
    request_body = EquipmentBody,
    responses((status = 201, description = "The new card", body = Equipment,
        example = json!(equipment_example()))))]
/// Creates an equipment card.
pub async fn equipment_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(raw): ApiJson<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    ctx.reject_cost_writes(&raw)?;
    let body: EquipmentBody = serde_json::from_value(raw).map_err(|_| issue("/", "invalid"))?;
    let ws = workspace(&ctx)?;
    let id = Uuid::now_v7();
    let card = check_card(body, id)?;
    if card.status == "assigned" {
        return Err(issue("/status", "use_assign"));
    }
    let b = &card.body;
    let mut tx = ctx.begin(&state.db).await?;
    sqlx::query(
        "INSERT INTO customer_equipment (id, workspace_id, kind, code, name, manufacturer, model, \
             serial_number, qr_code, status, purchase_cost, cost_currency, purchased_on, \
             warranty_until, active, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::numeric, $12, $13, $14, $15, $16, \
             $17, $17)",
    )
    .bind(id)
    .bind(ws)
    .bind(&b.kind)
    .bind(&b.code)
    .bind(b.name.as_deref().unwrap_or(""))
    .bind(&b.manufacturer)
    .bind(&b.model)
    .bind(&b.serial_number)
    .bind(&card.qr)
    .bind(&card.status)
    .bind(&b.purchase_cost)
    .bind(&b.cost_currency)
    .bind(b.purchased_on)
    .bind(b.warranty_until)
    .bind(b.active.unwrap_or(true))
    .bind(&b.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(write_error)?;
    let row = fetch_equipment(&mut tx, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordCreate,
        "customer_equipment",
        id,
        json!({"code": row.code, "kind": row.kind, "status": row.status}),
    )
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/equipment/{id}"),
        row.version,
        &ctx.redacted_json(&row)?,
    ))
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/equipment/{id}",
    tag = "equipment-service", operation_id = "equipment_get",
    params(("workspace_id" = Uuid, Path), ("id" = Uuid, Path)),
    responses((status = 200, description = "The card", body = EquipmentDetail,
        example = json!({"equipment": equipment_example(),
            "assignments": [assignment_example()], "handovers": [handover_example()]})),
        (status = 304, description = "Not modified")))]
/// Reads a card with its assignments and handovers.
pub async fn equipment_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(VIEW_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let equipment = fetch_equipment(&mut tx, id, false).await?;
    let assignments: Vec<Assignment> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{ASSIGNMENT_SQL} AND equipment_id = $1 ORDER BY assigned_at DESC, id DESC LIMIT 100"
    )))
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let ids: Vec<Uuid> = assignments.iter().map(|a| a.id).collect();
    let handovers = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{HANDOVER_SQL} WHERE assignment_id = ANY($1) ORDER BY handed_over_at, id"
    )))
    .bind(&ids)
    .fetch_all(&mut *tx)
    .await?;
    let version = equipment.version;
    let detail = EquipmentDetail {
        equipment,
        assignments,
        handovers,
    };
    Ok(concurrency::conditional_get(
        &headers,
        version,
        &ctx.redacted_json(&detail)?,
    ))
}

#[utoipa::path(patch, path = "/v1/workspaces/{workspace_id}/equipment/{id}",
    tag = "equipment-service", operation_id = "equipment_update",
    params(("workspace_id" = Uuid, Path), ("id" = Uuid, Path), ("If-Match" = String, Header)),
    request_body(content = EquipmentBody, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The card", body = Equipment,
        example = json!(equipment_example()))))]
/// Changes a card (JSON Merge Patch).
pub async fn equipment_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    ctx.reject_cost_writes(&patch)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = fetch_equipment(&mut tx, id, true).await?;
    let current = ctx.redacted_json(&row)?;
    concurrency::check_if_match(Concurrency::Optimistic, &headers, row.version, || current)?;
    let before = EquipmentBody {
        kind: row.kind,
        code: row.code,
        name: Some(row.name),
        manufacturer: row.manufacturer,
        model: row.model,
        serial_number: row.serial_number,
        qr_code: Some(row.qr_code),
        status: Some(row.status.clone()),
        purchase_cost: row.purchase_cost,
        cost_currency: row.cost_currency,
        purchased_on: row.purchased_on,
        warranty_until: row.warranty_until,
        active: Some(row.active),
        notes: row.notes,
    };
    let card = check_card(patched(&before, &patch)?, id)?;
    // The assign and return routes own the step into and out of `assigned`.
    if (row.status == "assigned") != (card.status == "assigned") {
        return Err(conflict("/status", "use_assign_or_return"));
    }
    let b = &card.body;
    sqlx::query(
        "UPDATE customer_equipment SET kind = $2, code = $3, name = $4, manufacturer = $5, \
             model = $6, serial_number = $7, qr_code = $8, status = $9, \
             purchase_cost = $10::numeric, cost_currency = $11, purchased_on = $12, \
             warranty_until = $13, active = $14, notes = $15, updated_by = $16 WHERE id = $1",
    )
    .bind(id)
    .bind(&b.kind)
    .bind(&b.code)
    .bind(b.name.as_deref().unwrap_or(""))
    .bind(&b.manufacturer)
    .bind(&b.model)
    .bind(&b.serial_number)
    .bind(&card.qr)
    .bind(&card.status)
    .bind(&b.purchase_cost)
    .bind(&b.cost_currency)
    .bind(b.purchased_on)
    .bind(b.warranty_until)
    .bind(b.active.unwrap_or(true))
    .bind(&b.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(write_error)?;
    let row = fetch_equipment(&mut tx, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordUpdate,
        "customer_equipment",
        id,
        json!({"code": row.code, "status": row.status, "active": row.active}),
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &ctx.redacted_json(&row)?,
    ))
}

/// Writes one signed row and returns it.
#[allow(clippy::too_many_arguments)]
async fn add_handover(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    assignment: Uuid,
    kind: &str,
    signer: &str,
    signature: Option<Uuid>,
    photo: Option<Uuid>,
    notes: Option<&str>,
) -> ApiResult<Handover> {
    let id = Uuid::now_v7();
    let number = next_number(tx, ws, "EQH").await?;
    sqlx::query(
        "INSERT INTO customer_equipment_handovers (id, workspace_id, assignment_id, kind, \
             record_no, handed_over_by, signer_name, signature_file_id, photo_file_id, notes, \
             created_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $6)",
    )
    .bind(id)
    .bind(ws)
    .bind(assignment)
    .bind(kind)
    .bind(number)
    .bind(user)
    .bind(signer)
    .bind(signature)
    .bind(photo)
    .bind(notes)
    .execute(&mut *tx)
    .await
    .map_err(write_error)?;
    Ok(sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{HANDOVER_SQL} WHERE id = $1"
    )))
    .bind(id)
    .fetch_one(tx)
    .await?)
}

async fn fetch_assignment(tx: &mut PgConnection, id: Uuid) -> ApiResult<Assignment> {
    Ok(sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{ASSIGNMENT_SQL} AND id = $1"
    )))
    .bind(id)
    .fetch_one(tx)
    .await?)
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/equipment/{id}/assign",
    tag = "equipment-service", operation_id = "equipment_assign",
    params(("workspace_id" = Uuid, Path), ("id" = Uuid, Path),
        ("Idempotency-Key" = String, Header)),
    request_body = AssignBody,
    responses((status = 201, description = "The assignment and its signed record",
        body = HandoverResult, example = json!({"equipment": equipment_example(),
            "assignment": assignment_example(), "handover": handover_example()}))))]
/// Assigns a card to a customer with a signed record.
pub async fn equipment_assign(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<AssignBody>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let signer = text_req("/signer_name", &body.signer_name, 200)?;
    let condition = text_opt("/condition", body.condition.as_deref(), 2000)?;
    let notes = text_opt("/notes", body.notes.as_deref(), 2000)?;
    let mut tx = ctx.begin(&state.db).await?;
    let card = fetch_equipment(&mut tx, id, true).await?;
    if !card.active || !matches!(card.status.as_str(), "in_stock" | "returned") {
        return Err(conflict("/status", "not_assignable"));
    }
    check_site(&mut tx, body.customer_id, body.delivery_point_id, None).await?;
    let assignment_id = Uuid::now_v7();
    let number = next_number(&mut tx, ws, "EQA").await?;
    sqlx::query(
        "INSERT INTO customer_equipment_assignments (id, workspace_id, equipment_id, customer_id, \
             delivery_point_id, assignment_no, assigned_by, condition_on_out, notes, created_by, \
             updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $7, $7)",
    )
    .bind(assignment_id)
    .bind(ws)
    .bind(id)
    .bind(body.customer_id)
    .bind(body.delivery_point_id)
    .bind(number)
    .bind(user)
    .bind(&condition)
    .bind(&notes)
    .execute(&mut *tx)
    .await
    .map_err(write_error)?;
    let handover = add_handover(
        &mut tx,
        ws,
        user,
        assignment_id,
        "assign",
        &signer,
        Some(body.signature_file_id),
        body.photo_file_id,
        notes.as_deref(),
    )
    .await?;
    sqlx::query(
        "UPDATE customer_equipment SET status = 'assigned', updated_by = $2 WHERE id = $1",
    )
    .bind(id)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordStatusChange,
        "customer_equipment",
        id,
        json!({"status": "assigned", "customer_id": body.customer_id,
            "assignment_id": assignment_id}),
    )
    .await?;
    let result = HandoverResult {
        equipment: fetch_equipment(&mut tx, id, false).await?,
        assignment: fetch_assignment(&mut tx, assignment_id).await?,
        handover,
    };
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/equipment/{id}"),
        result.equipment.version,
        &ctx.redacted_json(&result)?,
    ))
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/equipment/{id}/return",
    tag = "equipment-service", operation_id = "equipment_return",
    params(("workspace_id" = Uuid, Path), ("id" = Uuid, Path),
        ("Idempotency-Key" = String, Header)),
    request_body = ReturnBody,
    responses((status = 201, description = "The closed assignment and its signed record",
        body = HandoverResult, example = json!({"equipment": equipment_example(),
            "assignment": assignment_example(), "handover": handover_example()}))))]
/// Takes a card back from a customer.
pub async fn equipment_return(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<ReturnBody>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let signer = text_req("/signer_name", &body.signer_name, 200)?;
    let condition = text_opt("/condition", body.condition.as_deref(), 2000)?;
    let notes = text_opt("/notes", body.notes.as_deref(), 2000)?;
    let status = body.status.as_deref().unwrap_or("in_stock");
    one_of(
        "/status",
        status,
        &["in_stock", "returned", "maintenance", "retired", "lost"],
    )?;
    let mut tx = ctx.begin(&state.db).await?;
    fetch_equipment(&mut tx, id, true).await?;
    let assignment_id: Uuid = sqlx::query_scalar(
        "UPDATE customer_equipment_assignments SET returned_at = greatest(now(), assigned_at), \
             returned_by = $2, condition_on_in = $3, updated_by = $2 \
         WHERE equipment_id = $1 AND returned_at IS NULL AND deleted_at IS NULL RETURNING id",
    )
    .bind(id)
    .bind(user)
    .bind(&condition)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| conflict("/status", "not_assigned"))?;
    let handover = add_handover(
        &mut tx,
        ws,
        user,
        assignment_id,
        "return",
        &signer,
        body.signature_file_id,
        body.photo_file_id,
        notes.as_deref(),
    )
    .await?;
    sqlx::query("UPDATE customer_equipment SET status = $2, updated_by = $3 WHERE id = $1")
        .bind(id)
        .bind(status)
        .bind(user)
        .execute(&mut *tx)
        .await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordStatusChange,
        "customer_equipment",
        id,
        json!({"status": status, "assignment_id": assignment_id}),
    )
    .await?;
    let result = HandoverResult {
        equipment: fetch_equipment(&mut tx, id, false).await?,
        assignment: fetch_assignment(&mut tx, assignment_id).await?,
        handover,
    };
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/equipment/{id}"),
        result.equipment.version,
        &ctx.redacted_json(&result)?,
    ))
}

// --- line cleaning ------------------------------------------------------------------------

fn plan_example() -> Value {
    json!({"id": "0192f1c0-7a3b-7000-8000-000000000006",
        "customer_id": "0192f1c0-7a3b-7000-8000-000000000003", "code": "L-1", "name": "Bar line",
        "line_kind": "beer_line", "interval_days": 14, "overdue": true, "active": true,
        "version": 1})
}

fn record_example() -> Value {
    json!({"id": "0192f1c0-7a3b-7000-8000-000000000007",
        "plan_id": "0192f1c0-7a3b-7000-8000-000000000006",
        "performed_at": "2026-12-30T10:00:00Z", "duration_minutes": 20})
}

fn check_plan(b: &CleaningPlanBody) -> ApiResult<(String, Option<String>, String, i32)> {
    let code = text_req("/code", &b.code, 100)?;
    let name = text_opt("/name", b.name.as_deref(), 200)?;
    let kind = b.line_kind.clone().unwrap_or_else(|| "beer_line".to_owned());
    one_of("/line_kind", &kind, LINE_KINDS)?;
    let interval = b.interval_days.unwrap_or(14);
    if !(1..=365).contains(&interval) {
        return Err(issue("/interval_days", "out_of_range"));
    }
    Ok((code, name, kind, interval))
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/cleaning-plans",
    tag = "equipment-service", operation_id = "cleaningplan_list",
    params(("workspace_id" = Uuid, Path), ("limit" = Option<u32>, Query),
        ("cursor" = Option<String>, Query), ("sort" = Option<String>, Query),
        ("customer_id" = Option<Uuid>, Query), ("overdue" = Option<bool>, Query)),
    responses((status = 200, description = "Cleaning plans", body = Page<CleaningPlan>,
        example = json!({"items": [plan_example()], "next_cursor": null}))))]
/// Lists cleaning plans; `overdue=true` gives the overdue list.
pub async fn cleaningplan_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<PlanFilter>,
) -> ApiResult<Json<Page<CleaningPlan>>> {
    ctx.require(VIEW_PERMISSION)?;
    let paging = paging(&params, &["id"], "id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{PLAN_SQL} AND ($1::uuid IS NULL OR customer_id = $1) \
           AND ($2::boolean IS NULL OR {OVERDUE_SQL} = $2) \
           AND ($3::uuid IS NULL OR id {cmp} $3) ORDER BY id {dir} LIMIT $4"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<CleaningPlan> = sqlx::query_as(sql)
        .bind(filter.customer_id)
        .bind(filter.overdue)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(Page::from_rows(rows, paging.limit, &paging.sort, |r| {
        id_cursor(r.id)
    })))
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/cleaning-plans",
    tag = "equipment-service", operation_id = "cleaningplan_create",
    params(("workspace_id" = Uuid, Path), ("Idempotency-Key" = String, Header)),
    request_body = CleaningPlanBody,
    responses((status = 201, description = "The new plan", body = CleaningPlan,
        example = json!(plan_example()))))]
/// Creates a cleaning plan.
pub async fn cleaningplan_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<CleaningPlanBody>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let (code, name, kind, interval) = check_plan(&body)?;
    let notes = text_opt("/notes", body.notes.as_deref(), 2000)?;
    let id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    check_site(
        &mut tx,
        body.customer_id,
        body.delivery_point_id,
        body.equipment_id,
    )
    .await?;
    sqlx::query(
        "INSERT INTO line_cleaning_plans (id, workspace_id, customer_id, delivery_point_id, \
             equipment_id, code, name, line_kind, interval_days, active, notes, created_by, \
             updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.customer_id)
    .bind(body.delivery_point_id)
    .bind(body.equipment_id)
    .bind(code)
    .bind(name.unwrap_or_default())
    .bind(kind)
    .bind(interval)
    .bind(body.active.unwrap_or(true))
    .bind(notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(write_error)?;
    let row = fetch_plan(&mut tx, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordCreate,
        "line_cleaning_plan",
        id,
        json!({"code": row.code, "interval_days": row.interval_days}),
    )
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/cleaning-plans/{id}"),
        row.version,
        &row,
    ))
}

#[utoipa::path(patch, path = "/v1/workspaces/{workspace_id}/cleaning-plans/{id}",
    tag = "equipment-service", operation_id = "cleaningplan_update",
    params(("workspace_id" = Uuid, Path), ("id" = Uuid, Path), ("If-Match" = String, Header)),
    request_body(content = CleaningPlanBody, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The plan", body = CleaningPlan,
        example = json!(plan_example()))))]
/// Changes a cleaning plan (JSON Merge Patch).
pub async fn cleaningplan_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = fetch_plan(&mut tx, id, true).await?;
    let current = json!(row);
    concurrency::check_if_match(Concurrency::Optimistic, &headers, row.version, || current)?;
    let before = CleaningPlanBody {
        customer_id: row.customer_id,
        delivery_point_id: row.delivery_point_id,
        equipment_id: row.equipment_id,
        code: row.code,
        name: Some(row.name),
        line_kind: Some(row.line_kind),
        interval_days: Some(row.interval_days),
        active: Some(row.active),
        notes: row.notes,
    };
    let body: CleaningPlanBody = patched(&before, &patch)?;
    if body.customer_id != row.customer_id {
        return Err(issue("/customer_id", "immutable"));
    }
    let (code, name, kind, interval) = check_plan(&body)?;
    let notes = text_opt("/notes", body.notes.as_deref(), 2000)?;
    // Equipment that moved to another customer must not block unrelated changes.
    let new_equipment = body
        .equipment_id
        .filter(|e| Some(*e) != row.equipment_id);
    check_site(
        &mut tx,
        body.customer_id,
        body.delivery_point_id,
        new_equipment,
    )
    .await?;
    sqlx::query(
        "UPDATE line_cleaning_plans SET delivery_point_id = $2, equipment_id = $3, code = $4, \
             name = $5, line_kind = $6, interval_days = $7, active = $8, notes = $9, \
             updated_by = $10 WHERE id = $1",
    )
    .bind(id)
    .bind(body.delivery_point_id)
    .bind(body.equipment_id)
    .bind(code)
    .bind(name.unwrap_or_default())
    .bind(kind)
    .bind(interval)
    .bind(body.active.unwrap_or(true))
    .bind(notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(write_error)?;
    let row = fetch_plan(&mut tx, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordUpdate,
        "line_cleaning_plan",
        id,
        json!({"interval_days": row.interval_days, "active": row.active}),
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/cleaning-plans/{id}/records",
    tag = "equipment-service", operation_id = "cleaningrecord_list",
    params(("workspace_id" = Uuid, Path), ("id" = Uuid, Path), ("limit" = Option<u32>, Query),
        ("cursor" = Option<String>, Query), ("sort" = Option<String>, Query)),
    responses((status = 200, description = "Cleanings of the plan", body = Page<CleaningRecord>,
        example = json!({"items": [record_example()], "next_cursor": null}))))]
/// Lists the cleanings of a plan.
pub async fn cleaningrecord_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(params): ApiQuery<ListParams>,
) -> ApiResult<Json<Page<CleaningRecord>>> {
    ctx.require(VIEW_PERMISSION)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{RECORD_SQL} AND plan_id = $1 AND ($2::uuid IS NULL OR id {cmp} $2) \
         ORDER BY id {dir} LIMIT $3"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    fetch_plan(&mut tx, id, false).await?;
    let rows: Vec<CleaningRecord> = sqlx::query_as(sql)
        .bind(id)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(Page::from_rows(rows, paging.limit, &paging.sort, |r| {
        id_cursor(r.id)
    })))
}

/// A recorded time may not be more than five minutes ahead of the server clock.
fn past_time(field: &str, value: Option<DateTime<Utc>>) -> ApiResult<DateTime<Utc>> {
    let value = value.unwrap_or_else(Utc::now);
    if value > Utc::now() + Duration::minutes(5) {
        return Err(issue(field, "in_the_future"));
    }
    Ok(value)
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/cleaning-plans/{id}/records",
    tag = "equipment-service", operation_id = "cleaningrecord_create",
    params(("workspace_id" = Uuid, Path), ("id" = Uuid, Path),
        ("Idempotency-Key" = String, Header)),
    request_body = CleaningRecordBody,
    responses((status = 201, description = "The record and the plan", body = CleaningResult,
        example = json!({"record": record_example(), "plan": plan_example()}))))]
/// Records a cleaning; the plan gets its new due time.
pub async fn cleaningrecord_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, plan)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<CleaningRecordBody>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let at = past_time("/performed_at", body.performed_at)?;
    if body.duration_minutes.is_some_and(|d| d < 0) {
        return Err(issue("/duration_minutes", "out_of_range"));
    }
    let solution = text_opt("/solution", body.solution.as_deref(), 200)?;
    let notes = text_opt("/notes", body.notes.as_deref(), 2000)?;
    let id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    let current = fetch_plan(&mut tx, plan, true).await?;
    if let Some(visit) = body.visit_id {
        let same: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM service_visits \
                 WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL)",
        )
        .bind(visit)
        .bind(current.customer_id)
        .fetch_one(&mut *tx)
        .await?;
        if !same {
            return Err(issue("/visit_id", "reference_not_found"));
        }
    }
    sqlx::query(
        "INSERT INTO line_cleaning_records (id, workspace_id, plan_id, visit_id, performed_at, \
             performed_by, duration_minutes, solution, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $6, $6)",
    )
    .bind(id)
    .bind(ws)
    .bind(plan)
    .bind(body.visit_id)
    .bind(at)
    .bind(user)
    .bind(body.duration_minutes)
    .bind(solution)
    .bind(notes)
    .execute(&mut *tx)
    .await
    .map_err(write_error)?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordCreate,
        "line_cleaning_record",
        id,
        json!({"plan_id": plan, "performed_at": at}),
    )
    .await?;
    let result = CleaningResult {
        record: sqlx::query_as(sqlx::AssertSqlSafe(format!("{RECORD_SQL} AND id = $1")))
            .bind(id)
            .fetch_one(&mut *tx)
            .await?,
        plan: fetch_plan(&mut tx, plan, false).await?,
    };
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/cleaning-plans/{plan}/records"),
        1,
        &result,
    ))
}

// --- service tickets ----------------------------------------------------------------------

fn ticket_example() -> Value {
    json!({"id": "0192f1c0-7a3b-7000-8000-000000000008", "ticket_no": "SRV-2026-00001",
        "customer_id": "0192f1c0-7a3b-7000-8000-000000000003", "status": "open",
        "priority": "normal", "subject": "Foam at tap 2",
        "opened_at": "2026-12-30T10:00:00Z", "version": 1})
}

fn ticket_event_example() -> Value {
    json!({"id": "0192f1c0-7a3b-7000-8000-000000000009", "kind": "opened", "to_status": "open",
        "occurred_at": "2026-12-30T10:00:00Z"})
}

fn visit_example() -> Value {
    json!({"id": "0192f1c0-7a3b-7000-8000-00000000000a",
        "customer_id": "0192f1c0-7a3b-7000-8000-000000000003", "kind": "service",
        "visited_at": "2026-12-30T10:00:00Z", "work_done": "Line flushed"})
}

#[allow(clippy::too_many_arguments)]
async fn ticket_event(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    ticket: Uuid,
    kind: &str,
    from: Option<&str>,
    to: Option<&str>,
    note: Option<&str>,
) -> ApiResult<Uuid> {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO service_ticket_events (id, workspace_id, ticket_id, kind, from_status, \
             to_status, note, occurred_by, created_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)",
    )
    .bind(id)
    .bind(ws)
    .bind(ticket)
    .bind(kind)
    .bind(from)
    .bind(to)
    .bind(note)
    .bind(user)
    .execute(tx)
    .await
    .map_err(write_error)?;
    Ok(id)
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/service-tickets",
    tag = "equipment-service", operation_id = "serviceticket_list",
    params(("workspace_id" = Uuid, Path), ("limit" = Option<u32>, Query),
        ("cursor" = Option<String>, Query), ("sort" = Option<String>, Query),
        ("status" = Option<String>, Query), ("priority" = Option<String>, Query),
        ("customer_id" = Option<Uuid>, Query), ("assigned_to" = Option<Uuid>, Query)),
    responses((status = 200, description = "Tickets", body = Page<ServiceTicket>,
        example = json!({"items": [ticket_example()], "next_cursor": null}))))]
/// Lists service tickets.
pub async fn serviceticket_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<TicketFilter>,
) -> ApiResult<Json<Page<ServiceTicket>>> {
    ctx.require(VIEW_PERMISSION)?;
    if let Some(status) = &filter.status {
        one_of("status", status, TICKET_STATUSES)?;
    }
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{TICKET_SQL} AND ($1::text IS NULL OR status = $1) \
           AND ($2::text IS NULL OR priority = $2) \
           AND ($3::uuid IS NULL OR customer_id = $3) \
           AND ($4::uuid IS NULL OR assigned_to = $4) \
           AND ($5::uuid IS NULL OR id {cmp} $5) ORDER BY id {dir} LIMIT $6"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<ServiceTicket> = sqlx::query_as(sql)
        .bind(&filter.status)
        .bind(&filter.priority)
        .bind(filter.customer_id)
        .bind(filter.assigned_to)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(Page::from_rows(rows, paging.limit, &paging.sort, |r| {
        id_cursor(r.id)
    })))
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/service-tickets",
    tag = "equipment-service", operation_id = "serviceticket_create",
    params(("workspace_id" = Uuid, Path), ("Idempotency-Key" = String, Header)),
    request_body = TicketBody,
    responses((status = 201, description = "The new ticket", body = ServiceTicket,
        example = json!(ticket_example()))))]
/// Opens a service ticket.
pub async fn serviceticket_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<TicketBody>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let priority = body.priority.as_deref().unwrap_or("normal");
    one_of("/priority", priority, PRIORITIES)?;
    let subject = text_req("/subject", &body.subject, 200)?;
    let description = text_opt("/description", body.description.as_deref(), 4000)?;
    let id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    check_site(
        &mut tx,
        body.customer_id,
        body.delivery_point_id,
        body.equipment_id,
    )
    .await?;
    let number = next_number(&mut tx, ws, "SRV").await?;
    sqlx::query(
        "INSERT INTO service_tickets (id, workspace_id, ticket_no, customer_id, \
             delivery_point_id, equipment_id, priority, subject, description, created_by, \
             updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)",
    )
    .bind(id)
    .bind(ws)
    .bind(number)
    .bind(body.customer_id)
    .bind(body.delivery_point_id)
    .bind(body.equipment_id)
    .bind(priority)
    .bind(subject)
    .bind(description)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(write_error)?;
    ticket_event(&mut tx, ws, user, id, "opened", None, Some("open"), None).await?;
    let row = fetch_ticket(&mut tx, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordCreate,
        "service_ticket",
        id,
        json!({"ticket_no": row.ticket_no, "priority": row.priority}),
    )
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/service-tickets/{id}"),
        row.version,
        &row,
    ))
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/service-tickets/{id}",
    tag = "equipment-service", operation_id = "serviceticket_get",
    params(("workspace_id" = Uuid, Path), ("id" = Uuid, Path)),
    responses((status = 200, description = "The ticket", body = TicketDetail,
        example = json!({"ticket": ticket_example(), "events": [ticket_event_example()],
            "visits": [visit_example()]})),
        (status = 304, description = "Not modified")))]
/// Reads a ticket with its history.
pub async fn serviceticket_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(VIEW_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let ticket = fetch_ticket(&mut tx, id, false).await?;
    let events = sqlx::query_as(
        "SELECT id, kind, from_status, to_status, note, occurred_at, occurred_by \
         FROM service_ticket_events WHERE ticket_id = $1 ORDER BY occurred_at, id LIMIT 200",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let visits = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{VISIT_SQL} AND ticket_id = $1 ORDER BY visited_at DESC, id DESC LIMIT 100"
    )))
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let version = ticket.version;
    Ok(concurrency::conditional_get(
        &headers,
        version,
        &TicketDetail {
            ticket,
            events,
            visits,
        },
    ))
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/service-tickets/{id}/status",
    tag = "equipment-service", operation_id = "serviceticket_status",
    params(("workspace_id" = Uuid, Path), ("id" = Uuid, Path),
        ("Idempotency-Key" = String, Header)),
    request_body = TicketStatusBody,
    responses((status = 200, description = "The ticket", body = ServiceTicket,
        example = json!(ticket_example()))))]
/// Moves a ticket to its next status. A skipped or earlier status is a conflict.
pub async fn serviceticket_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<TicketStatusBody>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    one_of("/status", &body.status, TICKET_STATUSES)?;
    let note = text_opt("/note", body.note.as_deref(), 2000)?;
    let resolution = text_opt("/resolution", body.resolution.as_deref(), 4000)?;
    let mut tx = ctx.begin(&state.db).await?;
    let ticket = fetch_ticket(&mut tx, id, true).await?;
    let rank = |s: &str| TICKET_STATUSES.iter().position(|x| *x == s);
    if rank(&body.status) != rank(&ticket.status).map(|r| r + 1) {
        return Err(conflict("/status", "invalid_transition"));
    }
    match body.status.as_str() {
        "assigned" => {
            let Some(assignee) = body.assigned_to else {
                return Err(issue("/assigned_to", "required"));
            };
            ensure_member(&mut tx, ws, assignee, "/assigned_to").await?;
        }
        "visited" => {
            let visited: bool = sqlx::query_scalar(
                "SELECT EXISTS (SELECT 1 FROM service_visits \
                     WHERE ticket_id = $1 AND deleted_at IS NULL)",
            )
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
            if !visited {
                return Err(conflict("/status", "visit_required"));
            }
        }
        "resolved" if resolution.is_none() => return Err(issue("/resolution", "required")),
        _ => {}
    }
    advance_ticket(
        &mut tx,
        ws,
        user,
        &ticket,
        &body.status,
        body.assigned_to,
        resolution.as_deref(),
        note.as_deref(),
    )
    .await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordStatusChange,
        "service_ticket",
        id,
        json!({"from": ticket.status, "to": body.status}),
    )
    .await?;
    let row = fetch_ticket(&mut tx, id, false).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

/// Writes the new status, its time column and the event row.
#[allow(clippy::too_many_arguments)]
async fn advance_ticket(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    ticket: &ServiceTicket,
    to: &str,
    assignee: Option<Uuid>,
    resolution: Option<&str>,
    note: Option<&str>,
) -> ApiResult<()> {
    sqlx::query(
        "UPDATE service_tickets SET status = $2, updated_by = $3, \
             assigned_to = CASE WHEN $2 = 'assigned' THEN $4 ELSE assigned_to END, \
             assigned_at = CASE WHEN $2 = 'assigned' THEN now() ELSE assigned_at END, \
             visited_at = CASE WHEN $2 = 'visited' THEN now() ELSE visited_at END, \
             resolved_at = CASE WHEN $2 = 'resolved' THEN now() ELSE resolved_at END, \
             resolution = CASE WHEN $2 = 'resolved' THEN $5 ELSE resolution END, \
             closed_at = CASE WHEN $2 = 'closed' THEN now() ELSE closed_at END, \
             closed_by = CASE WHEN $2 = 'closed' THEN $3 ELSE closed_by END \
         WHERE id = $1",
    )
    .bind(ticket.id)
    .bind(to)
    .bind(user)
    .bind(assignee)
    .bind(resolution)
    .execute(&mut *tx)
    .await
    .map_err(write_error)?;
    ticket_event(
        tx,
        ws,
        user,
        ticket.id,
        to,
        Some(&ticket.status),
        Some(to),
        note,
    )
    .await?;
    Ok(())
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/service-tickets/{id}/notes",
    tag = "equipment-service", operation_id = "serviceticket_note",
    params(("workspace_id" = Uuid, Path), ("id" = Uuid, Path),
        ("Idempotency-Key" = String, Header)),
    request_body = TicketNoteBody,
    responses((status = 201, description = "The note", body = TicketEvent,
        example = json!(ticket_event_example()))))]
/// Adds a note to a ticket.
pub async fn serviceticket_note(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<TicketNoteBody>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let note = text_req("/note", &body.note, 2000)?;
    let mut tx = ctx.begin(&state.db).await?;
    fetch_ticket(&mut tx, id, true).await?;
    let event = ticket_event(&mut tx, ws, user, id, "note", None, None, Some(&note)).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordCreate,
        "service_ticket_note",
        event,
        json!({"ticket_id": id}),
    )
    .await?;
    let row: TicketEvent = sqlx::query_as(
        "SELECT id, kind, from_status, to_status, note, occurred_at, occurred_by \
         FROM service_ticket_events WHERE id = $1",
    )
    .bind(event)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/service-tickets/{id}"),
        1,
        &row,
    ))
}

// --- visits -------------------------------------------------------------------------------

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/service-visits",
    tag = "equipment-service", operation_id = "servicevisit_list",
    params(("workspace_id" = Uuid, Path), ("limit" = Option<u32>, Query),
        ("cursor" = Option<String>, Query), ("sort" = Option<String>, Query),
        ("customer_id" = Option<Uuid>, Query), ("ticket_id" = Option<Uuid>, Query),
        ("equipment_id" = Option<Uuid>, Query)),
    responses((status = 200, description = "Visits (service history)",
        body = Page<ServiceVisit>,
        example = json!({"items": [visit_example()], "next_cursor": null}))))]
/// Lists visits; `customer_id` gives the service history of a customer.
pub async fn servicevisit_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<VisitFilter>,
) -> ApiResult<Json<Page<ServiceVisit>>> {
    ctx.require(VIEW_PERMISSION)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{VISIT_SQL} AND ($1::uuid IS NULL OR customer_id = $1) \
           AND ($2::uuid IS NULL OR ticket_id = $2) \
           AND ($3::uuid IS NULL OR equipment_id = $3) \
           AND ($4::uuid IS NULL OR id {cmp} $4) ORDER BY id {dir} LIMIT $5"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<ServiceVisit> = sqlx::query_as(sql)
        .bind(filter.customer_id)
        .bind(filter.ticket_id)
        .bind(filter.equipment_id)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(Page::from_rows(rows, paging.limit, &paging.sort, |r| {
        id_cursor(r.id)
    })))
}

async fn visit_detail(tx: &mut PgConnection, id: Uuid) -> ApiResult<VisitDetail> {
    let visit = sqlx::query_as(sqlx::AssertSqlSafe(format!("{VISIT_SQL} AND id = $1")))
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    let parts = sqlx::query_as(
        "SELECT id, name, product_id, quantity::float8 AS quantity, unit, \
             unit_cost::text AS unit_cost, cost_currency::text AS cost_currency \
         FROM service_visit_parts WHERE visit_id = $1 AND deleted_at IS NULL ORDER BY id",
    )
    .bind(id)
    .fetch_all(tx)
    .await?;
    Ok(VisitDetail { visit, parts })
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/service-visits/{id}",
    tag = "equipment-service", operation_id = "servicevisit_get",
    params(("workspace_id" = Uuid, Path), ("id" = Uuid, Path)),
    responses((status = 200, description = "The visit", body = VisitDetail,
        example = json!({"visit": visit_example(), "parts": []}))))]
/// Reads a visit with its parts.
pub async fn servicevisit_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Value>> {
    ctx.require(VIEW_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let detail = visit_detail(&mut tx, id).await?;
    Ok(Json(ctx.redacted_json(&detail)?))
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/service-visits",
    tag = "equipment-service", operation_id = "servicevisit_create",
    params(("workspace_id" = Uuid, Path), ("Idempotency-Key" = String, Header)),
    request_body = VisitBody,
    responses((status = 201, description = "The visit", body = VisitDetail,
        example = json!({"visit": visit_example(), "parts": []}))))]
/// Records a visit. A visit on an `assigned` ticket moves the ticket to `visited`.
pub async fn servicevisit_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(raw): ApiJson<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    ctx.reject_cost_writes(&raw)?;
    let body: VisitBody = serde_json::from_value(raw).map_err(|_| issue("/", "invalid"))?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let kind = body.kind.as_deref().unwrap_or("service");
    one_of("/kind", kind, VISIT_KINDS)?;
    if let Some(outcome) = &body.outcome {
        one_of("/outcome", outcome, OUTCOMES)?;
    }
    let work = text_req("/work_done", &body.work_done, 4000)?;
    let signer = text_opt("/signer_name", body.signer_name.as_deref(), 200)?;
    if body.signature_file_id.is_some() && signer.is_none() {
        return Err(issue("/signer_name", "required"));
    }
    let notes = text_opt("/notes", body.notes.as_deref(), 2000)?;
    let at = past_time("/visited_at", body.visited_at)?;
    if body.parts.len() > PARTS_MAX {
        return Err(issue("/parts", "too_many_items"));
    }
    let id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    let ticket = match body.ticket_id {
        Some(ticket) => {
            let ticket = fetch_ticket(&mut tx, ticket, true)
                .await
                .map_err(|_| issue("/ticket_id", "reference_not_found"))?;
            if ticket.customer_id != body.customer_id {
                return Err(issue("/ticket_id", "other_customer"));
            }
            if !matches!(ticket.status.as_str(), "assigned" | "visited") {
                return Err(conflict("/ticket_id", "ticket_not_assigned"));
            }
            Some(ticket)
        }
        None => None,
    };
    check_site(
        &mut tx,
        body.customer_id,
        body.delivery_point_id,
        body.equipment_id,
    )
    .await?;
    sqlx::query(
        "INSERT INTO service_visits (id, workspace_id, ticket_id, customer_id, delivery_point_id, \
             equipment_id, kind, visited_at, visited_by, work_done, outcome, signer_name, \
             signature_file_id, photo_file_id, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $9, $9)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.ticket_id)
    .bind(body.customer_id)
    .bind(body.delivery_point_id)
    .bind(body.equipment_id)
    .bind(kind)
    .bind(at)
    .bind(user)
    .bind(work)
    .bind(&body.outcome)
    .bind(signer)
    .bind(body.signature_file_id)
    .bind(body.photo_file_id)
    .bind(notes)
    .execute(&mut *tx)
    .await
    .map_err(write_error)?;
    for part in &body.parts {
        let name = text_req("/parts/name", &part.name, 200)?;
        let unit = text_opt("/parts/unit", part.unit.as_deref(), 20)?;
        let quantity = part.quantity.unwrap_or(1.0);
        if !quantity.is_finite() || !(0.0001..1e12).contains(&quantity) {
            return Err(issue("/parts/quantity", "out_of_range"));
        }
        let (cost, currency) = money(
            part.unit_cost.as_deref(),
            part.cost_currency.as_deref(),
            "/parts/unit_cost",
        )?;
        sqlx::query(
            "INSERT INTO service_visit_parts (id, workspace_id, visit_id, name, product_id, \
                 quantity, unit, unit_cost, cost_currency, created_by, updated_by) \
             VALUES ($1, $2, $3, $4, $5, $6::numeric, $7, $8::numeric, $9, $10, $10)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(id)
        .bind(name)
        .bind(part.product_id)
        .bind(quantity)
        .bind(unit.unwrap_or_else(|| "count".to_owned()))
        .bind(cost)
        .bind(currency)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(write_error)?;
    }
    if let Some(ticket) = ticket.filter(|t| t.status == "assigned") {
        advance_ticket(&mut tx, ws, user, &ticket, "visited", None, None, None).await?;
    }
    crate::checklists::raise_event(&mut tx, ws, user, "service_visit", Some(user)).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordCreate,
        "service_visit",
        id,
        json!({"kind": kind, "ticket_id": body.ticket_id, "parts": body.parts.len()}),
    )
    .await?;
    let detail = visit_detail(&mut tx, id).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/service-visits/{id}"),
        1,
        &ctx.redacted_json(&detail)?,
    ))
}

// --- routes -------------------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/equipment"), post(equipment_create))
            .route(
                &format!("{WS}/equipment/{{id}}/assign"),
                post(equipment_assign),
            )
            .route(
                &format!("{WS}/equipment/{{id}}/return"),
                post(equipment_return),
            )
            .route(&format!("{WS}/cleaning-plans"), post(cleaningplan_create))
            .route(
                &format!("{WS}/cleaning-plans/{{id}}/records"),
                post(cleaningrecord_create),
            )
            .route(&format!("{WS}/service-tickets"), post(serviceticket_create))
            .route(
                &format!("{WS}/service-tickets/{{id}}/status"),
                post(serviceticket_status),
            )
            .route(
                &format!("{WS}/service-tickets/{{id}}/notes"),
                post(serviceticket_note),
            )
            .route(&format!("{WS}/service-visits"), post(servicevisit_create)),
    );
    let others = Router::new()
        .route(&format!("{WS}/equipment"), get(equipment_list))
        .route(&format!("{WS}/equipment/{{id}}"), get(equipment_get))
        .route(&format!("{WS}/equipment/{{id}}"), patch(equipment_update))
        .route(&format!("{WS}/cleaning-plans"), get(cleaningplan_list))
        .route(
            &format!("{WS}/cleaning-plans/{{id}}"),
            patch(cleaningplan_update),
        )
        .route(
            &format!("{WS}/cleaning-plans/{{id}}/records"),
            get(cleaningrecord_list),
        )
        .route(&format!("{WS}/service-tickets"), get(serviceticket_list))
        .route(
            &format!("{WS}/service-tickets/{{id}}"),
            get(serviceticket_get),
        )
        .route(&format!("{WS}/service-visits"), get(servicevisit_list))
        .route(
            &format!("{WS}/service-visits/{{id}}"),
            get(servicevisit_get),
        );
    crate::authenticated(state, creates.merge(others))
}

// --- registry entry -----------------------------------------------------------------------

mod spec {
    use crate::concurrency::Concurrency::{Append, Optimistic};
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
        ValidationFailed,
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
        PreconditionRequired,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];

    const fn read(id: &'static str) -> OperationSpec {
        file_op(id, Some("service.view"), None, READ)
    }
    const fn create(id: &'static str) -> OperationSpec {
        file_op(id, Some("service.manage"), Some(Append), CREATE)
    }
    const fn update(id: &'static str) -> OperationSpec {
        file_op(id, Some("service.manage"), Some(Optimistic), UPDATE)
    }

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        read("equipment_list"),
        create("equipment_create"),
        read("equipment_get"),
        update("equipment_update"),
        create("equipment_assign"),
        create("equipment_return"),
        read("cleaningplan_list"),
        create("cleaningplan_create"),
        update("cleaningplan_update"),
        read("cleaningrecord_list"),
        create("cleaningrecord_create"),
        read("serviceticket_list"),
        create("serviceticket_create"),
        read("serviceticket_get"),
        create("serviceticket_status"),
        create("serviceticket_note"),
        read("servicevisit_list"),
        create("servicevisit_create"),
        read("servicevisit_get"),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        equipment_list,
        equipment_create,
        equipment_get,
        equipment_update,
        equipment_assign,
        equipment_return,
        cleaningplan_list,
        cleaningplan_create,
        cleaningplan_update,
        cleaningrecord_list,
        cleaningrecord_create,
        serviceticket_list,
        serviceticket_create,
        serviceticket_get,
        serviceticket_status,
        serviceticket_note,
        servicevisit_list,
        servicevisit_create,
        servicevisit_get
    ),
    components(schemas(
        Equipment,
        EquipmentDetail,
        Assignment,
        Handover,
        HandoverResult,
        CleaningPlan,
        CleaningRecord,
        CleaningResult,
        ServiceTicket,
        TicketEvent,
        TicketDetail,
        ServiceVisit,
        VisitPart,
        VisitDetail,
        EquipmentBody,
        AssignBody,
        ReturnBody,
        CleaningPlanBody,
        CleaningRecordBody,
        TicketBody,
        TicketStatusBody,
        TicketNoteBody,
        VisitPartBody,
        VisitBody
    )),
    tags((name = "equipment-service", description = "Customer equipment, line cleaning, service tickets and visits"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "equipment_service",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
