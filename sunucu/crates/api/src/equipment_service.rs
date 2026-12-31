//! Equipment at the customers and the tap service (PS14, #2278, scope v2 section 2.17,
//! migrations 0308 and 0319).
//!
//! An equipment card is at one customer at a time. Each handover (out and back) has a record with
//! a signature, or with the reason why there is none (for example the first inventory of old
//! equipment). A line cleaning plan has an interval; the next day follows from the last cleaning.
//! A service ticket goes `open`, `assigned`, `visited`, `resolved`, `closed`. A visit takes it to
//! `visited`. The signature of the customer closes the visit: it and its files stay as they are.
//!
//! Who sees what (section 7): field sales works with the records of its own customers. It sees
//! every equipment card, but not at which other customer it is. A role that only reads gets no
//! address, signer, free text about the place, or file. The names of people and the free
//! text go into the audit chain only as "changed" (ADR-0007 rule 5.5).

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, patch, post},
};
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{Concurrency, check_if_match, record_response},
    context::RequestContext,
    customers::{self, audit_masked, check_person, one_of, own_only, require_customer},
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue, MergePatch},
    library::{created_response, id_cursor, issue, not_found, paging, sqlstate, workspace},
    pagination::{ListParams, Page},
    purchase_orders::next_number,
    recipe_org::conflict,
    tank_plan::today,
    trade_master::{constraint_error, done, optional, patched, text},
};

const VIEW_PERMISSION: &str = "service.view";
const MANAGE_PERMISSION: &str = "service.manage";

/// Attachment record kinds: the photos and signatures of a card and of a visit.
pub(crate) const EQUIPMENT_FILES: &str = "customer_equipment";
pub(crate) const VISIT_FILES: &str = "service_visit";

const KINDS: &[&str] = &["cooler", "tower", "tap", "co2_cylinder", "regulator"];
const STATUSES: &[&str] = &["in_stock", "assigned", "maintenance", "retired", "lost"];
/// The statuses of a card that is at no customer.
const FREE_STATUSES: &[&str] = &["in_stock", "maintenance", "retired", "lost"];
const TICKET_STATUSES: &[&str] = &["open", "assigned", "visited", "resolved", "closed"];
const MAX_PARTS: usize = 50;
const MAX_PLANS: usize = 50;
const MAX_CALENDAR_DAYS: i64 = 92;

// --- representations ---------------------------------------------------------------------

/// Where an equipment is.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct EquipmentPlace {
    /// Identifier of the assignment.
    pub assignment_id: Uuid,
    /// Customer.
    pub customer_id: Uuid,
    /// Name of the customer.
    pub customer_name: String,
    /// Delivery point.
    pub delivery_point_id: Option<Uuid>,
    /// Name of the delivery point.
    pub delivery_point_name: Option<String>,
    /// Since when.
    pub assigned_at: DateTime<Utc>,
    /// When it came back.
    pub returned_at: Option<DateTime<Utc>>,
}

/// An equipment card.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct CustomerEquipment {
    /// Identifier.
    pub id: Uuid,
    /// `cooler`, `tower`, `tap`, `co2_cylinder` or `regulator`.
    pub kind: String,
    /// Code, unique in the workspace.
    pub code: String,
    /// Name or model.
    pub name: String,
    /// Serial number, unique in the kind.
    pub serial_number: Option<String>,
    /// Text of the QR label.
    pub qr_code: String,
    /// `in_stock`, `assigned`, `maintenance`, `retired` or `lost`.
    pub status: String,
    /// Notes.
    pub notes: Option<String>,
    /// Version (`ETag`).
    pub version: i64,
    /// The customer that has it now; `null` when it is at none, and for field sales when it is
    /// at a customer of somebody else.
    #[sqlx(skip)]
    pub place: Option<EquipmentPlace>,
}

/// The record of a handover.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct EquipmentHandover {
    /// Identifier.
    pub id: Uuid,
    /// The assignment.
    pub assignment_id: Uuid,
    /// `assign` or `return`.
    pub kind: String,
    /// `ZT-YYYY-NNNNN`.
    pub record_number: String,
    /// Time.
    pub handed_over_at: DateTime<Utc>,
    /// Condition of the equipment.
    pub condition: Option<String>,
    /// Who signed at the customer.
    pub signer_name: Option<String>,
    /// Attachment with the signature.
    pub signature_file_id: Option<Uuid>,
    /// Why there is no signature.
    pub unsigned_reason: Option<String>,
    /// Attachment with a photo.
    pub photo_file_id: Option<Uuid>,
    /// Who made the record.
    pub created_by: Option<Uuid>,
}

/// An equipment card with its history.
#[derive(Debug, Serialize, ToSchema)]
pub struct EquipmentDetail {
    /// The card.
    #[serde(flatten)]
    pub equipment: CustomerEquipment,
    /// The customers that had it, newest first. Field sales sees only its own customers.
    pub assignments: Vec<EquipmentPlace>,
    /// Their handover records, newest first.
    pub handovers: Vec<EquipmentHandover>,
}

/// Body of an equipment card.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewCustomerEquipment {
    /// `cooler`, `tower`, `tap`, `co2_cylinder` or `regulator`.
    pub kind: String,
    /// 1 to 100 characters.
    pub code: String,
    /// 1 to 200 characters.
    pub name: String,
    /// Up to 100 characters.
    pub serial_number: Option<String>,
    /// Text of a label that exists. Default, and for `null` in a change (a damaged label): the
    /// server makes a new one.
    pub qr_code: Option<String>,
    /// `in_stock` (default), `maintenance`, `retired` or `lost`. An assigned equipment does not
    /// change it: `assign` and `return` do.
    #[serde(default = "in_stock")]
    pub status: String,
    /// Up to 2000 characters.
    pub notes: Option<String>,
}

fn in_stock() -> String {
    "in_stock".to_owned()
}

const EQUIPMENT_FIELDS: &[&str] = &[
    "kind",
    "code",
    "name",
    "serial_number",
    "qr_code",
    "status",
    "notes",
];

/// Body that gives an equipment to a customer. Add the signature and the photo to the card as
/// attachments (`customer_equipment`) before.
#[derive(Debug, Deserialize, ToSchema)]
pub struct EquipmentAssignment {
    /// Customer.
    pub customer_id: Uuid,
    /// Delivery point of the customer.
    pub delivery_point_id: Option<Uuid>,
    /// The record.
    #[serde(flatten)]
    pub handover: NewHandover,
}

/// Body that takes an equipment back.
#[derive(Debug, Deserialize, ToSchema)]
pub struct EquipmentReturn {
    /// `in_stock` (default), `maintenance`, `retired` or `lost`.
    #[serde(default = "in_stock")]
    pub status: String,
    /// The record.
    #[serde(flatten)]
    pub handover: NewHandover,
}

/// The record of a handover: a signature with the name of the person, or the reason for none.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewHandover {
    /// Default: now. Not in the future. An old day is for the first inventory.
    pub handed_over_at: Option<DateTime<Utc>>,
    /// Condition of the equipment, up to 2000 characters.
    pub condition: Option<String>,
    /// Who signs, 1 to 200 characters. Necessary with a signature.
    pub signer_name: Option<String>,
    /// Uploaded attachment of this card.
    pub signature_file_id: Option<Uuid>,
    /// 1 to 500 characters. Necessary without a signature.
    pub unsigned_reason: Option<String>,
    /// Uploaded attachment of this card.
    pub photo_file_id: Option<Uuid>,
}

/// A line cleaning plan.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct CleaningPlan {
    /// Identifier.
    pub id: Uuid,
    /// Name of the line.
    pub name: String,
    /// Customer.
    pub customer_id: Uuid,
    /// Name of the customer.
    pub customer_name: String,
    /// Delivery point.
    pub delivery_point_id: Option<Uuid>,
    /// Name of the delivery point.
    pub delivery_point_name: Option<String>,
    /// Equipment at the customer.
    pub equipment_id: Option<Uuid>,
    /// Days between two cleanings.
    pub interval_days: i32,
    /// The day of the first cleaning.
    pub starts_on: NaiveDate,
    /// The last cleaning.
    pub last_cleaned_on: Option<NaiveDate>,
    /// The day of the next cleaning.
    pub next_due_on: NaiveDate,
    /// The next cleaning is late. A plan that is not active is never late.
    pub overdue: bool,
    /// A plan that is not used gets `false`.
    pub active: bool,
    /// Notes.
    pub notes: Option<String>,
    /// Version (`ETag`).
    pub version: i64,
}

/// Body of a line cleaning plan.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewCleaningPlan {
    /// 1 to 200 characters.
    pub name: String,
    /// Customer. It does not change.
    pub customer_id: Uuid,
    /// Delivery point of the customer.
    pub delivery_point_id: Option<Uuid>,
    /// Equipment that is at the customer.
    pub equipment_id: Option<Uuid>,
    /// 1 to 365 days.
    pub interval_days: i32,
    /// The day of the first cleaning.
    pub starts_on: NaiveDate,
    /// Default: true.
    #[serde(default = "yes")]
    pub active: bool,
    /// Up to 2000 characters.
    pub notes: Option<String>,
}

fn yes() -> bool {
    true
}

const PLAN_FIELDS: &[&str] = &[
    "name",
    "delivery_point_id",
    "equipment_id",
    "interval_days",
    "starts_on",
    "active",
    "notes",
];

/// Body of a cleaning without a visit record.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewCleaning {
    /// Default: today. Not in the future.
    pub cleaned_on: Option<NaiveDate>,
    /// Up to 2000 characters.
    pub notes: Option<String>,
}

/// A service ticket.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ServiceTicket {
    /// Identifier.
    pub id: Uuid,
    /// `SR-YYYY-NNNNN`.
    pub ticket_number: String,
    /// Customer.
    pub customer_id: Uuid,
    /// Name of the customer.
    pub customer_name: String,
    /// Delivery point.
    pub delivery_point_id: Option<Uuid>,
    /// Name of the delivery point.
    pub delivery_point_name: Option<String>,
    /// Address of the delivery point, else of the customer.
    pub address: Option<String>,
    /// Equipment.
    pub equipment_id: Option<Uuid>,
    /// Code of the equipment.
    pub equipment_code: Option<String>,
    /// `open`, `assigned`, `visited`, `resolved` or `closed`.
    pub status: String,
    /// Subject.
    pub subject: String,
    /// What is wrong.
    pub description: Option<String>,
    /// Technician.
    pub assigned_to: Option<Uuid>,
    /// Planned day of the visit.
    pub planned_on: Option<NaiveDate>,
    /// When the ticket was opened.
    pub created_at: DateTime<Utc>,
    /// Who opened it.
    pub created_by: Option<Uuid>,
    /// Version (`ETag`).
    pub version: i64,
}

