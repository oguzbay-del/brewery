//! The own style guides of a workspace (E38, #2306): create, import, change and delete.
//! `library.rs` reads the guides and the styles.
//!
//! A shared guide (`workspace_id IS NULL`) is read-only. The import reads a `BeerJSON` file and
//! keeps only the names, the codes and the number ranges of the styles. The description texts of
//! the file are not stored, because a guide text can have a copyright. A style that the draft or
//! the approved version of a recipe uses is not deleted.

use axum::{
    Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{patch, post},
};
use interchange::GuideStyle;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::PgConnection;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    error::{ApiError, ApiJson, ApiResult, FieldIssue, MergePatch},
    library::{
        STYLE_COLUMNS, Style, StyleGuide, WRITE_PERMISSION, created_response, fetch_guide, issue,
        not_found, read_only, sqlstate, workspace,
    },
    recipe_org::conflict,
    trade_master::patched,
};

/// Most styles of one import.
const MAX_STYLES: usize = 1000;

const GUIDE_FIELDS: &[&str] = &["name", "year"];
const STYLE_FIELDS: &[&str] = &[
    "category",
    "code",
    "name",
    "og_min_sg",
    "og_max_sg",
    "fg_min_sg",
    "fg_max_sg",
    "ibu_min",
    "ibu_max",
    "srm_min",
    "srm_max",
    "abv_min_pct",
    "abv_max_pct",
    "co2_min_vols",
    "co2_max_vols",
    "notes",
];

// --- bodies -------------------------------------------------------------------------------

/// A new style guide of the workspace.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct StyleGuideInput {
    /// Name (1 to 200 characters).
    pub name: String,
    /// Year of the edition (1900 to 2200).
    pub year: Option<i32>,
}

/// Merge patch of a style guide. A `null` clears `year`.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct StyleGuidePatch {
    /// Name (1 to 200 characters).
    pub name: Option<String>,
    /// Year of the edition (1900 to 2200).
    pub year: Option<i32>,
}

/// A style guide file to import.
#[derive(Debug, Deserialize, ToSchema)]
pub struct StyleGuideImport {
    /// Name of the new guide (1 to 200 characters).
    pub name: String,
    /// Year of the edition (1900 to 2200).
    pub year: Option<i32>,
    /// Text of a `BeerJSON` file with `styles`. The full request is at most 1 MB.
    pub content: String,
}

/// The result of an import.
#[derive(Debug, Serialize, ToSchema)]
pub struct StyleGuideImported {
    /// The new guide.
    pub guide: StyleGuide,
    /// Number of the imported styles.
    pub style_count: usize,
    /// Names of the styles that lost a value with an unknown unit.
    pub incomplete: Vec<String>,
}

/// A style of an own guide. The lowest value of a range is not more than its highest value.
#[derive(Debug, Default, Deserialize, Serialize, ToSchema)]
pub struct StyleInput {
    /// Category name (at most 200 characters).
    pub category: Option<String>,
    /// Code in the guide (at most 20 characters).
    pub code: Option<String>,
    /// Name (1 to 200 characters).
    pub name: String,
    /// Original gravity, lowest (SG).
    pub og_min_sg: Option<f64>,
    /// Original gravity, highest (SG).
    pub og_max_sg: Option<f64>,
    /// Final gravity, lowest (SG).
    pub fg_min_sg: Option<f64>,
    /// Final gravity, highest (SG).
    pub fg_max_sg: Option<f64>,
    /// Bitterness, lowest (IBU).
    pub ibu_min: Option<f64>,
    /// Bitterness, highest (IBU).
    pub ibu_max: Option<f64>,
    /// Color, lowest (SRM).
    pub srm_min: Option<f64>,
    /// Color, highest (SRM).
    pub srm_max: Option<f64>,
    /// Alcohol, lowest (percent ABV).
    pub abv_min_pct: Option<f64>,
    /// Alcohol, highest (percent ABV).
    pub abv_max_pct: Option<f64>,
    /// Carbonation, lowest (volumes of CO2).
    pub co2_min_vols: Option<f64>,
    /// Carbonation, highest (volumes of CO2).
    pub co2_max_vols: Option<f64>,
    /// Notes (at most 4000 characters).
    pub notes: Option<String>,
}

