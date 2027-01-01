//! The purchase order as a PDF for the supplier (PS4, #2265, rule SA-06), in Turkish or English.
//! Only an approved order has a PDF. The internal notes stay out of it. The file is written by
//! hand with the built-in Helvetica fonts, as the container labels are.
//! TODO: only Latin-1 and Turkish letters print. Other scripts need an embedded font.

use std::fmt::Write;

use axum::{
    Router,
    extract::{Path, State},
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use chrono::NaiveDate;
use serde::Deserialize;
use sqlx::FromRow;
use uuid::Uuid;

use crate::{
    AppState,
    containers::PdfFile,
    context::RequestContext,
    error::{ApiQuery, ApiResult},
    library::issue,
    purchase_orders::{OrderLine, PurchaseOrder, order},
    recipe_org::conflict,
};

const WIDTH: f32 = 595.28;
const HEIGHT: f32 = 841.89;
pub(crate) const MARGIN: f32 = 40.0;
const RIGHT: f32 = WIDTH - MARGIN;
/// Characters of a description in one row.
const DESCRIPTION: usize = 32;
/// Right edges of the number columns.
const COLUMNS: [f32; 5] = [290.0, 365.0, 410.0, 455.0, RIGHT];
/// Codes of the Turkish letters that `WinAnsi` does not have.
const DIFFERENCES: &str = "[129 /Gbreve /gbreve /Idotaccent /dotlessi /Scedilla /scedilla]";

/// Language of the document.
#[derive(Debug, Default, Deserialize)]
pub struct PdfQuery {
    /// `en` (default) or `tr`.
    pub lang: Option<String>,
}

/// The names and addresses on the document.
#[derive(Debug, FromRow)]
struct Parties {
    buyer: String,
    delivery: Option<String>,
    supplier_address: Option<String>,
    supplier_city: Option<String>,
    supplier_tax: Option<String>,
    revision: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Lang {
    En,
    Tr,
}

impl Lang {
    pub(crate) fn pick(self, en: &'static str, tr: &'static str) -> &'static str {
        if self == Self::En { en } else { tr }
    }

    pub(crate) fn date(self, date: NaiveDate) -> String {
        date.format(self.pick("%d %b %Y", "%d.%m.%Y")).to_string()
    }

    /// A number with group marks and at least `min` decimals (at most 4).
    fn number(self, value: f64, min: usize) -> String {
        let (group, point) = if self == Self::En {
            (',', '.')
        } else {
            ('.', ',')
        };
        let text = if min == 2 && (value * 100.0 - (value * 100.0).round()).abs() < 1e-6 {
            format!("{value:.2}")
        } else {
            format!("{value:.4}")
        };
        let (whole, decimals) = text.split_once('.').unwrap_or((&text, ""));
        let mut decimals = decimals.to_owned();
        while decimals.len() > min && decimals.ends_with('0') {
            decimals.pop();
        }
        let mut out = String::new();
        for (i, c) in whole.chars().enumerate() {
            if i > 0 && (whole.len() - i).is_multiple_of(3) {
                out.push(group);
            }
            out.push(c);
        }
        if !decimals.is_empty() {
            out.push(point);
            out.push_str(&decimals);
        }
        out
    }

    /// An amount of money: two decimals.
    pub(crate) fn money(self, value: f64) -> String {
        self.number((value * 100.0).round() / 100.0, 2)
    }
}

/// The font code of a character; `?` for a character that the fonts do not have.
fn code(c: char) -> u8 {
    match c {
        'Ğ' => 129,
        'ğ' => 130,
        'İ' => 131,
        'ı' => 132,
        'Ş' => 133,
        'ş' => 134,
        '€' => 128,
        '’' => 146,
        '–' => 150,
        ' '..='~' | '\u{a0}'..='\u{ff}' => u8::try_from(u32::from(c)).unwrap_or(b'?'),
        _ => b'?',
    }
}

/// Width of a number in Helvetica at `size`.
fn number_width(text: &str, size: f32) -> f32 {
    text.chars()
        .map(|c| match c {
            '0'..='9' => 0.556,
            '.' | ',' | ' ' => 0.278,
            '-' => 0.333,
            '%' => 0.889,
            // Units and currency codes: the mean of capital letters.
            _ => 0.65,
        })
        .sum::<f32>()
        * size
}

/// Breaks a text into rows of at most `max` characters.
fn wrap(text: &str, max: usize) -> Vec<String> {
    let mut rows = Vec::new();
    let mut row = String::new();
    for word in text.split_whitespace() {
        let mut word: Vec<char> = word.chars().collect();
        if !row.is_empty() && row.chars().count() + 1 + word.len() > max {
            rows.push(std::mem::take(&mut row));
        }
        while word.len() > max {
            rows.push(word.drain(..max).collect());
        }
        if !row.is_empty() {
            row.push(' ');
        }
        row.extend(word);
    }
    if !row.is_empty() {
        rows.push(row);
    }
    rows
}

/// Pages under construction.
pub(crate) struct Pages {
    done: Vec<String>,
    y: f32,
}

impl Pages {
    pub(crate) fn new() -> Self {
        Self {
            done: vec![String::new()],
            y: HEIGHT - MARGIN,
        }
    }

    fn page(&mut self) -> &mut String {
        if self.done.is_empty() {
            self.done.push(String::new());
        }
        let last = self.done.len() - 1;
        &mut self.done[last]
    }

    /// Writes a text at `x` on the current row. Font `F1` is regular and `F2` is bold.
    pub(crate) fn text(&mut self, font: &str, size: f32, x: f32, text: &str) {
        let y = self.y;
        let hex: String = text.chars().fold(String::new(), |mut out, c| {
            let _ = write!(out, "{:02X}", code(c));
            out
        });
        let _ = writeln!(
            self.page(),
            "BT /{font} {size:.1} Tf {x:.2} {y:.2} Td <{hex}> Tj ET"
        );
    }

    pub(crate) fn right(&mut self, font: &str, size: f32, x: f32, text: &str) {
        self.text(font, size, x - number_width(text, size), text);
    }

    pub(crate) fn rule(&mut self) {
        let y = self.y - 4.0;
        let _ = writeln!(
            self.page(),
            "0.6 G 0.5 w {MARGIN:.2} {y:.2} m {RIGHT:.2} {y:.2} l S"
        );
    }

    pub(crate) fn down(&mut self, by: f32) {
        self.y -= by;
    }

    /// Whether `height` still fits above the page number; else starts a page.
    pub(crate) fn room(&mut self, height: f32) -> bool {
        if self.y - height >= MARGIN + 20.0 {
            return true;
        }
        self.done.push(String::new());
        self.y = HEIGHT - MARGIN;
        false
    }

    /// The file: a catalog, a page tree, two fonts with their encoding and the pages.
    pub(crate) fn finish(mut self, footer: &str) -> Vec<u8> {
        let count = self.done.len();
        let pages = std::mem::take(&mut self.done);
        let mut out = String::from("%PDF-1.4\n");
        let mut offsets = Vec::new();
        let mut object = |out: &mut String, body: &str| {
            offsets.push(out.len());
            let _ = write!(out, "{} 0 obj\n{body}\nendobj\n", offsets.len());
        };
        let kids: Vec<String> = (0..count).map(|i| format!("{} 0 R", 6 + 2 * i)).collect();
        object(&mut out, "<< /Type /Catalog /Pages 2 0 R >>");
        object(
            &mut out,
            &format!(
                "<< /Type /Pages /Kids [{}] /Count {count} >>",
                kids.join(" ")
            ),
        );
        for name in ["Helvetica", "Helvetica-Bold"] {
            object(
                &mut out,
                &format!("<< /Type /Font /Subtype /Type1 /BaseFont /{name} /Encoding 5 0 R >>"),
            );
        }
        object(
            &mut out,
            &format!(
                "<< /Type /Encoding /BaseEncoding /WinAnsiEncoding /Differences {DIFFERENCES} >>"
            ),
        );
        for (i, content) in pages.into_iter().enumerate() {
            let mut last = Self {
                done: vec![content],
                y: MARGIN - 10.0,
            };
            last.text("F1", 8.0, MARGIN, footer);
            last.right("F1", 8.0, RIGHT, &format!("{} / {count}", i + 1));
            let content = last.done.concat();
            object(
                &mut out,
                &format!(
                    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {WIDTH:.2} {HEIGHT:.2}] \
                     /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {} 0 R >>",
                    7 + 2 * i
                ),
            );
            object(
                &mut out,
                &format!(
                    "<< /Length {} >>\nstream\n{content}endstream",
                    content.len()
                ),
            );
        }
        let xref = out.len();
        let _ = write!(out, "xref\n0 {}\n0000000000 65535 f \n", offsets.len() + 1);
        for offset in &offsets {
            let _ = writeln!(out, "{offset:010} 00000 n ");
        }
        let _ = write!(
            out,
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n",
            offsets.len() + 1
        );
        out.into_bytes()
    }
}

