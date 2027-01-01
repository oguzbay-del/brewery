//! Containers, scan codes, status changes, fills, recall and labels (K2, issue #363).
//!
//! Tables are in migration `0250` (K1). A scan code is a random token. The database keeps only
//! its SHA-256 digest, so the token is shown once: on container create and on label print. A label
//! print issues a new code for each target. Old codes stay valid unless the request asks to revoke
//! them. Every change of a container writes one row in the append-only table `container_event`.
//!
//! Package types (`package_types`, system rows and workspace rows) are listed and created here
//! (T2.59, issue #409); `package_types.rs` changes and deletes them. A system row has `workspace_id IS NULL` and is read-only.
//!
//! Permissions: `field.view` reads, `container.status` changes status and fills,
//! `container.manage` creates, retires and prints labels. The product module is Production
//! (`modules::MODULE_KEY_MAP`). Each status change, retire, fill and label print writes one audit
//! row and one outbox event.
//!
//! TODO: SSE events (outbox topic `container.changed`) come with the client work.
//! TODO: label text is limited to ASCII (the base 14 PDF fonts have no embedded glyphs).

#![allow(clippy::too_many_lines)]

use std::collections::{BTreeMap, BTreeSet};

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use chrono::{DateTime, Datelike, NaiveDate, Utc};
use db::{AuditEvent, NewAuditEntry, containers::ContainerStatus};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState, concurrency,
    context::RequestContext,
    customers::one_of,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue, MergePatch},
    library::{created_response, id_cursor, issue, not_found, paging, sqlstate, workspace},
    pagination::{ListParams, Page},
    recipe_org::conflict,
    trade_master::{audit, patched},
};

/// Permission that reads containers, scan results and the recall list.
pub const READ_PERMISSION: &str = "field.view";
/// Permission that changes the status of containers and fills them.
pub const STATUS_PERMISSION: &str = "container.status";
/// Permission that creates, retires and labels containers.
pub const MANAGE_PERMISSION: &str = "container.manage";

const CONNECTIONS: &[&str] = &[
    "a",
    "d",
    "g",
    "m",
    "s",
    "u",
    "ball_lock",
    "pin_lock",
    "other",
];
const OWNERSHIPS: &[&str] = &["own", "leased", "customer"];
/// Largest number of targets in one label request.
const LABEL_MAX_TARGETS: usize = 100;
/// Prefix of the text inside a QR code. The scanner reads the token after the last `/`.
const QR_PREFIX: &str = "GRISTORA://SCAN/";

// --- representations ----------------------------------------------------------------------

/// A reusable container (keg, cask, bottle crate and so on) with its current state.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Container {
    /// Identifier.
    pub id: Uuid,
    /// Serial number; unique in the workspace.
    pub serial_number: String,
    /// The package type (size).
    pub package_type_id: Uuid,
    /// Name of the package type.
    pub package_type_name: String,
    /// `bottle`, `can`, `keg`, `cask`.
    pub package_kind: String,
    /// Volume of the package type in litres.
    pub volume_l: f64,
    /// `clean`, `filled`, `out`, `dirty`, `maintenance`, `retired`, `allocated`,
    /// `on_vehicle`, `with_customer`, `returning`, `lost`.
    pub status: String,
    /// The packaging run line of the last fill.
    pub last_fill_line_id: Option<Uuid>,
    /// The stock lot of the last fill (for recall).
    pub last_lot_id: Option<Uuid>,
    /// Note of the last `out` status.
    pub out_note: Option<String>,
    /// Coupler: `a`, `d`, `g`, `m`, `s`, `u`, `ball_lock`, `pin_lock` or `other`.
    pub connection_type: Option<String>,
    /// `own`, `leased` or `customer`.
    pub ownership: String,
    /// Day of purchase.
    pub purchased_on: Option<NaiveDate>,
    /// Created at.
    pub created_at: DateTime<Utc>,
    /// Updated at.
    pub updated_at: DateTime<Utc>,
    /// Record version (`ETag`).
    pub version: i64,
}

const CONTAINER_SQL: &str = "SELECT c.id, c.serial_number, c.package_type_id, \
    p.name AS package_type_name, p.kind AS package_kind, p.volume_l, c.status, \
    c.last_fill_line_id, c.last_lot_id, c.out_note, c.connection_type, c.ownership, \
    c.purchased_on, c.created_at, c.updated_at, c.version \
    FROM container c JOIN package_types p ON p.id = c.package_type_id WHERE c.deleted_at IS NULL";

/// One row of the history of a container.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ContainerEvent {
    /// Identifier.
    pub id: Uuid,
    /// `scan`, `status_changed`, `fill`, `note`.
    pub event_type: String,
    /// When it happened.
    pub occurred_at: DateTime<Utc>,
    /// The user.
    pub user_id: Option<Uuid>,
    /// Status before.
    pub old_status: Option<String>,
    /// Status after.
    pub new_status: Option<String>,
    /// Packaging run line (a fill).
    pub last_fill_line_id: Option<Uuid>,
    /// Stock lot (a fill).
    pub last_lot_id: Option<Uuid>,
    /// Note.
    pub note: Option<String>,
}

/// A container with its latest history rows.
#[derive(Debug, Serialize, ToSchema)]
pub struct ContainerDetail {
    /// The container.
    pub container: Container,
    /// The last 50 history rows, newest first.
    pub events: Vec<ContainerEvent>,
}

/// The number of containers in one status.
#[derive(Debug, Serialize, ToSchema)]
pub struct StatusCount {
    /// `clean`, `filled`, `out`, `dirty`, `maintenance`, `retired`, `allocated`,
    /// `on_vehicle`, `with_customer`, `returning`, `lost`.
    pub status: String,
    /// Number of containers.
    pub count: i64,
}

/// A page of containers with the count of each status.
#[derive(Debug, Serialize, ToSchema)]
pub struct ContainerList {
    /// The rows of this page.
    pub items: Vec<Container>,
    /// Cursor of the next page; `null` on the last page.
    pub next_cursor: Option<String>,
    /// All six statuses. The filter `status` does not change the counts.
    pub status_counts: Vec<StatusCount>,
}

/// A created container with its scan token. The token is shown only once.
#[derive(Debug, Serialize, ToSchema)]
pub struct CreatedContainer {
    /// The container.
    pub container: Container,
    /// Opaque scan token. The server keeps only a digest of it.
    pub scan_token: String,
}

/// The answer of a bulk create.
#[derive(Debug, Serialize, ToSchema)]
pub struct CreatedContainers {
    /// The new containers in the order of the request.
    pub items: Vec<CreatedContainer>,
}

/// A tank (vessel) found by a scan.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct VesselSummary {
    /// Identifier.
    pub id: Uuid,
    /// Short code (FV-1).
    pub code: String,
    /// Name.
    pub name: String,
    /// Kind of vessel.
    pub kind: String,
    /// Capacity in litres.
    pub capacity_l: f64,
    /// `dirty`, `cleaning`, `clean`, `sanitized`.
    pub cleaning_status: String,
}

/// A stock lot found by a scan.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct LotSummary {
    /// Identifier.
    pub id: Uuid,
    /// Lot code.
    pub lot_code: String,
    /// The ingredient.
    pub ingredient_id: Uuid,
    /// Name of the ingredient.
    pub ingredient_name: String,
    /// `kg`, `l`, `count`.
    pub unit: String,
    /// Amount now in stock.
    pub quantity: f64,
    /// Best-before day.
    pub expires_on: Option<NaiveDate>,
}

/// The target of a scan code and what the caller may do with it.
#[derive(Debug, Serialize, ToSchema)]
pub struct ScanResolution {
    /// `container`, `vessel` or `lot`.
    pub kind: String,
    /// The target identifier.
    pub id: Uuid,
    /// The scan code row.
    pub scan_code_id: Uuid,
    /// Text for the screen: the serial number, the tank code or the lot code.
    pub label: String,
    /// Set when `kind` is `container`.
    pub container: Option<Container>,
    /// Set when `kind` is `vessel`.
    pub vessel: Option<VesselSummary>,
    /// Set when `kind` is `lot`.
    pub lot: Option<LotSummary>,
    /// Actions the caller may do now: `view`, `change_status`, `fill`, `retire`, `recall`,
    /// `print_label`.
    pub actions: Vec<String>,
}

/// A container in a recall list.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct RecallContainer {
    /// Identifier.
    pub id: Uuid,
    /// Serial number.
    pub serial_number: String,
    /// Name of the package type.
    pub package_type_name: String,
    /// Volume in litres.
    pub volume_l: f64,
    /// Current status.
    pub status: String,
    /// The packaging run line of the fill.
    pub last_fill_line_id: Option<Uuid>,
    /// When the container was filled (the latest `fill` event).
    pub filled_at: Option<DateTime<Utc>>,
    /// Note of the last `out` status.
    pub out_note: Option<String>,
}

/// The result of one code in a batch scan.
#[derive(Debug, Serialize, ToSchema)]
pub struct BatchItemResult {
    /// Position of the code in the request.
    pub index: usize,
    /// The change applied (or the container already had the status).
    pub ok: bool,
    /// `true` when the container already had the status; no event is written.
    pub unchanged: bool,
    /// The container after the change.
    pub container: Option<Container>,
    /// `not_found`, `not_a_container`, `container_retired`.
    pub error: Option<String>,
}

/// The answer of a batch scan.
#[derive(Debug, Serialize, ToSchema)]
pub struct BatchStatusResult {
    /// One row for each code, in the order of the request.
    pub results: Vec<BatchItemResult>,
    /// Number of codes that changed a container.
    pub changed: usize,
    /// Number of codes with an error.
    pub failed: usize,
}

/// The answer of a fill.
#[derive(Debug, Serialize, ToSchema)]
pub struct FillResult {
    /// The filled containers.
    pub items: Vec<Container>,
}

/// A PDF file.
#[derive(Debug, ToSchema)]
#[schema(value_type = String, format = Binary)]
pub struct PdfFile(pub Vec<u8>);

// --- requests -----------------------------------------------------------------------------

/// Filter of the container list.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct ContainerFilter {
    /// Only this status.
    pub status: Option<String>,
    /// Only this package type.
    pub package_type_id: Option<Uuid>,
    /// Text in the serial number (case blind).
    pub q: Option<String>,
}

/// Filter of the recall list.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct RecallFilter {
    /// Only this status. Default: `filled`, `out`, `allocated`, `on_vehicle` and `with_customer`
    /// (the containers that can still hold product).
    pub status: Option<String>,
}

/// Bulk create. Give `serial_numbers`, or `prefix` and `count`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateContainers {
    /// The package type of every new container.
    pub package_type_id: Uuid,
    /// Explicit serial numbers (1 to 500, 1 to 100 characters each).
    pub serial_numbers: Option<Vec<String>>,
    /// Prefix of generated serial numbers (`KEG-`).
    pub prefix: Option<String>,
    /// Number of serial numbers to generate (1 to 500).
    pub count: Option<u32>,
    /// First number of the generated range (default 1).
    pub start_at: Option<u32>,
    /// Zero padding of the number (default 4, 1 to 9).
    pub digits: Option<u32>,
}

/// The card of a container.
#[derive(Debug, Deserialize, Serialize)]
pub struct ContainerCard {
    /// Coupler: `a`, `d`, `g`, `m`, `s`, `u`, `ball_lock`, `pin_lock` or `other`.
    pub connection_type: Option<String>,
    /// `own`, `leased` or `customer`. A keg of the customer has no deposit.
    pub ownership: String,
    /// Day of purchase, not in the future.
    pub purchased_on: Option<NaiveDate>,
}

/// A scan code in the body.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ScanBody {
    /// The scanned text: the bare token or the text of the QR code.
    pub code: String,
}

/// A status change from a scan.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ScanStatusBody {
    /// The scanned text.
    pub code: String,
    /// New status: `clean`, `out`, `dirty`, `maintenance` or `retired`. Use fill for `filled`.
    pub status: String,
    /// Note (up to 2000 characters). It is kept as `out_note` for `out`.
    pub note: Option<String>,
}

/// A status change of one container, chosen by id (no scan).
#[derive(Debug, Deserialize, ToSchema)]
pub struct ContainerStatusBody {
    /// New status: `clean`, `out`, `dirty`, `maintenance` or `retired`. Use fill for `filled`.
    pub status: String,
    /// Note (up to 2000 characters). It is kept as `out_note` for `out`.
    pub note: Option<String>,
}