/// Merge patch of a style. A `null` clears a value; `name` stays.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct StylePatch {
    /// Category name (at most 200 characters).
    pub category: Option<String>,
    /// Code in the guide (at most 20 characters).
    pub code: Option<String>,
    /// Name (1 to 200 characters).
    pub name: Option<String>,
    /// Original gravity, lowest (SG).
    pub og_min_sg: Option<f64>,
    /// Original gravity, highest (SG).
    pub og_max_sg: Option<f64>,
    /// Final gravity, lowest (SG).
    pub fg_min_sg: Option<f64>,
    /// Final gravity, highest (SG).
    pub fg_max_sg: Option<f64>,
    /// Bitterness, lowest (IBU).
    pub ibu_min: Option<f64>,
    /// Bitterness, highest (IBU).
    pub ibu_max: Option<f64>,
    /// Color, lowest (SRM).
    pub srm_min: Option<f64>,
    /// Color, highest (SRM).
    pub srm_max: Option<f64>,
    /// Alcohol, lowest (percent ABV).
    pub abv_min_pct: Option<f64>,
    /// Alcohol, highest (percent ABV).
    pub abv_max_pct: Option<f64>,
    /// Carbonation, lowest (volumes of CO2).
    pub co2_min_vols: Option<f64>,
    /// Carbonation, highest (volumes of CO2).
    pub co2_max_vols: Option<f64>,
    /// Notes (at most 4000 characters).
    pub notes: Option<String>,
}

impl From<GuideStyle> for StyleInput {
    fn from(s: GuideStyle) -> Self {
        Self {
            category: s.category,
            code: s.code,
            name: s.name,
            og_min_sg: s.og_sg.0,
            og_max_sg: s.og_sg.1,
            fg_min_sg: s.fg_sg.0,
            fg_max_sg: s.fg_sg.1,
            ibu_min: s.ibu.0,
            ibu_max: s.ibu.1,
            srm_min: s.srm.0,
            srm_max: s.srm.1,
            abv_min_pct: s.abv_pct.0,
            abv_max_pct: s.abv_pct.1,
            co2_min_vols: s.co2_vols.0,
            co2_max_vols: s.co2_vols.1,
            notes: None,
        }
    }
}

// --- checks -------------------------------------------------------------------------------

fn length(issues: &mut Vec<FieldIssue>, field: String, value: Option<&str>, max: usize) {
    if value.is_some_and(|v| v.chars().count() > max) {
        issues.push(FieldIssue::new(field, "too_long").with_params(json!({"max": max})));
    }
}

fn check_name(issues: &mut Vec<FieldIssue>, field: String, name: &str) {
    if name.trim().is_empty() {
        issues.push(FieldIssue::new(field, "required"));
    } else {
        length(issues, field, Some(name.trim()), 200);
    }
}

fn check_guide(name: &str, year: Option<i32>) -> ApiResult<()> {
    let mut issues = Vec::new();
    check_name(&mut issues, "/name".to_owned(), name);
    if year.is_some_and(|y| !(1900..=2200).contains(&y)) {
        issues.push(
            FieldIssue::new("/year", "out_of_range").with_params(json!({"min": 1900, "max": 2200})),
        );
    }
    done(issues)
}

/// `at` is the path of the style in the request, `""` for the body itself.
fn check_style(issues: &mut Vec<FieldIssue>, at: &str, s: &StyleInput) {
    check_name(issues, format!("{at}/name"), &s.name);
    length(issues, format!("{at}/category"), s.category.as_deref(), 200);
    length(issues, format!("{at}/code"), s.code.as_deref(), 20);
    length(issues, format!("{at}/notes"), s.notes.as_deref(), 4000);
    for (min_key, min, max_key, max, lo, hi) in [
        ("og_min_sg", s.og_min_sg, "og_max_sg", s.og_max_sg, 0.9, 1.3),
        ("fg_min_sg", s.fg_min_sg, "fg_max_sg", s.fg_max_sg, 0.9, 1.3),
        ("ibu_min", s.ibu_min, "ibu_max", s.ibu_max, 0.0, 1000.0),
        ("srm_min", s.srm_min, "srm_max", s.srm_max, 0.0, 1000.0),
        (
            "abv_min_pct",
            s.abv_min_pct,
            "abv_max_pct",
            s.abv_max_pct,
            0.0,
            100.0,
        ),
        (
            "co2_min_vols",
            s.co2_min_vols,
            "co2_max_vols",
            s.co2_max_vols,
            0.0,
            10.0,
        ),
    ] {
        for (key, value) in [(min_key, min), (max_key, max)] {
            if value.is_some_and(|v| !(lo..=hi).contains(&v)) {
                issues.push(
                    FieldIssue::new(format!("{at}/{key}"), "out_of_range")
                        .with_params(json!({"min": lo, "max": hi})),
                );
            }
        }
        if let (Some(a), Some(b)) = (min, max)
            && a > b
        {
            issues.push(FieldIssue::new(format!("{at}/{min_key}"), "min_over_max"));
        }
    }
}