fn table_head(p: &mut Pages, lang: Lang) {
    p.text("F2", 9.0, MARGIN, "#");
    p.text(
        "F2",
        9.0,
        MARGIN + 20.0,
        lang.pick("Description", "Açıklama"),
    );
    let heads = [
        lang.pick("Quantity", "Miktar"),
        lang.pick("Unit price", "Birim fiyat"),
        lang.pick("Disc. %", "İsk. %"),
        lang.pick("Tax %", "Vergi %"),
        lang.pick("Net total", "Net tutar"),
    ];
    for (x, head) in COLUMNS.iter().zip(heads) {
        // The words are narrower than `number_width` says, which keeps them inside the column.
        p.right("F2", 8.0, *x, head);
    }
    p.rule();
    p.down(18.0);
}

fn table_row(p: &mut Pages, lang: Lang, line: &OrderLine) {
    let rows = wrap(&line.description, DESCRIPTION);
    if !p.room(12.0) {
        table_head(p, lang);
    }
    p.text("F1", 9.0, MARGIN, &line.line_no.to_string());
    let quantity = format!("{} {}", lang.number(line.quantity, 0), line.unit);
    let values = [
        quantity,
        lang.number(line.unit_price, 2),
        lang.number(line.discount_pct, 0),
        lang.number(line.tax_rate, 0),
        lang.money(line.line_subtotal),
    ];
    for (x, value) in COLUMNS.iter().zip(&values) {
        p.right("F1", 9.0, *x, value);
    }
    for (i, row) in rows.iter().enumerate() {
        if i > 0 && !p.room(12.0) {
            table_head(p, lang);
        }
        p.text("F1", 9.0, MARGIN + 20.0, row);
        p.down(12.0);
    }
    if rows.is_empty() {
        p.down(12.0);
    }
    p.down(4.0);
}