/// A status change from many scans.
#[derive(Debug, Deserialize, ToSchema)]
pub struct BatchStatusBody {
    /// The scanned texts (1 to 500).
    pub codes: Vec<String>,
    /// New status. Same values as a single scan.
    pub status: String,
    /// Note for every container.
    pub note: Option<String>,
}

/// Retire request.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct RetireBody {
    /// Reason (up to 2000 characters).
    pub note: Option<String>,
}

/// Fill containers from a packaging run line.
#[derive(Debug, Deserialize, ToSchema)]
pub struct FillBody {
    /// The packaging run line.
    pub packaging_run_line_id: Uuid,
    /// The stock lot for recall.
    pub lot_id: Option<Uuid>,
    /// Containers by identifier.
    pub container_ids: Option<Vec<Uuid>>,
    /// Containers by scanned text.
    pub codes: Option<Vec<String>>,
    /// Reason to fill containers whose latest CIP run failed (owner decision K25). Without it
    /// such a container gives `409 cip_failed`. With it the fill goes on, and the reason is kept
    /// in the fill event and the audit log. 1 to 500 characters.
    pub cip_override_reason: Option<String>,
}

/// One target of a label request.
#[derive(Debug, Deserialize, ToSchema)]
pub struct LabelTarget {
    /// `container`, `vessel` or `lot`.
    pub kind: String,
    /// The identifier.
    pub id: Uuid,
}

/// Query of the label request.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct PaperQuery {
    /// `a4` (default) or `letter`.
    pub paper: Option<String>,
}

/// Label request. Each target gets a new scan code.
#[derive(Debug, Deserialize, ToSchema)]
pub struct LabelBody {
    /// 1 to 100 targets. One label (one PDF page) for each.
    pub targets: Vec<LabelTarget>,
}

// --- helpers ------------------------------------------------------------------------------

/// A package type (bottle, can, keg or cask size).
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct PackageType {
    /// Identifier.
    pub id: Uuid,
    /// `bottle`, `can`, `keg`, `cask`.
    pub kind: String,
    /// Name.
    pub name: String,
    /// Volume in litres.
    pub volume_l: f64,
    /// The package is not reused.
    pub single_use: bool,
    /// Material (for example `stainless steel`).
    pub material: Option<String>,
    /// Empty weight in kg.
    pub tare_kg: Option<f64>,
    /// `true` for a system row (shared by all workspaces, read-only).
    pub system: bool,
    /// Version (`ETag`). `package_type_update` and `package_type_delete` need it in `If-Match`.
    #[schema(required = false)]
    pub version: i64,
}

/// The package types of a workspace: system rows first, then by name.
#[derive(Debug, Serialize, ToSchema)]
pub struct PackageTypeList {
    /// The rows.
    pub items: Vec<PackageType>,
}

/// Body of a package type create.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct CreatePackageType {
    /// `bottle`, `can`, `keg` or `cask`.
    pub kind: String,
    /// Name (1 to 200 characters).
    pub name: String,
    /// Volume in litres (more than 0).
    pub volume_l: f64,
    /// The package is not reused (default `false`).
    pub single_use: Option<bool>,
    /// Material (at most 100 characters).
    pub material: Option<String>,
    /// Empty weight in kg (0 or more).
    pub tare_kg: Option<f64>,
}

pub(crate) const PACKAGE_TYPE_SQL: &str = "SELECT id, kind, name, volume_l, single_use, material, \
     tare_kg, (workspace_id IS NULL) AS system, version FROM package_types";

pub(crate) fn package_type_example() -> Value {
    json!({"id": "0190b6a0-7c1e-7a52-8d5e-3f2a9c4b1d10", "kind": "keg", "name": "Keg 30 L",
        "volume_l": 30.0, "single_use": false, "material": "stainless steel", "tare_kg": 9.5,
        "system": false, "version": 1})
}

fn container_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000001a", "serial_number": "KEG-0001",
        "package_type_id": "0192f1c07a3b70008000000000000010",
        "package_type_name": "Keg 30 L", "package_kind": "keg", "volume_l": 30.0,
        "status": "clean", "last_fill_line_id": null, "last_lot_id": null, "out_note": null,
        "connection_type": "s", "ownership": "own", "purchased_on": "2026-01-15",
        "created_at": "2026-11-26T10:00:00Z", "updated_at": "2026-11-26T10:00:00Z", "version": 1
    })
}

fn event_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000001b", "event_type": "status_changed",
        "occurred_at": "2026-11-26T10:05:00Z", "user_id": "0192f1c07a3b70008000000000000002",
        "old_status": "clean", "new_status": "dirty", "last_fill_line_id": null,
        "last_lot_id": null, "note": null
    })
}

fn counts_example() -> Value {
    json!([
        {"status": "clean", "count": 12}, {"status": "filled", "count": 5},
        {"status": "out", "count": 0}, {"status": "dirty", "count": 3},
        {"status": "maintenance", "count": 0}, {"status": "retired", "count": 1}
    ])
}

/// A 128-bit random token as base32 (RFC 4648, upper case, no padding): 26 characters.
fn scan_token() -> String {
    const ALPHABET: &[u8; 32] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let mut buf = [0u8; 16];
    getrandom::fill(&mut buf).unwrap_or_else(|e| panic!("operating system randomness failed: {e}"));
    let (mut out, mut bits, mut acc) = (String::with_capacity(26), 0u32, 0u32);
    for byte in buf {
        acc = (acc << 8) | u32::from(byte);
        bits += 8;
        while bits >= 5 {
            bits -= 5;
            out.push(char::from(ALPHABET[((acc >> bits) & 31) as usize]));
        }
        acc &= (1 << bits) - 1;
    }
    if bits > 0 {
        out.push(char::from(ALPHABET[((acc << (5 - bits)) & 31) as usize]));
    }
    out
}

/// The token inside the scanned text, and the digest the database stores.
pub(crate) fn code_hash(raw: &str, field: &str) -> ApiResult<Vec<u8>> {
    let raw = raw.trim();
    if raw.is_empty() || raw.chars().count() > 512 {
        return Err(issue(field, "invalid_length"));
    }
    let token = raw
        .rsplit(['/', ':'])
        .find(|part| !part.is_empty())
        .ok_or_else(|| issue(field, "invalid_value"))?;
    Ok(Sha256::digest(token.to_ascii_uppercase().as_bytes()).to_vec())
}

fn parse_status(value: &str, field: &str) -> ApiResult<ContainerStatus> {
    ContainerStatus::parse(value).ok_or_else(|| issue(field, "invalid_value"))
}

fn check_note(note: Option<&str>) -> ApiResult<()> {
    if note.is_some_and(|n| n.chars().count() > 2000) {
        return Err(issue("/note", "invalid_length"));
    }
    Ok(())
}

fn is_not_found(e: &ApiError) -> bool {
    e.problem().code == ErrorCode::NotFound
}

fn constraint_error(e: sqlx::Error) -> ApiError {
    match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/serial_number", "already_exists"),
        // The fill guard trigger of migration 0250 raises `integrity_constraint_violation`.
        Some("23000") => conflict("/status", "not_fillable"),
        Some("23514" | "22003" | "22P02") => issue("/", "constraint_violated"),
        Some("23503") => issue("/", "reference_not_found"),
        _ => e.into(),
    }
}

pub(crate) async fn fetch_container(
    tx: &mut PgConnection,
    id: Uuid,
    lock: bool,
) -> ApiResult<Container> {
    let lock = if lock { " FOR UPDATE OF c" } else { "" };
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{CONTAINER_SQL} AND c.id = $1{lock}"
    )))
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

