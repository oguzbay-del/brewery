//! Endpoints that need no sign-in: health, readiness, version, field definitions, client
//! requirements. Operation ids follow `<resource>_<action>` (ADR-0008 rule 12.2).

use std::{sync::OnceLock, time::Duration};

use axum::{
    Json, Router,
    extract::State,
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState, SERVICE_NAME,
    app_version::ClientRequirements,
    context::{RequestContext, workspace_mode_and_paid},
    error::{ApiError, ApiQuery, ApiResult, ErrorCode, ProblemDetails},
    modules,
};

/// Response of `GET /healthz`.
#[derive(Debug, Serialize, ToSchema)]
pub struct HealthResponse {
    /// Always `"ok"` while the process is serving.
    pub status: String,
    /// Service name.
    pub service: String,
    /// Service version.
    pub version: String,
}

/// Response of `GET /readyz`.
#[derive(Debug, Serialize, ToSchema)]
pub struct ReadyResponse {
    /// `"ok"` when the database answers.
    pub status: String,
    /// Database state: `"ok"`.
    pub database: String,
    /// Redis state: `"ok"`, `"unavailable"` or `"disabled"`. Redis loss never fails readiness.
    pub redis: String,
}

/// Response of `GET /v1/version`.
#[derive(Debug, Serialize, ToSchema)]
pub struct VersionResponse {
    /// API version (the `api` crate version).
    pub api: String,
    /// Calculation engine version; `null` until the engine is wired in.
    pub engine: Option<String>,
}

/// Liveness probe (unversioned).
#[utoipa::path(
    get,
    path = "/healthz",
    tag = "system",
    operation_id = "health_check",
    responses((
        status = 200,
        description = "Service is alive",
        body = HealthResponse,
        example = json!({"status": "ok", "service": "api", "version": "0.1.0"})
    ))
)]
pub async fn healthz() -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok".to_owned(),
        service: SERVICE_NAME.to_owned(),
        version: env!("CARGO_PKG_VERSION").to_owned(),
    })
}

/// Readiness probe (unversioned): the database must answer.
#[utoipa::path(
    get,
    path = "/readyz",
    tag = "system",
    operation_id = "health_ready",
    responses((
        status = 200,
        description = "Ready to serve",
        body = ReadyResponse,
        example = json!({"status": "ok", "database": "ok", "redis": "ok"})
    ))
)]
pub async fn readyz(State(state): State<AppState>) -> ApiResult<Json<ReadyResponse>> {
    let probe = tokio::time::timeout(
        Duration::from_secs(2),
        sqlx::query_scalar::<_, i32>("SELECT 1").fetch_one(&state.db),
    )
    .await;
    match probe {
        Ok(Ok(_)) => {}
        Ok(Err(e)) => return Err(e.into()),
        Err(_) => return Err(ApiError::unavailable(5)),
    }
    let redis = if !state.redis.is_configured() {
        "disabled"
    } else if state.redis.ping().await {
        "ok"
    } else {
        "unavailable"
    };
    Ok(Json(ReadyResponse {
        status: "ok".to_owned(),
        database: "ok".to_owned(),
        redis: redis.to_owned(),
    }))
}

/// Reports the API and engine versions.
#[utoipa::path(
    get,
    path = "/v1/version",
    tag = "system",
    operation_id = "version_get",
    responses((
        status = 200,
        description = "Version information",
        body = VersionResponse,
        example = json!({"api": "0.1.0", "engine": null})
    ))
)]
pub async fn version() -> Json<VersionResponse> {
    Json(VersionResponse {
        api: env!("CARGO_PKG_VERSION").to_owned(),
        engine: None,
    })
}

/// Lowest supported client versions; readable before sign-in (ADR-0008 rule 8.3).
#[utoipa::path(
    get,
    path = "/v1/meta/client-requirements",
    tag = "meta",
    operation_id = "meta_client_requirements_get",
    responses((
        status = 200,
        description = "Minimum supported client versions",
        body = ClientRequirements,
        example = json!({"min_ios_version": "1.4.0", "min_web_version": null})
    ))
)]
pub async fn client_requirements(State(state): State<AppState>) -> Json<ClientRequirements> {
    Json(ClientRequirements::from(&state.config.min_versions))
}

/// Query for the workspace-specific module state.
#[derive(Debug, Deserialize, ToSchema)]
pub struct MetaModulesQuery {
    /// Workspace whose modules the signed-in caller wants to inspect.
    pub workspace_id: Uuid,
}