/// A bold label and its text, wrapped.
fn field(p: &mut Pages, label: &str, value: Option<&str>) {
    let Some(value) = value.map(str::trim).filter(|v| !v.is_empty()) else {
        return;
    };
    for (i, row) in wrap(value, 70).iter().enumerate() {
        p.room(14.0);
        if i == 0 {
            p.text("F2", 9.0, MARGIN, label);
        }
        p.text("F1", 9.0, MARGIN + 110.0, row);
        p.down(13.0);
    }
}

fn order_pdf(o: &PurchaseOrder, parties: &Parties, lang: Lang) -> Vec<u8> {
    let mut p = Pages::new();
    p.down(12.0);
    p.text(
        "F2",
        16.0,
        MARGIN,
        lang.pick("Purchase order", "Satın alma siparişi"),
    );
    p.down(20.0);
    let mut number = o.order_number.clone();
    if parties.revision > 0 {
        let _ = write!(
            number,
            " ({} {})",
            lang.pick("revision", "revizyon"),
            parties.revision
        );
    }
    p.text("F2", 11.0, MARGIN, &number);
    p.rule();
    p.down(22.0);
    let city = [&parties.supplier_address, &parties.supplier_city]
        .into_iter()
        .flatten()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(", ");
    let ordered = lang.date(o.order_date);
    let promised = o.confirmed_date.or(o.expected_date).map(|d| lang.date(d));
    for (label, value) in [
        (lang.pick("Buyer", "Alıcı"), Some(parties.buyer.as_str())),
        (
            lang.pick("Supplier", "Tedarikçi"),
            Some(o.supplier_name.as_str()),
        ),
        (lang.pick("Address", "Adres"), Some(city.as_str())),
        (
            lang.pick("Tax number", "Vergi no"),
            parties.supplier_tax.as_deref(),
        ),
        (lang.pick("Order date", "Sipariş tarihi"), Some(&ordered)),
        (
            lang.pick("Delivery date", "Teslim tarihi"),
            promised.as_deref(),
        ),
        (
            lang.pick("Deliver to", "Teslim yeri"),
            parties.delivery.as_deref(),
        ),
        (
            lang.pick("Payment terms", "Ödeme koşulu"),
            o.payment_terms.as_deref(),
        ),
        (
            lang.pick("Delivery terms", "Teslim koşulu"),
            o.delivery_terms.as_deref(),
        ),
    ] {
        field(&mut p, label, value);
    }
    p.down(12.0);
    p.room(30.0);
    table_head(&mut p, lang);
    for line in &o.lines {
        table_row(&mut p, lang, line);
    }
    p.room(60.0);
    p.rule();
    p.down(18.0);
    for (font, label, value) in [
        ("F1", lang.pick("Subtotal", "Ara toplam"), o.subtotal),
        ("F1", lang.pick("Tax", "Vergi"), o.tax_total),
        ("F2", lang.pick("Total", "Genel toplam"), o.total_amount),
    ] {
        p.text(font, 10.0, 360.0, label);
        p.right(
            font,
            10.0,
            RIGHT,
            &format!("{} {}", lang.money(value), o.currency),
        );
        p.down(15.0);
    }
    p.finish(&format!("{} · {}", parties.buyer, o.order_number))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-orders/{id}/pdf",
    tag = "trade",
    operation_id = "purchaseorder_pdf",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase order"),
        ("lang" = Option<String>, Query, description = "`en` (default) or `tr`")
    ),
    responses((status = 200, description = "The approved order for the supplier",
        body = PdfFile, content_type = "application/pdf", example = json!("%PDF-1.4")))
)]
pub async fn purchaseorder_pdf(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(query): ApiQuery<PdfQuery>,
) -> ApiResult<Response> {
    ctx.require("purchasing.view")?;
    ctx.require("cost.view")?;
    let lang = match query.lang.as_deref() {
        None | Some("en") => Lang::En,
        Some("tr") => Lang::Tr,
        Some(_) => return Err(issue("lang", "invalid_value")),
    };
    let mut tx = ctx.begin(&state.db).await?;
    let mut row = order(&mut tx, id, false).await?;
    if matches!(
        row.status.as_str(),
        "draft" | "pending_approval" | "rejected" | "cancelled"
    ) {
        return Err(conflict("/status", "not_approved"));
    }
    let names: Vec<(Uuid, String)> = sqlx::query_as(
        "SELECT l.id, i.name FROM purchase_order_lines l JOIN purchase_items i ON i.id = l.item_id \
         WHERE l.order_id = $1 AND l.deleted_at IS NULL",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    for line in &mut row.lines {
        if line.description.trim().is_empty()
            && let Some((_, name)) = names.iter().find(|(item, _)| *item == line.id)
        {
            line.description.clone_from(name);
        }
    }
    let parties: Parties = sqlx::query_as(
        "SELECT w.name AS buyer, concat_ws(', ', h.name, NULLIF(btrim(h.address), '')) AS delivery, \
             s.address AS supplier_address, s.city AS supplier_city, \
             s.tax_number AS supplier_tax, \
             (SELECT count(*) FROM purchase_order_revisions v WHERE v.order_id = o.id) AS revision \
         FROM purchase_orders o JOIN workspaces w ON w.id = o.workspace_id \
         JOIN suppliers s ON s.id = o.supplier_id \
         LEFT JOIN warehouses h ON h.id = o.warehouse_id WHERE o.id = $1",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    let mut response = (StatusCode::OK, order_pdf(&row, &parties, lang)).into_response();
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/pdf"),
    );
    headers.insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_str(&format!("inline; filename=\"{}.pdf\"", row.order_number))
            .unwrap_or_else(|_| HeaderValue::from_static("inline; filename=\"order.pdf\"")),
    );
    headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, no-store"),
    );
    Ok(response)
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    crate::authenticated(
        state,
        Router::new().route(
            "/v1/workspaces/{ws}/trade/purchase-orders/{id}/pdf",
            get(purchaseorder_pdf),
        ),
    )
}