async fn fetch_lot(tx: &mut PgConnection, id: Uuid) -> ApiResult<LotSummary> {
    sqlx::query_as(
        "SELECT l.id, l.lot_code, l.ingredient_id, i.name AS ingredient_name, l.unit, \
             l.quantity, l.expires_on \
         FROM stock_lots l JOIN ingredients i ON i.id = l.ingredient_id \
         WHERE l.id = $1 AND l.deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

async fn fetch_vessel(tx: &mut PgConnection, id: Uuid) -> ApiResult<VesselSummary> {
    sqlx::query_as(
        "SELECT id, code, name, kind, capacity_l, cleaning_status FROM vessels \
         WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

/// What a scan code points to.
#[derive(Debug, FromRow)]
pub(crate) struct ScanTarget {
    id: Uuid,
    pub(crate) container_id: Option<Uuid>,
    vessel_id: Option<Uuid>,
    lot_id: Option<Uuid>,
}

/// Finds an active scan code. A revoked or unknown code gives `None`.
pub(crate) async fn find_code(tx: &mut PgConnection, hash: &[u8]) -> ApiResult<Option<ScanTarget>> {
    Ok(sqlx::query_as(
        "SELECT id, container_id, vessel_id, lot_id FROM scan_code \
         WHERE code_hash = $1 AND revoked_at IS NULL AND deleted_at IS NULL",
    )
    .bind(hash)
    .fetch_optional(tx)
    .await?)
}

struct NewEvent<'a> {
    container: &'a Container,
    event_type: &'a str,
    scan_code_id: Option<Uuid>,
    old_status: Option<&'a str>,
    new_status: Option<&'a str>,
    line: Option<Uuid>,
    lot: Option<Uuid>,
    note: Option<&'a str>,
}

async fn insert_event(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    e: &NewEvent<'_>,
) -> ApiResult<()> {
    sqlx::query(
        "INSERT INTO container_event (id, workspace_id, container_id, container_serial_snapshot, \
             event_type, scan_code_id, user_id, old_status, new_status, last_fill_line_id, \
             last_lot_id, note) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(e.container.id)
    .bind(&e.container.serial_number)
    .bind(e.event_type)
    .bind(e.scan_code_id)
    .bind(user)
    .bind(e.old_status)
    .bind(e.new_status)
    .bind(e.line)
    .bind(e.lot)
    .bind(e.note)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

/// Result of a status change.
enum Changed {
    Yes(Container),
    Same(Container),
}

impl Changed {
    fn into_container(self) -> Container {
        match self {
            Self::Yes(c) | Self::Same(c) => c,
        }
    }
}

/// Changes the status of a container under a row lock. The same status is a no-op, so a retry is
/// safe. A retired container does not change. `filled` is not allowed here (use a fill).
async fn apply_status(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    id: Uuid,
    new: ContainerStatus,
    note: Option<&str>,
    scan_code_id: Option<Uuid>,
) -> ApiResult<Changed> {
    let before = fetch_container(tx, id, true).await?;
    let old = status_of(&before)?;
    if old == new {
        return Ok(Changed::Same(before));
    }
    if old == ContainerStatus::Retired {
        return Err(conflict("/status", "container_retired"));
    }
    if old.is_tracked() {
        return Err(conflict("/status", "keg_in_circulation"));
    }
    set_status(tx, ctx, ws, &before, new, note, scan_code_id)
        .await
        .map(Changed::Yes)
}

fn status_of(container: &Container) -> ApiResult<ContainerStatus> {
    ContainerStatus::parse(&container.status).ok_or_else(|| ApiError::new(ErrorCode::Internal))
}

/// Writes the new status of a locked container with its event, audit row and outbox event. The
/// caller has checked the change.
pub(crate) async fn set_status(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    before: &Container,
    new: ContainerStatus,
    note: Option<&str>,
    scan_code_id: Option<Uuid>,
) -> ApiResult<Container> {
    let (id, user) = (before.id, ctx.identity.user_id);
    let old = status_of(before)?;
    sqlx::query(
        "UPDATE container SET status = $2, out_note = CASE WHEN $2 = 'out' THEN $3 END, \
             updated_by = $4 WHERE id = $1",
    )
    .bind(id)
    .bind(new.as_str())
    .bind(note)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    insert_event(
        tx,
        ws,
        user,
        &NewEvent {
            container: before,
            event_type: "status_changed",
            scan_code_id,
            old_status: Some(old.as_str()),
            new_status: Some(new.as_str()),
            line: None,
            lot: None,
            note,
        },
    )
    .await?;
    if new == ContainerStatus::Retired {
        revoke_codes(tx, id, user).await?;
    }
    if old == ContainerStatus::Maintenance {
        sqlx::query(
            "UPDATE container_maintenance_records SET closed_at = now(), updated_by = $2 \
             WHERE container_id = $1 AND closed_at IS NULL",
        )
        .bind(id)
        .bind(user)
        .execute(&mut *tx)
        .await?;
    }
    let after = fetch_container(tx, id, false).await?;
    let (audit_event, topic) = if new == ContainerStatus::Retired {
        (AuditEvent::ContainerRetire, "container.retired")
    } else {
        (
            AuditEvent::ContainerStatusChange,
            "container.status_changed",
        )
    };
    record(
        tx,
        ctx,
        ws,
        &after,
        audit_event,
        topic,
        json!({"status": old.as_str()}),
        json!({"status": new.as_str()}),
    )
    .await?;
    Ok(after)
}

/// Revokes every active scan code of a container.
async fn revoke_codes(tx: &mut PgConnection, container: Uuid, user: Uuid) -> ApiResult<()> {
    sqlx::query(
        "UPDATE scan_code SET revoked_at = now(), updated_by = $2 \
         WHERE container_id = $1 AND revoked_at IS NULL",
    )
    .bind(container)
    .bind(user)
    .execute(tx)
    .await?;
    Ok(())
}

/// Writes the audit row and the outbox event of one container change.
#[allow(clippy::too_many_arguments)]
async fn record(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    container: &Container,
    event: AuditEvent,
    topic: &str,
    previous: Value,
    new: Value,
) -> ApiResult<()> {
    db::append_audit(
        tx,
        ws,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(ctx.identity.user_id),
            event,
            record_kind: "container".to_owned(),
            record_id: Some(container.id),
            previous_value: Some(previous),
            new_value: Some(new.clone()),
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
                kind: "container".to_owned(),
                id: container.id,
                version: container.version,
            }),
            data: Some(new),
        },
    )
    .await?;
    Ok(())
}

fn ensure_not_fill(status: ContainerStatus) -> ApiResult<()> {
    if status == ContainerStatus::Filled {
        return Err(issue("/status", "use_fill"));
    }
    if status.is_tracked() {
        return Err(issue("/status", "use_keg_tracking"));
    }
    Ok(())
}

fn target_column(kind: &str) -> &'static str {
    match kind {
        "container" => "container_id",
        "vessel" => "vessel_id",
        _ => "lot_id",
    }
}

async fn insert_code(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    kind: &str,
    target: Uuid,
) -> ApiResult<(Uuid, String)> {
    let (id, token) = (Uuid::now_v7(), scan_token());
    sqlx::query(sqlx::AssertSqlSafe(format!(
        "INSERT INTO scan_code (id, workspace_id, code_hash, {}, created_by) \
         VALUES ($1, $2, $3, $4, $5)",
        target_column(kind)
    )))
    .bind(id)
    .bind(ws)
    .bind(Sha256::digest(token.as_bytes()).to_vec())
    .bind(target)
    .bind(user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok((id, token))
}

async fn status_counts(
    tx: &mut PgConnection,
    filter: &ContainerFilter,
) -> ApiResult<Vec<StatusCount>> {
    let rows: Vec<(String, i64)> = sqlx::query_as(
        "SELECT c.status, count(*) FROM container c WHERE c.deleted_at IS NULL \
           AND ($1::uuid IS NULL OR c.package_type_id = $1) \
           AND ($2::text IS NULL OR strpos(lower(c.serial_number), lower($2)) > 0) \
         GROUP BY c.status",
    )
    .bind(filter.package_type_id)
    .bind(&filter.q)
    .fetch_all(tx)
    .await?;
    let map: BTreeMap<String, i64> = rows.into_iter().collect();
    Ok(ContainerStatus::ALL
        .iter()
        .map(|s| StatusCount {
            status: s.as_str().to_owned(),
            count: map.get(s.as_str()).copied().unwrap_or(0),
        })
        .collect())
}

fn actions_of(ctx: &RequestContext, status: Option<ContainerStatus>, kind: &str) -> Vec<String> {
    let mut actions = Vec::new();
    if ctx.has_permission(READ_PERMISSION) {
        actions.push("view".to_owned());
        if kind == "lot" {
            actions.push("recall".to_owned());
        }
    }
    if kind == "container"
        && status.is_none_or(|s| s != ContainerStatus::Retired && !s.is_tracked())
    {
        if ctx.has_permission(STATUS_PERMISSION) {
            actions.push("change_status".to_owned());
            if status.is_some_and(|s| !s.blocks_fill() && s != ContainerStatus::Filled) {
                actions.push("fill".to_owned());
            }
        }
        if ctx.has_permission(MANAGE_PERMISSION) {
            actions.push("retire".to_owned());
        }
    }
    if ctx.has_permission(MANAGE_PERMISSION)
        && !(kind == "container" && status == Some(ContainerStatus::Retired))
    {
        actions.push("print_label".to_owned());
    }
    actions
}

// --- endpoints ----------------------------------------------------------------------------

/// Resolves a scanned code to its target and the actions the caller may do.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/scan/resolve",
    tag = "containers",
    operation_id = "scan_resolve",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = ScanBody,
    responses((status = 200, description = "The target of the code", body = ScanResolution,
        example = json!({
            "kind": "container", "id": "0192f1c07a3b7000800000000000001a",
            "scan_code_id": "0192f1c07a3b7000800000000000001c", "label": "KEG-0001",
            "container": container_example(), "vessel": null, "lot": null,
            "actions": ["view", "change_status", "fill", "retire", "print_label"]
        })))
)]
pub async fn scan_resolve(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<ScanBody>,
) -> ApiResult<Json<ScanResolution>> {
    ctx.require(READ_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let hash = code_hash(&body.code, "/code")?;
    let mut tx = ctx.begin(&state.db).await?;
    let target = find_code(&mut tx, &hash).await?.ok_or_else(not_found)?;
    let mut out = ScanResolution {
        kind: String::new(),
        id: Uuid::nil(),
        scan_code_id: target.id,
        label: String::new(),
        container: None,
        vessel: None,
        lot: None,
        actions: Vec::new(),
    };
    if let Some(id) = target.container_id {
        let container = fetch_container(&mut tx, id, false).await?;
        if ctx.has_permission(STATUS_PERMISSION) {
            insert_event(
                &mut tx,
                ws,
                ctx.identity.user_id,
                &NewEvent {
                    container: &container,
                    event_type: "scan",
                    scan_code_id: Some(target.id),
                    old_status: None,
                    new_status: None,
                    line: None,
                    lot: None,
                    note: None,
                },
            )
            .await?;
        }
        "container".clone_into(&mut out.kind);
        out.id = id;
        out.label.clone_from(&container.serial_number);
        out.actions = actions_of(&ctx, ContainerStatus::parse(&container.status), "container");
        out.container = Some(container);
    } else if let Some(id) = target.vessel_id {
        let vessel = fetch_vessel(&mut tx, id).await?;
        "vessel".clone_into(&mut out.kind);
        out.id = id;
        out.label.clone_from(&vessel.code);
        out.actions = actions_of(&ctx, None, "vessel");
        out.vessel = Some(vessel);
    } else if let Some(id) = target.lot_id {
        let lot = fetch_lot(&mut tx, id).await?;
        "lot".clone_into(&mut out.kind);
        out.id = id;
        out.label.clone_from(&lot.lot_code);
        out.actions = actions_of(&ctx, None, "lot");
        out.lot = Some(lot);
    } else {
        return Err(not_found());
    }
    tx.commit().await?;
    Ok(Json(out))
}

/// Lists containers with the count of each status.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/containers",
    tag = "containers",
    operation_id = "container_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("status" = Option<String>, Query, description = "Only this status"),
        ("package_type_id" = Option<Uuid>, Query, description = "Only this package type"),
        ("q" = Option<String>, Query, description = "Text in the serial number (case blind)"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`id` (creation order) or `-id` (default)")
    ),
    responses((status = 200, description = "A page of containers", body = ContainerList,
        example = json!({"items": [container_example()], "next_cursor": null,
            "status_counts": counts_example()})))
)]
pub async fn container_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<ContainerFilter>,
) -> ApiResult<Json<ContainerList>> {
    ctx.require(READ_PERMISSION)?;
    if let Some(status) = &filter.status {
        parse_status(status, "status")?;
    }
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{CONTAINER_SQL} AND ($1::text IS NULL OR c.status = $1) \
           AND ($2::uuid IS NULL OR c.package_type_id = $2) \
           AND ($3::text IS NULL OR strpos(lower(c.serial_number), lower($3)) > 0) \
           AND ($4::uuid IS NULL OR c.id {cmp} $4) \
         ORDER BY c.id {dir} LIMIT $5"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<Container> = sqlx::query_as(sql)
        .bind(&filter.status)
        .bind(filter.package_type_id)
        .bind(&filter.q)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    let counts = status_counts(&mut tx, &filter).await?;
    let page = Page::from_rows(rows, paging.limit, &paging.sort, |r| id_cursor(r.id));
    Ok(Json(ContainerList {
        items: page.items,
        next_cursor: page.next_cursor,
        status_counts: counts,
    }))
}

/// Reads one container with its latest history.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/containers/{id}",
    tag = "containers",
    operation_id = "container_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Container")
    ),
    responses(
        (status = 200, description = "The container", body = ContainerDetail,
            example = json!({"container": container_example(), "events": [event_example()]})),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn container_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let container = fetch_container(&mut tx, id, false).await?;
    let events: Vec<ContainerEvent> = sqlx::query_as(
        "SELECT id, event_type, occurred_at, user_id, old_status, new_status, last_fill_line_id, \
             last_lot_id, note FROM container_event WHERE container_id = $1 \
         ORDER BY occurred_at DESC, id DESC LIMIT 50",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let version = container.version;
    Ok(concurrency::conditional_get(
        &headers,
        version,
        &ContainerDetail { container, events },
    ))
}

fn serials_of(body: &CreateContainers) -> ApiResult<Vec<String>> {
    let serials: Vec<String> = match (&body.serial_numbers, &body.prefix, body.count) {
        (Some(list), None, None) => list.iter().map(|s| s.trim().to_owned()).collect(),
        (None, prefix, Some(count)) => {
            let prefix = prefix.as_deref().unwrap_or_default();
            let digits = body.digits.unwrap_or(4);
            if !(1..=9).contains(&digits) {
                return Err(issue("/digits", "out_of_range"));
            }
            let start = u64::from(body.start_at.unwrap_or(1));
            crate::ensure_bulk_len("/count", count as usize)?;
            (0..u64::from(count))
                .map(|i| format!("{prefix}{:0width$}", start + i, width = digits as usize))
                .collect()
        }
        _ => return Err(issue("/serial_numbers", "give_list_or_prefix_and_count")),
    };
    crate::ensure_bulk_len("/serial_numbers", serials.len())?;
    let mut seen = BTreeSet::new();
    for (i, s) in serials.iter().enumerate() {
        if s.is_empty() || s.chars().count() > 100 {
            return Err(issue(&format!("/serial_numbers/{i}"), "invalid_length"));
        }
        if !seen.insert(s.as_str()) {
            return Err(issue(&format!("/serial_numbers/{i}"), "duplicate"));
        }
    }
    Ok(serials)
}

/// Creates many containers with serial numbers. Each container gets a scan code. The tokens are
/// in the answer only.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/containers",
    tag = "containers",
    operation_id = "container_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = CreateContainers,
    responses((status = 201, description = "The new containers and their scan tokens",
        body = CreatedContainers,
        example = json!({"items": [{"container": container_example(),
            "scan_token": "Zk3b0Qm1x7pYtq2D8aVnLw5H9cRjUeSf"}]})))
)]
pub async fn container_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<CreateContainers>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let serials = serials_of(&body)?;
    let mut tx = ctx.begin(&state.db).await?;
    let exists: Option<bool> =
        sqlx::query_scalar("SELECT true FROM package_types WHERE id = $1 AND deleted_at IS NULL")
            .bind(body.package_type_id)
            .fetch_optional(&mut *tx)
            .await?;
    if exists.is_none() {
        return Err(issue("/package_type_id", "not_found"));
    }
    let mut items = Vec::with_capacity(serials.len());
    for (i, serial) in serials.iter().enumerate() {
        let id = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO container (id, workspace_id, serial_number, package_type_id, created_by) \
             VALUES ($1, $2, $3, $4, $5)",
        )
        .bind(id)
        .bind(ws)
        .bind(serial)
        .bind(body.package_type_id)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(|e| match sqlstate(&e).as_deref() {
            Some("23505") => ApiError::new(ErrorCode::Conflict).with_errors(vec![
                FieldIssue::new(format!("/serial_numbers/{i}"), "already_exists")
                    .with_params(json!({"serial_number": serial})),
            ]),
            _ => constraint_error(e),
        })?;
        let (_, token) = insert_code(&mut tx, ws, user, "container", id).await?;
        items.push(CreatedContainer {
            container: fetch_container(&mut tx, id, false).await?,
            scan_token: token,
        });
    }
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/containers"),
        1,
        &CreatedContainers { items },
    ))
}