fn done(issues: Vec<FieldIssue>) -> ApiResult<()> {
    if issues.is_empty() {
        Ok(())
    } else {
        Err(ApiError::validation(issues))
    }
}

// --- rows ---------------------------------------------------------------------------------

/// An own guide, locked until the end of the transaction. A shared guide is `403`.
async fn own_guide(tx: &mut PgConnection, id: Uuid) -> ApiResult<StyleGuide> {
    if fetch_guide(tx, id).await?.source != "user" {
        return Err(read_only());
    }
    sqlx::query("SELECT 1 FROM style_guides WHERE id = $1 FOR UPDATE")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    fetch_guide(tx, id).await
}

async fn fetch_style(tx: &mut PgConnection, id: Uuid) -> ApiResult<Style> {
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {STYLE_COLUMNS} FROM styles s WHERE s.id = $1 AND s.deleted_at IS NULL"
    )))
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

/// An own style. The lock is on its guide.
async fn own_style(tx: &mut PgConnection, id: Uuid) -> ApiResult<Style> {
    let style = fetch_style(tx, id).await?;
    own_guide(tx, style.guide_id).await?;
    fetch_style(tx, id).await
}

fn row_error(e: sqlx::Error) -> ApiError {
    match sqlstate(&e).as_deref() {
        Some("23514" | "22003" | "22P02") => issue("/", "constraint_violated"),
        _ => ApiError::from(e),
    }
}

async fn insert_guide(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    name: &str,
    year: Option<i32>,
) -> ApiResult<Uuid> {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO style_guides (id, workspace_id, name, year, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $5)",
    )
    .bind(id)
    .bind(ws)
    .bind(name.trim())
    .bind(year)
    .bind(user)
    .execute(tx)
    .await
    .map_err(row_error)?;
    Ok(id)
}

/// Runs `sql` with the values of the style as `$1` to `$16` and three identifiers.
async fn write_style(
    tx: &mut PgConnection,
    sql: &'static str,
    s: &StyleInput,
    ids: [Uuid; 3],
    ws: Option<Uuid>,
) -> ApiResult<()> {
    let mut query = sqlx::query(sql)
        .bind(&s.category)
        .bind(&s.code)
        .bind(s.name.trim())
        .bind(s.og_min_sg)
        .bind(s.og_max_sg)
        .bind(s.fg_min_sg)
        .bind(s.fg_max_sg)
        .bind(s.ibu_min)
        .bind(s.ibu_max)
        .bind(s.srm_min)
        .bind(s.srm_max)
        .bind(s.abv_min_pct)
        .bind(s.abv_max_pct)
        .bind(s.co2_min_vols)
        .bind(s.co2_max_vols)
        .bind(&s.notes);
    for id in ids {
        query = query.bind(id);
    }
    if let Some(ws) = ws {
        query = query.bind(ws);
    }
    query.execute(tx).await.map_err(row_error)?;
    Ok(())
}

async fn insert_style(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    guide: Uuid,
    s: &StyleInput,
) -> ApiResult<Uuid> {
    let id = Uuid::now_v7();
    write_style(
        tx,
        "INSERT INTO styles (category, code, name, og_min_sg, og_max_sg, fg_min_sg, fg_max_sg, \
             ibu_min, ibu_max, srm_min, srm_max, abv_min_pct, abv_max_pct, co2_min_vols, \
             co2_max_vols, notes, id, guide_id, created_by, updated_by, workspace_id) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, \
             $17, $18, $19, $19, $20)",
        s,
        [id, guide, user],
        Some(ws),
    )
    .await?;
    Ok(id)
}

