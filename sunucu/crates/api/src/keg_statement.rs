//! The keg statement of a customer (PS9, #2271): both sides compare their kegs and deposits for a
//! period. It is JSON for the screen, and a PDF or an Excel file for the customer, in Turkish or
//! English. The files show the deposits, so only the sales roles get them.
//! The Excel file is written by hand: one sheet in a ZIP archive without compression.

use std::fmt::Write;

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use chrono::NaiveDate;
use serde::Deserialize;

use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    containers::{PdfFile, READ_PERMISSION},
    context::RequestContext,
    error::{ApiError, ApiQuery, ApiResult, ErrorCode},
    keg_tracking::{KegStatement, Scope, StatementFilter, statement},
    library::issue,
    purchase_order_pdf::{Lang, MARGIN, Pages},
};

/// An Excel workbook.
#[derive(Debug, ToSchema)]
#[schema(value_type = String, format = Binary)]
pub struct XlsxFile(pub Vec<u8>);

/// Language of a file.
#[derive(Debug, Default, Deserialize)]
pub struct FileQuery {
    lang: Option<String>,
}

fn language(query: &FileQuery) -> ApiResult<Lang> {
    match query.lang.as_deref() {
        None | Some("en") => Ok(Lang::En),
        Some("tr") => Ok(Lang::Tr),
        Some(_) => Err(issue("lang", "invalid_value")),
    }
}

// --- content -----------------------------------------------------------------------------

/// One cell of a file.
enum Cell {
    Text(String),
    Count(i64),
    Money(f64),
}

/// A table with a title and a head row.
struct Table {
    title: &'static str,
    head: Vec<&'static str>,
    rows: Vec<Vec<Cell>>,
}

fn count(n: usize) -> Cell {
    Cell::Count(i64::try_from(n).unwrap_or(i64::MAX))
}

fn movement_name(kind: &str, lang: Lang) -> &'static str {
    match kind {
        "opening" => lang.pick("Opening balance", "Açılış bakiyesi"),
        "delivered" => lang.pick("Delivered", "Teslim"),
        "returned" => lang.pick("Returned", "İade"),
        _ => lang.pick("Lost", "Kayıp"),
    }
}

fn tables(s: &KegStatement, lang: Lang) -> Vec<Table> {
    let text = |t: Option<&String>| Cell::Text(t.cloned().unwrap_or_default());
    let mut tables = vec![Table {
        title: lang.pick("Kegs", "Fıçılar"),
        head: vec![
            lang.pick("Opening", "Açılış"),
            lang.pick("Delivered", "Teslim"),
            lang.pick("Returned", "İade"),
            lang.pick("Lost", "Kayıp"),
            lang.pick("Closing", "Kapanış"),
        ],
        rows: vec![vec![
            Cell::Count(s.opening_kegs),
            count(s.delivered),
            count(s.returned),
            count(s.lost),
            count(s.closing_kegs),
        ]],
    }];
    if let Some(deposits) = s.deposits.as_ref().filter(|d| !d.is_empty()) {
        tables.push(Table {
            title: lang.pick("Deposits", "Depozito"),
            head: vec![
                lang.pick("Currency", "Para birimi"),
                lang.pick("Opening", "Açılış"),
                lang.pick("Debit", "Borç"),
                lang.pick("Credit", "Alacak"),
                lang.pick("Closing", "Kapanış"),
            ],
            rows: deposits
                .iter()
                .map(|d| {
                    vec![
                        Cell::Text(d.currency.clone()),
                        Cell::Money(d.opening),
                        Cell::Money(d.debit),
                        Cell::Money(d.credit),
                        Cell::Money(d.closing),
                    ]
                })
                .collect(),
        });
    }
    tables.push(Table {
        title: lang.pick("Movements", "Hareketler"),
        head: vec![
            lang.pick("Date", "Tarih"),
            lang.pick("Movement", "Hareket"),
            lang.pick("Keg", "Fıçı"),
            lang.pick("Lot", "Lot"),
            lang.pick("Deposit", "Depozito"),
        ],
        rows: s
            .movements
            .iter()
            .map(|m| {
                let deposit = m.deposit_amount.map_or_else(String::new, |a| {
                    let currency = m.deposit_currency.as_deref().unwrap_or_default();
                    let sign = if a < 0.0 { "-" } else { "" };
                    format!("{sign}{} {currency}", lang.money(a.abs()))
                });
                vec![
                    Cell::Text(lang.date(m.at.date_naive())),
                    Cell::Text(movement_name(&m.kind, lang).to_owned()),
                    Cell::Text(m.serial_number.clone()),
                    text(m.lot_code.as_ref()),
                    Cell::Text(deposit),
                ]
            })
            .collect(),
    });
    tables.push(Table {
        title: lang.pick("Kegs at the customer", "Müşterideki fıçılar"),
        head: vec![
            lang.pick("Keg", "Fıçı"),
            lang.pick("Type", "Tür"),
            lang.pick("Lot", "Lot"),
            lang.pick("Since", "Teslim tarihi"),
            lang.pick("Days", "Gün"),
        ],
        rows: s
            .kegs
            .iter()
            .map(|k| {
                vec![
                    Cell::Text(k.serial_number.clone()),
                    Cell::Text(k.package_type_name.clone()),
                    text(k.lot_code.as_ref()),
                    Cell::Text(lang.date(k.delivered_at.date_naive())),
                    Cell::Count(k.days.into()),
                ]
            })
            .collect(),
    });
    tables
}