/// Checks the card of a container.
pub(crate) fn check_card(card: &ContainerCard) -> ApiResult<()> {
    one_of(
        "/connection_type",
        card.connection_type.as_deref(),
        CONNECTIONS,
    )?;
    one_of("/ownership", Some(&card.ownership), OWNERSHIPS)?;
    if card
        .purchased_on
        .is_some_and(|d| d > Utc::now().date_naive() || d.year() < 1900)
    {
        return Err(issue("/purchased_on", "out_of_range"));
    }
    Ok(())
}

/// Changes the card of a container: coupler, owner and day of purchase. The serial number and the
/// size do not change. Fields: `connection_type`, `ownership`, `purchased_on`.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/containers/{id}",
    tag = "containers",
    operation_id = "container_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Container")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The container", body = Container,
        example = json!(container_example())))
)]
pub async fn container_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = fetch_container(&mut tx, id, true).await?;
    concurrency::check_if_match(
        concurrency::Concurrency::FieldLww,
        &headers,
        before.version,
        || json!(before),
    )?;
    let card: ContainerCard = patched(
        &before,
        &["connection_type", "ownership", "purchased_on"],
        &patch,
    )?;
    check_card(&card)?;
    sqlx::query(
        "UPDATE container SET connection_type = $2, ownership = $3, purchased_on = $4, \
             updated_by = $5 WHERE id = $1",
    )
    .bind(id)
    .bind(&card.connection_type)
    .bind(&card.ownership)
    .bind(card.purchased_on)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let after = fetch_container(&mut tx, id, false).await?;
    audit(&mut tx, &ctx, ws, "container", id, Some(&before), &after).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        after.version,
        &after,
    ))
}

/// Retires a container for good. A retired container cannot be filled or changed. Repeat is safe.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/containers/{id}/retire",
    tag = "containers",
    operation_id = "container_retire",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Container")
    ),
    request_body = RetireBody,
    responses((status = 200, description = "The retired container", body = Container,
        example = json!(container_example())))
)]
pub async fn container_retire(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<RetireBody>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check_note(body.note.as_deref())?;
    let mut tx = ctx.begin(&state.db).await?;
    let result = apply_status(
        &mut tx,
        &ctx,
        ws,
        id,
        ContainerStatus::Retired,
        body.note.as_deref(),
        None,
    )
    .await?;
    tx.commit().await?;
    let c = result.into_container();
    Ok(concurrency::record_response(StatusCode::OK, c.version, &c))
}

/// Changes the status of the container that a scanned code points to.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/scan/status",
    tag = "containers",
    operation_id = "scan_status",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = ScanStatusBody,
    responses((status = 200, description = "The container after the change", body = Container,
        example = json!(container_example())))
)]
pub async fn scan_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<ScanStatusBody>,
) -> ApiResult<Response> {
    ctx.require(STATUS_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let status = parse_status(&body.status, "/status")?;
    ensure_not_fill(status)?;
    if status == ContainerStatus::Retired {
        ctx.require(MANAGE_PERMISSION)?;
    }
    check_note(body.note.as_deref())?;
    let hash = code_hash(&body.code, "/code")?;
    let mut tx = ctx.begin(&state.db).await?;
    let target = find_code(&mut tx, &hash).await?.ok_or_else(not_found)?;
    let id = target
        .container_id
        .ok_or_else(|| issue("/code", "not_a_container"))?;
    let result = apply_status(
        &mut tx,
        &ctx,
        ws,
        id,
        status,
        body.note.as_deref(),
        Some(target.id),
    )
    .await?;
    tx.commit().await?;
    let c = result.into_container();
    Ok(concurrency::record_response(StatusCode::OK, c.version, &c))
}

/// Changes the status of one container from its detail page, without a scan. The same rules as
/// a scan apply: the same status is a no-op, and a retired container does not change.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/containers/{id}/status",
    tag = "containers",
    operation_id = "container_status",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Container")
    ),
    request_body = ContainerStatusBody,
    responses((status = 200, description = "The container after the change", body = Container,
        example = json!(container_example())))
)]
pub async fn container_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<ContainerStatusBody>,
) -> ApiResult<Response> {
    ctx.require(STATUS_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let status = parse_status(&body.status, "/status")?;
    ensure_not_fill(status)?;
    if status == ContainerStatus::Retired {
        ctx.require(MANAGE_PERMISSION)?;
    }
    check_note(body.note.as_deref())?;
    let mut tx = ctx.begin(&state.db).await?;
    let result = apply_status(&mut tx, &ctx, ws, id, status, body.note.as_deref(), None).await?;
    tx.commit().await?;
    let c = result.into_container();
    Ok(concurrency::record_response(StatusCode::OK, c.version, &c))
}

/// Changes the status of many containers from many scans. Each code has its own result. A bad
/// code does not stop the others.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/scan/status-batch",
    tag = "containers",
    operation_id = "scan_status_batch",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = BatchStatusBody,
    responses((status = 200, description = "One result for each code", body = BatchStatusResult,
        example = json!({"results": [
            {"index": 0, "ok": true, "unchanged": false, "container": container_example(),
             "error": null},
            {"index": 1, "ok": false, "unchanged": false, "container": null,
             "error": "not_found"}],
            "changed": 1, "failed": 1})))
)]
pub async fn scan_status_batch(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<BatchStatusBody>,
) -> ApiResult<Json<BatchStatusResult>> {
    ctx.require(STATUS_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let status = parse_status(&body.status, "/status")?;
    ensure_not_fill(status)?;
    if status == ContainerStatus::Retired {
        ctx.require(MANAGE_PERMISSION)?;
    }
    check_note(body.note.as_deref())?;
    crate::ensure_bulk_len("/codes", body.codes.len())?;
    let hashes = body
        .codes
        .iter()
        .enumerate()
        .map(|(i, c)| code_hash(c, &format!("/codes/{i}")))
        .collect::<ApiResult<Vec<_>>>()?;
    let mut tx = ctx.begin(&state.db).await?;
    let mut results = Vec::with_capacity(hashes.len());
    for (index, hash) in hashes.iter().enumerate() {
        let failed = |error: &str| BatchItemResult {
            index,
            ok: false,
            unchanged: false,
            container: None,
            error: Some(error.to_owned()),
        };
        let Some(target) = find_code(&mut tx, hash).await? else {
            results.push(failed("not_found"));
            continue;
        };
        let Some(id) = target.container_id else {
            results.push(failed("not_a_container"));
            continue;
        };
        match apply_status(
            &mut tx,
            &ctx,
            ws,
            id,
            status,
            body.note.as_deref(),
            Some(target.id),
        )
        .await
        {
            Ok(changed) => {
                let unchanged = matches!(changed, Changed::Same(_));
                results.push(BatchItemResult {
                    index,
                    ok: true,
                    unchanged,
                    container: Some(changed.into_container()),
                    error: None,
                });
            }
            Err(e) if e.errors().iter().any(|i| i.code == "container_retired") => {
                results.push(failed("container_retired"));
            }
            Err(e) if is_not_found(&e) => results.push(failed("not_found")),
            Err(e) => return Err(e),
        }
    }
    tx.commit().await?;
    let changed = results.iter().filter(|r| r.ok && !r.unchanged).count();
    let failed = results.iter().filter(|r| !r.ok).count();
    Ok(Json(BatchStatusResult {
        results,
        changed,
        failed,
    }))
}

#[derive(Debug, FromRow)]
struct LineRow {
    batch_id: Uuid,
    package_type_id: Uuid,
    quantity: i32,
}

/// The last CIP run of a container when it failed.
#[derive(FromRow)]
struct FailedCip {
    container_id: Uuid,
    id: Uuid,
    ended_at: DateTime<Utc>,
}

/// Finds the containers whose last CIP run failed and that had no fill after that run (K25).
/// A later passing run or a fill clears the block. The order of runs is the creation order.
async fn failed_cip_runs(
    tx: &mut PgConnection,
    ids: &[Uuid],
) -> ApiResult<BTreeMap<Uuid, FailedCip>> {
    let rows: Vec<FailedCip> = sqlx::query_as(
        "SELECT l.container_id, l.id, l.ended_at FROM ( \
             SELECT DISTINCT ON (t.id) t.id AS container_id, r.id, r.ended_at, r.result, \
                 r.created_at \
             FROM unnest($1::uuid[]) AS t(id) \
             JOIN cip_run r ON r.target_kind = 'container' AND t.id = ANY(r.target_ids) \
             ORDER BY t.id, r.id DESC \
         ) l \
         WHERE l.result = 'fail' AND NOT EXISTS ( \
             SELECT 1 FROM container_event e WHERE e.container_id = l.container_id \
               AND e.event_type = 'fill' AND e.occurred_at > l.created_at)",
    )
    .bind(ids)
    .fetch_all(&mut *tx)
    .await?;
    Ok(rows.into_iter().map(|r| (r.container_id, r)).collect())
}

/// Fills containers from a packaging run line. The whole request fails with `409` when one
/// container is dirty, in maintenance, retired, already filled or of another package type.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/containers/fill",
    tag = "containers",
    operation_id = "container_fill",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = FillBody,
    responses((status = 200, description = "The filled containers", body = FillResult,
        example = json!({"items": [container_example()]})))
)]
pub async fn container_fill(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<FillBody>,
) -> ApiResult<Json<FillResult>> {
    ctx.require(STATUS_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut ids: Vec<Uuid> = body.container_ids.clone().unwrap_or_default();
    let mut tx = ctx.begin(&state.db).await?;
    for (i, raw) in body.codes.iter().flatten().enumerate() {
        let hash = code_hash(raw, &format!("/codes/{i}"))?;
        let target = find_code(&mut tx, &hash).await?.ok_or_else(not_found)?;
        ids.push(
            target
                .container_id
                .ok_or_else(|| issue(&format!("/codes/{i}"), "not_a_container"))?,
        );
    }
    let mut seen = BTreeSet::new();
    ids.retain(|id| seen.insert(*id));
    crate::ensure_bulk_len("/container_ids", ids.len())?;
    let line: LineRow = sqlx::query_as(
        "SELECT batch_id, package_type_id, quantity FROM packaging_run_lines \
         WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(body.packaging_run_line_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| issue("/packaging_run_line_id", "not_found"))?;
    crate::deviations::check_not_held(&mut tx, line.batch_id, "/packaging_run_line_id").await?;
    if let Some(lot) = body.lot_id {
        fetch_lot(&mut tx, lot)
            .await
            .map_err(|_| issue("/lot_id", "not_found"))?;
    }
    let rows: Vec<Container> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{CONTAINER_SQL} AND c.id = ANY($1) ORDER BY c.id FOR UPDATE OF c"
    )))
    .bind(&ids)
    .fetch_all(&mut *tx)
    .await?;
    if rows.len() != ids.len() {
        return Err(not_found());
    }
    let override_reason = body.cip_override_reason.as_deref().map(str::trim);
    if override_reason.is_some_and(|r| r.is_empty() || r.chars().count() > 500) {
        return Err(issue("/cip_override_reason", "invalid_length"));
    }
    let failed_cip = failed_cip_runs(&mut tx, &ids).await?;
    let mut problems = Vec::new();
    for c in &rows {
        let status = ContainerStatus::parse(&c.status);
        if let Some(run) = failed_cip.get(&c.id) {
            // K25 (owner, 2026-12-13): a failed CIP blocks the fill with a warning. A reason in
            // `cip_override_reason` passes the block; the dirty status of the failed run is
            // part of that block, so only the other fill checks apply.
            if override_reason.is_some() {
                if !matches!(
                    status,
                    Some(ContainerStatus::Clean | ContainerStatus::Dirty | ContainerStatus::Filled)
                ) {
                    problems.push(
                        FieldIssue::new("/container_ids", "not_fillable").with_params(
                            json!({"container_id": c.id, "serial_number": c.serial_number,
                               "status": c.status}),
                        ),
                    );
                } else if status == Some(ContainerStatus::Filled) {
                    problems.push(
                        FieldIssue::new("/container_ids", "already_filled").with_params(
                            json!({"container_id": c.id, "serial_number": c.serial_number,
                               "status": c.status}),
                        ),
                    );
                } else if c.package_type_id != line.package_type_id {
                    problems.push(
                        FieldIssue::new("/container_ids", "package_type_mismatch").with_params(
                            json!({"container_id": c.id, "serial_number": c.serial_number,
                                   "status": c.status}),
                        ),
                    );
                }
                continue;
            }
            problems.push(
                FieldIssue::new("/container_ids", "cip_failed").with_params(json!({
                    "container_id": c.id, "serial_number": c.serial_number, "status": c.status,
                    "cip_run_id": run.id, "cip_ended_at": run.ended_at, "overridable": true
                })),
            );
            continue;
        }
        let code = if status.is_none_or(ContainerStatus::blocks_fill) {
            Some("not_fillable")
        } else if status == Some(ContainerStatus::Filled) {
            Some("already_filled")
        } else if c.package_type_id != line.package_type_id {
            Some("package_type_mismatch")
        } else {
            None
        };
        if let Some(code) = code {
            problems.push(FieldIssue::new("/container_ids", code).with_params(json!({
                "container_id": c.id, "serial_number": c.serial_number, "status": c.status
            })));
        }
    }
    if !problems.is_empty() {
        return Err(ApiError::new(ErrorCode::Conflict).with_errors(problems));
    }
    let already: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM container WHERE last_fill_line_id = $1 \
           AND status IN ('filled', 'out', 'allocated', 'on_vehicle', 'with_customer') \
           AND deleted_at IS NULL",
    )
    .bind(body.packaging_run_line_id)
    .fetch_one(&mut *tx)
    .await?;
    if already + i64::try_from(ids.len()).unwrap_or(i64::MAX) > i64::from(line.quantity) {
        return Err(
            conflict("/container_ids", "line_quantity_exceeded").with_current(json!({
                "line_quantity": line.quantity, "already_filled": already
            })),
        );
    }
    for c in &rows {
        let overridden = failed_cip.contains_key(&c.id);
        let mut from_status = c.status.as_str();
        if overridden && from_status != "clean" {
            // The database refuses a fill from `dirty`. The override first records a status
            // change to `clean` with the reason, then the fill follows (K25).
            sqlx::query("UPDATE container SET status = 'clean', updated_by = $2 WHERE id = $1")
                .bind(c.id)
                .bind(user)
                .execute(&mut *tx)
                .await
                .map_err(constraint_error)?;
            insert_event(
                &mut tx,
                ws,
                user,
                &NewEvent {
                    container: c,
                    event_type: "status_changed",
                    scan_code_id: None,
                    old_status: Some(from_status),
                    new_status: Some("clean"),
                    line: None,
                    lot: None,
                    note: override_reason,
                },
            )
            .await?;
            from_status = "clean";
        }
        sqlx::query(
            "UPDATE container SET status = 'filled', last_fill_line_id = $2, last_lot_id = $3, \
                 out_note = NULL, updated_by = $4 WHERE id = $1",
        )
        .bind(c.id)
        .bind(body.packaging_run_line_id)
        .bind(body.lot_id)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
        insert_event(
            &mut tx,
            ws,
            user,
            &NewEvent {
                container: c,
                event_type: "fill",
                scan_code_id: None,
                old_status: Some(from_status),
                new_status: Some("filled"),
                line: Some(body.packaging_run_line_id),
                lot: body.lot_id,
                note: overridden.then_some(override_reason).flatten(),
            },
        )
        .await?;
        let after = fetch_container(&mut tx, c.id, false).await?;
        record(
            &mut tx,
            &ctx,
            ws,
            &after,
            AuditEvent::ContainerFill,
            "container.filled",
            json!({"status": from_status}),
            json!({"status": "filled", "packaging_run_line_id": body.packaging_run_line_id,
                   "lot_id": body.lot_id,
                   "cip_override_reason": overridden.then_some(override_reason).flatten()}),
        )
        .await?;
    }
    let mut items = Vec::with_capacity(ids.len());
    for id in &ids {
        items.push(fetch_container(&mut tx, *id, false).await?);
    }
    tx.commit().await?;
    Ok(Json(FillResult { items }))
}