/// A step of a ticket.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct TicketEvent {
    /// The status after the step.
    pub status: String,
    /// Technician of an `assigned` step.
    pub assigned_to: Option<Uuid>,
    /// Note.
    pub note: Option<String>,
    /// Time.
    pub created_at: DateTime<Utc>,
    /// Who took the step.
    pub created_by: Option<Uuid>,
}

/// A ticket with its steps and visits.
#[derive(Debug, Serialize, ToSchema)]
pub struct TicketDetail {
    /// The ticket.
    #[serde(flatten)]
    pub ticket: ServiceTicket,
    /// Steps, oldest first.
    pub events: Vec<TicketEvent>,
    /// Visits, oldest first.
    pub visits: Vec<ServiceVisit>,
}

/// Body of a service ticket.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewServiceTicket {
    /// Customer. It does not change.
    pub customer_id: Uuid,
    /// Delivery point of the customer.
    pub delivery_point_id: Option<Uuid>,
    /// Equipment that is at the customer.
    pub equipment_id: Option<Uuid>,
    /// 1 to 200 characters.
    pub subject: String,
    /// Up to 4000 characters.
    pub description: Option<String>,
    /// Planned day of the visit.
    pub planned_on: Option<NaiveDate>,
}

const TICKET_FIELDS: &[&str] = &[
    "delivery_point_id",
    "equipment_id",
    "subject",
    "description",
    "planned_on",
];

/// Body of a step of a ticket. A visit record takes the ticket to `visited`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct TicketStep {
    /// `assigned` (also for another technician, until the ticket is resolved), `resolved` or
    /// `closed`.
    pub status: String,
    /// Active member. Necessary for `assigned`; field sales gives only itself.
    pub assigned_to: Option<Uuid>,
    /// Up to 2000 characters. Necessary for `resolved` (what solved it).
    pub note: Option<String>,
}

/// A part that a visit used.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct VisitPart {
    /// 1 to 200 characters.
    pub name: String,
    /// More than zero.
    pub quantity: f64,
    /// 1 to 20 characters.
    pub unit: String,
}

/// A visit. Its photos are attachments (`service_visit`).
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ServiceVisit {
    /// Identifier.
    pub id: Uuid,
    /// Ticket; `null` for a planned visit.
    pub ticket_id: Option<Uuid>,
    /// Customer.
    pub customer_id: Uuid,
    /// Name of the customer.
    pub customer_name: String,
    /// Equipment.
    pub equipment_id: Option<Uuid>,
    /// Time of the visit.
    pub visited_at: DateTime<Utc>,
    /// Who was there.
    pub visited_by: Option<Uuid>,
    /// What was done.
    pub work_done: String,
    /// Who signed at the customer.
    pub signer_name: Option<String>,
    /// Attachment with the signature.
    pub signature_file_id: Option<Uuid>,
    /// When the customer signed. The visit does not change after that.
    pub signed_at: Option<DateTime<Utc>>,
    /// Version (`ETag`).
    pub version: i64,
    /// Parts.
    #[sqlx(skip)]
    pub parts: Vec<VisitPart>,
    /// Cleaning plans that the visit did.
    pub cleaned_plan_ids: Vec<Uuid>,
}

/// Body of a visit.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewServiceVisit {
    /// Ticket in status `assigned` or `visited`. It gives the customer.
    pub ticket_id: Option<Uuid>,
    /// Customer. Necessary without a ticket.
    pub customer_id: Option<Uuid>,
    /// Equipment that is at the customer. Default: the equipment of the ticket.
    pub equipment_id: Option<Uuid>,
    /// Default: now. Not in the future.
    pub visited_at: Option<DateTime<Utc>>,
    /// 1 to 4000 characters.
    pub work_done: String,
    /// Up to 50 parts.
    #[serde(default)]
    pub parts: Vec<VisitPart>,
    /// Active cleaning plans of the customer that this visit did, up to 50.
    #[serde(default)]
    pub cleaned_plan_ids: Vec<Uuid>,
}

const VISIT_FIELDS: &[&str] = &["work_done", "parts"];

/// The fields of a visit that can change until the customer signs.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct VisitChange {
    /// 1 to 4000 characters.
    pub work_done: String,
    /// Up to 50 parts.
    pub parts: Vec<VisitPart>,
}

/// The signature of the customer.
#[derive(Debug, Deserialize, ToSchema)]
pub struct VisitSignature {
    /// 1 to 200 characters.
    pub signer_name: String,
    /// Uploaded attachment of this visit.
    pub signature_file_id: Uuid,
}

/// A row of the service calendar.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ServiceCalendarItem {
    /// `ticket` or `cleaning`.
    pub kind: String,
    /// Ticket or cleaning plan.
    pub id: Uuid,
    /// The day.
    pub day: NaiveDate,
    /// Subject of the ticket or name of the plan.
    pub title: String,
    /// Customer.
    pub customer_id: Uuid,
    /// Name of the customer.
    pub customer_name: String,
    /// Technician of a ticket.
    pub assigned_to: Option<Uuid>,
    /// The day is past.
    pub overdue: bool,
}

/// A row of the service history of a customer.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ServiceHistoryItem {
    /// `assign`, `return`, `ticket`, `visit` or `cleaning`.
    pub kind: String,
    /// Handover, ticket, visit or cleaning record.
    pub id: Uuid,
    /// The day of the event; the rows are in the order in which they were saved.
    pub occurred_at: DateTime<Utc>,
    /// Number of the handover or the ticket.
    pub number: Option<String>,
    /// Code of the equipment, subject, work done or name of the plan.
    pub title: String,
    /// Equipment.
    pub equipment_id: Option<Uuid>,
}

/// Filter of the equipment list.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct EquipmentFilter {
    /// Text in the code, name or serial number (case blind).
    pub q: Option<String>,
    /// Exact text of a scanned label.
    pub qr_code: Option<String>,
    /// Only this kind.
    pub kind: Option<String>,
    /// Only this status.
    pub status: Option<String>,
    /// Only what this customer has now.
    pub customer_id: Option<Uuid>,
}

/// Filter of the cleaning plans.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct CleaningFilter {
    /// Only this customer.
    pub customer_id: Option<Uuid>,
    /// Only late plans, or only plans that are not late.
    pub overdue: Option<bool>,
    /// Only active or only not active plans.
    pub active: Option<bool>,
}

/// Filter of the tickets.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct TicketFilter {
    /// Text in the number or subject (case blind).
    pub q: Option<String>,
    /// Only this status.
    pub status: Option<String>,
    /// Only this customer.
    pub customer_id: Option<Uuid>,
    /// Only this equipment.
    pub equipment_id: Option<Uuid>,
    /// Only this technician.
    pub assigned_to: Option<Uuid>,
}

/// Filter of the visits.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct VisitFilter {
    /// Only this customer.
    pub customer_id: Option<Uuid>,
    /// Only this equipment.
    pub equipment_id: Option<Uuid>,
}

/// The days of the calendar.
#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct CalendarRange {
    /// First day.
    pub from: NaiveDate,
    /// Last day, at most 92 days later.
    pub until: NaiveDate,
}

// --- shared checks -----------------------------------------------------------------------

/// The customer exists and the caller may use it.
async fn check_customer(tx: &mut PgConnection, ctx: &RequestContext, id: Uuid) -> ApiResult<()> {
    require_customer(tx, ctx, id)
        .await
        .map_err(|_| issue("/customer_id", "reference_not_found"))
}

async fn check_point(tx: &mut PgConnection, customer: Uuid, point: Option<Uuid>) -> ApiResult<()> {
    let Some(point) = point else { return Ok(()) };
    let known: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM customer_delivery_points \
         WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL)",
    )
    .bind(point)
    .bind(customer)
    .fetch_one(tx)
    .await?;
    if known {
        Ok(())
    } else {
        Err(issue("/delivery_point_id", "reference_not_found"))
    }
}

/// The equipment is at the customer now.
async fn check_at_customer(
    tx: &mut PgConnection,
    customer: Uuid,
    equipment: Option<Uuid>,
) -> ApiResult<()> {
    let Some(equipment) = equipment else {
        return Ok(());
    };
    let there: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM customer_equipment_assignments \
         WHERE equipment_id = $1 AND customer_id = $2 AND returned_at IS NULL \
           AND deleted_at IS NULL)",
    )
    .bind(equipment)
    .bind(customer)
    .fetch_one(tx)
    .await?;
    if there {
        Ok(())
    } else {
        Err(issue("/equipment_id", "not_at_customer"))
    }
}

/// The file is an uploaded attachment of the record.
async fn check_file(
    tx: &mut PgConnection,
    field: &str,
    file: Option<Uuid>,
    (kind, record): (&str, Uuid),
) -> ApiResult<()> {
    let Some(file) = file else { return Ok(()) };
    // The lock keeps the file until the record that names it is saved.
    let found: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM attachments WHERE id = $1 AND record_kind = $2 AND record_id = $3 \
           AND uploaded_at IS NOT NULL AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(file)
    .bind(kind)
    .bind(record)
    .fetch_optional(tx)
    .await?;
    found
        .map(|_| ())
        .ok_or_else(|| issue(field, "reference_not_found"))
}

/// A time that is given and not in the future, else now.
fn past(field: &str, at: Option<DateTime<Utc>>) -> ApiResult<DateTime<Utc>> {
    let now = Utc::now();
    match at {
        // The clock of a phone can be a little fast.
        Some(t) if t > now + chrono::Duration::minutes(5) => Err(issue(field, "out_of_range")),
        Some(t) => Ok(t.min(now)),
        None => Ok(now),
    }
}

// --- files -------------------------------------------------------------------------------

/// Whether the caller works with the customers. A role that only reads gets no address, name of a
/// signer, free text about the place, or file, as in the customers and the shipments.
fn sees_personal(ctx: &RequestContext) -> bool {
    ctx.has_permission(MANAGE_PERMISSION)
        || ctx.has_permission(customers::MANAGE_PERMISSION)
        || ctx.has_permission(customers::OFFICE_PERMISSION)
}

impl ServiceTicket {
    fn hide_personal(&mut self) {
        self.address = None;
        self.description = None;
    }
}

impl ServiceVisit {
    fn hide_personal(&mut self) {
        self.signer_name = None;
        self.signature_file_id = None;
    }
}

