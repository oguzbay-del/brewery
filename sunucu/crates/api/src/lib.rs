//! `api` service: HTTP core (ADR-0008). Error envelope, request context, idempotency, `ETag`,
//! pagination, rate limit, request ids and tracing, and the `OpenAPI` document. Resource
//! endpoints come in later jobs and use these building blocks.

pub mod account_deletion;
pub mod accounting_export;
pub mod api_gaps;
pub mod app_version;
pub mod approvals;
pub mod auth;
pub mod authz;
pub mod batch_cost_report;
pub mod batch_steps;
pub mod batches;
pub mod billing_api;
pub mod brew_day;
pub mod calibration;
pub mod checklists;
pub mod complaints;
pub mod concurrency;
pub mod config;
pub mod containers;
pub mod context;
pub mod customers;
pub mod dashboard_views;
pub mod deviations;
pub mod devices;
pub mod engine;
pub mod equipment_service;
pub mod error;
pub mod events;
pub mod files;
pub mod finished_stock;
mod home_share;
pub mod idempotency;
pub mod import_export;
pub mod internal;
pub mod keg_statement;
pub mod keg_tracking;
pub mod library;
pub mod mcp;
pub mod modules;
pub mod notifications;
pub mod oauth;
pub mod openapi;
pub mod package_types;
pub mod packaging_orders;
pub mod pagination;
pub mod planning;
mod planning_calc;
pub mod price_lists;
pub mod purchase_order_pdf;
pub mod purchase_orders;
pub mod purchase_requests;
pub mod quality_specs;
pub mod ratelimit;
pub mod receiving;
pub mod recipe_cost;
pub mod recipe_fermentation;
pub mod recipe_org;
pub mod recipe_templates;
pub mod recipes;
pub use common::redis_client;
pub mod request;
pub mod routes;
pub mod sales_order_templates;
pub mod sales_orders;
pub mod search;
pub mod settings;
pub mod shipments;
pub mod stock;
pub mod style_guides;
pub mod subscription;
pub mod suppliers;
pub mod support;
pub mod support_access;
pub mod tank_plan;
pub mod tools;
pub mod tools_blend;
pub mod tools_cost;
pub mod tools_ferm;
pub mod tools_mash;
pub mod tools_sensor;
pub mod tools_water;
pub mod tools_yeast;
pub mod trade_master;
pub mod trade_reports;
pub mod trash;

use std::sync::Arc;

use axum::{
    Router,
    extract::DefaultBodyLimit,
    middleware::{from_fn, from_fn_with_state},
};
use sqlx::PgPool;

pub use config::ApiConfig;
pub use context::{Authenticator, RequestContext};
pub use error::{ApiError, ApiResult, ErrorCode};
pub use openapi::openapi_json;

use error::FieldIssue;
use ratelimit::RateLimiter;
use redis_client::Redis;

/// Service name reported in logs and the health response.
pub const SERVICE_NAME: &str = "api";
/// Default listen port (override with `PORT`).
pub const DEFAULT_PORT: u16 = 8080;

/// Shared application state.
#[derive(Clone)]
pub struct AppState {
    /// PostgreSQL pool (`app_api` role, RLS applies).
    pub db: PgPool,
    /// Redis; may be unavailable at any time.
    pub redis: Redis,
    /// Resolves callers and memberships (T2.11).
    pub auth: Arc<dyn Authenticator>,
    /// Configuration.
    pub config: Arc<ApiConfig>,
    /// Rate limiter (over `redis`).
    pub rate: RateLimiter,
    /// NATS `JetStream` for SSE (T2.15); `None` answers the events endpoint with `503`.
    pub events: Option<events::JetStream>,
    /// Object store for files (T2.18); `None` when `S3_ENDPOINT` is not set.
    pub store: Option<Arc<dyn storage::ObjectStore>>,
    /// Sign-in services for the auth modules; `None` switches their routes off.
    pub auth_services: Option<Arc<auth::AuthServices>>,
    /// Client of `engine-service` (T2.16). Disabled by default: calls answer `503`.
    pub engine: engine::EngineClient,
    /// Settings of the support panel routes (`/internal`, T2.30); `None` answers them with `503`.
    pub internal: Option<Arc<internal::InternalConfig>>,
    /// Paddle API client for checkout and portal (B3); `None` answers them with
    /// `503 billing_unavailable`.
    pub paddle: Option<Arc<billing_api::PaddleApi>>,
    /// Public Paddle.js token for the web checkout overlay; `None` when the token is unset.
    pub paddle_js: Option<Arc<billing_api::PaddleJs>>,
    /// Settings of the `StoreKit` transaction sync (B3); `None` answers it with
    /// `503 billing_unavailable`.
    pub apple_sync: Option<Arc<billing::apple_sync::AppleSyncSettings>>,
}

impl std::fmt::Debug for AppState {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("AppState").finish_non_exhaustive()
    }
}