fn title(lang: Lang) -> &'static str {
    lang.pick("Keg statement", "Fıçı mutabakat raporu")
}

fn period(s: &KegStatement, lang: Lang) -> String {
    format!("{} – {}", lang.date(s.from), lang.date(s.to))
}

// --- PDF ---------------------------------------------------------------------------------

/// Left edges of the five columns, and the characters that fit into one.
const COLUMNS: [f32; 5] = [MARGIN, 145.0, 250.0, 355.0, 460.0];
const FIT: usize = 18;

fn shortened(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        return text.to_owned();
    }
    let mut out: String = text.chars().take(max.saturating_sub(2)).collect();
    out.push_str("..");
    out
}

fn head(p: &mut Pages, table: &Table) {
    for (x, name) in COLUMNS.iter().zip(&table.head) {
        p.text("F2", 9.0, *x, name);
    }
    p.rule();
    p.down(16.0);
}

fn pdf(s: &KegStatement, seller: &str, lang: Lang) -> Vec<u8> {
    let mut p = Pages::new();
    p.down(10.0);
    p.text("F2", 16.0, MARGIN, title(lang));
    p.down(20.0);
    p.text("F2", 11.0, MARGIN, &shortened(&s.customer_name, 80));
    p.down(15.0);
    p.text("F1", 10.0, MARGIN, &period(s, lang));
    p.down(26.0);
    for table in tables(s, lang) {
        p.room(60.0);
        p.text("F2", 11.0, MARGIN, table.title);
        p.down(17.0);
        head(&mut p, &table);
        for row in &table.rows {
            if !p.room(14.0) {
                head(&mut p, &table);
            }
            for (x, cell) in COLUMNS.iter().zip(row) {
                let text = match cell {
                    Cell::Text(t) => shortened(t, FIT),
                    Cell::Count(n) => n.to_string(),
                    Cell::Money(m) if *m < 0.0 => format!("-{}", lang.money(-m)),
                    Cell::Money(m) => lang.money(*m),
                };
                p.text("F1", 9.0, *x, &text);
            }
            p.down(13.0);
        }
        p.down(18.0);
    }
    p.room(60.0);
    p.text("F1", 10.0, MARGIN, seller);
    p.text("F1", 10.0, COLUMNS[3], &shortened(&s.customer_name, 36));
    p.down(30.0);
    p.rule();
    p.finish(&format!("{seller} · {}", title(lang)))
}