/// Recall query: the containers filled from a stock lot. A container matches when its last fill
/// names the lot, or when its last fill line belongs to a batch that consumed the lot. Each
/// container is listed once.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/recall/lots/{lot_id}/containers",
    tag = "containers",
    operation_id = "recall_containers",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("lot_id" = Uuid, Path, description = "Stock lot"),
        ("status" = Option<String>, Query,
            description = "Only this status (default: `filled`, `out`, `allocated`, `on_vehicle` and \
                `with_customer`)"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`id` (creation order, default) or `-id`")
    ),
    responses((status = 200, description = "A page of containers", body = Page<RecallContainer>,
        example = json!({"items": [{
            "id": "0192f1c07a3b7000800000000000001a", "serial_number": "KEG-0001",
            "package_type_name": "Keg 30 L", "volume_l": 30.0, "status": "filled",
            "last_fill_line_id": "0192f1c07a3b7000800000000000001d",
            "filled_at": "2026-11-26T11:00:00Z", "out_note": null}],
            "next_cursor": null})))
)]
pub async fn recall_containers(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, lot_id)): Path<(Uuid, Uuid)>,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<RecallFilter>,
) -> ApiResult<Json<Page<RecallContainer>>> {
    ctx.require(READ_PERMISSION)?;
    if let Some(status) = &filter.status {
        parse_status(status, "status")?;
    }
    let paging = paging(&params, &["id"], "id")?;
    let mut tx = ctx.begin(&state.db).await?;
    fetch_lot(&mut tx, lot_id).await?;
    let page = recall_page(&mut tx, lot_id, filter.status.as_deref(), &paging).await?;
    Ok(Json(page))
}

/// One page of the containers filled from a stock lot (`recall_containers`, `lot_trace_get`).
/// A container matches when its last fill names the lot, or when its last fill line belongs to a
/// batch that consumed the lot. Without `status`, the page has the containers that
/// can still hold product.
pub(crate) async fn recall_page(
    tx: &mut PgConnection,
    lot_id: Uuid,
    status: Option<&str>,
    paging: &crate::library::Paging,
) -> ApiResult<Page<RecallContainer>> {
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT c.id, c.serial_number, p.name AS package_type_name, p.volume_l, c.status, \
             c.last_fill_line_id, c.out_note, \
             (SELECT max(e.occurred_at) FROM container_event e \
               WHERE e.container_id = c.id AND e.event_type = 'fill') AS filled_at \
         FROM container c JOIN package_types p ON p.id = c.package_type_id \
         WHERE c.deleted_at IS NULL \
           AND (c.last_lot_id = $1 OR c.last_fill_line_id IN ( \
                SELECT l.id FROM packaging_run_lines l WHERE l.deleted_at IS NULL \
                  AND l.batch_id IN (SELECT m.batch_id FROM stock_movements m \
                                     WHERE m.lot_id = $1 AND m.kind = 'consume' \
                                       AND m.batch_id IS NOT NULL))) \
           AND (CASE WHEN $2::text IS NULL THEN c.status IN ('filled', 'out', 'allocated', \
                         'on_vehicle', 'with_customer') \
                     ELSE c.status = $2 END) \
           AND ($3::uuid IS NULL OR c.id {cmp} $3) \
         ORDER BY c.id {dir} LIMIT $4"
    ));
    let rows: Vec<RecallContainer> = sqlx::query_as(sql)
        .bind(lot_id)
        .bind(status)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Page::from_rows(rows, paging.limit, &paging.sort, |r| {
        id_cursor(r.id)
    }))
}

// --- labels -------------------------------------------------------------------------------

/// Labels on one PDF page: 3 columns and 8 rows.
const LABELS_PER_PAGE: usize = 24;
const COLUMNS: usize = 3;
const ROWS: usize = 8;
/// Page margin in points.
const MARGIN: f32 = 18.0;

/// The text of one label.
struct LabelText {
    caption: &'static str,
    title: String,
    lines: Vec<String>,
}

fn trim_number(value: f64) -> String {
    let text = format!("{value:.2}");
    text.trim_end_matches('0').trim_end_matches('.').to_owned()
}

async fn label_text(tx: &mut PgConnection, kind: &str, id: Uuid) -> ApiResult<LabelText> {
    match kind {
        "container" => {
            let c = fetch_container(tx, id, false).await?;
            if c.status == ContainerStatus::Retired.as_str() {
                return Err(conflict("/status", "container_retired"));
            }
            Ok(LabelText {
                caption: "CONTAINER",
                title: c.serial_number,
                lines: vec![
                    format!("{} L", trim_number(c.volume_l)),
                    format!("{} ({})", c.package_type_name, c.package_kind),
                ],
            })
        }
        "vessel" => {
            let v = fetch_vessel(tx, id).await?;
            Ok(LabelText {
                caption: "TANK",
                title: v.code,
                lines: vec![format!("{} L", trim_number(v.capacity_l)), v.name],
            })
        }
        "lot" => {
            let l = fetch_lot(tx, id).await?;
            let mut lines = vec![l.ingredient_name];
            if let Some(day) = l.expires_on {
                lines.push(format!("Best before {day}"));
            }
            Ok(LabelText {
                caption: "LOT",
                title: l.lot_code,
                lines,
            })
        }
        _ => Err(issue("/targets", "invalid_value")),
    }
}

/// Folds text to ASCII for the built-in PDF fonts and escapes the PDF string characters.
/// Other characters become `?`.
fn pdf_string(text: &str) -> String {
    let mut out = String::from("(");
    for c in text.chars() {
        match c {
            '(' | ')' | '\\' => {
                out.push('\\');
                out.push(c);
            }
            c if c.is_ascii() && !c.is_ascii_control() => out.push(c),
            _ => out.push('?'),
        }
    }
    out.push(')');
    out
}

/// Page size in points of a `paper` value.
fn paper_size(paper: Option<&str>) -> ApiResult<(f32, f32)> {
    match paper.unwrap_or("a4") {
        "a4" => Ok((595.28, 841.89)),
        "letter" => Ok((612.0, 792.0)),
        _ => Err(issue("paper", "invalid_value")),
    }
}

/// The content stream of one page: a grid of up to 24 labels.
#[allow(clippy::cast_precision_loss)]
fn page_content(chunk: &[(String, LabelText)], (width, height): (f32, f32)) -> ApiResult<String> {
    use std::fmt::Write;
    let cell_w = (width - 2.0 * MARGIN) / COLUMNS as f32;
    let cell_h = (height - 2.0 * MARGIN) / ROWS as f32;
    let mut out = String::new();
    for (k, (payload, text)) in chunk.iter().enumerate() {
        let x = MARGIN + (k % COLUMNS) as f32 * cell_w;
        let y = height - MARGIN - ((k / COLUMNS) + 1) as f32 * cell_h;
        let _ = writeln!(
            out,
            "0.75 G 0.25 w {x:.2} {y:.2} {cell_w:.2} {cell_h:.2} re S"
        );
        let qr = qrcode::QrCode::with_error_correction_level(payload, qrcode::EcLevel::M)
            .map_err(|_| ApiError::new(ErrorCode::Internal))?;
        let modules = qr.width();
        let quiet = 2usize;
        let side = cell_h - 12.0;
        let module = side / (modules + 2 * quiet) as f32;
        let (qx, qy) = (x + 6.0, y + 6.0);
        out.push_str("0 g\n");
        let colors = qr.to_colors();
        for row in 0..modules {
            for col in 0..modules {
                if colors[row * modules + col] == qrcode::Color::Dark {
                    let mx = qx + (col + quiet) as f32 * module;
                    let my = qy + side - (row + quiet + 1) as f32 * module;
                    let _ = writeln!(out, "{mx:.2} {my:.2} {module:.2} {module:.2} re");
                }
            }
        }
        out.push_str("f\n");
        let tx = qx + side + 6.0;
        let avail = cell_w - side - 18.0;
        let font_size = (avail / (text.title.chars().count().max(1) as f32 * 0.6)).clamp(6.0, 13.0);
        let top = y + cell_h - 16.0;
        let _ = writeln!(
            out,
            "BT /F1 6 Tf {tx:.2} {top:.2} Td {} Tj ET",
            pdf_string(text.caption)
        );
        let _ = writeln!(
            out,
            "BT /F2 {font_size:.1} Tf {tx:.2} {:.2} Td {} Tj ET",
            top - font_size - 3.0,
            pdf_string(&text.title)
        );
        for (i, line) in text.lines.iter().enumerate() {
            let _ = writeln!(
                out,
                "BT /F1 8 Tf {tx:.2} {:.2} Td {} Tj ET",
                top - font_size - 16.0 - i as f32 * 10.0,
                pdf_string(line)
            );
        }
    }
    Ok(out)
}

