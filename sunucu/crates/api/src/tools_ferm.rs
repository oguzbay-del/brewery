//! Fermentation tools: tracking, schedule, spunding, cask conditioning, no-chill IBU (#2286).

use axum::Router;

use crate::AppState;

/// Routes of this module.
pub fn routes(_state: &AppState) -> Router<AppState> {
    Router::new()
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi()]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "tools_ferm",
    routes,
    operations: &[],
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
