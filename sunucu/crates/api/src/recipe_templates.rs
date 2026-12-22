//! Built-in recipe templates (T3.11; plan "Tarif sihirbazı", the start option "Şablon").
//!
//! The templates are read-only shared rows (`recipe_templates`), seeded by the `migrate` program
//! from open data (`db::templates`; the `BrewDog` DIY Dog recipes, owner decision 2026-12-22).
//! They are not shared between users: a user copies a template into the workspace, and the copy
//! is a normal draft recipe made by the recipe create path ([`crate::recipes::insert_recipe`]),
//! so the lines copy the library values and the server calculates the copy as any recipe.
//!
//! The copy can take an equipment profile and a batch volume. A new batch volume multiplies the
//! amounts by the volume ratio, as the scaling preview does (`recipe_version_scale`). The API has
//! no other formula.

use axum::{
    Json, Router,
    extract::{Path, State},
    response::Response,
    routing::get,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::FromRow;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    context::RequestContext,
    error::{ApiJson, ApiQuery, ApiResult},
    library::{created_response, issue, name_cursor, not_found, paging, workspace},
    pagination::{ListParams, Page},
    recipe_org::recipe_event,
    recipes::{NewRecipe, READ_PERMISSION, Recipe, WRITE_PERMISSION, fetch_recipe, insert_recipe},
};

/// One template in the list.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct RecipeTemplateSummary {
    /// Identifier.
    pub id: Uuid,
    /// Name.
    pub name: String,
    /// One line about the beer.
    pub summary: Option<String>,
    /// `all_grain`, `extract`, ...
    pub kind: String,
    /// Batch volume of the template, L.
    pub batch_volume_l: f64,
    /// Original gravity the source states, SG (not a calculation).
    pub source_og_sg: Option<f64>,
    /// Final gravity the source states, SG.
    pub source_fg_sg: Option<f64>,
    /// Bitterness the source states, IBU.
    pub source_ibu: Option<f64>,
    /// Color the source states, SRM.
    pub source_srm: Option<f64>,
    /// All source lines are in the template. When `false`, `unmapped` names the others.
    pub complete: bool,
    /// Source of the template (`diydog:5am_saint`).
    pub data_source: String,
    /// Licence of the source (SPDX; `NOASSERTION` when the source names none).
    pub data_license: String,
}

/// One left-out line of a template.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct UnmappedLine {
    /// `fermentables`, `hops` or `yeasts`.
    pub section: String,
    /// Name in the source.
    pub name: String,
    /// `no_library_match`, `no_alpha` or `no_attenuation`.
    pub reason: String,
}

/// A template with its content.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct RecipeTemplate {
    /// The list fields.
    #[serde(flatten)]
    pub summary: RecipeTemplateSummary,
    /// Notes (description, food pairing, tips of the source).
    pub notes: Option<String>,
    /// Lines of the source that are not in the template (no library values).
    pub unmapped: Vec<UnmappedLine>,
    /// The content that a copy gets: the `VersionInput` of `recipe_create` (lines with
    /// `ingredient_id` take their values from the library).
    #[schema(value_type = Object)]
    pub version: Value,
    /// Last change of the row.
    pub updated_at: DateTime<Utc>,
}

#[derive(FromRow)]
struct TemplateRow {
    #[sqlx(flatten)]
    summary: RecipeTemplateSummary,
    notes: Option<String>,
    unmapped: Value,
    content: Value,
    updated_at: DateTime<Utc>,
}

/// Filter of the template list.
#[derive(Debug, Default, Deserialize)]
pub struct TemplateFilter {
    /// Text in the name (case blind).
    pub q: Option<String>,
}

/// Body of a template copy.
#[derive(Debug, Default, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CopyTemplate {
    /// Name of the new recipe (default: the template name).
    pub name: Option<String>,
    /// Folder of the new recipe.
    pub folder_id: Option<Uuid>,
    /// Equipment of the draft. The template keeps its own volumes unless `batch_volume_l` is set.
    pub equipment_id: Option<Uuid>,
    /// New batch volume, L. The amounts change by the ratio to the template volume.
    pub batch_volume_l: Option<f64>,
}

const COLS: &str = "id, name, summary, kind, batch_volume_l, source_og_sg, source_fg_sg, \
     source_ibu, source_srm, complete, data_source, data_license";

macro_rules! template_example {
    () => {
        json!({"id": "0b0a3c1e-55f5-4d8c-9e7a-6d1f1b2a3c4d", "name": "5am Saint",
            "summary": "Bittersweet Chaos. Malty. Fruity. Bite.", "kind": "all_grain",
            "batch_volume_l": 20.0, "source_og_sg": 1.05, "source_fg_sg": 1.012,
            "source_ibu": 30.0, "source_srm": 15.5, "complete": true,
            "data_source": "diydog:5am_saint", "data_license": "NOASSERTION"})
    };
}