impl TicketDetail {
    fn hide_personal(&mut self) {
        self.ticket.hide_personal();
        for event in &mut self.events {
            event.note = None;
        }
        for visit in &mut self.visits {
            visit.hide_personal();
        }
    }
}

impl EquipmentDetail {
    fn hide_personal(&mut self) {
        for record in &mut self.handovers {
            record.signer_name = None;
            record.signature_file_id = None;
            record.unsigned_reason = None;
            record.photo_file_id = None;
        }
    }
}

/// Which service files the caller lists: any at all, and only those of the customers of this user.
pub(crate) fn file_access(ctx: &RequestContext) -> (bool, Option<Uuid>) {
    (
        ctx.has_permission(VIEW_PERMISSION) && sees_personal(ctx),
        own_only(ctx),
    )
}

/// Who may read a file of a card or a visit.
pub(crate) async fn check_file_read(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    kind: &str,
    record: Uuid,
    file: Uuid,
) -> ApiResult<()> {
    ctx.require(VIEW_PERMISSION)?;
    if !sees_personal(ctx) {
        return Err(ApiError::new(ErrorCode::Forbidden));
    }
    if kind == VISIT_FILES {
        return visit(tx, record, own_only(ctx), false).await.map(|_| ());
    }
    let foreign: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM customer_equipment_handovers h \
             JOIN customer_equipment_assignments a ON a.id = h.assignment_id \
             JOIN customers k ON k.id = a.customer_id \
             WHERE $1 IN (h.signature_file_id, h.photo_file_id) \
               AND $2::uuid IS NOT NULL AND k.sales_rep_id IS DISTINCT FROM $2)",
    )
    .bind(file)
    .bind(own_only(ctx))
    .fetch_one(tx)
    .await?;
    if foreign { Err(not_found()) } else { Ok(()) }
}

/// Who may add, confirm or delete a file. The files of a signed visit and the files that a
/// handover record names stay. `file` is `None` for a new one.
pub(crate) async fn check_file_change(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    kind: &str,
    record: Uuid,
    file: Option<Uuid>,
) -> ApiResult<()> {
    ctx.require(MANAGE_PERMISSION)?;
    if kind == VISIT_FILES {
        let row = visit(tx, record, own_only(ctx), true).await?;
        return if row.signed_at.is_some() {
            Err(conflict("/record_id", "record_closed"))
        } else {
            Ok(())
        };
    }
    let card = equipment(tx, ctx, record, false).await?;
    check_mine(&card)?;
    let Some(file) = file else { return Ok(()) };
    // The same lock as `check_file`: the file is free or a record names it, not in between.
    sqlx::query("SELECT id FROM attachments WHERE id = $1 FOR UPDATE")
        .bind(file)
        .execute(&mut *tx)
        .await?;
    let used: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM customer_equipment_handovers \
         WHERE $1 IN (signature_file_id, photo_file_id))",
    )
    .bind(file)
    .fetch_one(tx)
    .await?;
    if used {
        Err(conflict("/record_id", "record_closed"))
    } else {
        Ok(())
    }
}

// --- equipment rows ----------------------------------------------------------------------

const EQUIPMENT_PERSONAL: &[&str] = &["notes", "condition", "signer_name", "unsigned_reason"];

const EQUIPMENT_COLUMNS: &str =
    "e.id, e.kind, e.code, e.name, e.serial_number, e.qr_code, e.status, e.notes, e.version";

/// Assignments; `$1` narrows them to the customers of a user.
const PLACE_SELECT: &str = "SELECT a.equipment_id, a.id AS assignment_id, a.customer_id, \
     k.legal_name AS customer_name, a.delivery_point_id, d.name AS delivery_point_name, \
     a.assigned_at, a.returned_at \
     FROM customer_equipment_assignments a JOIN customers k ON k.id = a.customer_id \
     LEFT JOIN customer_delivery_points d ON d.id = a.delivery_point_id \
     WHERE a.deleted_at IS NULL AND ($1::uuid IS NULL OR k.sales_rep_id = $1) \
       AND a.equipment_id = ANY($2)";

#[derive(FromRow)]
struct PlaceRow {
    equipment_id: Uuid,
    #[sqlx(flatten)]
    place: EquipmentPlace,
}

async fn places_of(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    cards: &mut [CustomerEquipment],
) -> ApiResult<()> {
    let ids: Vec<Uuid> = cards.iter().map(|c| c.id).collect();
    let sql = sqlx::AssertSqlSafe(format!("{PLACE_SELECT} AND a.returned_at IS NULL"));
    let rows: Vec<PlaceRow> = sqlx::query_as(sql)
        .bind(own_only(ctx))
        .bind(&ids)
        .fetch_all(tx)
        .await?;
    for row in rows {
        if let Some(c) = cards.iter_mut().find(|c| c.id == row.equipment_id) {
            c.place = Some(row.place);
        }
    }
    Ok(())
}

async fn equipment(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
    lock: bool,
) -> ApiResult<CustomerEquipment> {
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {EQUIPMENT_COLUMNS} FROM customer_equipment e \
         WHERE e.id = $1 AND e.deleted_at IS NULL{}",
        if lock { " FOR UPDATE" } else { "" }
    ));
    let mut row: CustomerEquipment = sqlx::query_as(sql)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    places_of(tx, ctx, std::slice::from_mut(&mut row)).await?;
    Ok(row)
}

/// Field sales does not change an equipment that is at a customer of somebody else.
fn check_mine(card: &CustomerEquipment) -> ApiResult<()> {
    if card.status == "assigned" && card.place.is_none() {
        Err(ApiError::new(ErrorCode::Forbidden))
    } else {
        Ok(())
    }
}

async fn equipment_detail(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
) -> ApiResult<EquipmentDetail> {
    let card = equipment(tx, ctx, id, false).await?;
    let sql = sqlx::AssertSqlSafe(format!(
        "{PLACE_SELECT} ORDER BY a.assigned_at DESC, a.id DESC"
    ));
    let assignments: Vec<PlaceRow> = sqlx::query_as(sql)
        .bind(own_only(ctx))
        .bind(vec![id])
        .fetch_all(&mut *tx)
        .await?;
    let assignments: Vec<EquipmentPlace> = assignments.into_iter().map(|r| r.place).collect();
    let ids: Vec<Uuid> = assignments.iter().map(|a| a.assignment_id).collect();
    let handovers = sqlx::query_as(
        "SELECT id, assignment_id, kind, record_number, handed_over_at, condition, signer_name, \
             signature_file_id, unsigned_reason, photo_file_id, created_by \
         FROM customer_equipment_handovers WHERE assignment_id = ANY($1) \
         ORDER BY handed_over_at DESC, id DESC",
    )
    .bind(&ids)
    .fetch_all(tx)
    .await?;
    Ok(EquipmentDetail {
        equipment: card,
        assignments,
        handovers,
    })
}

/// The audit value: the place shows the customer only as an identifier.
fn equipment_value(card: &CustomerEquipment, handover: Option<Value>) -> Value {
    let mut value = json!(card);
    value["place"] = json!(card.place.as_ref().map(|p| json!({
        "assignment_id": p.assignment_id, "customer_id": p.customer_id,
        "delivery_point_id": p.delivery_point_id, "assigned_at": p.assigned_at
    })));
    if let (Some(fields), Some(Value::Object(extra))) = (value.as_object_mut(), handover) {
        fields.extend(extra.into_iter().filter(|(_, v)| !v.is_null()));
    }
    value
}

async fn audit_equipment(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    before: Option<&CustomerEquipment>,
    after: &CustomerEquipment,
    handover: Option<Value>,
) -> ApiResult<()> {
    audit_masked(
        tx,
        ctx,
        (workspace(ctx)?, after.id),
        ("customer_equipment", EQUIPMENT_PERSONAL),
        before.map(|b| equipment_value(b, None)).as_ref(),
        &equipment_value(after, handover),
    )
    .await
}

fn equipment_constraint(e: sqlx::Error) -> ApiError {
    let name = e
        .as_database_error()
        .and_then(sqlx::error::DatabaseError::constraint)
        .unwrap_or_default();
    if sqlstate(&e).as_deref() == Some("23505") {
        if name.contains("qr") {
            return conflict("/qr_code", "duplicate");
        }
        if name.contains("serial") {
            return conflict("/serial_number", "duplicate");
        }
    }
    constraint_error(e)
}

fn check_equipment(body: &mut NewCustomerEquipment, allowed: &[&str]) -> ApiResult<()> {
    let mut issues = Vec::new();
    if !KINDS.contains(&body.kind.as_str()) {
        issues.push(FieldIssue::new("/kind", "invalid_value"));
    }
    if !allowed.contains(&body.status.as_str()) {
        issues.push(FieldIssue::new("/status", "invalid_value"));
    }
    text(&mut issues, "/code", &body.code, 100);
    text(&mut issues, "/name", &body.name, 200);
    if let Some(serial) = &body.serial_number {
        text(&mut issues, "/serial_number", serial, 100);
    }
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    let qr = body
        .qr_code
        .get_or_insert_with(|| format!("EQ-{}", Uuid::new_v4().simple()));
    text(&mut issues, "/qr_code", qr, 100);
    done(issues)
}

fn check_handover(body: &NewHandover) -> ApiResult<DateTime<Utc>> {
    let mut issues = Vec::new();
    optional(&mut issues, "/condition", body.condition.as_deref(), 2000);
    if let Some(name) = &body.signer_name {
        text(&mut issues, "/signer_name", name, 200);
    }
    match (&body.signature_file_id, &body.unsigned_reason) {
        (Some(_), None) if body.signer_name.is_none() => {
            issues.push(FieldIssue::new("/signer_name", "required"));
        }
        (Some(_), Some(_)) => {
            issues.push(FieldIssue::new("/unsigned_reason", "invalid_value"));
        }
        (None, None) => issues.push(FieldIssue::new("/signature_file_id", "required")),
        (None, Some(reason)) => text(&mut issues, "/unsigned_reason", reason, 500),
        (Some(_), None) => {}
    }
    done(issues)?;
    past("/handed_over_at", body.handed_over_at)
}