impl AppState {
    /// Assembles the state; the rate limiter is built from `config` and `redis`.
    #[must_use]
    pub fn new(db: PgPool, redis: Redis, auth: Arc<dyn Authenticator>, config: ApiConfig) -> Self {
        let rate = RateLimiter::new(redis.clone(), config.rate.clone());
        Self {
            db,
            redis,
            auth,
            config: Arc::new(config),
            rate,
            events: None,
            store: None,
            auth_services: None,
            engine: engine::EngineClient::disabled(),
            internal: None,
            paddle: None,
            paddle_js: None,
            apple_sync: None,
        }
    }

    /// Turns the support panel routes (`/internal`) on.
    #[must_use]
    pub fn with_internal(mut self, internal: internal::InternalConfig) -> Self {
        self.internal = Some(Arc::new(internal));
        self
    }

    /// Turns web checkout and the customer portal on (B3).
    #[must_use]
    pub fn with_paddle(mut self, paddle: billing_api::PaddleApi) -> Self {
        self.paddle = Some(Arc::new(paddle));
        self
    }

    /// Turns the Paddle.js checkout overlay on.
    #[must_use]
    pub fn with_paddle_js(mut self, paddle_js: billing_api::PaddleJs) -> Self {
        self.paddle_js = Some(Arc::new(paddle_js));
        self
    }

    /// Turns the `StoreKit` transaction sync on (B3).
    #[must_use]
    pub fn with_apple_sync(mut self, settings: billing::apple_sync::AppleSyncSettings) -> Self {
        self.apple_sync = Some(Arc::new(settings));
        self
    }

    /// Connects the state to NATS `JetStream` (SSE).
    #[must_use]
    pub fn with_events(mut self, js: events::JetStream) -> Self {
        self.events = Some(js);
        self
    }

    /// Adds the sign-in services; the auth modules of [`modules::MODULES`] serve routes only then.
    #[must_use]
    pub fn with_auth_services(mut self, auth: Arc<auth::AuthServices>) -> Self {
        self.auth_services = Some(auth);
        self
    }

    /// Connects the state to the calculation engine; endpoints that calculate use `state.engine`.
    #[must_use]
    pub fn with_engine(mut self, engine: engine::EngineClient) -> Self {
        self.engine = engine;
        self
    }

    /// Adds the object store.
    #[must_use]
    pub fn with_store(mut self, store: Arc<dyn storage::ObjectStore>) -> Self {
        self.store = Some(store);
        self
    }
}

/// Wraps routes that need a signed-in caller: resolves the identity and workspace
/// membership and stores the [`RequestContext`]. Apply [`idempotent`] first (inner) to
/// record-creating `POST` routes.
pub fn authenticated(state: &AppState, routes: Router<AppState>) -> Router<AppState> {
    routes.route_layer(from_fn_with_state(state.clone(), context::layer))
}

/// Wraps record-creating `POST` routes with the idempotency layer (ADR-0008 rule 6).
pub fn idempotent(state: &AppState, routes: Router<AppState>) -> Router<AppState> {
    routes.route_layer(from_fn_with_state(state.clone(), idempotency::layer))
}

/// [`idempotent`] for `POST` routes that accept a request without `Idempotency-Key`.
pub fn idempotent_if_keyed(state: &AppState, routes: Router<AppState>) -> Router<AppState> {
    routes.route_layer(from_fn_with_state(
        state.clone(),
        idempotency::optional_layer,
    ))
}

/// Builds the service router: the routes of every module in [`modules::MODULES`] plus `extra`
/// (more routes already wrapped with [`authenticated`] / [`idempotent`]), under the shared layers:
/// request id and trace, rate limit, minimum app version and the 1 MiB body limit.
pub fn build(state: AppState, extra: Router<AppState>) -> Router {
    modules::routes(&state)
        .merge(extra)
        .fallback(error::not_found)
        .method_not_allowed_fallback(error::not_found)
        .layer(DefaultBodyLimit::max(config::BODY_LIMIT_BYTES))
        .layer(from_fn_with_state(state.clone(), app_version::enforce))
        .layer(from_fn_with_state(state.clone(), ratelimit::layer))
        .layer(from_fn(request::layer))
        .with_state(state)
}

/// The router without resource endpoints.
pub fn router(state: AppState) -> Router {
    build(state, Router::new())
}

/// Checks a bulk request against the item limit (500, ADR-0008 rule 11.1).
///
/// # Errors
/// `422 validation_failed` with `too_many_items` (and `min` 1 for an empty list).
pub fn ensure_bulk_len(field: &str, len: usize) -> ApiResult<()> {
    if (1..=config::BULK_MAX_ITEMS).contains(&len) {
        return Ok(());
    }
    let code = if len == 0 {
        "too_few_items"
    } else {
        "too_many_items"
    };
    Err(ApiError::validation(vec![
        FieldIssue::new(field, code)
            .with_params(serde_json::json!({"min": 1, "max": config::BULK_MAX_ITEMS})),
    ]))
}