// --- Excel -------------------------------------------------------------------------------

/// The text for XML, without the control characters that XML does not have.
pub(crate) fn xml(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            c if c.is_control() || matches!(c, '\u{fffe}' | '\u{ffff}') => out.push(' '),
            c => out.push(c),
        }
    }
    out
}

/// The sheet: inline strings, so a text that starts with `=` stays a text.
fn sheet(s: &KegStatement, seller: &str, lang: Lang) -> String {
    let mut out = String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n\
         <worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">\
         <cols><col min=\"1\" max=\"5\" width=\"22\" customWidth=\"1\"/></cols><sheetData>",
    );
    let mut row = |cells: &[Cell]| {
        out.push_str("<row>");
        for cell in cells {
            let _ = match cell {
                Cell::Text(t) => write!(
                    out,
                    "<c t=\"inlineStr\"><is><t xml:space=\"preserve\">{}</t></is></c>",
                    xml(t)
                ),
                Cell::Count(n) => write!(out, "<c><v>{n}</v></c>"),
                Cell::Money(m) => write!(out, "<c><v>{m:.4}</v></c>"),
            };
        }
        out.push_str("</row>");
    };
    let text = |t: &str| Cell::Text(t.to_owned());
    row(&[text(title(lang)), text(seller)]);
    row(&[text(&s.customer_name)]);
    row(&[Cell::Text(period(s, lang))]);
    for table in tables(s, lang) {
        row(&[]);
        row(&[text(table.title)]);
        row(&table.head.iter().map(|h| text(h)).collect::<Vec<_>>());
        for cells in &table.rows {
            row(cells);
        }
    }
    out.push_str("</sheetData></worksheet>");
    out
}

fn crc32(bytes: &[u8]) -> u32 {
    !bytes.iter().fold(u32::MAX, |crc, b| {
        (0..8).fold(crc ^ u32::from(*b), |c, _| {
            if c & 1 == 1 {
                (c >> 1) ^ 0xEDB8_8320
            } else {
                c >> 1
            }
        })
    })
}

/// A ZIP archive with stored (not compressed) files. The sizes stay far below 4 GB.
fn zip(files: &[(&str, &str)]) -> Vec<u8> {
    let long = |n: usize| u32::try_from(n).unwrap_or(u32::MAX).to_le_bytes();
    let short = |n: usize| u16::try_from(n).unwrap_or(u16::MAX).to_le_bytes();
    let (mut out, mut index) = (Vec::new(), Vec::new());
    for (name, body) in files {
        let offset = out.len();
        // Version 2.0, UTF-8 names, stored, 1 January 1980.
        let mut common = vec![20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0];
        common.extend(crc32(body.as_bytes()).to_le_bytes());
        common.extend(long(body.len()));
        common.extend(long(body.len()));
        common.extend(short(name.len()));
        common.extend([0, 0]);
        out.extend(b"PK\x03\x04");
        out.extend(&common);
        out.extend(name.as_bytes());
        out.extend(body.as_bytes());
        index.extend(b"PK\x01\x02\x14\x00");
        index.extend(&common);
        // No comment, disk 0, no attributes.
        index.extend([0; 10]);
        index.extend(long(offset));
        index.extend(name.as_bytes());
    }
    let start = out.len();
    out.extend(&index);
    out.extend(b"PK\x05\x06\0\0\0\0");
    out.extend(short(files.len()));
    out.extend(short(files.len()));
    out.extend(long(index.len()));
    out.extend(long(start));
    out.extend([0, 0]);
    out
}