/// Writes the PDF by hand: a catalog, a page tree, two built-in fonts (Helvetica and
/// Helvetica-Bold) and one page with one content stream for each 24 labels.
fn label_pdf(labels: &[(String, LabelText)], size: (f32, f32)) -> ApiResult<Vec<u8>> {
    let chunks: Vec<&[(String, LabelText)]> = labels.chunks(LABELS_PER_PAGE).collect();
    let mut out: Vec<u8> = b"%PDF-1.4\n".to_vec();
    let mut offsets: Vec<usize> = Vec::new();
    let mut object = |out: &mut Vec<u8>, body: &str| {
        offsets.push(out.len());
        out.extend_from_slice(format!("{} 0 obj\n{body}\nendobj\n", offsets.len()).as_bytes());
    };
    let kids: Vec<String> = (0..chunks.len())
        .map(|i| format!("{} 0 R", 5 + 2 * i))
        .collect();
    object(&mut out, "<< /Type /Catalog /Pages 2 0 R >>");
    object(
        &mut out,
        &format!(
            "<< /Type /Pages /Kids [{}] /Count {} >>",
            kids.join(" "),
            chunks.len()
        ),
    );
    object(
        &mut out,
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    );
    object(
        &mut out,
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    );
    for (i, chunk) in chunks.iter().enumerate() {
        object(
            &mut out,
            &format!(
                "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {:.2} {:.2}] \
                 /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {} 0 R >>",
                size.0,
                size.1,
                6 + 2 * i
            ),
        );
        let content = page_content(chunk, size)?;
        object(
            &mut out,
            &format!(
                "<< /Length {} >>\nstream\n{content}endstream",
                content.len()
            ),
        );
    }
    let xref = out.len();
    out.extend_from_slice(
        format!("xref\n0 {}\n0000000000 65535 f \n", offsets.len() + 1).as_bytes(),
    );
    for offset in &offsets {
        out.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
    }
    out.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n",
            offsets.len() + 1
        )
        .as_bytes(),
    );
    Ok(out)
}

/// Prints labels. Each target gets a new scan code whose token is in the QR code. The answer is
/// one PDF with 24 labels on a page (A4 or US Letter by `paper`). Every call issues new codes. A
/// reprint does not revoke earlier codes: retire a container to revoke its codes.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/labels",
    tag = "containers",
    operation_id = "label_print",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("paper" = Option<String>, Query, description = "`a4` (default) or `letter`")
    ),
    request_body = LabelBody,
    responses((status = 200, description = "A PDF file, 24 labels on each page",
        body = PdfFile, content_type = "application/pdf", example = json!("%PDF-1.4")))
)]
pub async fn label_print(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(query): ApiQuery<PaperQuery>,
    ApiJson(body): ApiJson<LabelBody>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let size = paper_size(query.paper.as_deref())?;
    if body.targets.is_empty() || body.targets.len() > LABEL_MAX_TARGETS {
        return Err(ApiError::validation(vec![
            FieldIssue::new("/targets", "too_many_items")
                .with_params(json!({"min": 1, "max": LABEL_MAX_TARGETS})),
        ]));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let mut labels = Vec::with_capacity(body.targets.len());
    for (i, t) in body.targets.iter().enumerate() {
        let text = label_text(&mut tx, &t.kind, t.id).await.map_err(|e| {
            if is_not_found(&e) {
                issue(&format!("/targets/{i}/id"), "not_found")
            } else {
                e
            }
        })?;
        let (_, token) = insert_code(&mut tx, ws, user, &t.kind, t.id).await?;
        labels.push((format!("{QR_PREFIX}{token}"), text));
    }
    let pdf = label_pdf(&labels, size)?;
    let targets: Vec<Value> = body
        .targets
        .iter()
        .map(|t| json!({"kind": t.kind, "id": t.id}))
        .collect();
    db::append_audit(
        &mut tx,
        ws,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(user),
            event: AuditEvent::LabelIssue,
            record_kind: "label".to_owned(),
            record_id: None,
            previous_value: None,
            new_value: Some(json!({"targets": targets})),
            reason: None,
        },
    )
    .await?;
    db::outbox::enqueue(
        &mut tx,
        &db::outbox::NewOutboxEvent {
            topic: "label.issued".to_owned(),
            workspace_id: Some(ws),
            entity: None,
            data: Some(json!({"count": targets.len()})),
        },
    )
    .await?;
    tx.commit().await?;
    let mut response = (StatusCode::OK, pdf).into_response();
    let h = response.headers_mut();
    h.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/pdf"),
    );
    h.insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_static("inline; filename=\"labels.pdf\""),
    );
    h.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, no-store"),
    );
    Ok(response)
}

/// Checks the fields of a package type.
pub(crate) fn check_package_type(body: &CreatePackageType) -> ApiResult<()> {
    let mut issues = Vec::new();
    if !matches!(body.kind.as_str(), "bottle" | "can" | "keg" | "cask") {
        issues.push(FieldIssue::new("/kind", "invalid_value"));
    }
    if body.name.is_empty() || body.name.chars().count() > 200 {
        issues.push(FieldIssue::new("/name", "invalid_length"));
    }
    if !body.volume_l.is_finite() || body.volume_l <= 0.0 {
        issues.push(FieldIssue::new("/volume_l", "invalid_value"));
    }
    if body
        .material
        .as_deref()
        .is_some_and(|m| m.chars().count() > 100)
    {
        issues.push(FieldIssue::new("/material", "invalid_length"));
    }
    if body.tare_kg.is_some_and(|t| !t.is_finite() || t < 0.0) {
        issues.push(FieldIssue::new("/tare_kg", "invalid_value"));
    }
    if !issues.is_empty() {
        return Err(ApiError::validation(issues));
    }
    Ok(())
}

/// Lists the system package types and the package types of the workspace.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/package-types",
    tag = "containers",
    operation_id = "package_type_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "System rows first, then by name",
        body = PackageTypeList, example = json!({"items": [package_type_example()]})))
)]
pub async fn package_type_list(
    State(state): State<AppState>,
    ctx: RequestContext,
) -> ApiResult<Json<PackageTypeList>> {
    if !ctx.has_permission(READ_PERMISSION) {
        ctx.require(MANAGE_PERMISSION)?;
    }
    let mut tx = ctx.begin(&state.db).await?;
    let items: Vec<PackageType> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{PACKAGE_TYPE_SQL} WHERE deleted_at IS NULL ORDER BY (workspace_id IS NULL) DESC, name, id"
    )))
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(PackageTypeList { items }))
}

/// Creates a package type in the workspace.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/package-types",
    tag = "containers",
    operation_id = "package_type_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = CreatePackageType,
    responses((status = 201, description = "The new package type", body = PackageType,
        example = json!(package_type_example())))
)]
pub async fn package_type_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<CreatePackageType>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    check_package_type(&body)?;
    let id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    sqlx::query(
        "INSERT INTO package_types (id, workspace_id, kind, name, volume_l, single_use, material, \
             tare_kg, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
    )
    .bind(id)
    .bind(ws)
    .bind(&body.kind)
    .bind(&body.name)
    .bind(body.volume_l)
    .bind(body.single_use.unwrap_or(false))
    .bind(&body.material)
    .bind(body.tare_kg)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row: PackageType = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{PACKAGE_TYPE_SQL} WHERE id = $1"
    )))
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    let new = json!({"kind": row.kind, "volume_l": row.volume_l, "single_use": row.single_use});
    db::append_audit(
        &mut tx,
        ws,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(user),
            event: AuditEvent::PackageTypeCreate,
            record_kind: "package_type".to_owned(),
            record_id: Some(id),
            previous_value: None,
            new_value: Some(new.clone()),
            reason: None,
        },
    )
    .await?;
    db::outbox::enqueue(
        &mut tx,
        &db::outbox::NewOutboxEvent {
            topic: "package_type.created".to_owned(),
            workspace_id: Some(ws),
            entity: Some(db::outbox::Entity {
                kind: "package_type".to_owned(),
                id,
                version: 1,
            }),
            data: Some(new),
        },
    )
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/package-types"),
        1,
        &row,
    ))
}

// --- routes -------------------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/containers"), post(container_create))
            .route(&format!("{WS}/containers/fill"), post(container_fill))
            .route(&format!("{WS}/package-types"), post(package_type_create))
            .route(&format!("{WS}/cip-runs"), post(cip_log_create))
            .route(&format!("{WS}/packaging-runs"), post(packagingrun_create))
            .route(
                &format!("{WS}/packaging-runs/{{id}}/lines"),
                post(packagingrun_line_create),
            ),
    );
    let others = Router::new()
        .route(&format!("{WS}/containers"), get(container_list))
        .route(&format!("{WS}/package-types"), get(package_type_list))
        .route(
            &format!("{WS}/containers/{{id}}"),
            get(container_get).patch(container_update),
        )
        .route(
            &format!("{WS}/containers/{{id}}/retire"),
            post(container_retire),
        )
        .route(
            &format!("{WS}/containers/{{id}}/status"),
            post(container_status),
        )
        .route(&format!("{WS}/scan/resolve"), post(scan_resolve))
        .route(&format!("{WS}/scan/status"), post(scan_status))
        .route(&format!("{WS}/scan/status-batch"), post(scan_status_batch))
        .route(
            &format!("{WS}/recall/lots/{{lot_id}}/containers"),
            get(recall_containers),
        )
        .route(&format!("{WS}/labels"), post(label_print))
        .route(&format!("{WS}/cip-runs"), get(cip_log_list))
        .route(
            &format!("{WS}/packaging-runs/{{id}}"),
            get(packagingrun_get),
        );
    crate::authenticated(state, creates.merge(others))
}

// --- CIP runs and packaging runs (API-GAP E22, #998; CIP handlers #1545) ------------------

/// A CIP (clean-in-place) run.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct CipRun {
    pub id: Uuid,
    /// `vessel` or `container`.
    pub target_kind: String,
    pub target_ids: Vec<Uuid>,
    pub program: String,
    pub chemical: Option<String>,
    pub concentration: Option<f64>,
    pub temperature: Option<f64>,
    pub started_at: DateTime<Utc>,
    pub ended_at: DateTime<Utc>,
    /// `pass` or `fail`.
    pub result: String,
    pub note: Option<String>,
    pub created_by: Uuid,
    /// The single steps of the run. Empty for a run that was recorded as one record.
    #[sqlx(json)]
    pub steps: Vec<CipStep>,
}

/// One step of a CIP run.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct CipStep {
    /// Name of the step, for example `pre_rinse` or `caustic`.
    pub kind: String,
    pub started_at: DateTime<Utc>,
    pub ended_at: DateTime<Utc>,
    pub temperature: Option<f64>,
    pub concentration: Option<f64>,
}

/// Body of `cip_log_create`.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct CipRunBody {
    /// `vessel` or `container`.
    pub target_kind: String,
    pub target_ids: Vec<Uuid>,
    pub program: String,
    pub chemical: Option<String>,
    pub concentration: Option<f64>,
    pub temperature: Option<f64>,
    pub started_at: DateTime<Utc>,
    pub ended_at: DateTime<Utc>,
    /// `pass` or `fail`. A pass sets the status of a container to clean.
    pub result: String,
    pub note: Option<String>,
    /// The single steps, in their order (at most 30). Each step is inside the time of the run.
    #[serde(default)]
    pub steps: Vec<CipStep>,
}

/// List of CIP runs.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct CipRunList {
    pub items: Vec<CipRun>,
    pub next_cursor: Option<String>,
}