/// Saves the record of a handover and gives its audit fields.
async fn save_handover(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    card: Uuid,
    (assignment, kind): (Uuid, &str),
    body: &NewHandover,
    at: DateTime<Utc>,
) -> ApiResult<Value> {
    let ws = workspace(ctx)?;
    let record = (EQUIPMENT_FILES, card);
    check_file(tx, "/signature_file_id", body.signature_file_id, record).await?;
    check_file(tx, "/photo_file_id", body.photo_file_id, record).await?;
    // A signature is for one record.
    let used: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM customer_equipment_handovers WHERE signature_file_id = $1)",
    )
    .bind(body.signature_file_id)
    .fetch_one(&mut *tx)
    .await?;
    if used {
        return Err(conflict("/signature_file_id", "already_used"));
    }
    let number = next_number(
        &mut *tx,
        ws,
        ("equipment_handover", "ZT"),
        Utc::now().date_naive(),
    )
    .await?;
    sqlx::query(
        "INSERT INTO customer_equipment_handovers (id, workspace_id, assignment_id, kind, \
             record_number, handed_over_at, condition, signer_name, signature_file_id, \
             unsigned_reason, photo_file_id, created_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(assignment)
    .bind(kind)
    .bind(&number)
    .bind(at)
    .bind(&body.condition)
    .bind(body.signer_name.as_deref().map(str::trim))
    .bind(body.signature_file_id)
    .bind(body.unsigned_reason.as_deref().map(str::trim))
    .bind(body.photo_file_id)
    .bind(ctx.identity.user_id)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(
        json!({"record_number": number, "handed_over_at": at, "condition": body.condition,
        "signer_name": body.signer_name, "signature_file_id": body.signature_file_id,
        "unsigned_reason": body.unsigned_reason, "photo_file_id": body.photo_file_id}),
    )
}

// --- cleaning rows -----------------------------------------------------------------------

/// Cleaning plans; `$1` narrows them to the customers of a user, `$2` is today.
const PLAN_SELECT: &str = "SELECT p.id, p.name, p.customer_id, k.legal_name AS customer_name, \
     p.delivery_point_id, d.name AS delivery_point_name, p.equipment_id, p.interval_days, \
     p.starts_on, p.last_cleaned_on, p.next_due_on, \
     (p.active AND p.next_due_on < $2) AS overdue, p.active, p.notes, p.version \
     FROM line_cleaning_plans p JOIN customers k ON k.id = p.customer_id \
     LEFT JOIN customer_delivery_points d ON d.id = p.delivery_point_id \
     WHERE p.deleted_at IS NULL AND ($1::uuid IS NULL OR k.sales_rep_id = $1)";

async fn cleaning_plan(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
    lock: bool,
) -> ApiResult<CleaningPlan> {
    let today = today(&mut *tx, workspace(ctx)?).await?;
    let lock = if lock { " FOR UPDATE OF p" } else { "" };
    let sql = sqlx::AssertSqlSafe(format!("{PLAN_SELECT} AND p.id = $3{lock}"));
    sqlx::query_as(sql)
        .bind(own_only(ctx))
        .bind(today)
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

async fn audit_plan(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    before: Option<&CleaningPlan>,
    after: &CleaningPlan,
) -> ApiResult<()> {
    audit_masked(
        tx,
        ctx,
        (workspace(ctx)?, after.id),
        (
            "line_cleaning_plan",
            &["customer_name", "delivery_point_name", "notes"],
        ),
        before,
        after,
    )
    .await
}

fn check_plan(body: &NewCleaningPlan) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/name", &body.name, 200);
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    if !(1..=365).contains(&body.interval_days) {
        issues.push(FieldIssue::new("/interval_days", "out_of_range"));
    }
    done(issues)
}