mod spec {
    use crate::error::ErrorCode;
    use crate::openapi::{OperationSpec, file_op};

    /// The read errors and the conflict of an order that is not approved.
    const PDF: &[ErrorCode] = &[
        ErrorCode::MalformedRequest,
        ErrorCode::Unauthenticated,
        ErrorCode::Forbidden,
        ErrorCode::NotFound,
        ErrorCode::Conflict,
        ErrorCode::ValidationFailed,
        ErrorCode::RateLimited,
        ErrorCode::UpgradeRequired,
        ErrorCode::Internal,
        ErrorCode::Unavailable,
    ];

    pub(super) const OPERATIONS: &[OperationSpec] = &[file_op(
        "purchaseorder_pdf",
        Some("purchasing.view"),
        None,
        PDF,
    )];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(paths(purchaseorder_pdf), components(schemas(PdfFile)))]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "purchase_order_pdf",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};

#[cfg(test)]
mod tests {
    use super::{Lang, OrderLine, Parties, PurchaseOrder, code, order_pdf, wrap};
    use chrono::NaiveDate;
    use uuid::Uuid;

    #[test]
    fn numbers_follow_the_language() {
        assert_eq!(Lang::En.number(1_234_567.5, 2), "1,234,567.50");
        assert_eq!(Lang::Tr.number(1234.5, 2), "1.234,50");
        assert_eq!(Lang::En.number(0.1234, 2), "0.1234");
        assert_eq!(Lang::En.number(10.0, 0), "10");
        assert_eq!(Lang::En.number(2.5, 0), "2.5");
        assert_eq!(Lang::Tr.money(99.996), "100,00");
    }