/// Filter of the CIP log list.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct CipLogFilter {
    /// Runs that name this vessel or container.
    pub target_id: Option<Uuid>,
    /// Runs that started at or after this time.
    pub from: Option<DateTime<Utc>>,
    /// Runs that ended at or before this time.
    pub to: Option<DateTime<Utc>>,
}

/// A packaging run with its totals.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct PackagingRun {
    pub id: Uuid,
    pub batch_id: Uuid,
    pub lot_id: Option<Uuid>,
    pub package_type_id: Uuid,
    pub planned_volume: f64,
    pub filled_count: i64,
    pub filled_volume: f64,
    pub loss_volume: f64,
    pub container_ids: Vec<Uuid>,
    pub operator_id: Uuid,
    pub created_at: DateTime<Utc>,
}

/// Body of `packagingrun_create`.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct PackagingRunBody {
    pub batch_id: Uuid,
    pub package_type_id: Uuid,
    pub planned_volume: f64,
}

/// Body of `packagingrun_line_create`.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct PackagingRunLineBody {
    /// Number of filled packages (1 to 10000).
    pub quantity: i32,
    /// Product lot code (1 to 100 characters). Default: the batch code.
    pub lot_code: Option<String>,
    /// Total volume of the line, L. Default: quantity times the package volume. At most
    /// 10 percent more than that.
    pub volume_l: Option<f64>,
}

/// One line of a packaging run. `container_fill` takes its `id`.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct PackagingRunLine {
    pub id: Uuid,
    pub run_id: Uuid,
    pub batch_id: Uuid,
    pub package_type_id: Uuid,
    pub quantity: i32,
    pub volume_l: f64,
    pub lot_code: String,
}

const CIP_RUN_SQL: &str = "SELECT id, target_kind, target_ids, program, chemical, concentration, \
    temperature, started_at, ended_at, result, note, created_by, steps FROM cip_run";

async fn fetch_cip_run(tx: &mut PgConnection, id: Uuid) -> ApiResult<CipRun> {
    sqlx::query_as(sqlx::AssertSqlSafe(format!("{CIP_RUN_SQL} WHERE id = $1")))
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

/// Checks the body of a CIP run and returns the field issues.
/// Most steps of one CIP run (the database checks the same limit).
const CIP_STEPS_MAX: usize = 30;

fn cip_step_issues(body: &CipRunBody) -> Vec<FieldIssue> {
    let mut issues = Vec::new();
    if body.steps.len() > CIP_STEPS_MAX {
        issues.push(FieldIssue::new("/steps", "invalid_length"));
        return issues;
    }
    for (i, step) in body.steps.iter().enumerate() {
        if step.kind.trim().is_empty() || step.kind.chars().count() > 100 {
            issues.push(FieldIssue::new(
                format!("/steps/{i}/kind"),
                "invalid_length",
            ));
        }
        if step.ended_at < step.started_at || step.ended_at > body.ended_at {
            issues.push(FieldIssue::new(
                format!("/steps/{i}/ended_at"),
                "out_of_range",
            ));
        }
        if step.started_at < body.started_at {
            issues.push(FieldIssue::new(
                format!("/steps/{i}/started_at"),
                "out_of_range",
            ));
        }
        if step.temperature.is_some_and(|t| !t.is_finite() || t < 0.0) {
            issues.push(FieldIssue::new(
                format!("/steps/{i}/temperature"),
                "out_of_range",
            ));
        }
        if step
            .concentration
            .is_some_and(|c| !c.is_finite() || c <= 0.0)
        {
            issues.push(FieldIssue::new(
                format!("/steps/{i}/concentration"),
                "out_of_range",
            ));
        }
    }
    issues
}

fn cip_body_issues(body: &CipRunBody) -> Vec<FieldIssue> {
    let mut issues = Vec::new();
    if !matches!(body.target_kind.as_str(), "vessel" | "container") {
        issues.push(FieldIssue::new("/target_kind", "invalid_value"));
    }
    if body.target_ids.is_empty() {
        issues.push(FieldIssue::new("/target_ids", "invalid_length"));
    }
    if body.program.trim().is_empty() || body.program.chars().count() > 200 {
        issues.push(FieldIssue::new("/program", "invalid_length"));
    }
    if body
        .chemical
        .as_deref()
        .is_some_and(|c| c.chars().count() > 200)
    {
        issues.push(FieldIssue::new("/chemical", "invalid_length"));
    }
    if body
        .concentration
        .is_some_and(|c| !c.is_finite() || c <= 0.0)
    {
        issues.push(FieldIssue::new("/concentration", "invalid_value"));
    }
    if body.temperature.is_some_and(|t| !t.is_finite() || t < 0.0) {
        issues.push(FieldIssue::new("/temperature", "invalid_value"));
    }
    if body.ended_at < body.started_at {
        issues.push(FieldIssue::new("/ended_at", "invalid_value"));
    }
    if !matches!(body.result.as_str(), "pass" | "fail") {
        issues.push(FieldIssue::new("/result", "invalid_value"));
    }
    if body
        .note
        .as_deref()
        .is_some_and(|n| n.chars().count() > 2000)
    {
        issues.push(FieldIssue::new("/note", "invalid_length"));
    }
    issues
}

/// Records a CIP run. A pass sets the status of each target container to clean. A repeated
/// target id is stored once.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/cip-runs",
    tag = "containers",
    operation_id = "cip_log_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = CipRunBody,
    responses((status = 201, description = "The CIP run", body = CipRun,
        example = json!({"id": "0192f1c07a3b7000800000000000000b", "target_kind": "container",
            "target_ids": ["0192f1c07a3b7000800000000000000c"], "program": "caustic-rinse",
            "chemical": "PBW", "concentration": 1.0, "temperature": 60.0,
            "started_at": "2026-12-03T08:00:00Z", "ended_at": "2026-12-03T08:30:00Z",
            "result": "pass", "note": null, "created_by": "0192f1c07a3b7000800000000000000e",
            "steps": [{"kind": "caustic", "started_at": "2026-12-03T08:00:00Z",
                "ended_at": "2026-12-03T08:20:00Z", "temperature": 60.0, "concentration": 1.0}]})))
)]
pub async fn cip_log_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<CipRunBody>,
) -> ApiResult<Response> {
    ctx.require(STATUS_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut issues = cip_body_issues(&body);
    issues.extend(cip_step_issues(&body));
    if !issues.is_empty() {
        return Err(ApiError::validation(issues));
    }
    crate::ensure_bulk_len("/target_ids", body.target_ids.len())?;
    let mut seen = BTreeSet::new();
    let mut targets: Vec<Uuid> = body.target_ids.clone();
    targets.retain(|id| seen.insert(*id));
    let mut tx = ctx.begin(&state.db).await?;
    if body.target_kind == "container" {
        // For the event below; before the row locks of the containers.
        crate::checklists::lock_checklists(&mut tx, ws).await?;
    }
    let mut in_use = Vec::new();
    for (i, target) in targets.iter().enumerate() {
        let found: ApiResult<()> = match body.target_kind.as_str() {
            "container" => match fetch_container(&mut tx, *target, true).await {
                Ok(c) => {
                    if matches!(c.status.as_str(), "filled" | "out" | "retired")
                        || status_of(&c)?.is_tracked()
                    {
                        in_use.push(
                            FieldIssue::new(format!("/target_ids/{i}"), "container_in_use")
                                .with_params(json!({
                                    "container_id": c.id, "serial_number": c.serial_number,
                                    "status": c.status
                                })),
                        );
                    }
                    Ok(())
                }
                Err(e) => Err(e),
            },
            _ => fetch_vessel(&mut tx, *target).await.map(|_| ()),
        };
        if let Err(e) = found {
            return Err(if is_not_found(&e) {
                issue(&format!("/target_ids/{i}"), "not_found")
            } else {
                e
            });
        }
    }
    if !in_use.is_empty() {
        return Err(ApiError::new(ErrorCode::Conflict).with_errors(in_use));
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO cip_run (id, workspace_id, target_kind, target_ids, program, chemical, \
             concentration, temperature, started_at, ended_at, result, note, created_by, steps) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)",
    )
    .bind(id)
    .bind(ws)
    .bind(&body.target_kind)
    .bind(&targets)
    .bind(&body.program)
    .bind(&body.chemical)
    .bind(body.concentration)
    .bind(body.temperature)
    .bind(body.started_at)
    .bind(body.ended_at)
    .bind(&body.result)
    .bind(&body.note)
    .bind(user)
    .bind(sqlx::types::Json(&body.steps))
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let passed = body.result == "pass";
    if body.target_kind == "container" {
        // K25: a pass sets the container clean, a fail sets it dirty. A fill after a failed run
        // is refused with `cip_failed` (see `container_fill`).
        let status = if passed {
            ContainerStatus::Clean
        } else {
            ContainerStatus::Dirty
        };
        for target in &targets {
            let _changed = apply_status(
                &mut tx,
                &ctx,
                ws,
                *target,
                status,
                body.note.as_deref(),
                None,
            )
            .await?;
        }
        crate::checklists::fire_event(&mut tx, ws, user, crate::checklists::KEG_WASH, None).await?;
    } else {
        sqlx::query(
            "UPDATE vessels SET cleaning_status = CASE WHEN $2 THEN 'clean' ELSE 'dirty' END, \
                 cleaned_at = CASE WHEN $2 THEN $3 ELSE cleaned_at END, updated_by = $4 \
             WHERE id = ANY($1) AND deleted_at IS NULL",
        )
        .bind(&targets)
        .bind(passed)
        .bind(body.ended_at)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    let row = fetch_cip_run(&mut tx, id).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/cip-runs"),
        1,
        &row,
    ))
}