/// Saves a cleaning of a plan that the caller has locked.
async fn clean(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    plan: &CleaningPlan,
    (day, visit): (NaiveDate, Option<Uuid>),
    notes: Option<&str>,
) -> ApiResult<CleaningPlan> {
    sqlx::query(
        "INSERT INTO line_cleaning_records (id, workspace_id, plan_id, visit_id, cleaned_on, \
             notes, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(Uuid::now_v7())
    .bind(workspace(ctx)?)
    .bind(plan.id)
    .bind(visit)
    .bind(day)
    .bind(notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = cleaning_plan(tx, ctx, plan.id, false).await?;
    audit_plan(tx, ctx, Some(plan), &row).await?;
    Ok(row)
}

// --- ticket and visit rows ---------------------------------------------------------------

const TICKET_PERSONAL: &[&str] = &[
    "customer_name",
    "delivery_point_name",
    "address",
    "subject",
    "description",
];
const VISIT_PERSONAL: &[&str] = &["customer_name", "work_done", "signer_name"];

/// Tickets; `$1` narrows them to the customers of a user.
const TICKET_SELECT: &str = "SELECT t.id, t.ticket_number, t.customer_id, \
     k.legal_name AS customer_name, t.delivery_point_id, d.name AS delivery_point_name, \
     CASE WHEN d.id IS NULL THEN k.address ELSE d.address END AS address, t.equipment_id, \
     e.code AS equipment_code, t.status, t.subject, t.description, t.assigned_to, t.planned_on, \
     t.created_at, t.created_by, t.version \
     FROM service_tickets t JOIN customers k ON k.id = t.customer_id \
     LEFT JOIN customer_delivery_points d ON d.id = t.delivery_point_id \
     LEFT JOIN customer_equipment e ON e.id = t.equipment_id \
     WHERE t.deleted_at IS NULL AND ($1::uuid IS NULL OR k.sales_rep_id = $1)";

/// Visits; `$1` narrows them to the customers of a user.
const VISIT_SELECT: &str = "SELECT v.id, v.ticket_id, v.customer_id, \
     k.legal_name AS customer_name, v.equipment_id, v.visited_at, v.visited_by, v.work_done, \
     v.signer_name, v.signature_file_id, v.signed_at, v.version, \
     ARRAY(SELECT r.plan_id FROM line_cleaning_records r WHERE r.visit_id = v.id ORDER BY r.id) \
         AS cleaned_plan_ids \
     FROM service_visits v JOIN customers k ON k.id = v.customer_id \
     WHERE v.deleted_at IS NULL AND ($1::uuid IS NULL OR k.sales_rep_id = $1)";

async fn ticket(
    tx: &mut PgConnection,
    id: Uuid,
    own: Option<Uuid>,
    lock: bool,
) -> ApiResult<ServiceTicket> {
    let lock = if lock { " FOR UPDATE OF t" } else { "" };
    let sql = sqlx::AssertSqlSafe(format!("{TICKET_SELECT} AND t.id = $2{lock}"));
    sqlx::query_as(sql)
        .bind(own)
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

async fn parts_of(tx: &mut PgConnection, visits: &mut [ServiceVisit]) -> ApiResult<()> {
    #[derive(FromRow)]
    struct Row {
        visit_id: Uuid,
        #[sqlx(flatten)]
        part: VisitPart,
    }
    let ids: Vec<Uuid> = visits.iter().map(|v| v.id).collect();
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT visit_id, name, quantity::float8 AS quantity, unit FROM service_visit_parts \
         WHERE visit_id = ANY($1) ORDER BY line_no",
    )
    .bind(&ids)
    .fetch_all(tx)
    .await?;
    for row in rows {
        if let Some(v) = visits.iter_mut().find(|v| v.id == row.visit_id) {
            v.parts.push(row.part);
        }
    }
    Ok(())
}

async fn visit(
    tx: &mut PgConnection,
    id: Uuid,
    own: Option<Uuid>,
    lock: bool,
) -> ApiResult<ServiceVisit> {
    let lock = if lock { " FOR UPDATE OF v" } else { "" };
    let sql = sqlx::AssertSqlSafe(format!("{VISIT_SELECT} AND v.id = $2{lock}"));
    let mut row: ServiceVisit = sqlx::query_as(sql)
        .bind(own)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    parts_of(tx, std::slice::from_mut(&mut row)).await?;
    Ok(row)
}

async fn ticket_detail(tx: &mut PgConnection, ticket: ServiceTicket) -> ApiResult<TicketDetail> {
    let events = sqlx::query_as(
        "SELECT status, assigned_to, note, created_at, created_by FROM service_ticket_events \
         WHERE ticket_id = $1 ORDER BY created_at, id",
    )
    .bind(ticket.id)
    .fetch_all(&mut *tx)
    .await?;
    // The caller sees the customer of the ticket, so it sees the visits.
    let sql = sqlx::AssertSqlSafe(format!(
        "{VISIT_SELECT} AND v.ticket_id = $2 ORDER BY v.visited_at, v.id"
    ));
    let mut visits: Vec<ServiceVisit> = sqlx::query_as(sql)
        .bind(None::<Uuid>)
        .bind(ticket.id)
        .fetch_all(&mut *tx)
        .await?;
    parts_of(tx, &mut visits).await?;
    Ok(TicketDetail {
        ticket,
        events,
        visits,
    })
}

/// Writes the audit row of a ticket and gives the ticket.
async fn ticket_changed(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
    before: Option<&ServiceTicket>,
) -> ApiResult<ServiceTicket> {
    let row = ticket(tx, id, None, false).await?;
    audit_masked(
        tx,
        ctx,
        (workspace(ctx)?, id),
        ("service_ticket", TICKET_PERSONAL),
        before,
        &row,
    )
    .await?;
    Ok(row)
}

async fn visit_changed(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
    before: Option<&ServiceVisit>,
) -> ApiResult<ServiceVisit> {
    let row = visit(tx, id, None, false).await?;
    audit_masked(
        tx,
        ctx,
        (workspace(ctx)?, id),
        ("service_visit", VISIT_PERSONAL),
        before,
        &row,
    )
    .await?;
    Ok(row)
}

/// Takes a ticket to a status and writes the step.
async fn step_ticket(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    before: &ServiceTicket,
    (status, person): (&str, Option<Uuid>),
    note: Option<&str>,
) -> ApiResult<ServiceTicket> {
    sqlx::query(
        "UPDATE service_tickets SET status = $2, assigned_to = coalesce($3, assigned_to), \
             updated_by = $4 WHERE id = $1",
    )
    .bind(before.id)
    .bind(status)
    .bind(person)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    add_event(tx, ctx, before.id, (status, person), note).await?;
    ticket_changed(tx, ctx, before.id, Some(before)).await
}

async fn add_event(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ticket: Uuid,
    (status, person): (&str, Option<Uuid>),
    note: Option<&str>,
) -> ApiResult<()> {
    sqlx::query(
        "INSERT INTO service_ticket_events (id, workspace_id, ticket_id, status, assigned_to, \
             note, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(Uuid::now_v7())
    .bind(workspace(ctx)?)
    .bind(ticket)
    .bind(status)
    .bind(person)
    .bind(note)
    .bind(ctx.identity.user_id)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

fn check_ticket(body: &NewServiceTicket) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/subject", &body.subject, 200);
    optional(
        &mut issues,
        "/description",
        body.description.as_deref(),
        4000,
    );
    done(issues)
}

fn check_work(work: &str, parts: &[VisitPart]) -> ApiResult<()> {
    let mut issues = Vec::new();
    if work.trim().is_empty() {
        issues.push(FieldIssue::new("/work_done", "required"));
    }
    optional(&mut issues, "/work_done", Some(work), 4000);
    if parts.len() > MAX_PARTS {
        issues.push(FieldIssue::new("/parts", "out_of_range"));
    }
    for (i, p) in parts.iter().take(MAX_PARTS).enumerate() {
        text(&mut issues, &format!("/parts/{i}/name"), &p.name, 200);
        text(&mut issues, &format!("/parts/{i}/unit"), &p.unit, 20);
        // The column keeps four decimals.
        if !(0.0001..=1e6).contains(&p.quantity) {
            issues.push(FieldIssue::new(
                format!("/parts/{i}/quantity"),
                "out_of_range",
            ));
        }
    }
    done(issues)
}

async fn set_parts(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    visit: Uuid,
    parts: &[VisitPart],
) -> ApiResult<()> {
    sqlx::query("DELETE FROM service_visit_parts WHERE visit_id = $1")
        .bind(visit)
        .execute(&mut *tx)
        .await?;
    for (i, p) in parts.iter().enumerate() {
        sqlx::query(
            "INSERT INTO service_visit_parts (id, workspace_id, visit_id, line_no, name, \
                 quantity, unit, created_by) VALUES ($1, $2, $3, $4, $5, $6::float8, $7, $8)",
        )
        .bind(Uuid::now_v7())
        .bind(workspace(ctx)?)
        .bind(visit)
        .bind(i32::try_from(i + 1).unwrap_or(i32::MAX))
        .bind(p.name.trim())
        .bind(p.quantity)
        .bind(p.unit.trim())
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    Ok(())
}

// --- examples ----------------------------------------------------------------------------

fn equipment_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000a", "kind": "cooler", "code": "CL-001",
        "name": "Four-tap cooler", "serial_number": "SN-1001",
        "qr_code": "EQ-6f1d2c3b4a5968778695a4b3c2d1e0f0", "status": "assigned", "notes": null,
        "version": 2,
        "place": {"assignment_id": "0192f1c07a3b7000800000000000000b",
            "customer_id": "0192f1c07a3b7000800000000000000c",
            "customer_name": "Example Bar Ltd", "delivery_point_id": null,
            "delivery_point_name": null, "assigned_at": "2027-01-05T10:00:00Z",
            "returned_at": null}
    })
}

fn equipment_detail_example() -> Value {
    let mut row = equipment_example();
    row["assignments"] = json!([row["place"].clone()]);
    row["handovers"] = json!([{"id": "0192f1c07a3b7000800000000000000d",
        "assignment_id": "0192f1c07a3b7000800000000000000b", "kind": "assign",
        "record_number": "ZT-2027-00001", "handed_over_at": "2027-01-05T10:00:00Z",
        "condition": "New", "signer_name": "Ann Bar",
        "signature_file_id": "0192f1c07a3b7000800000000000000e", "unsigned_reason": null,
        "photo_file_id": null, "created_by": "0192f1c07a3b7000800000000000000f"}]);
    row
}

fn plan_example() -> Value {
    json!({
        "id": "0192f1c07a3b70008000000000000010", "name": "Main bar, four lines",
        "customer_id": "0192f1c07a3b7000800000000000000c", "customer_name": "Example Bar Ltd",
        "delivery_point_id": null, "delivery_point_name": null,
        "equipment_id": "0192f1c07a3b7000800000000000000a", "interval_days": 14,
        "starts_on": "2027-01-05", "last_cleaned_on": "2027-01-05", "next_due_on": "2027-01-19",
        "overdue": false, "active": true, "notes": null, "version": 2
    })
}

fn ticket_example() -> Value {
    json!({
        "id": "0192f1c07a3b70008000000000000011", "ticket_number": "SR-2027-00001",
        "customer_id": "0192f1c07a3b7000800000000000000c", "customer_name": "Example Bar Ltd",
        "delivery_point_id": null, "delivery_point_name": null, "address": "1 Example Street",
        "equipment_id": "0192f1c07a3b7000800000000000000a", "equipment_code": "CL-001",
        "status": "visited", "subject": "The beer is warm", "description": null,
        "assigned_to": "0192f1c07a3b7000800000000000000f", "planned_on": "2027-01-12",
        "created_at": "2027-01-11T08:00:00Z",
        "created_by": "0192f1c07a3b7000800000000000000f", "version": 3
    })
}

fn visit_example() -> Value {
    json!({
        "id": "0192f1c07a3b70008000000000000012",
        "ticket_id": "0192f1c07a3b70008000000000000011",
        "customer_id": "0192f1c07a3b7000800000000000000c", "customer_name": "Example Bar Ltd",
        "equipment_id": "0192f1c07a3b7000800000000000000a",
        "visited_at": "2027-01-12T09:00:00Z",
        "visited_by": "0192f1c07a3b7000800000000000000f", "work_done": "Changed the thermostat",
        "signer_name": "Ann Bar", "signature_file_id": "0192f1c07a3b70008000000000000013",
        "signed_at": "2027-01-12T09:30:00Z", "version": 2,
        "parts": [{"name": "Thermostat", "quantity": 1.0, "unit": "piece"}],
        "cleaned_plan_ids": []
    })
}

fn ticket_detail_example() -> Value {
    let mut row = ticket_example();
    row["events"] = json!([{"status": "open", "assigned_to": null, "note": null,
        "created_at": "2027-01-11T08:00:00Z",
        "created_by": "0192f1c07a3b7000800000000000000f"}]);
    row["visits"] = json!([visit_example()]);
    row
}

fn calendar_example() -> Value {
    json!({
        "kind": "ticket", "id": "0192f1c07a3b70008000000000000011", "day": "2027-01-12",
        "title": "The beer is warm", "customer_id": "0192f1c07a3b7000800000000000000c",
        "customer_name": "Example Bar Ltd",
        "assigned_to": "0192f1c07a3b7000800000000000000f", "overdue": false
    })
}

fn history_example() -> Value {
    json!({
        "kind": "assign", "id": "0192f1c07a3b7000800000000000000d",
        "occurred_at": "2027-01-05T10:00:00Z", "number": "ZT-2027-00001", "title": "CL-001",
        "equipment_id": "0192f1c07a3b7000800000000000000a"
    })
}

// --- equipment ---------------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/service/equipment",
    tag = "trade",
    operation_id = "customerequipment_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        EquipmentFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "A page of equipment cards",
        body = Page<CustomerEquipment>,
        example = json!({"items": [equipment_example()], "next_cursor": null})))
)]
pub async fn customerequipment_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<EquipmentFilter>,
) -> ApiResult<Json<Page<CustomerEquipment>>> {
    ctx.require(VIEW_PERMISSION)?;
    one_of("kind", filter.kind.as_deref(), KINDS)?;
    one_of("status", filter.status.as_deref(), STATUSES)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {EQUIPMENT_COLUMNS} FROM customer_equipment e WHERE e.deleted_at IS NULL \
           AND ($1::text IS NULL OR strpos(lower(e.code || ' ' || e.name || ' ' \
                || coalesce(e.serial_number, '')), lower($1)) > 0) \
           AND ($2::text IS NULL OR e.qr_code = $2) AND ($3::text IS NULL OR e.kind = $3) \
           AND ($4::text IS NULL OR e.status = $4) \
           AND ($5::uuid IS NULL OR EXISTS (SELECT 1 FROM customer_equipment_assignments a \
                JOIN customers k ON k.id = a.customer_id \
                WHERE a.equipment_id = e.id AND a.customer_id = $5 AND a.returned_at IS NULL \
                  AND a.deleted_at IS NULL AND ($6::uuid IS NULL OR k.sales_rep_id = $6))) \
           AND ($7::uuid IS NULL OR e.id {cmp} $7) ORDER BY e.id {dir} LIMIT $8"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<CustomerEquipment> = sqlx::query_as(sql)
        .bind(filter.q.as_deref())
        .bind(filter.qr_code.as_deref())
        .bind(filter.kind.as_deref())
        .bind(filter.status.as_deref())
        .bind(filter.customer_id)
        .bind(own_only(&ctx))
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    places_of(&mut tx, &ctx, &mut rows).await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| id_cursor(r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/service/equipment",
    tag = "trade",
    operation_id = "customerequipment_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewCustomerEquipment,
    responses((status = 201, description = "The card", body = CustomerEquipment,
        example = json!(equipment_example())))
)]
pub async fn customerequipment_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(mut body): ApiJson<NewCustomerEquipment>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check_equipment(&mut body, FREE_STATUSES)?;
    let id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    sqlx::query(
        "INSERT INTO customer_equipment (id, workspace_id, kind, code, name, serial_number, \
             qr_code, status, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)",
    )
    .bind(id)
    .bind(ws)
    .bind(&body.kind)
    .bind(body.code.trim())
    .bind(body.name.trim())
    .bind(body.serial_number.as_deref().map(str::trim))
    .bind(body.qr_code.as_deref().map(str::trim))
    .bind(&body.status)
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(equipment_constraint)?;
    let row = equipment(&mut tx, &ctx, id, false).await?;
    audit_equipment(&mut tx, &ctx, None, &row, None).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/service/equipment/{id}"),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/service/equipment/{id}",
    tag = "trade",
    operation_id = "customerequipment_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Equipment")
    ),
    responses((status = 200, description = "The card with its history", body = EquipmentDetail,
        example = json!(equipment_detail_example())))
)]
pub async fn customerequipment_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    ctx.require(VIEW_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let mut row = equipment_detail(&mut tx, &ctx, id).await?;
    if !sees_personal(&ctx) {
        row.hide_personal();
    }
    Ok(record_response(StatusCode::OK, row.equipment.version, &row))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/service/equipment/{id}",
    tag = "trade",
    operation_id = "customerequipment_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Equipment")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated card", body = CustomerEquipment,
        example = json!(equipment_example())))
)]
pub async fn customerequipment_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(change): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = equipment(&mut tx, &ctx, id, true).await?;
    check_mine(&before)?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let mut body: NewCustomerEquipment = patched(&before, EQUIPMENT_FIELDS, &change)?;
    let assigned = before.status == "assigned";
    if assigned && body.status != before.status {
        return Err(conflict("/status", "equipment_assigned"));
    }
    check_equipment(&mut body, if assigned { STATUSES } else { FREE_STATUSES })?;
    sqlx::query(
        "UPDATE customer_equipment SET kind = $2, code = $3, name = $4, serial_number = $5, \
             qr_code = $6, status = $7, notes = $8, updated_by = $9 WHERE id = $1",
    )
    .bind(id)
    .bind(&body.kind)
    .bind(body.code.trim())
    .bind(body.name.trim())
    .bind(body.serial_number.as_deref().map(str::trim))
    .bind(body.qr_code.as_deref().map(str::trim))
    .bind(&body.status)
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(equipment_constraint)?;
    let row = equipment(&mut tx, &ctx, id, false).await?;
    audit_equipment(&mut tx, &ctx, Some(&before), &row, None).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.version, &row))
}