    #[test]
    fn long_words_and_turkish_letters() {
        assert_eq!(wrap("aaa bbb cccccccc", 5), ["aaa", "bbb", "ccccc", "ccc"]);
        assert_eq!(wrap("", 5), Vec::<String>::new());
        assert_eq!("ğİş".chars().map(code).collect::<Vec<_>>(), [130, 131, 134]);
        assert_eq!(code('Ж'), b'?');
    }

    #[test]
    fn a_long_order_takes_more_pages_and_every_offset_is_right() {
        let line = |n: i32| OrderLine {
            id: Uuid::nil(),
            line_no: n,
            item_id: None,
            description: "Şerbetçiotu, ığdır İpek (10 kg vakumlu poşet), 2026 hasadı".to_owned(),
            quantity: 1234.5,
            unit: "torba".to_owned(),
            unit_price: 1050.1234,
            discount_pct: 2.5,
            tax_rate: 20.0,
            line_subtotal: 1_263_955.6,
            line_tax: 0.0,
            line_total: 0.0,
            received_quantity: 0.0,
        };
        let date = NaiveDate::from_ymd_opt(2027, 1, 5).unwrap_or_default();
        let order = PurchaseOrder {
            id: Uuid::nil(),
            order_number: "SA-2027-00001".to_owned(),
            request_id: None,
            supplier_id: Uuid::nil(),
            supplier_name: "Örnek Malt Ltd".to_owned(),
            warehouse_id: None,
            order_date: date,
            expected_date: None,
            confirmed_date: Some(date),
            currency: "TRY".to_owned(),
            base_currency: "TRY".to_owned(),
            exchange_rate: 1.0,
            subtotal: 75_837_336.0,
            tax_total: 15_167_467.2,
            total_amount: 91_004_803.2,
            base_amount: 91_004_803.2,
            status: "approved".to_owned(),
            approval_level: "manager".to_owned(),
            approved_by: None,
            approved_at: None,
            rejection_reason: None,
            payment_terms: Some("30 gün".to_owned()),
            delivery_terms: None,
            notes: Some("secret".to_owned()),
            created_by: None,
            version: 1,
            lines: (1..=60).map(line).collect(),
        };
        let parties = Parties {
            buyer: "Göl Bira".to_owned(),
            delivery: Some("Depo, Liman Cad. 1".to_owned()),
            supplier_address: Some("Sanayi Sok. 5".to_owned()),
            supplier_city: Some("İzmir".to_owned()),
            supplier_tax: Some("1234567890".to_owned()),
            revision: 1,
        };
        let pdf = order_pdf(&order, &parties, Lang::Tr);
        assert!(pdf.is_ascii());
        let text = String::from_utf8_lossy(&pdf);
        assert!(text.contains("/Count 3 "), "{}", text.len());
        let table = text
            .split("0000000000 65535 f \n")
            .nth(1)
            .unwrap_or_default();
        for (i, row) in table
            .lines()
            .take_while(|l| l.ends_with("00000 n "))
            .enumerate()
        {
            let at: usize = row[..10].parse().unwrap_or_default();
            assert!(text[at..].starts_with(&format!("{} 0 obj", i + 1)), "{row}");
        }
    }
}
