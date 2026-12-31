//! Fermentation profile of a recipe draft (E27, #2306).
//!
//! The draft gets a copy of the saved profile. A later change of the profile does not change the
//! recipe, and a published version stays fixed. A batch uses the profile of its recipe version.

use axum::{
    Router,
    extract::{Path, State},
    http::HeaderMap,
    response::Response,
    routing::put,
};
use serde::Deserialize;
use serde_json::{Value, json};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    context::RequestContext,
    error::{ApiJson, ApiResult},
    library::issue,
    recipes::{WRITE_PERMISSION, update_draft},
};

const MINUTES_PER_DAY: f64 = 1440.0;

/// The profile to copy into the draft.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RecipeFermentationInput {
    /// Saved fermentation profile of the workspace. `null` removes the profile from the draft.
    #[serde(deserialize_with = "Option::deserialize")]
    #[schema(required = true)]
    pub profile_id: Option<Uuid>,
}

/// The snapshot of a saved profile: `{profile_id, name, steps: [{name, days, temp_c, ramp_min}]}`.
async fn snapshot(state: &AppState, ctx: &RequestContext, id: Uuid) -> ApiResult<Value> {
    let mut tx = ctx.begin(&state.db).await?;
    let name: String = sqlx::query_scalar(
        "SELECT name FROM fermentation_profiles WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| issue("/profile_id", "not_found"))?;
    let rows: Vec<(String, f64, f64, f64)> = sqlx::query_as(
        "SELECT name, temp_c, duration_min, ramp_min FROM fermentation_profile_steps \
         WHERE profile_id = $1 AND deleted_at IS NULL ORDER BY position",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    if rows.is_empty() {
        return Err(issue("/profile_id", "profile_without_steps"));
    }
    let steps: Vec<Value> = rows
        .into_iter()
        .map(|(name, temp_c, duration_min, ramp_min)| {
            json!({"name": name, "temp_c": temp_c, "days": duration_min / MINUTES_PER_DAY,
                   "ramp_min": ramp_min})
        })
        .collect();
    // The `null` clears a value that belonged to the old profile (the patch is a merge).
    Ok(json!({"profile_id": id, "name": name, "steps": steps, "conditioning_days": null}))
}

/// Copies a saved fermentation profile into a recipe draft, or removes it (`profile_id: null`).
/// The step times are stored in days. A profile without steps answers `422`. A version that is
/// not a draft answers `409`. The calculation summary of the draft is made again.
#[utoipa::path(
    put,
    path = "/v1/workspaces/{workspace_id}/recipe-versions/{id}/fermentation-profile",
    tag = "recipes",
    operation_id = "recipe_version_fermentation_profile_set",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Recipe version"),
        ("If-Match" = String, Header, description = "Version `ETag` of the draft")
    ),
    request_body(content = RecipeFermentationInput,
        example = json!({"profile_id": "0192f1c07a3b7000800000000000000a"})),
    responses((status = 200, description = "The updated draft", body = Object,
        example = json!({"id": "0192f1c07a3b70008000000000000003", "status": "draft",
            "fermentation_snapshot": {"schema_version": 1,
                "profile_id": "0192f1c07a3b7000800000000000000a", "name": "Ale, 18 C",
                "steps": [{"name": "Primary", "temp_c": 18.0, "days": 7.0, "ramp_min": 0.0}]},
            "version": 4})))
)]
pub async fn recipe_version_fermentation_profile_set(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(input): ApiJson<RecipeFermentationInput>,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let profile = match input.profile_id {
        Some(profile_id) => snapshot(&state, &ctx, profile_id).await?,
        None => Value::Null,
    };
    let patch = json!({"fermentation_snapshot": profile});
    update_draft(&state, &ctx, id, &headers, &patch).await
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    crate::authenticated(
        state,
        Router::new().route(
            "/v1/workspaces/{ws}/recipe-versions/{id}/fermentation-profile",
            put(recipe_version_fermentation_profile_set),
        ),
    )
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, Internal, MalformedRequest, NotFound, PayloadTooLarge,
        PreconditionRequired, RateLimited, Unauthenticated, Unavailable, UnsupportedMediaType,
        UpgradeRequired, ValidationFailed, VersionMismatch,
    };
    use crate::openapi::{OperationSpec, file_op};

    pub(super) const OPERATIONS: &[OperationSpec] = &[file_op(
        "recipe_version_fermentation_profile_set",
        Some(super::WRITE_PERMISSION),
        Some(Concurrency::Optimistic),
        &[
            MalformedRequest,
            Unauthenticated,
            Forbidden,
            NotFound,
            Conflict,
            VersionMismatch,
            PayloadTooLarge,
            UnsupportedMediaType,
            ValidationFailed,
            PreconditionRequired,
            RateLimited,
            UpgradeRequired,
            Internal,
            Unavailable,
        ],
    )];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(recipe_version_fermentation_profile_set),
    components(schemas(RecipeFermentationInput))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "recipe_fermentation",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