/// Sets the status of a card after a handover, writes the audit row and gives the detail.
async fn handed_over(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    before: &CustomerEquipment,
    status: &str,
    handover: Value,
) -> ApiResult<EquipmentDetail> {
    sqlx::query("UPDATE customer_equipment SET status = $2, updated_by = $3 WHERE id = $1")
        .bind(before.id)
        .bind(status)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    let row = equipment(tx, ctx, before.id, false).await?;
    audit_equipment(tx, ctx, Some(before), &row, Some(handover)).await?;
    equipment_detail(tx, ctx, before.id).await
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/service/equipment/{id}/assign",
    tag = "trade",
    operation_id = "customerequipment_assign",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Equipment in stock"),
        ("If-Match" = String, Header, description = "Version of the card")
    ),
    request_body = EquipmentAssignment,
    responses((status = 200, description = "The card at the customer", body = EquipmentDetail,
        example = json!(equipment_detail_example())))
)]
pub async fn customerequipment_assign(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<EquipmentAssignment>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let at = check_handover(&body.handover)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = equipment(&mut tx, &ctx, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    if before.status != "in_stock" {
        return Err(conflict("/status", "not_in_stock"));
    }
    check_customer(&mut tx, &ctx, body.customer_id).await?;
    check_point(&mut tx, body.customer_id, body.delivery_point_id).await?;
    // It was at another customer until its last return.
    let busy: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM customer_equipment_assignments \
         WHERE equipment_id = $1 AND returned_at > $2 AND deleted_at IS NULL)",
    )
    .bind(id)
    .bind(at)
    .fetch_one(&mut *tx)
    .await?;
    if busy {
        return Err(issue("/handed_over_at", "before_last_return"));
    }
    let assignment = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO customer_equipment_assignments (id, workspace_id, equipment_id, \
             customer_id, delivery_point_id, assigned_at, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7)",
    )
    .bind(assignment)
    .bind(ws)
    .bind(id)
    .bind(body.customer_id)
    .bind(body.delivery_point_id)
    .bind(at)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let record = (assignment, "assign");
    let handover = save_handover(&mut tx, &ctx, id, record, &body.handover, at).await?;
    let row = handed_over(&mut tx, &ctx, &before, "assigned", handover).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.equipment.version, &row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/service/equipment/{id}/return",
    tag = "trade",
    operation_id = "customerequipment_return",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Assigned equipment"),
        ("If-Match" = String, Header, description = "Version of the card")
    ),
    request_body = EquipmentReturn,
    responses((status = 200, description = "The card. The active cleaning plans of the equipment \
        stop.", body = EquipmentDetail, example = json!(equipment_detail_example())))
)]
pub async fn customerequipment_return(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<EquipmentReturn>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    if !FREE_STATUSES.contains(&body.status.as_str()) {
        return Err(issue("/status", "invalid_value"));
    }
    let at = check_handover(&body.handover)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = equipment(&mut tx, &ctx, id, true).await?;
    check_mine(&before)?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    let place = before
        .place
        .as_ref()
        .ok_or_else(|| conflict("/status", "not_assigned"))?;
    if at < place.assigned_at {
        return Err(issue("/handed_over_at", "before_start"));
    }
    sqlx::query(
        "UPDATE customer_equipment_assignments SET returned_at = $2, updated_by = $3 \
         WHERE id = $1",
    )
    .bind(place.assignment_id)
    .bind(at)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let plans: Vec<Uuid> = sqlx::query_scalar(
        "SELECT id FROM line_cleaning_plans WHERE equipment_id = $1 AND active \
           AND deleted_at IS NULL ORDER BY id",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    for plan in plans {
        let old = cleaning_plan(&mut tx, &ctx, plan, true).await?;
        sqlx::query("UPDATE line_cleaning_plans SET active = false, updated_by = $2 WHERE id = $1")
            .bind(plan)
            .bind(ctx.identity.user_id)
            .execute(&mut *tx)
            .await?;
        let new = cleaning_plan(&mut tx, &ctx, plan, false).await?;
        audit_plan(&mut tx, &ctx, Some(&old), &new).await?;
    }
    let record = (place.assignment_id, "return");
    let handover = save_handover(&mut tx, &ctx, id, record, &body.handover, at).await?;
    let row = handed_over(&mut tx, &ctx, &before, &body.status, handover).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.equipment.version, &row))
}

// --- line cleaning -----------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/service/cleaning-plans",
    tag = "trade",
    operation_id = "cleaningplan_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        CleaningFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "A page of cleaning plans", body = Page<CleaningPlan>,
        example = json!({"items": [plan_example()], "next_cursor": null})))
)]
pub async fn cleaningplan_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<CleaningFilter>,
) -> ApiResult<Json<Page<CleaningPlan>>> {
    ctx.require(VIEW_PERMISSION)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{PLAN_SELECT} AND ($3::uuid IS NULL OR p.customer_id = $3) \
           AND ($4::bool IS NULL OR (p.active AND p.next_due_on < $2) = $4) \
           AND ($5::bool IS NULL OR p.active = $5) \
           AND ($6::uuid IS NULL OR p.id {cmp} $6) ORDER BY p.id {dir} LIMIT $7"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let today = today(&mut tx, workspace(&ctx)?).await?;
    let mut rows: Vec<CleaningPlan> = sqlx::query_as(sql)
        .bind(own_only(&ctx))
        .bind(today)
        .bind(filter.customer_id)
        .bind(filter.overdue)
        .bind(filter.active)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    if !sees_personal(&ctx) {
        for row in &mut rows {
            row.notes = None;
        }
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
    path = "/v1/workspaces/{workspace_id}/trade/service/cleaning-plans",
    tag = "trade",
    operation_id = "cleaningplan_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewCleaningPlan,
    responses((status = 201, description = "The plan", body = CleaningPlan,
        example = json!(plan_example())))
)]
pub async fn cleaningplan_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewCleaningPlan>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check_plan(&body)?;
    let mut tx = ctx.begin(&state.db).await?;
    check_customer(&mut tx, &ctx, body.customer_id).await?;
    check_point(&mut tx, body.customer_id, body.delivery_point_id).await?;
    check_at_customer(&mut tx, body.customer_id, body.equipment_id).await?;
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO line_cleaning_plans (id, workspace_id, name, customer_id, \
             delivery_point_id, equipment_id, interval_days, starts_on, active, notes, \
             created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.name.trim())
    .bind(body.customer_id)
    .bind(body.delivery_point_id)
    .bind(body.equipment_id)
    .bind(body.interval_days)
    .bind(body.starts_on)
    .bind(body.active)
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = cleaning_plan(&mut tx, &ctx, id, false).await?;
    audit_plan(&mut tx, &ctx, None, &row).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/service/cleaning-plans/{id}"),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/service/cleaning-plans/{id}",
    tag = "trade",
    operation_id = "cleaningplan_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Cleaning plan")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated plan", body = CleaningPlan,
        example = json!(plan_example())))
)]
pub async fn cleaningplan_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(change): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = cleaning_plan(&mut tx, &ctx, id, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let body: NewCleaningPlan = patched(&before, PLAN_FIELDS, &change)?;
    check_plan(&body)?;
    if body.delivery_point_id != before.delivery_point_id {
        check_point(&mut tx, before.customer_id, body.delivery_point_id).await?;
    }
    if body.equipment_id != before.equipment_id || (body.active && !before.active) {
        check_at_customer(&mut tx, before.customer_id, body.equipment_id).await?;
    }
    sqlx::query(
        "UPDATE line_cleaning_plans SET name = $2, delivery_point_id = $3, equipment_id = $4, \
             interval_days = $5, starts_on = $6, active = $7, notes = $8, updated_by = $9 \
         WHERE id = $1",
    )
    .bind(id)
    .bind(body.name.trim())
    .bind(body.delivery_point_id)
    .bind(body.equipment_id)
    .bind(body.interval_days)
    .bind(body.starts_on)
    .bind(body.active)
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = cleaning_plan(&mut tx, &ctx, id, false).await?;
    audit_plan(&mut tx, &ctx, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.version, &row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/service/cleaning-plans/{id}/cleanings",
    tag = "trade",
    operation_id = "linecleaning_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Active cleaning plan")
    ),
    request_body = NewCleaning,
    responses((status = 201, description = "The plan with its next day", body = CleaningPlan,
        example = json!(plan_example())))
)]
pub async fn linecleaning_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewCleaning>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let mut issues = Vec::new();
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    done(issues)?;
    let mut tx = ctx.begin(&state.db).await?;
    let today = today(&mut tx, ws).await?;
    let day = body.cleaned_on.unwrap_or(today);
    if day > today {
        return Err(issue("/cleaned_on", "out_of_range"));
    }
    let before = cleaning_plan(&mut tx, &ctx, id, true).await?;
    if !before.active {
        return Err(conflict("/active", "plan_not_active"));
    }
    let row = clean(&mut tx, &ctx, &before, (day, None), body.notes.as_deref()).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/service/cleaning-plans/{id}"),
        row.version,
        &row,
    ))
}