/// One product module and whether it is enabled for this workspace.
#[derive(Debug, Serialize, ToSchema)]
pub struct ModuleState {
    /// Stable product module id.
    pub id: String,
    /// Whether the mode and active `PAID_FEATURE` entitlement enable this module.
    pub enabled: bool,
    /// Whether the workspace can only read this module.
    pub read_only: bool,
}

/// Response of GET /v1/meta.
#[derive(Debug, Serialize, ToSchema)]
pub struct MetaModulesResponse {
    /// All product modules and their current state.
    pub modules: Vec<ModuleState>,
}

/// Product modules for one workspace. The caller must be an active workspace member.
#[utoipa::path(
    get,
    path = "/v1/meta",
    tag = "meta",
    operation_id = "meta_modules_get",
    params((
        "workspace_id" = Uuid,
        Query,
        description = "Workspace to inspect; the caller must be an active member"
    )),
    responses(
        (
            status = 200,
            description = "Product module state",
            body = MetaModulesResponse,
            example = json!({
                "modules": [
                    {"id": "core", "enabled": true, "read_only": false},
                    {"id": "devices", "enabled": true, "read_only": false},
                    {"id": "stock", "enabled": true, "read_only": false},
                    {"id": "production", "enabled": false, "read_only": false},
                    {"id": "quality", "enabled": false, "read_only": false},
                    {"id": "cost_reports", "enabled": false, "read_only": false},
                    {"id": "tax_compliance", "enabled": false, "read_only": false},
                    {"id": "team", "enabled": false, "read_only": false}
                ]
            })
        ),
        (status = 400, description = "Malformed query", body = ProblemDetails, example = json!({"type": "/errors/malformed_request", "title": "Malformed request", "status": 400, "code": "malformed_request", "request_id": "0192f1c07a3b7000800000000000000a"})),
        (status = 401, description = "Unauthenticated", body = ProblemDetails, example = json!({"type": "/errors/unauthenticated", "title": "Unauthenticated", "status": 401, "code": "unauthenticated", "request_id": "0192f1c07a3b7000800000000000000a"})),
        (status = 404, description = "Workspace not found", body = ProblemDetails, example = json!({"type": "/errors/not_found", "title": "Not found", "status": 404, "code": "not_found", "request_id": "0192f1c07a3b7000800000000000000a"})),
        (status = 429, description = "Rate limited", body = ProblemDetails, example = json!({"type": "/errors/rate_limited", "title": "Rate limited", "status": 429, "code": "rate_limited", "request_id": "0192f1c07a3b7000800000000000000a"})),
        (status = 500, description = "Internal error", body = ProblemDetails, example = json!({"type": "/errors/internal", "title": "Internal error", "status": 500, "code": "internal", "request_id": "0192f1c07a3b7000800000000000000a"}))
    )
)]
pub async fn meta_modules(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(query): ApiQuery<MetaModulesQuery>,
) -> ApiResult<Json<MetaModulesResponse>> {
    let membership = state
        .auth
        .membership(&ctx.identity, query.workspace_id)
        .await?
        .ok_or_else(|| ApiError::new(ErrorCode::NotFound))?;
    let workspace_context = RequestContext {
        identity: ctx.identity,
        workspace_id: Some(query.workspace_id),
        permissions: membership.permissions,
        scoped: membership.scoped,
        via_share: false,
    };
    let (mode, has_paid_feature, plan_key) = workspace_mode_and_paid(
        &state.db,
        &workspace_context.db_context(),
        query.workspace_id,
    )
    .await?;
    let modules = modules::PRODUCT_MODULES
        .iter()
        .map(|module| {
            let access = modules::module_access_for_plan(
                module.id,
                &mode,
                has_paid_feature,
                plan_key.as_deref(),
            );
            ModuleState {
                id: module.id.to_owned(),
                enabled: access == modules::ModuleAccess::Full,
                read_only: access == modules::ModuleAccess::ReadOnly,
            }
        })
        .collect();
    Ok(Json(MetaModulesResponse { modules }))
}

/// Seconds clients may reuse the field definitions without asking again.
const FIELDS_MAX_AGE_SECS: u32 = 3600;