/// `409` when the draft or the approved version of a recipe uses a style of the guide (`$1`), or
/// only the style `$2`.
async fn check_unused(tx: &mut PgConnection, guide: Uuid, style: Option<Uuid>) -> ApiResult<()> {
    let used: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM styles s \
             JOIN recipe_versions v ON v.style_id = s.id \
             JOIN recipes r ON v.id IN (r.approved_version_id, r.draft_version_id) \
             WHERE s.guide_id = $1 AND ($2::uuid IS NULL OR s.id = $2) \
               AND s.deleted_at IS NULL AND r.deleted_at IS NULL)",
    )
    .bind(guide)
    .bind(style)
    .fetch_one(tx)
    .await?;
    if used {
        return Err(conflict("/", "style_in_use"));
    }
    Ok(())
}

// --- guides -------------------------------------------------------------------------------

fn guide_example() -> Value {
    json!({"id": "0192f1c07a3b7000800000000000000b", "source": "user", "name": "House styles",
        "year": 2026, "license_note": null, "created_at": "2026-12-31T10:00:00Z",
        "updated_at": "2026-12-31T10:00:00Z", "deleted_at": null, "version": 1})
}

fn style_example() -> Value {
    json!({"id": "0192f1c07a3b7000800000000000000c",
        "guide_id": "0192f1c07a3b7000800000000000000b", "source": "user",
        "category": "House ales", "code": "H1", "name": "House Pale Ale",
        "og_min_sg": 1.045, "og_max_sg": 1.056, "fg_min_sg": 1.01, "fg_max_sg": 1.014,
        "ibu_min": 30.0, "ibu_max": 45.0, "srm_min": 5.0, "srm_max": 9.0,
        "abv_min_pct": 4.6, "abv_max_pct": 5.8, "co2_min_vols": 2.3, "co2_max_vols": 2.6,
        "notes": null, "created_at": "2026-12-31T10:00:00Z",
        "updated_at": "2026-12-31T10:00:00Z", "deleted_at": null, "version": 1})
}

/// Creates an own style guide without styles.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/style-guides",
    tag = "library",
    operation_id = "style_guide_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body(content = StyleGuideInput, example = json!({"name": "House styles", "year": 2026})),
    responses((status = 201, description = "The new style guide", body = StyleGuide,
        example = json!(guide_example())))
)]
pub async fn style_guide_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(input): ApiJson<StyleGuideInput>,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check_guide(&input.name, input.year)?;
    let mut tx = ctx.begin(&state.db).await?;
    let user = ctx.identity.user_id;
    let id = insert_guide(&mut tx, ws, user, &input.name, input.year).await?;
    let row = fetch_guide(&mut tx, id).await?;
    tx.commit().await?;
    let location = format!("/v1/workspaces/{ws}/style-guides/{id}");
    Ok(created_response(&location, row.version, &row))
}

/// Creates an own style guide from a `BeerJSON` file with `styles`. The names, the codes and the
/// number ranges are kept. The description texts of the file are not stored. One bad style stops
/// the full import (`422`, with the index of the style in the field path).
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/style-guides/import",
    tag = "library",
    operation_id = "style_guide_import",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body(content = StyleGuideImport, example = json!({"name": "House styles", "year": 2026,
        "content": "{\"beerjson\": {\"version\": 1, \"styles\": [{\"name\": \"House Pale Ale\"}]}}"})),
    responses((status = 201, description = "The new style guide", body = StyleGuideImported,
        example = json!({"guide": guide_example(), "style_count": 1, "incomplete": []})))
)]
pub async fn style_guide_import(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(input): ApiJson<StyleGuideImport>,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check_guide(&input.name, input.year)?;
    let parsed = interchange::beerjson::parse_styles(input.content.as_bytes()).map_err(|e| {
        ApiError::validation(vec![
            FieldIssue::new("/content", "invalid_file")
                .with_params(json!({"reason": e.to_string()})),
        ])
    })?;
    if parsed.len() > MAX_STYLES {
        return Err(ApiError::validation(vec![
            FieldIssue::new("/content", "too_many").with_params(json!({"max": MAX_STYLES})),
        ]));
    }
    let incomplete = parsed
        .iter()
        .filter(|s| !s.warnings.is_empty())
        .map(|s| s.name.clone())
        .collect();
    let styles: Vec<StyleInput> = parsed.into_iter().map(StyleInput::from).collect();
    let mut issues = Vec::new();
    for (i, style) in styles.iter().enumerate() {
        check_style(&mut issues, &format!("/styles/{i}"), style);
    }
    issues.truncate(20);
    done(issues)?;

    let mut tx = ctx.begin(&state.db).await?;
    let user = ctx.identity.user_id;
    let id = insert_guide(&mut tx, ws, user, &input.name, input.year).await?;
    for style in &styles {
        insert_style(&mut tx, ws, user, id, style).await?;
    }
    let guide = fetch_guide(&mut tx, id).await?;
    tx.commit().await?;
    let location = format!("/v1/workspaces/{ws}/style-guides/{id}");
    let version = guide.version;
    let body = StyleGuideImported {
        guide,
        style_count: styles.len(),
        incomplete,
    };
    Ok(created_response(&location, version, &body))
}

