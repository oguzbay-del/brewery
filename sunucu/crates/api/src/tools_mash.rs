//! Mash tools: sparge plan, mash schedule, decoction volume, total water (#2286).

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
    name: "tools_mash",
    routes,
    operations: &[],
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