/// Lists the built-in recipe templates.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/recipe-templates",
    tag = "recipe-templates",
    operation_id = "recipe_template_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("q" = Option<String>, Query, description = "Text in the name (case blind)"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`name` (default) or `-name`")
    ),
    responses((status = 200, description = "A page of templates", body = Page<RecipeTemplateSummary>,
        example = json!({"items": [template_example!()], "next_cursor": null})))
)]
pub async fn recipe_template_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<TemplateFilter>,
) -> ApiResult<Json<Page<RecipeTemplateSummary>>> {
    ctx.require(READ_PERMISSION)?;
    let paging = paging(&params, &["name"], "name")?;
    let q = filter.q.as_deref().map(str::trim).filter(|q| !q.is_empty());
    if q.is_some_and(|q| q.chars().count() > 200) {
        return Err(issue("q", "too_long"));
    }
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {COLS} FROM recipe_templates \
         WHERE ($1::text IS NULL OR strpos(lower(name), lower($1)) > 0) \
           AND ($2::text IS NULL OR (name, id) {cmp} ($2::text, $3::uuid)) \
         ORDER BY name {dir}, id {dir} LIMIT $4"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<RecipeTemplateSummary> = sqlx::query_as(sql)
        .bind(q)
        .bind(&paging.key)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| name_cursor(&r.name, r.id),
    )))
}

async fn fetch_template(tx: &mut sqlx::PgConnection, id: Uuid) -> ApiResult<RecipeTemplate> {
    let row: TemplateRow = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {COLS}, notes, unmapped, content, updated_at FROM recipe_templates WHERE id = $1"
    )))
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)?;
    Ok(RecipeTemplate {
        summary: row.summary,
        notes: row.notes,
        unmapped: serde_json::from_value(row.unmapped).unwrap_or_default(),
        version: row.content,
        updated_at: row.updated_at,
    })
}

/// Reads a template with its content.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/recipe-templates/{id}",
    tag = "recipe-templates",
    operation_id = "recipe_template_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Template")
    ),
    responses((status = 200, description = "The template", body = RecipeTemplate,
        example = json!({"id": "0b0a3c1e-55f5-4d8c-9e7a-6d1f1b2a3c4d", "name": "5am Saint",
            "summary": "Bittersweet Chaos. Malty. Fruity. Bite.", "kind": "all_grain",
            "batch_volume_l": 20.0, "source_og_sg": 1.05, "source_fg_sg": 1.012,
            "source_ibu": 30.0, "source_srm": 15.5, "complete": true,
            "data_source": "diydog:5am_saint", "data_license": "NOASSERTION",
            "notes": "Brewdog 5am Saint", "unmapped": [],
            "version": {"kind": "all_grain", "batch_volume_l": 20.0, "boil_time_min": 60.0,
                "efficiency_pct": 75.0, "target_og_sg": 1.05,
                "fermentables": [{"ingredient_id": "1d6c0b1e-8f0a-3c5e-9b7d-2a4f6e8c0b1d",
                    "name": "Extra Pale", "amount_kg": 2.56}],
                "hops": [], "yeasts": [], "miscs": []},
            "updated_at": "2026-12-22T10:00:00Z"})))
)]
pub async fn recipe_template_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<RecipeTemplate>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let t = fetch_template(&mut tx, id).await?;
    Ok(Json(t))
}

/// Multiplies the amounts of the version by `factor` (the lines of a template).
fn scale(version: &mut Value, factor: f64) {
    for (section, keys) in [
        ("fermentables", &["amount_kg"][..]),
        ("hops", &["amount_kg"][..]),
        ("yeasts", &["amount_kg", "packs"][..]),
        ("miscs", &["amount"][..]),
    ] {
        for line in version[section].as_array_mut().into_iter().flatten() {
            for key in keys {
                if let Some(v) = line.get(*key).and_then(Value::as_f64) {
                    line[*key] = json!(v * factor);
                }
            }
        }
    }
    for key in ["batch_volume_l", "boil_volume_l"] {
        if let Some(v) = version.get(key).and_then(Value::as_f64) {
            version[key] = json!(v * factor);
        }
    }
}