// --- tickets -----------------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/service/tickets",
    tag = "trade",
    operation_id = "serviceticket_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        TicketFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "A page of tickets", body = Page<ServiceTicket>,
        example = json!({"items": [ticket_example()], "next_cursor": null})))
)]
pub async fn serviceticket_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<TicketFilter>,
) -> ApiResult<Json<Page<ServiceTicket>>> {
    ctx.require(VIEW_PERMISSION)?;
    one_of("status", filter.status.as_deref(), TICKET_STATUSES)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{TICKET_SELECT} AND ($2::text IS NULL \
                OR strpos(lower(t.ticket_number || ' ' || t.subject), lower($2)) > 0) \
           AND ($3::text IS NULL OR t.status = $3) \
           AND ($4::uuid IS NULL OR t.customer_id = $4) \
           AND ($5::uuid IS NULL OR t.equipment_id = $5) \
           AND ($6::uuid IS NULL OR t.assigned_to = $6) \
           AND ($7::uuid IS NULL OR t.id {cmp} $7) ORDER BY t.id {dir} LIMIT $8"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<ServiceTicket> = sqlx::query_as(sql)
        .bind(own_only(&ctx))
        .bind(filter.q.as_deref())
        .bind(filter.status.as_deref())
        .bind(filter.customer_id)
        .bind(filter.equipment_id)
        .bind(filter.assigned_to)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    if !sees_personal(&ctx) {
        rows.iter_mut().for_each(ServiceTicket::hide_personal);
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
    path = "/v1/workspaces/{workspace_id}/trade/service/tickets",
    tag = "trade",
    operation_id = "serviceticket_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewServiceTicket,
    responses((status = 201, description = "The open ticket", body = ServiceTicket,
        example = json!(ticket_example())))
)]
pub async fn serviceticket_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewServiceTicket>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check_ticket(&body)?;
    let mut tx = ctx.begin(&state.db).await?;
    check_customer(&mut tx, &ctx, body.customer_id).await?;
    check_point(&mut tx, body.customer_id, body.delivery_point_id).await?;
    check_at_customer(&mut tx, body.customer_id, body.equipment_id).await?;
    let day = Utc::now().date_naive();
    let number = next_number(&mut tx, ws, ("service_ticket", "SR"), day).await?;
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO service_tickets (id, workspace_id, ticket_number, customer_id, \
             delivery_point_id, equipment_id, subject, description, planned_on, created_by, \
             updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)",
    )
    .bind(id)
    .bind(ws)
    .bind(number)
    .bind(body.customer_id)
    .bind(body.delivery_point_id)
    .bind(body.equipment_id)
    .bind(body.subject.trim())
    .bind(&body.description)
    .bind(body.planned_on)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    add_event(&mut tx, &ctx, id, ("open", None), None).await?;
    let row = ticket_changed(&mut tx, &ctx, id, None).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/service/tickets/{id}"),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/service/tickets/{id}",
    tag = "trade",
    operation_id = "serviceticket_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Ticket")
    ),
    responses((status = 200, description = "The ticket with its steps and visits",
        body = TicketDetail, example = json!(ticket_detail_example())))
)]
pub async fn serviceticket_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    ctx.require(VIEW_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = ticket(&mut tx, id, own_only(&ctx), false).await?;
    let mut row = ticket_detail(&mut tx, row).await?;
    if !sees_personal(&ctx) {
        row.hide_personal();
    }
    Ok(record_response(StatusCode::OK, row.ticket.version, &row))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/service/tickets/{id}",
    tag = "trade",
    operation_id = "serviceticket_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Ticket that is not closed")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated ticket", body = ServiceTicket,
        example = json!(ticket_example())))
)]
pub async fn serviceticket_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(change): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = ticket(&mut tx, id, own_only(&ctx), true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    if before.status == "closed" {
        return Err(conflict("/status", "ticket_closed"));
    }
    let body: NewServiceTicket = patched(&before, TICKET_FIELDS, &change)?;
    check_ticket(&body)?;
    if body.delivery_point_id != before.delivery_point_id {
        check_point(&mut tx, before.customer_id, body.delivery_point_id).await?;
    }
    if body.equipment_id != before.equipment_id {
        check_at_customer(&mut tx, before.customer_id, body.equipment_id).await?;
    }
    sqlx::query(
        "UPDATE service_tickets SET delivery_point_id = $2, equipment_id = $3, subject = $4, \
             description = $5, planned_on = $6, updated_by = $7 WHERE id = $1",
    )
    .bind(id)
    .bind(body.delivery_point_id)
    .bind(body.equipment_id)
    .bind(body.subject.trim())
    .bind(&body.description)
    .bind(body.planned_on)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = ticket_changed(&mut tx, &ctx, id, Some(&before)).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.version, &row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/service/tickets/{id}/status",
    tag = "trade",
    operation_id = "serviceticket_status",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Ticket"),
        ("If-Match" = String, Header, description = "Version of the ticket")
    ),
    request_body = TicketStep,
    responses((status = 200, description = "The ticket after the step", body = ServiceTicket,
        example = json!(ticket_example())))
)]
pub async fn serviceticket_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<TicketStep>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let mut issues = Vec::new();
    optional(&mut issues, "/note", body.note.as_deref(), 2000);
    let empty = body.note.as_deref().is_none_or(|n| n.trim().is_empty());
    match body.status.as_str() {
        "assigned" if body.assigned_to.is_none() => {
            issues.push(FieldIssue::new("/assigned_to", "required"));
        }
        "resolved" if empty => issues.push(FieldIssue::new("/note", "required")),
        "assigned" | "resolved" | "closed" => {}
        _ => issues.push(FieldIssue::new("/status", "invalid_value")),
    }
    if body.status != "assigned" && body.assigned_to.is_some() {
        issues.push(FieldIssue::new("/assigned_to", "invalid_value"));
    }
    done(issues)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = ticket(&mut tx, id, own_only(&ctx), true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    let next = match (before.status.as_str(), body.status.as_str()) {
        ("open" | "assigned", "assigned") => "assigned",
        // Another technician goes there again.
        ("visited", "assigned") => "visited",
        ("visited", "resolved") => "resolved",
        ("resolved", "closed") => "closed",
        _ => return Err(conflict("/status", "not_allowed_in_status")),
    };
    if let Some(person) = body.assigned_to {
        check_person(&mut tx, &ctx, "/assigned_to", person).await?;
    }
    let step = (next, body.assigned_to);
    let row = step_ticket(&mut tx, &ctx, &before, step, body.note.as_deref()).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.version, &row))
}

// --- visits ------------------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/service/visits",
    tag = "trade",
    operation_id = "servicevisit_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        VisitFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "A page of visits", body = Page<ServiceVisit>,
        example = json!({"items": [visit_example()], "next_cursor": null})))
)]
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
        "{VISIT_SELECT} AND ($2::uuid IS NULL OR v.customer_id = $2) \
           AND ($3::uuid IS NULL OR v.equipment_id = $3) \
           AND ($4::uuid IS NULL OR v.id {cmp} $4) ORDER BY v.id {dir} LIMIT $5"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<ServiceVisit> = sqlx::query_as(sql)
        .bind(own_only(&ctx))
        .bind(filter.customer_id)
        .bind(filter.equipment_id)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    parts_of(&mut tx, &mut rows).await?;
    if !sees_personal(&ctx) {
        rows.iter_mut().for_each(ServiceVisit::hide_personal);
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
    path = "/v1/workspaces/{workspace_id}/trade/service/visits",
    tag = "trade",
    operation_id = "servicevisit_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewServiceVisit,
    responses((status = 201, description = "The visit. Its ticket is `visited` and its cleaning \
        plans have a new day.", body = ServiceVisit, example = json!(visit_example())))
)]
pub async fn servicevisit_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewServiceVisit>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check_work(&body.work_done, &body.parts)?;
    let at = past("/visited_at", body.visited_at)?;
    let mut plans = body.cleaned_plan_ids.clone();
    plans.sort_unstable();
    plans.dedup();
    if plans.len() > MAX_PLANS {
        return Err(issue("/cleaned_plan_ids", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let ticket = match body.ticket_id {
        Some(id) => Some(
            ticket(&mut tx, id, own_only(&ctx), true)
                .await
                .map_err(|_| issue("/ticket_id", "reference_not_found"))?,
        ),
        None => None,
    };
    if let Some(t) = &ticket {
        if !matches!(t.status.as_str(), "assigned" | "visited") {
            return Err(conflict("/ticket_id", "not_allowed_in_status"));
        }
        if body.customer_id.is_some_and(|c| c != t.customer_id) {
            return Err(issue("/customer_id", "customer_mismatch"));
        }
    }
    let customer = ticket
        .as_ref()
        .map(|t| t.customer_id)
        .or(body.customer_id)
        .ok_or_else(|| issue("/customer_id", "required"))?;
    check_customer(&mut tx, &ctx, customer).await?;
    let of_ticket = ticket.as_ref().and_then(|t| t.equipment_id);
    if body.equipment_id != of_ticket {
        check_at_customer(&mut tx, customer, body.equipment_id).await?;
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO service_visits (id, workspace_id, ticket_id, customer_id, equipment_id, \
             visited_at, visited_by, work_done, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $7, $7)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.ticket_id)
    .bind(customer)
    .bind(body.equipment_id.or(of_ticket))
    .bind(at)
    .bind(ctx.identity.user_id)
    .bind(&body.work_done)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    set_parts(&mut tx, &ctx, id, &body.parts).await?;
    // The day of the visit in the workspace time zone.
    let day: NaiveDate = sqlx::query_scalar(
        "SELECT ($2 AT TIME ZONE time_zone)::date FROM workspaces WHERE id = $1",
    )
    .bind(ws)
    .bind(at)
    .fetch_one(&mut *tx)
    .await?;
    for plan in plans {
        let plan = cleaning_plan(&mut tx, &ctx, plan, true)
            .await
            .ok()
            .filter(|p| p.active && p.customer_id == customer)
            .ok_or_else(|| issue("/cleaned_plan_ids", "reference_not_found"))?;
        clean(&mut tx, &ctx, &plan, (day, Some(id)), None).await?;
    }
    if let Some(t) = &ticket {
        step_ticket(&mut tx, &ctx, t, ("visited", None), None).await?;
    }
    let row = visit_changed(&mut tx, &ctx, id, None).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/service/visits/{id}"),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/service/visits/{id}",
    tag = "trade",
    operation_id = "servicevisit_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Visit")
    ),
    responses((status = 200, description = "The visit", body = ServiceVisit,
        example = json!(visit_example())))
)]
pub async fn servicevisit_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    ctx.require(VIEW_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let mut row = visit(&mut tx, id, own_only(&ctx), false).await?;
    if !sees_personal(&ctx) {
        row.hide_personal();
    }
    Ok(record_response(StatusCode::OK, row.version, &row))
}