/// Changes the name or the year of an own style guide. A shared guide answers `403`.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/style-guides/{id}",
    tag = "library",
    operation_id = "style_guide_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Style guide"),
        ("If-Match" = String, Header, description = "Version `ETag` of the style guide")
    ),
    request_body(content = StyleGuidePatch, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated style guide", body = StyleGuide,
        example = json!(guide_example())))
)]
pub async fn style_guide_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(changes): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = own_guide(&mut tx, id).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    let body: StyleGuideInput = patched(&before, GUIDE_FIELDS, &changes)?;
    check_guide(&body.name, body.year)?;
    sqlx::query("UPDATE style_guides SET name = $2, year = $3, updated_by = $4 WHERE id = $1")
        .bind(id)
        .bind(body.name.trim())
        .bind(body.year)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(row_error)?;
    let row = fetch_guide(&mut tx, id).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

/// Deletes an own style guide and its styles (soft delete). A guide with a style that the draft
/// or the approved version of a recipe uses stays (`409`).
#[utoipa::path(
    delete,
    path = "/v1/workspaces/{workspace_id}/style-guides/{id}",
    tag = "library",
    operation_id = "style_guide_delete",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Style guide"),
        ("If-Match" = String, Header, description = "Version `ETag` of the style guide")
    ),
    responses((status = 204, description = "Deleted"))
)]
pub async fn style_guide_delete(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = own_guide(&mut tx, id).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    check_unused(&mut tx, id, None).await?;
    for sql in [
        "UPDATE styles SET deleted_at = now(), updated_by = $2 \
         WHERE guide_id = $1 AND deleted_at IS NULL",
        "UPDATE style_guides SET deleted_at = now(), updated_by = $2 WHERE id = $1",
    ] {
        sqlx::query(sql)
            .bind(id)
            .bind(ctx.identity.user_id)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

// --- styles -------------------------------------------------------------------------------

/// Adds a style to an own guide. A shared guide answers `403`.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/style-guides/{id}/styles",
    tag = "library",
    operation_id = "style_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Style guide")
    ),
    request_body(content = StyleInput, example = json!({"name": "House Pale Ale", "code": "H1",
        "og_min_sg": 1.045, "og_max_sg": 1.056, "ibu_min": 30.0, "ibu_max": 45.0})),
    responses((status = 201, description = "The new style", body = Style,
        example = json!(style_example())))
)]
pub async fn style_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, guide_id)): Path<(Uuid, Uuid)>,
    ApiJson(input): ApiJson<StyleInput>,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut issues = Vec::new();
    check_style(&mut issues, "", &input);
    done(issues)?;
    let mut tx = ctx.begin(&state.db).await?;
    own_guide(&mut tx, guide_id).await?;
    let id = insert_style(&mut tx, ws, ctx.identity.user_id, guide_id, &input).await?;
    let row = fetch_style(&mut tx, id).await?;
    tx.commit().await?;
    let location = format!("/v1/workspaces/{ws}/styles/{id}");
    Ok(created_response(&location, row.version, &row))
}

