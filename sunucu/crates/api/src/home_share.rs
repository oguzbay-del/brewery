//! Home sharing at the request layer (ADR-0009 rules 6.4 and 8.3; plan > Ev'de paylaşım).
//!
//! A friend who accepted a share holds only scoped grants (one recipe or one batch). The
//! resource handlers check permissions of the whole workspace, so [`apply`] decides here, in one
//! place, before the handler runs:
//!
//! - A request to a route of [`shared_access`] that names a record inside a grant gets the one
//!   permission of that route, for that request only.
//! - Every other request of a member without a workspace-wide permission is refused. A new route
//!   is thus closed for a friend until it is added to the list. This also holds for a member
//!   whose last share was removed: many routes check no permission at all.
//! - A write to a shared record cannot name another private record ([`check_references`]).
//!
//! Business workspaces do not use this: their scoped assignments behave as before.

use axum::http::Method;
use serde_json::Value;
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{
    authz::{Permission, Target},
    context::RequestContext,
    error::{ApiError, ApiResult, ErrorCode, FieldIssue},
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

/// Applies the share rules to a request in a workspace. Does nothing for a member with only
/// workspace-wide permissions and in a Business workspace.
///
/// # Errors
/// `404` for a record outside the grants or a deleted record, `403` for a permission the grant lacks and for every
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
    // No permission and no grant: the last share was removed. Such a member goes on, to the
    // refusal below.
    if ctx.scoped.is_empty() && !ctx.permissions.is_empty() {
        return Ok(());
    }
    let mut tx = db::begin(pool, &ctx.db_context()).await?;
    let mode: Option<String> = sqlx::query_scalar("SELECT mode FROM workspaces WHERE id = $1")
        .bind(workspace_id)
        .fetch_optional(&mut *tx)
        .await?;
    if mode.as_deref() != Some("home") {
        return Ok(());
    }
    // Axum answers HEAD with the GET handler.
    let method = if method == Method::HEAD {
        &Method::GET
    } else {
        method
    };
    let Some((record, permission)) = shared_access(method, path).filter(|_| !ctx.scoped.is_empty())
    else {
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
                "SELECT v.recipe_id FROM recipe_versions v \
                 JOIN recipes r ON r.workspace_id = v.workspace_id AND r.id = v.recipe_id \
                 WHERE v.workspace_id = $1 AND v.id = $2 \
                   AND v.deleted_at IS NULL AND r.deleted_at IS NULL",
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
    ctx.via_share = true;
    Ok(())
}

fn uuid_at(value: &Value, key: &str) -> Option<Uuid> {
    value
        .get(key)
        .and_then(Value::as_str)
        .and_then(|raw| Uuid::parse_str(raw).ok())
}

/// The `ingredient_id` of each line of a version, with its JSON pointer.
fn ingredient_refs(version: &Value) -> Vec<(String, Uuid)> {
    let mut out = Vec::new();
    for (section, lines) in version.as_object().into_iter().flatten() {
        for (index, line) in lines.as_array().into_iter().flatten().enumerate() {
            if let Some(id) = uuid_at(line, "ingredient_id") {
                out.push((format!("/{section}/{index}/ingredient_id"), id));
            }
        }
    }
    out
}

/// Refuses a change of a shared version that names equipment or a private ingredient that the
/// version does not hold yet: the handler copies the values of such a record into the version,
/// and the friend could read them there. Library ingredients are open to everyone. Does nothing
/// for a caller with a workspace-wide permission.
///
/// # Errors
/// `422` with `not_found`, the answer for a record that does not exist.
pub(crate) async fn check_references(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    current: &Value,
    next: &Value,
) -> ApiResult<()> {
    if !ctx.via_share {
        return Ok(());
    }
    let refuse = |field: &str| {
        Err(ApiError::validation(vec![FieldIssue::new(
            field,
            "not_found",
        )]))
    };
    let equipment = uuid_at(next, "equipment_id");
    if equipment.is_some() && equipment != uuid_at(current, "equipment_id") {
        return refuse("/equipment_id");
    }
    let known: Vec<Uuid> = ingredient_refs(current)
        .into_iter()
        .map(|(_, id)| id)
        .collect();
    let added: Vec<(String, Uuid)> = ingredient_refs(next)
        .into_iter()
        .filter(|(_, id)| !known.contains(id))
        .collect();
    if added.is_empty() {
        return Ok(());
    }
    let ids: Vec<Uuid> = added.iter().map(|(_, id)| *id).collect();
    let private: Vec<Uuid> = sqlx::query_scalar(
        "SELECT id FROM ingredients WHERE id = ANY($1) AND workspace_id IS NOT NULL",
    )
    .bind(&ids)
    .fetch_all(tx)
    .await?;
    match added.iter().find(|(_, id)| private.contains(id)) {
        Some((field, _)) => refuse(field),
        None => Ok(()),
    }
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