/// Lists CIP runs of a target in a time range, in creation order.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/cip-runs",
    tag = "containers",
    operation_id = "cip_log_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("target_id" = Option<Uuid>, Query, description = "Vessel or container"),
        ("from" = Option<DateTime<Utc>>, Query, description = "Start of the range"),
        ("to" = Option<DateTime<Utc>>, Query, description = "End of the range")
    ),
    responses((status = 200, description = "The CIP runs", body = CipRunList,
        example = json!({"items": [], "next_cursor": null})))
)]
pub async fn cip_log_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<CipLogFilter>,
) -> ApiResult<Json<CipRunList>> {
    ctx.require(READ_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let paging = paging(&params, &["id"], "id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{CIP_RUN_SQL} WHERE workspace_id = $1 \
           AND ($2::uuid IS NULL OR $2 = ANY(target_ids)) \
           AND ($3::timestamptz IS NULL OR started_at >= $3) \
           AND ($4::timestamptz IS NULL OR ended_at <= $4) \
           AND ($5::uuid IS NULL OR id {cmp} $5) \
         ORDER BY id {dir} LIMIT $6"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<CipRun> = sqlx::query_as(sql)
        .bind(ws)
        .bind(filter.target_id)
        .bind(filter.from)
        .bind(filter.to)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    let page = Page::from_rows(rows, paging.limit, &paging.sort, |r| id_cursor(r.id));
    Ok(Json(CipRunList {
        items: page.items,
        next_cursor: page.next_cursor,
    }))
}

/// The stored row of a packaging run with the totals of its lines.
#[derive(FromRow)]
struct PackagingRunRow {
    id: Uuid,
    batch_id: Option<Uuid>,
    package_type_id: Option<Uuid>,
    planned_volume_l: Option<f64>,
    operator_id: Option<Uuid>,
    created_at: DateTime<Utc>,
    filled_count: i64,
    filled_volume: f64,
}

/// Reads a packaging run and computes its totals from its lines and filled containers. A run
/// without plan columns (written before migration `0265`) takes the batch, the package type and
/// the operator of its first line, and its filled volume as the planned volume. RLS limits the
/// read to the workspace of the request, so a run of another workspace is `404`.
async fn fetch_packaging_run(tx: &mut PgConnection, id: Uuid) -> ApiResult<PackagingRun> {
    let row: PackagingRunRow = sqlx::query_as(
        "SELECT r.id, \
             COALESCE(r.batch_id, f.batch_id) AS batch_id, \
             COALESCE(r.package_type_id, f.package_type_id) AS package_type_id, \
             r.planned_volume_l, \
             COALESCE(r.created_by, f.created_by) AS operator_id, \
             r.created_at, \
             COALESCE(t.filled_count, 0)::bigint AS filled_count, \
             COALESCE(t.filled_volume, 0)::double precision AS filled_volume \
         FROM packaging_runs r \
         LEFT JOIN LATERAL ( \
             SELECT l.batch_id, l.package_type_id, l.created_by FROM packaging_run_lines l \
             WHERE l.run_id = r.id AND l.deleted_at IS NULL ORDER BY l.created_at, l.id LIMIT 1 \
         ) f ON true \
         LEFT JOIN LATERAL ( \
             SELECT sum(l.quantity) AS filled_count, sum(l.volume_l) AS filled_volume \
             FROM packaging_run_lines l WHERE l.run_id = r.id AND l.deleted_at IS NULL \
         ) t ON true \
         WHERE r.id = $1 AND r.deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    let (Some(batch_id), Some(package_type_id), Some(operator_id)) =
        (row.batch_id, row.package_type_id, row.operator_id)
    else {
        return Err(not_found());
    };
    let containers: Vec<(Uuid, Option<Uuid>)> = sqlx::query_as(
        "SELECT c.id, c.last_lot_id FROM container c \
         JOIN packaging_run_lines l ON l.id = c.last_fill_line_id AND l.deleted_at IS NULL \
         WHERE l.run_id = $1 AND c.deleted_at IS NULL ORDER BY c.id",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let lots: BTreeSet<Option<Uuid>> = containers.iter().map(|(_, lot)| *lot).collect();
    let lot_id = match lots.into_iter().collect::<Vec<_>>().as_slice() {
        [Some(lot)] => Some(*lot),
        _ => None,
    };
    let planned_volume = row.planned_volume_l.unwrap_or(row.filled_volume);
    // A run with no fill has no loss yet (#1604: a new run starts with zero totals).
    let loss_volume = if row.filled_count == 0 {
        0.0
    } else {
        (planned_volume - row.filled_volume).max(0.0)
    };
    Ok(PackagingRun {
        id: row.id,
        batch_id,
        lot_id,
        package_type_id,
        planned_volume,
        filled_count: row.filled_count,
        filled_volume: row.filled_volume,
        loss_volume,
        container_ids: containers.into_iter().map(|(c, _)| c).collect(),
        operator_id,
        created_at: row.created_at,
    })
}

/// Reads a packaging run with its totals.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/packaging-runs/{id}",
    tag = "containers",
    operation_id = "packagingrun_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Packaging run")
    ),
    responses((status = 200, description = "The packaging run", body = PackagingRun,
        example = json!({"id": "0192f1c07a3b7000800000000000000b",
            "batch_id": "0192f1c07a3b7000800000000000000a",
            "lot_id": "0192f1c07a3b7000800000000000000c",
            "package_type_id": "0192f1c07a3b7000800000000000000d", "planned_volume": 20.0,
            "filled_count": 38, "filled_volume": 19.0, "loss_volume": 1.0,
            "container_ids": [], "operator_id": "0192f1c07a3b7000800000000000000e",
            "created_at": "2026-12-03T09:00:00Z"})))
)]
pub async fn packagingrun_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<PackagingRun>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let run = fetch_packaging_run(&mut tx, id).await?;
    tx.commit().await?;
    Ok(Json(run))
}

/// Opens a packaging run for a batch. `container_fill` then attaches to a run line.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/packaging-runs",
    tag = "containers",
    operation_id = "packagingrun_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = PackagingRunBody,
    responses((status = 201, description = "The packaging run", body = PackagingRun,
        example = json!({"id": "0192f1c07a3b7000800000000000000b",
            "batch_id": "0192f1c07a3b7000800000000000000a", "lot_id": null,
            "package_type_id": "0192f1c07a3b7000800000000000000d", "planned_volume": 20.0,
            "filled_count": 0, "filled_volume": 0.0, "loss_volume": 0.0,
            "container_ids": [], "operator_id": "0192f1c07a3b7000800000000000000e",
            "created_at": "2026-12-03T09:00:00Z"})))
)]
pub async fn packagingrun_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<PackagingRunBody>,
) -> ApiResult<Response> {
    ctx.require(STATUS_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    if !body.planned_volume.is_finite() || body.planned_volume <= 0.0 {
        return Err(ApiError::validation(vec![FieldIssue::new(
            "/planned_volume",
            "invalid_value",
        )]));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let batch: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM batches WHERE id = $1 AND deleted_at IS NULL")
            .bind(body.batch_id)
            .fetch_optional(&mut *tx)
            .await?;
    if batch.is_none() {
        return Err(not_found());
    }
    crate::deviations::check_not_held(&mut tx, body.batch_id, "/batch_id").await?;
    let package_type: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM package_types WHERE id = $1 AND deleted_at IS NULL \
           AND (workspace_id IS NULL OR workspace_id = $2)",
    )
    .bind(body.package_type_id)
    .bind(ws)
    .fetch_optional(&mut *tx)
    .await?;
    if package_type.is_none() {
        return Err(not_found());
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO packaging_runs (id, workspace_id, batch_id, package_type_id, \
             planned_volume_l, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $6)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.batch_id)
    .bind(body.package_type_id)
    .bind(body.planned_volume)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let run = fetch_packaging_run(&mut tx, id).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/packaging-runs/{id}"),
        1,
        &run,
    ))
}

/// The plan of a run and the values that a new line takes from it.
#[derive(FromRow)]
struct RunPlanRow {
    batch_id: Option<Uuid>,
    package_type_id: Option<Uuid>,
    package_volume_l: Option<f64>,
    batch_code: Option<String>,
    batch_stage: Option<String>,
}

/// Adds a line to a packaging run. The batch and the package type come from the run.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/packaging-runs/{id}/lines",
    tag = "containers",
    operation_id = "packagingrun_line_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Packaging run"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = PackagingRunLineBody,
    responses((status = 201, description = "The packaging run line", body = PackagingRunLine,
        example = json!({"id": "0192f1c07a3b7000800000000000000f",
            "run_id": "0192f1c07a3b7000800000000000000b",
            "batch_id": "0192f1c07a3b7000800000000000000a",
            "package_type_id": "0192f1c07a3b7000800000000000000d", "quantity": 4,
            "volume_l": 120.0, "lot_code": "B-2026-014"})))
)]
pub async fn packagingrun_line_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<PackagingRunLineBody>,
) -> ApiResult<Response> {
    ctx.require(STATUS_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut issues = Vec::new();
    if !(1..=10_000).contains(&body.quantity) {
        issues.push(FieldIssue::new("/quantity", "out_of_range"));
    }
    if body.volume_l.is_some_and(|v| !v.is_finite() || v <= 0.0) {
        issues.push(FieldIssue::new("/volume_l", "invalid_value"));
    }
    let lot_code = body.lot_code.as_deref().map(str::trim);
    if lot_code.is_some_and(|c| c.is_empty() || c.chars().count() > 100) {
        issues.push(FieldIssue::new("/lot_code", "invalid_length"));
    }
    if !issues.is_empty() {
        return Err(ApiError::validation(issues));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let plan: RunPlanRow = sqlx::query_as(
        "SELECT r.batch_id, r.package_type_id, p.volume_l AS package_volume_l, \
             b.code AS batch_code, b.stage AS batch_stage \
         FROM packaging_runs r \
         LEFT JOIN package_types p ON p.id = r.package_type_id \
         LEFT JOIN batches b ON b.id = r.batch_id AND b.deleted_at IS NULL \
         WHERE r.id = $1 AND r.deleted_at IS NULL FOR UPDATE OF r",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    let (Some(batch_id), Some(package_type_id), Some(package_volume_l), Some(batch_code)) = (
        plan.batch_id,
        plan.package_type_id,
        plan.package_volume_l,
        plan.batch_code,
    ) else {
        return Err(conflict("/id", "run_without_plan"));
    };
    if plan.batch_stage.as_deref() == Some("cancelled") {
        return Err(conflict("/id", "batch_closed"));
    }
    crate::deviations::check_not_held(&mut tx, batch_id, "/id").await?;
    // A package cannot hold much more than its volume. This also stops a typing error that
    // the run totals would keep, because a line cannot be changed.
    let nominal_volume_l = f64::from(body.quantity) * package_volume_l;
    if body.volume_l.is_some_and(|v| v > nominal_volume_l * 1.1) {
        return Err(issue("/volume_l", "out_of_range"));
    }
    let line = PackagingRunLine {
        id: Uuid::now_v7(),
        run_id: id,
        batch_id,
        package_type_id,
        quantity: body.quantity,
        volume_l: body.volume_l.unwrap_or(nominal_volume_l),
        lot_code: lot_code.map_or(batch_code, str::to_owned),
    };
    sqlx::query(
        "INSERT INTO packaging_run_lines (id, workspace_id, run_id, batch_id, package_type_id, \
             quantity, volume_l, lot_code, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)",
    )
    .bind(line.id)
    .bind(ws)
    .bind(line.run_id)
    .bind(line.batch_id)
    .bind(line.package_type_id)
    .bind(line.quantity)
    .bind(line.volume_l)
    .bind(&line.lot_code)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/packaging-runs/{id}"),
        1,
        &line,
    ))
}

// --- registry entry ----------------------------------------------------------------------

mod spec {
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, IdempotencyInProgress, IdempotencyMismatch, Internal,
        MalformedRequest, NotFound, PayloadTooLarge, RateLimited, Unauthenticated, Unavailable,
        UnsupportedMediaType, UpgradeRequired, ValidationFailed,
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
    const WRITE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        PayloadTooLarge,
        UnsupportedMediaType,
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

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op(
            "scan_resolve",
            Some("field.view"),
            Some(Concurrency::Append),
            WRITE,
        ),
        file_op("container_list", Some("field.view"), None, READ),
        file_op("container_get", Some("field.view"), None, READ),
        file_op(
            "container_update",
            Some("container.manage"),
            Some(Concurrency::FieldLww),
            crate::trade_master::errors::UPDATE,
        ),
        file_op(
            "container_create",
            Some("container.manage"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op(
            "container_retire",
            Some("container.manage"),
            Some(Concurrency::Append),
            WRITE,
        ),
        file_op(
            "scan_status",
            Some("container.status"),
            Some(Concurrency::Append),
            WRITE,
        ),
        file_op(
            "container_status",
            Some("container.status"),
            Some(Concurrency::Append),
            WRITE,
        ),
        file_op(
            "scan_status_batch",
            Some("container.status"),
            Some(Concurrency::Append),
            WRITE,
        ),
        file_op(
            "container_fill",
            Some("container.status"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op("recall_containers", Some("field.view"), None, READ),
        file_op("package_type_list", Some("field.view"), None, READ),
        file_op(
            "package_type_create",
            Some("container.manage"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op(
            "label_print",
            Some("container.manage"),
            Some(Concurrency::Append),
            WRITE,
        ),
        file_op(
            "cip_log_create",
            Some("container.status"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op("cip_log_list", Some("field.view"), None, READ),
        file_op("packagingrun_get", Some("field.view"), None, READ),
        file_op(
            "packagingrun_create",
            Some("container.status"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op(
            "packagingrun_line_create",
            Some("container.status"),
            Some(Concurrency::Append),
            CREATE,
        ),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        scan_resolve,
        container_list,
        container_get,
        container_update,
        container_create,
        container_retire,
        scan_status,
        container_status,
        scan_status_batch,
        container_fill,
        recall_containers,
        label_print,
        package_type_list,
        package_type_create,
        cip_log_create,
        cip_log_list,
        packagingrun_get,
        packagingrun_create,
        packagingrun_line_create
    ),
    components(schemas(
        Container,
        ContainerEvent,
        ContainerDetail,
        StatusCount,
        ContainerList,
        CreatedContainer,
        CreatedContainers,
        VesselSummary,
        LotSummary,
        ScanResolution,
        RecallContainer,
        BatchItemResult,
        BatchStatusResult,
        FillResult,
        PdfFile,
        ContainerFilter,
        RecallFilter,
        CreateContainers,
        ScanBody,
        ScanStatusBody,
        ContainerStatusBody,
        BatchStatusBody,
        RetireBody,
        FillBody,
        LabelTarget,
        LabelBody,
        PaperQuery,
        PackageType,
        PackageTypeList,
        CreatePackageType,
        CipRun,
        CipRunBody,
        CipStep,
        CipRunList,
        PackagingRun,
        PackagingRunBody,
        PackagingRunLineBody,
        PackagingRunLine
    )),
    tags((name = "containers", description = "Containers, scan codes, status changes, fills, recall and labels"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "containers",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
