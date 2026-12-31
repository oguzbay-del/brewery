//! Home sharing at the request layer (ADR-0009 rules 6.4 and 8.3; plan > Ev'de paylaşım).
//!
//! A friend who accepted a share holds only scoped grants (one recipe or one batch). The
//! resource handlers check permissions of the whole workspace, so [`apply`] decides here, in one
//! place, before the handler runs:
//!
//! - A request to a route of [`shared_access`] that names a record inside a grant gets the one
//!   permission of that route, for that request only.
//! - Every other request of a member without a workspace-wide permission is refused. A new route
//!   is thus closed for a friend until it is added to the list.
//!
//! Business workspaces do not use this: their scoped assignments behave as before.

use axum::http::Method;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    authz::{Permission, Target},
    context::RequestContext,
    error::{ApiError, ApiResult, ErrorCode},
};

/// The record that a shared route names in its path.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Record {
    Recipe(Uuid),
    Version(Uuid),
    Batch(Uuid),
}

/// Splits `/v1/workspaces/{ws}/...` into the segments after the workspace.
fn segments(path: &str) -> Vec<&str> {
    path.trim_start_matches('/').split('/').skip(3).collect()
}

/// The routes that work on one shared record, with the permission each one needs. Delete,
/// publish, stage changes and routes that read a second record are not here: they stay with the
/// owner.
fn shared_access(method: &Method, path: &str) -> Option<(Record, Permission)> {
    use Permission::{BatchRecord, RecipeEdit, RecipeView};
    let segments = segments(path);
    let (collection, id, rest) = match segments.as_slice() {
        [collection, id, rest @ ..] => (*collection, Uuid::parse_str(id).ok()?, rest),
        _ => return None,
    };
    let (record, permission) = match (collection, method.as_str(), rest) {
        ("recipes", "GET", [] | ["versions" | "edit-session"]) => (Record::Recipe(id), RecipeView),
        ("recipes", "PATCH", []) | ("recipes", "POST", ["versions" | "edit-session"]) => {
            (Record::Recipe(id), RecipeEdit)
        }
        ("recipes", "PUT" | "DELETE", ["edit-session"]) => (Record::Recipe(id), RecipeEdit),
        ("recipe-versions", "GET", [] | ["calculation-explanation"])
        | ("recipe-versions", "POST", ["calculate"]) => (Record::Version(id), RecipeView),
        ("recipe-versions", "PATCH", []) => (Record::Version(id), RecipeEdit),
        ("batches", "GET", [] | ["steps" | "actuals" | "measurements" | "summary"]) => {
            (Record::Batch(id), RecipeView)
        }
        // The handler accepts only `tasting_note` from a caller without `batch.plan`.
        ("batches", "PATCH", [] | ["steps", _])
        | ("batches", "PUT", ["actuals", _, _])
        | ("batches", "POST", ["actuals" | "measurements"]) => (Record::Batch(id), BatchRecord),
        _ => return None,
    };
    Some((record, permission))
}

/// Routes with only the caller's own data or the state of the subscription.
fn own_data(method: &Method, path: &str) -> bool {
    match segments(path).as_slice() {
        ["me", ..] | ["notifications", _, "actions"] => true,
        ["notifications" | "subscription"] => method == Method::GET,
        _ => false,
    }
}

/// Applies the share rules to a request in a workspace. Does nothing for a member without
/// scoped grants and in a Business workspace.
///
/// # Errors
/// `404` for a record outside the grants, `403` for a permission the grant lacks and for every
/// other route when the caller holds nothing for the whole workspace.
pub(crate) async fn apply(
    pool: &PgPool,
    ctx: &mut RequestContext,
    method: &Method,
    path: &str,
) -> ApiResult<()> {
    let Some(workspace_id) = ctx.workspace_id else {
        return Ok(());
    };
    if ctx.scoped.is_empty() {
        return Ok(());
    }
    let mut tx = db::begin(pool, &ctx.db_context()).await?;
    let mode: String = sqlx::query_scalar("SELECT mode FROM workspaces WHERE id = $1")
        .bind(workspace_id)
        .fetch_one(&mut *tx)
        .await?;
    if mode != "home" {
        return Ok(());
    }
    // Axum answers HEAD with the GET handler.
    let method = if method == Method::HEAD {
        &Method::GET
    } else {
        method
    };
    let Some((record, permission)) = shared_access(method, path) else {
        return if ctx.permissions.is_empty() && !own_data(method, path) {
            Err(ApiError::new(ErrorCode::Forbidden))
        } else {
            Ok(())
        };
    };
    if ctx.can(permission) {
        return Ok(());
    }
    let target = match record {
        Record::Recipe(id) => Target::recipe(id),
        Record::Batch(id) => Target::batch(id, None, None),
        Record::Version(id) => {
            let recipe: Option<Uuid> = sqlx::query_scalar(
                "SELECT recipe_id FROM recipe_versions \
                 WHERE workspace_id = $1 AND id = $2 AND deleted_at IS NULL",
            )
            .bind(workspace_id)
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?;
            Target::recipe(recipe.ok_or_else(|| ApiError::new(ErrorCode::NotFound))?)
        }
    };
    ctx.require_for(permission, &target)?;
    ctx.permissions.insert(permission.as_str().to_owned());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_listed_routes_are_shared() {
        let id = Uuid::from_u128(7);
        let at = |method: Method, tail: &str| {
            shared_access(&method, &format!("/v1/workspaces/{id}/{tail}"))
        };
        assert_eq!(
            at(Method::GET, &format!("recipes/{id}")),
            Some((Record::Recipe(id), Permission::RecipeView))
        );
        assert_eq!(
            at(Method::PATCH, &format!("recipe-versions/{id}")),
            Some((Record::Version(id), Permission::RecipeEdit))
        );
        assert_eq!(
            at(Method::POST, &format!("batches/{id}/measurements")),
            Some((Record::Batch(id), Permission::BatchRecord))
        );
        for (method, tail) in [
            (Method::GET, "recipes".to_owned()),
            (Method::DELETE, format!("recipes/{id}")),
            (Method::POST, format!("recipe-versions/{id}/publish")),
            (Method::DELETE, format!("batches/{id}")),
            (Method::GET, "attachments".to_owned()),
            (Method::GET, "events".to_owned()),
        ] {
            assert_eq!(at(method, &tail), None, "{tail}");
        }
    }
}