/// Copies a template into the workspace as a new recipe with a draft.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/recipe-templates/{id}/copy",
    tag = "recipe-templates",
    operation_id = "recipe_template_copy",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Template"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body(content = CopyTemplate, example = json!({"name": "My 5am Saint", "batch_volume_l": 23.0})),
    responses((status = 201, description = "Recipe created with draft number 1", body = Recipe,
        example = json!({"id": "0192f1c07a3b7000800000000000000b", "name": "My 5am Saint",
            "folder_id": null, "is_locked": false, "notes": "Brewdog 5am Saint",
            "approved_version_id": null, "draft_version_id": "0192f1c07a3b7000800000000000000c",
            "kind": "all_grain", "tag_ids": [], "is_favorite": false,
            "created_at": "2026-12-22T10:00:00Z", "updated_at": "2026-12-22T10:00:00Z",
            "deleted_at": null, "version": 1})))
)]
pub async fn recipe_template_copy(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<CopyTemplate>,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    if body
        .batch_volume_l
        .is_some_and(|v| !v.is_finite() || v <= 0.0 || v > 100_000.0)
    {
        return Err(issue("/batch_volume_l", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let t = fetch_template(&mut tx, id).await?;
    let name = body
        .name
        .as_deref()
        .unwrap_or(&t.summary.name)
        .trim()
        .to_owned();
    if name.is_empty() || name.chars().count() > 200 {
        return Err(issue("/name", "invalid_value"));
    }
    let mut version = t.version.clone();
    if let Some(volume) = body.batch_volume_l {
        scale(&mut version, volume / t.summary.batch_volume_l);
    }
    if let Some(eid) = body.equipment_id {
        version["equipment_id"] = json!(eid);
    }
    version["change_note"] = json!(format!("Copied from the template {}", t.summary.name));
    let new: NewRecipe = serde_json::from_value(json!({
        "name": name,
        "folder_id": body.folder_id,
        "notes": t.notes,
        "version": version,
    }))
    .map_err(|_| issue("/", "invalid_value"))?;
    let (recipe_id, _) = insert_recipe(&mut tx, ws, user, &new, &name).await?;
    let row = fetch_recipe(&mut tx, user, recipe_id).await?;
    recipe_event(&mut tx, ws, "recipe.created", recipe_id, row.version, None).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/recipes/{recipe_id}"),
        row.version,
        &row,
    ))
}

/// The routes, wrapped with the sign-in layer. The copy needs an `Idempotency-Key`.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}";
    let creates = crate::idempotent(
        state,
        Router::new().route(
            &format!("{WS}/recipe-templates/{{id}}/copy"),
            axum::routing::post(recipe_template_copy),
        ),
    );
    let others = Router::new()
        .route(&format!("{WS}/recipe-templates"), get(recipe_template_list))
        .route(
            &format!("{WS}/recipe-templates/{{id}}"),
            get(recipe_template_get),
        );
    crate::authenticated(state, creates.merge(others))
}

// --- registry entry ----------------------------------------------------------------------

/// Operation specs of this module (rows for `crate::openapi`).
mod spec {
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, IdempotencyInProgress, IdempotencyMismatch, Internal,
        MalformedRequest, NotFound, PayloadTooLarge, RateLimited, Unauthenticated, Unavailable,
        UnsupportedMediaType, UpgradeRequired, ValidationFailed,
    };
    use crate::openapi::{OperationSpec, file_op};

    const LIST: &[ErrorCode] = &[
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

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("recipe_template_list", Some("recipe.view"), None, LIST),
        file_op("recipe_template_get", Some("recipe.view"), None, READ),
        file_op(
            "recipe_template_copy",
            Some("recipe.edit"),
            Some(Concurrency::Append),
            CREATE,
        ),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(recipe_template_list, recipe_template_get, recipe_template_copy),
    components(schemas(RecipeTemplateSummary, RecipeTemplate, UnmappedLine, CopyTemplate)),
    tags((name = "recipe-templates", description = "Built-in recipe templates to copy into a workspace"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "recipe-templates",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scale_multiplies_amounts_and_volumes() {
        let mut v = json!({"batch_volume_l": 20.0, "boil_volume_l": 25.0,
            "fermentables": [{"amount_kg": 2.0}], "hops": [{"amount_kg": 0.01, "time_min": 60.0}],
            "yeasts": [{"name": "y"}], "miscs": [{"amount": 0.5}]});
        scale(&mut v, 1.5);
        assert_eq!(v["batch_volume_l"], 30.0);
        assert_eq!(v["boil_volume_l"], 37.5);
        assert_eq!(v["fermentables"][0]["amount_kg"], 3.0);
        assert!((v["hops"][0]["amount_kg"].as_f64().unwrap() - 0.015).abs() < 1e-12);
        assert_eq!(v["hops"][0]["time_min"], 60.0);
        assert_eq!(v["miscs"][0]["amount"], 0.75);
        assert!(v["yeasts"][0].get("packs").is_none());
    }
}