/// Changes a style of an own guide. A shared style answers `403`.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/styles/{id}",
    tag = "library",
    operation_id = "style_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Style"),
        ("If-Match" = String, Header, description = "Version `ETag` of the style")
    ),
    request_body(content = StylePatch, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated style", body = Style,
        example = json!(style_example())))
)]
pub async fn style_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(changes): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = own_style(&mut tx, id).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    let body: StyleInput = patched(&before, STYLE_FIELDS, &changes)?;
    let mut issues = Vec::new();
    check_style(&mut issues, "", &body);
    done(issues)?;
    write_style(
        &mut tx,
        "UPDATE styles SET category = $1, code = $2, name = $3, og_min_sg = $4, og_max_sg = $5, \
             fg_min_sg = $6, fg_max_sg = $7, ibu_min = $8, ibu_max = $9, srm_min = $10, \
             srm_max = $11, abv_min_pct = $12, abv_max_pct = $13, co2_min_vols = $14, \
             co2_max_vols = $15, notes = $16, updated_by = $19 \
         WHERE id = $17 AND guide_id = $18",
        &body,
        [id, before.guide_id, ctx.identity.user_id],
        None,
    )
    .await?;
    let row = fetch_style(&mut tx, id).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

/// Deletes a style of an own guide (soft delete). A style that the draft or the approved version
/// of a recipe uses stays (`409`).
#[utoipa::path(
    delete,
    path = "/v1/workspaces/{workspace_id}/styles/{id}",
    tag = "library",
    operation_id = "style_delete",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Style"),
        ("If-Match" = String, Header, description = "Version `ETag` of the style")
    ),
    responses((status = 204, description = "Deleted"))
)]
pub async fn style_delete(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = own_style(&mut tx, id).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    check_unused(&mut tx, before.guide_id, Some(id)).await?;
    sqlx::query("UPDATE styles SET deleted_at = now(), updated_by = $2 WHERE id = $1")
        .bind(id)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}";
    let creates = Router::new()
        .route(&format!("{WS}/style-guides"), post(style_guide_create))
        .route(
            &format!("{WS}/style-guides/import"),
            post(style_guide_import),
        )
        .route(
            &format!("{WS}/style-guides/{{id}}/styles"),
            post(style_create),
        );
    let others = Router::new()
        .route(
            &format!("{WS}/style-guides/{{id}}"),
            patch(style_guide_update).delete(style_guide_delete),
        )
        .route(
            &format!("{WS}/styles/{{id}}"),
            patch(style_update).delete(style_delete),
        );
    crate::authenticated(state, crate::idempotent(state, creates).merge(others))
}

mod spec {
    use super::WRITE_PERMISSION;
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, IdempotencyInProgress, IdempotencyMismatch, Internal,
        MalformedRequest, NotFound, PayloadTooLarge, PreconditionRequired, RateLimited,
        Unauthenticated, Unavailable, UnsupportedMediaType, UpgradeRequired, ValidationFailed,
        VersionMismatch,
    };
    use crate::openapi::{OperationSpec, file_op};

    const CREATE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        IdempotencyInProgress,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        IdempotencyMismatch,
        PreconditionRequired,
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
    const DELETE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        VersionMismatch,
        PreconditionRequired,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];

    const fn op(
        id: &'static str,
        concurrency: Concurrency,
        errors: &'static [ErrorCode],
    ) -> OperationSpec {
        file_op(id, Some(WRITE_PERMISSION), Some(concurrency), errors)
    }

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        op("style_guide_create", Concurrency::Append, CREATE),
        op("style_guide_import", Concurrency::Append, CREATE),
        op("style_guide_update", Concurrency::Optimistic, UPDATE),
        op("style_guide_delete", Concurrency::Optimistic, DELETE),
        op("style_create", Concurrency::Append, CREATE),
        op("style_update", Concurrency::Optimistic, UPDATE),
        op("style_delete", Concurrency::Optimistic, DELETE),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        style_guide_create,
        style_guide_import,
        style_guide_update,
        style_guide_delete,
        style_create,
        style_update,
        style_delete
    ),
    components(schemas(
        StyleGuideInput,
        StyleGuidePatch,
        StyleGuideImport,
        StyleGuideImported,
        StyleInput,
        StylePatch
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "style_guides",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