/// Reads a visit for a change: the lock, the version and no signature.
async fn visit_to_change(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
    (mode, headers): (Concurrency, &HeaderMap),
) -> ApiResult<ServiceVisit> {
    let before = visit(tx, id, own_only(ctx), true).await?;
    check_if_match(mode, headers, before.version, || json!(before))?;
    if before.signed_at.is_some() {
        return Err(conflict("/signed_at", "visit_signed"));
    }
    Ok(before)
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/service/visits/{id}",
    tag = "trade",
    operation_id = "servicevisit_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Visit without a signature")
    ),
    request_body(content = VisitChange, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated visit", body = ServiceVisit,
        example = json!(visit_example())))
)]
pub async fn servicevisit_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(change): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let mode = (Concurrency::FieldLww, &headers);
    let before = visit_to_change(&mut tx, &ctx, id, mode).await?;
    let body: VisitChange = patched(&before, VISIT_FIELDS, &change)?;
    check_work(&body.work_done, &body.parts)?;
    sqlx::query("UPDATE service_visits SET work_done = $2, updated_by = $3 WHERE id = $1")
        .bind(id)
        .bind(&body.work_done)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    set_parts(&mut tx, &ctx, id, &body.parts).await?;
    let row = visit_changed(&mut tx, &ctx, id, Some(&before)).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.version, &row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/service/visits/{id}/signature",
    tag = "trade",
    operation_id = "servicevisit_sign",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Visit without a signature"),
        ("If-Match" = String, Header, description = "Version of the visit")
    ),
    request_body = VisitSignature,
    responses((status = 200, description = "The visit. It and its files do not change after \
        that.", body = ServiceVisit, example = json!(visit_example())))
)]
pub async fn servicevisit_sign(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<VisitSignature>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let mut issues = Vec::new();
    text(&mut issues, "/signer_name", &body.signer_name, 200);
    done(issues)?;
    let mut tx = ctx.begin(&state.db).await?;
    let mode = (Concurrency::Optimistic, &headers);
    let before = visit_to_change(&mut tx, &ctx, id, mode).await?;
    let file = Some(body.signature_file_id);
    check_file(&mut tx, "/signature_file_id", file, (VISIT_FILES, id)).await?;
    sqlx::query(
        "UPDATE service_visits SET signer_name = $2, signature_file_id = $3, signed_at = now(), \
             updated_by = $4 WHERE id = $1",
    )
    .bind(id)
    .bind(body.signer_name.trim())
    .bind(body.signature_file_id)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = visit_changed(&mut tx, &ctx, id, Some(&before)).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.version, &row))
}

// --- calendar and history ----------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/service/calendar",
    tag = "trade",
    operation_id = "servicecalendar_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"), CalendarRange),
    responses((status = 200, description = "Up to 1000 planned tickets and due cleanings, by day",
        body = [ServiceCalendarItem], example = json!([calendar_example()])))
)]
pub async fn servicecalendar_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(range): ApiQuery<CalendarRange>,
) -> ApiResult<Json<Vec<ServiceCalendarItem>>> {
    ctx.require(VIEW_PERMISSION)?;
    if !(0..=MAX_CALENDAR_DAYS).contains(&(range.until - range.from).num_days()) {
        return Err(issue("until", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let today = today(&mut tx, workspace(&ctx)?).await?;
    let rows = sqlx::query_as(
        "SELECT q.kind, q.id, q.day, q.title, q.customer_id, k.legal_name AS customer_name, \
             q.assigned_to, q.day < $4 AS overdue \
         FROM (SELECT 'ticket' AS kind, id, planned_on AS day, subject AS title, customer_id, \
                   assigned_to FROM service_tickets \
               WHERE deleted_at IS NULL AND status IN ('open', 'assigned', 'visited') \
               UNION ALL \
               SELECT 'cleaning', id, next_due_on, name, customer_id, NULL \
               FROM line_cleaning_plans WHERE deleted_at IS NULL AND active) q \
         JOIN customers k ON k.id = q.customer_id \
         WHERE q.day BETWEEN $1 AND $2 AND ($3::uuid IS NULL OR k.sales_rep_id = $3) \
         ORDER BY q.day, q.id LIMIT 1000",
    )
    .bind(range.from)
    .bind(range.until)
    .bind(own_only(&ctx))
    .bind(today)
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(rows))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/service/customers/{customer_id}/history",
    tag = "trade",
    operation_id = "servicehistory_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("customer_id" = Uuid, Path, description = "Customer"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "Handovers, tickets, visits and cleanings",
        body = Page<ServiceHistoryItem>,
        example = json!({"items": [history_example()], "next_cursor": null})))
)]
pub async fn servicehistory_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, customer)): Path<(Uuid, Uuid)>,
    ApiQuery(params): ApiQuery<ListParams>,
) -> ApiResult<Json<Page<ServiceHistoryItem>>> {
    ctx.require(VIEW_PERMISSION)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT * FROM ( \
             SELECT h.kind, h.id, h.handed_over_at AS occurred_at, h.record_number AS number, \
                 e.code AS title, e.id AS equipment_id \
             FROM customer_equipment_handovers h \
             JOIN customer_equipment_assignments a ON a.id = h.assignment_id \
             JOIN customer_equipment e ON e.id = a.equipment_id WHERE a.customer_id = $1 \
             UNION ALL SELECT 'ticket', id, created_at, ticket_number, subject, equipment_id \
             FROM service_tickets WHERE customer_id = $1 AND deleted_at IS NULL \
             UNION ALL SELECT 'visit', id, visited_at, NULL, work_done, equipment_id \
             FROM service_visits WHERE customer_id = $1 AND deleted_at IS NULL \
             UNION ALL SELECT 'cleaning', r.id, \
                 r.cleaned_on::timestamp AT TIME ZONE w.time_zone, NULL, p.name, p.equipment_id \
             FROM line_cleaning_records r JOIN line_cleaning_plans p ON p.id = r.plan_id \
             JOIN workspaces w ON w.id = r.workspace_id WHERE p.customer_id = $1) q \
         WHERE ($2::uuid IS NULL OR q.id {cmp} $2) ORDER BY q.id {dir} LIMIT $3"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    require_customer(&mut tx, &ctx, customer).await?;
    let rows: Vec<ServiceHistoryItem> = sqlx::query_as(sql)
        .bind(customer)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| id_cursor(r.id),
    )))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade/service";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/equipment"), post(customerequipment_create))
            .route(&format!("{WS}/cleaning-plans"), post(cleaningplan_create))
            .route(
                &format!("{WS}/cleaning-plans/{{id}}/cleanings"),
                post(linecleaning_create),
            )
            .route(&format!("{WS}/tickets"), post(serviceticket_create))
            .route(&format!("{WS}/visits"), post(servicevisit_create)),
    );
    let others = Router::new()
        .route(&format!("{WS}/equipment"), get(customerequipment_list))
        .route(
            &format!("{WS}/equipment/{{id}}"),
            get(customerequipment_get).patch(customerequipment_update),
        )
        .route(
            &format!("{WS}/equipment/{{id}}/assign"),
            post(customerequipment_assign),
        )
        .route(
            &format!("{WS}/equipment/{{id}}/return"),
            post(customerequipment_return),
        )
        .route(&format!("{WS}/cleaning-plans"), get(cleaningplan_list))
        .route(
            &format!("{WS}/cleaning-plans/{{id}}"),
            patch(cleaningplan_update),
        )
        .route(&format!("{WS}/tickets"), get(serviceticket_list))
        .route(
            &format!("{WS}/tickets/{{id}}"),
            get(serviceticket_get).patch(serviceticket_update),
        )
        .route(
            &format!("{WS}/tickets/{{id}}/status"),
            post(serviceticket_status),
        )
        .route(&format!("{WS}/visits"), get(servicevisit_list))
        .route(
            &format!("{WS}/visits/{{id}}"),
            get(servicevisit_get).patch(servicevisit_update),
        )
        .route(
            &format!("{WS}/visits/{{id}}/signature"),
            post(servicevisit_sign),
        )
        .route(&format!("{WS}/calendar"), get(servicecalendar_list))
        .route(
            &format!("{WS}/customers/{{customer_id}}/history"),
            get(servicehistory_list),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ, STEP, UPDATE};

    const VIEW: Option<&str> = Some(super::VIEW_PERMISSION);
    const MANAGE: Option<&str> = Some(super::MANAGE_PERMISSION);
    const LWW: Option<Concurrency> = Some(Concurrency::FieldLww);
    const MATCH: Option<Concurrency> = Some(Concurrency::Optimistic);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("customerequipment_list", VIEW, None, READ),
        file_op("customerequipment_create", MANAGE, None, CREATE),
        file_op("customerequipment_get", VIEW, None, READ),
        file_op("customerequipment_update", MANAGE, LWW, UPDATE),
        file_op("customerequipment_assign", MANAGE, MATCH, STEP),
        file_op("customerequipment_return", MANAGE, MATCH, STEP),
        file_op("cleaningplan_list", VIEW, None, READ),
        file_op("cleaningplan_create", MANAGE, None, CREATE),
        file_op("cleaningplan_update", MANAGE, LWW, UPDATE),
        file_op("linecleaning_create", MANAGE, None, CREATE),
        file_op("serviceticket_list", VIEW, None, READ),
        file_op("serviceticket_create", MANAGE, None, CREATE),
        file_op("serviceticket_get", VIEW, None, READ),
        file_op("serviceticket_update", MANAGE, LWW, UPDATE),
        file_op("serviceticket_status", MANAGE, MATCH, STEP),
        file_op("servicevisit_list", VIEW, None, READ),
        file_op("servicevisit_create", MANAGE, None, CREATE),
        file_op("servicevisit_get", VIEW, None, READ),
        file_op("servicevisit_update", MANAGE, LWW, UPDATE),
        file_op("servicevisit_sign", MANAGE, MATCH, STEP),
        file_op("servicecalendar_list", VIEW, None, READ),
        file_op("servicehistory_list", VIEW, None, READ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        customerequipment_list,
        customerequipment_create,
        customerequipment_get,
        customerequipment_update,
        customerequipment_assign,
        customerequipment_return,
        cleaningplan_list,
        cleaningplan_create,
        cleaningplan_update,
        linecleaning_create,
        serviceticket_list,
        serviceticket_create,
        serviceticket_get,
        serviceticket_update,
        serviceticket_status,
        servicevisit_list,
        servicevisit_create,
        servicevisit_get,
        servicevisit_update,
        servicevisit_sign,
        servicecalendar_list,
        servicehistory_list
    ),
    components(schemas(
        EquipmentPlace,
        CustomerEquipment,
        EquipmentHandover,
        EquipmentDetail,
        NewCustomerEquipment,
        EquipmentAssignment,
        EquipmentReturn,
        NewHandover,
        CleaningPlan,
        NewCleaningPlan,
        NewCleaning,
        ServiceTicket,
        TicketEvent,
        TicketDetail,
        NewServiceTicket,
        TicketStep,
        VisitPart,
        ServiceVisit,
        NewServiceVisit,
        VisitChange,
        VisitSignature,
        ServiceCalendarItem,
        ServiceHistoryItem
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "equipment_service",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