fn fields_etag() -> &'static str {
    static ETAG: OnceLock<String> = OnceLock::new();
    ETAG.get_or_init(|| {
        let digest = Sha256::digest(common::catalog::RAW.as_bytes());
        let hex = digest.iter().take(8).fold(String::new(), |mut acc, b| {
            use std::fmt::Write as _;
            let _ = write!(acc, "{b:02x}");
            acc
        });
        format!("\"{hex}\"")
    })
}

/// Field definitions: limits, units, steps, modes and texts, from `common::catalog` (the one
/// source the server validation also reads; ADR-0008 rule 7).
#[utoipa::path(
    get,
    path = "/v1/meta/fields",
    tag = "meta",
    operation_id = "meta_fields_get",
    responses(
        (
            status = 200,
            description = "The field catalog (see sozlesme/katalog/katalog.schema.json)",
            body = serde_json::Value,
            example = json!({"version": 1, "fields": {}, "units": {}, "quantities": {}, "texts": {}})
        ),
        (status = 304, description = "Not modified (`If-None-Match` matched the `ETag`)")
    )
)]
pub async fn meta_fields(headers: HeaderMap) -> Response {
    let etag = fields_etag();
    let cache = HeaderValue::from_str(&format!("private, max-age={FIELDS_MAX_AGE_SECS}"))
        .unwrap_or_else(|_| HeaderValue::from_static("private, no-cache"));
    let matches = headers
        .get(header::IF_NONE_MATCH)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|raw| raw.split(',').map(str::trim).any(|t| t == "*" || t == etag));
    let mut response = if matches {
        StatusCode::NOT_MODIFIED.into_response()
    } else {
        (
            [(
                header::CONTENT_TYPE,
                HeaderValue::from_static("application/json"),
            )],
            common::catalog::RAW,
        )
            .into_response()
    };
    let h = response.headers_mut();
    if let Ok(v) = HeaderValue::from_str(etag) {
        h.insert(header::ETAG, v);
    }
    h.insert(header::CACHE_CONTROL, cache);
    response
}

/// The core routes: public health/version/catalog plus authenticated workspace metadata.
pub fn routes(state: &AppState) -> Router<AppState> {
    let public = Router::new()
        .route("/healthz", get(healthz))
        .route("/readyz", get(readyz))
        .route("/v1/version", get(version))
        .route("/v1/meta/fields", get(meta_fields))
        .route("/v1/meta/client-requirements", get(client_requirements));
    let protected = crate::authenticated(state, Router::new().route("/v1/meta", get(meta_modules)));
    public.merge(protected)
}

// --- registry entry ----------------------------------------------------------------------

/// Operation specs of this module (rows for `crate::openapi`).
mod spec {
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        Internal, MalformedRequest, NotFound, RateLimited, Unauthenticated, UpgradeRequired,
    };
    use crate::openapi::OperationSpec;

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        OperationSpec {
            operation_id: "health_check",
            public: true,
            permission: None,
            concurrency: None,
            errors: &[Internal],
        },
        OperationSpec {
            operation_id: "health_ready",
            public: true,
            permission: None,
            concurrency: None,
            errors: &[Internal, ErrorCode::Unavailable],
        },
        OperationSpec {
            operation_id: "version_get",
            public: true,
            permission: None,
            concurrency: None,
            errors: &[MalformedRequest, UpgradeRequired, RateLimited, Internal],
        },
        OperationSpec {
            operation_id: "meta_modules_get",
            public: false,
            permission: None,
            concurrency: None,
            errors: &[
                MalformedRequest,
                Unauthenticated,
                NotFound,
                RateLimited,
                Internal,
            ],
        },
        OperationSpec {
            operation_id: "meta_client_requirements_get",
            public: true,
            permission: None,
            concurrency: None,
            errors: &[RateLimited, Internal],
        },
        OperationSpec {
            operation_id: "meta_fields_get",
            public: true,
            permission: None,
            concurrency: None,
            errors: &[MalformedRequest, UpgradeRequired, RateLimited, Internal],
        },
    ];
}

/// `OpenAPI` fragment of this module; `crate::openapi` merges it.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        healthz,
        readyz,
        version,
        client_requirements,
        meta_modules,
        meta_fields
    ),
    components(schemas(
        HealthResponse,
        ReadyResponse,
        VersionResponse,
        crate::app_version::ClientRequirements,
        MetaModulesQuery,
        ModuleState,
        MetaModulesResponse
    )),
    tags(
        (name = "system", description = "Service status and version"),
        (name = "meta", description = "Definitions and client requirements")
    )
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "system",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