/// A workbook with one sheet. `sheet` is the XML of the sheet.
pub(crate) fn workbook(name: &str, sheet: &str) -> Vec<u8> {
    const HEAD: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
    const PACKAGE: &str = "http://schemas.openxmlformats.org/package/2006";
    const OFFICE: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const MAIN: &str = "application/vnd.openxmlformats-officedocument.spreadsheetml";
    let types = format!(
        "{HEAD}<Types xmlns=\"{PACKAGE}/content-types\">\
         <Default Extension=\"rels\" \
             ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>\
         <Default Extension=\"xml\" ContentType=\"application/xml\"/>\
         <Override PartName=\"/xl/workbook.xml\" ContentType=\"{MAIN}.sheet.main+xml\"/>\
         <Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"{MAIN}.worksheet+xml\"/>\
         </Types>"
    );
    let link = |kind: &str, target: &str| {
        format!(
            "{HEAD}<Relationships xmlns=\"{PACKAGE}/relationships\"><Relationship Id=\"rId1\" \
             Type=\"{OFFICE}/{kind}\" Target=\"{target}\"/></Relationships>"
        )
    };
    let workbook = format!(
        "{HEAD}<workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" \
         xmlns:r=\"{OFFICE}\"><sheets><sheet name=\"{}\" sheetId=\"1\" r:id=\"rId1\"/></sheets>\
         </workbook>",
        xml(name)
    );
    zip(&[
        ("[Content_Types].xml", &types),
        ("_rels/.rels", &link("officeDocument", "xl/workbook.xml")),
        ("xl/workbook.xml", &workbook),
        (
            "xl/_rels/workbook.xml.rels",
            &link("worksheet", "worksheets/sheet1.xml"),
        ),
        ("xl/worksheets/sheet1.xml", sheet),
    ])
}

// --- endpoints ---------------------------------------------------------------------------

