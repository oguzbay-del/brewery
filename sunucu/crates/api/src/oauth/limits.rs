//! The limits of calls with an OAuth token (ADR-0015 rule 7). MCP tool calls and calls of the
//! open API use the same counters, so a client cannot get twice the limit with two tokens.

use super::{OAuthBinding, scopes};
use crate::{AppState, error::ApiResult, ratelimit::Slot};

/// Per client and workspace, per minute.
const READ_LIMIT: u32 = 60;
const WRITE_LIMIT: u32 = 20;
const CALC_LIMIT: u32 = 30;
/// Per client and workspace, per day.
const WRITE_DAY_LIMIT: u32 = 500;
/// All OAuth clients of a workspace and of a user, per minute.
const WORKSPACE_LIMIT: u32 = 300;
const USER_LIMIT: u32 = 120;

/// The counter and the limit per minute of a call that needs `scope`.
fn class(scope: &str) -> (&'static str, u32) {
    if scopes::info(scope).is_some_and(|s| s.write) {
        ("oauth_write", WRITE_LIMIT)
    } else if scope == "calc" {
        ("oauth_calc", CALC_LIMIT)
    } else {
        ("oauth_read", READ_LIMIT)
    }
}

/// Counts one call that needs `scope`. Without Redis no limit applies (writes are closed by
/// [`super::verify::gate`]).
///
/// # Errors
/// `429 rate_limited`.
pub(crate) async fn check(state: &AppState, binding: &OAuthBinding, scope: &str) -> ApiResult<()> {
    let slot = Slot::default();
    let client = format!("{}:{}", binding.client_pk, binding.workspace_id);
    let (name, per_minute) = class(scope);
    state.rate.check(&slot, name, &client, per_minute).await?;
    if name == "oauth_write" {
        state
            .rate
            .check_window("oauth_write_day", &client, WRITE_DAY_LIMIT, 24 * 3600)
            .await?;
    }
    let workspace = binding.workspace_id.to_string();
    state
        .rate
        .check(&slot, "oauth_workspace", &workspace, WORKSPACE_LIMIT)
        .await?;
    let user = binding.user_id.to_string();
    state
        .rate
        .check(&slot, "oauth_user", &user, USER_LIMIT)
        .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_scope_has_the_limit_of_its_kind() {
        assert_eq!(class("recipes:read"), ("oauth_read", 60));
        assert_eq!(class("calc"), ("oauth_calc", 30));
        for scope in ["recipes:draft", "measurements:write", "shopping:write"] {
            assert_eq!(class(scope), ("oauth_write", 20), "{scope}");
        }
    }
}