/// The statement and the name of the workspace for a file.
async fn for_file(
    state: &AppState,
    ctx: &RequestContext,
    customer: Uuid,
    period: &StatementFilter,
) -> ApiResult<(KegStatement, String)> {
    let scope = Scope::customers(ctx)?;
    if !scope.money {
        return Err(ApiError::new(ErrorCode::Forbidden));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let row = statement(&mut tx, &scope, customer, period).await?;
    let seller = sqlx::query_scalar("SELECT name FROM workspaces WHERE id = $1")
        .bind(crate::library::workspace(ctx)?)
        .fetch_one(&mut *tx)
        .await?;
    Ok((row, seller))
}

fn file(body: Vec<u8>, kind: &'static str, (to, extension): (NaiveDate, &str)) -> Response {
    attachment(body, kind, &format!("kegs-{to}.{extension}"))
}

/// A download that no cache keeps.
pub(crate) fn attachment(body: Vec<u8>, kind: &'static str, name: &str) -> Response {
    let mut response = (StatusCode::OK, body).into_response();
    let headers = response.headers_mut();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(kind));
    if let Ok(name) = format!("attachment; filename=\"{name}\"").parse() {
        headers.insert(header::CONTENT_DISPOSITION, name);
    }
    headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, no-store"),
    );
    response
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/customers/{id}/keg-statement",
    tag = "trade",
    operation_id = "kegstatement_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer"),
        StatementFilter
    ),
    responses((status = 200, description = "The kegs and the deposits of the customer in a period \
        of at most 366 days", body = KegStatement,
        example = json!({
            "customer_id": "0192f1c07a3b7000800000000000000c", "customer_name": "The Example",
            "from": "2027-01-01", "to": "2027-01-31", "opening_kegs": 0, "delivered": 1,
            "returned": 0, "lost": 0, "closing_kegs": 1,
            "movements": [{"at": "2027-01-12T10:15:00Z", "kind": "delivered",
                "serial_number": "KEG-0001", "lot_code": "IPA-2701", "deposit_amount": 30.0,
                "deposit_currency": "GBP"}],
            "kegs": [{"serial_number": "KEG-0001", "package_type_name": "Keg 30 L",
                "lot_code": "IPA-2701", "delivered_at": "2027-01-12T10:15:00Z", "days": 19}],
            "deposits": [{"currency": "GBP", "opening": 0.0, "debit": 30.0, "credit": 0.0,
                "closing": 30.0}]})))
)]
pub async fn kegstatement_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(period): ApiQuery<StatementFilter>,
) -> ApiResult<Json<KegStatement>> {
    let scope = Scope::customers(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    Ok(Json(statement(&mut tx, &scope, id, &period).await?))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/customers/{id}/keg-statement/pdf",
    tag = "trade",
    operation_id = "kegstatement_pdf",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer"),
        StatementFilter,
        ("lang" = Option<String>, Query, description = "`en` (default) or `tr`")
    ),
    responses((status = 200, description = "The statement for the customer", body = PdfFile,
        content_type = "application/pdf", example = json!("%PDF-1.4")))
)]
pub async fn kegstatement_pdf(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(period): ApiQuery<StatementFilter>,
    ApiQuery(query): ApiQuery<FileQuery>,
) -> ApiResult<Response> {
    let lang = language(&query)?;
    let (row, seller) = for_file(&state, &ctx, id, &period).await?;
    let body = pdf(&row, &seller, lang);
    Ok(file(body, "application/pdf", (row.to, "pdf")))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/customers/{id}/keg-statement/xlsx",
    tag = "trade",
    operation_id = "kegstatement_xlsx",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer"),
        StatementFilter,
        ("lang" = Option<String>, Query, description = "`en` (default) or `tr`")
    ),
    responses((status = 200, description = "The statement for the customer as an Excel workbook",
        body = XlsxFile,
        content_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        example = json!("PK")))
)]
pub async fn kegstatement_xlsx(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(period): ApiQuery<StatementFilter>,
    ApiQuery(query): ApiQuery<FileQuery>,
) -> ApiResult<Response> {
    const KIND: &str = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    let lang = language(&query)?;
    let (row, seller) = for_file(&state, &ctx, id, &period).await?;
    let body = workbook(lang.pick("Kegs", "Fıçılar"), &sheet(&row, &seller, lang));
    Ok(file(body, KIND, (row.to, "xlsx")))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const PATH: &str = "/v1/workspaces/{ws}/trade/customers/{id}/keg-statement";
    crate::authenticated(
        state,
        Router::new()
            .route(PATH, get(kegstatement_get))
            .route(&format!("{PATH}/pdf"), get(kegstatement_pdf))
            .route(&format!("{PATH}/xlsx"), get(kegstatement_xlsx)),
    )
}

mod spec {
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::READ;

    const VIEW: Option<&str> = Some(super::READ_PERMISSION);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("kegstatement_get", VIEW, None, READ),
        file_op("kegstatement_pdf", VIEW, None, READ),
        file_op("kegstatement_xlsx", VIEW, None, READ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(kegstatement_get, kegstatement_pdf, kegstatement_xlsx),
    components(schemas(PdfFile, XlsxFile, KegStatement))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "keg_statement",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};

#[cfg(test)]
mod tests {
    use super::{crc32, xml, zip};

    #[test]
    fn the_archive_has_the_right_checksum_and_offsets() {
        assert_eq!(crc32(b"123456789"), 0xCBF4_3926);
        let file = zip(&[("a", "xy"), ("b", "z")]);
        let end = file.len() - 22;
        assert_eq!(file.get(end..end + 4), Some(&b"PK\x05\x06"[..]));
        // Two headers of 30 bytes, two names and three bytes of content.
        assert_eq!(
            file.get(end + 16..end + 20),
            Some(&65_u32.to_le_bytes()[..])
        );
        assert_eq!(file.get(65..69), Some(&b"PK\x01\x02"[..]));
    }

    #[test]
    fn a_name_cannot_break_the_sheet() {
        assert_eq!(xml("A&B <\u{1}>"), "A&amp;B &lt; &gt;");
    }
}
