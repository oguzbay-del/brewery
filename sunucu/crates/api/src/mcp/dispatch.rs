//! In-process calls of `/v1` operations (ADR-0015 rule 1.3).
//!
//! A tool names an `operation_id`, never a free path. The request goes through the routers of
//! the modules of the tools, so membership, scope, `narrow`, the
//! module gate, the rate limit, RLS and the audit channel apply as on `/v1`. The token of the
//! agent is not forwarded.

use axum::{
    Router,
    body::{Body, to_bytes},
    http::{HeaderMap, Method, Request, StatusCode, header},
};
use serde_json::Value;
use tower::ServiceExt;
use uuid::Uuid;

use crate::{
    AppState, batches, complaints, concurrency, context::Identity, customers, finished_stock,
    idempotency::IDEMPOTENCY_KEY, keg_tracking, oauth::scopes, planning, purchase_orders,
    purchase_requests, recipes, sales_orders, search, shipments, stock, suppliers, trade_master,
};

/// Largest `/v1` answer that is read (the tool answer has its own, smaller limit).
const MAX_ANSWER_BYTES: usize = 4 * 1024 * 1024;

/// Marks a request that this module built: the identity is already verified. The field is
/// private, so only this module can make one, and a network request cannot carry it.
#[derive(Debug, Clone)]
pub(crate) struct InProcessCall {
    identity: Identity,
}

impl InProcessCall {
    pub(crate) const fn identity(&self) -> &Identity {
        &self.identity
    }
}

/// One operation with its inputs.
#[derive(Debug, Default)]
pub(crate) struct Operation {
    pub id: &'static str,
    /// Path parameters after the workspace, in path order.
    pub path: Vec<Uuid>,
    pub query: Vec<(&'static str, String)>,
    pub body: Option<Value>,
    pub if_match: Option<i64>,
    pub idempotency_key: Option<String>,
}

/// The `/v1` answer.
#[derive(Debug)]
pub(crate) struct Answer {
    pub status: StatusCode,
    pub body: Value,
    pub etag: Option<i64>,
    pub retry_after: Option<u64>,
}

/// The method and path of an operation that an OAuth token may call; `None` for every other
/// operation, for `DELETE`, and for a wrong number of path parameters.
fn route(operation_id: &str, workspace: Uuid, params: &[Uuid]) -> Option<(Method, String)> {
    scopes::scope_of_operation(operation_id)?;
    let (method, template) = scopes::route_of(operation_id)?;
    if method == Method::DELETE {
        return None;
    }
    let mut values = std::iter::once(&workspace).chain(params);
    let mut path = String::new();
    for segment in template.split('/').filter(|s| !s.is_empty()) {
        path.push('/');
        if segment.starts_with('{') {
            path.push_str(&values.next()?.to_string());
        } else {
            path.push_str(segment);
        }
    }
    values.next().is_none().then_some((method, path))
}

fn header_text<'a>(headers: &'a HeaderMap, name: &header::HeaderName) -> Option<&'a str> {
    headers.get(name).and_then(|v| v.to_str().ok())
}

/// The inner router.
#[derive(Debug)]
pub(crate) struct Dispatcher {
    router: Router,
}

impl Dispatcher {
    /// Only the modules of the tools. `modules::routes` would recurse.
    pub(crate) fn new(state: &AppState) -> Self {
        let router = Router::new()
            .merge(recipes::routes(state))
            .merge(batches::routes(state))
            .merge(stock::routes(state))
            .merge(search::routes(state))
            .merge(trade_master::routes(state))
            .merge(customers::routes(state))
            .merge(sales_orders::routes(state))
            .merge(shipments::routes(state))
            .merge(keg_tracking::routes(state))
            .merge(complaints::routes(state))
            .merge(finished_stock::routes(state))
            .merge(suppliers::routes(state))
            .merge(purchase_requests::routes(state))
            .merge(purchase_orders::routes(state))
            .merge(planning::routes(state))
            .with_state(state.clone());
        Self { router }
    }

    /// Runs one operation as `identity`, in the workspace of its token. `None` when the
    /// operation is not allowed.
    pub(crate) async fn call(&self, identity: &Identity, op: Operation) -> Option<Answer> {
        let workspace = identity.oauth.as_ref()?.workspace_id;
        let (method, mut uri) = route(op.id, workspace, &op.path)?;
        if !op.query.is_empty() {
            let query = url::form_urlencoded::Serializer::new(String::new())
                .extend_pairs(&op.query)
                .finish();
            uri.push('?');
            uri.push_str(&query);
        }
        let mut builder = Request::builder().method(method.clone()).uri(uri);
        if let Some(version) = op.if_match {
            builder = builder.header(header::IF_MATCH, concurrency::etag_value(version));
        }
        if let Some(key) = op.idempotency_key {
            builder = builder.header(&IDEMPOTENCY_KEY, key);
        }
        let body = if let Some(value) = op.body {
            let kind = if method == Method::PATCH {
                "application/merge-patch+json"
            } else {
                "application/json"
            };
            builder = builder.header(header::CONTENT_TYPE, kind);
            Body::from(value.to_string())
        } else {
            Body::empty()
        };
        let mut request = builder.body(body).ok()?;
        request.extensions_mut().insert(InProcessCall {
            identity: identity.clone(),
        });
        let response = match self.router.clone().oneshot(request).await {
            Ok(response) => response,
            Err(never) => match never {},
        };
        let status = response.status();
        let etag = header_text(response.headers(), &header::ETAG).and_then(concurrency::parse_etag);
        let retry_after =
            header_text(response.headers(), &header::RETRY_AFTER).and_then(|v| v.parse().ok());
        let Ok(bytes) = to_bytes(response.into_body(), MAX_ANSWER_BYTES).await else {
            return Some(Answer {
                status: StatusCode::INTERNAL_SERVER_ERROR,
                body: Value::Null,
                etag: None,
                retry_after: None,
            });
        };
        Some(Answer {
            status,
            body: serde_json::from_slice(&bytes).unwrap_or(Value::Null),
            etag,
            retry_after,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules;

    #[test]
    fn publish_approve_delete_and_state_changes_are_refused() {
        let ws = Uuid::nil();
        for id in [
            "recipe_delete",
            "recipe_update",
            "recipe_version_publish",
            "recipe_version_approve",
            "recipe_version_release",
            "recipe_version_submit_review",
            "batch_transition",
            "batch_delete",
            "batch_create",
            "stock_move",
            "stock_receive",
            "stock_deduct",
            "shopping_delete",
            "customer_create",
            "customervisit_list",
            "deliverypoint_list",
            "salesorder_update",
            "salesorder_status",
            "salesorder_decide",
            "shipment_create",
            "shipment_status",
            "shipment_load",
            "shipment_deliver",
            "shipment_close",
            "kegreturn_create",
            "kegloss_decide",
            "finishedlot_create",
            "finishedlot_status",
            "finishedlot_adjust",
            "complaint_create",
            "complaint_status",
            "customerreturn_receive",
            "customerreturn_decide",
            "supplier_create",
            "supplier_update",
            "purchaserequest_status",
            "purchaserequest_decide",
            "purchaserequest_convert",
            "purchaseorder_update",
            "purchaseorder_status",
            "purchaseorder_decide",
            "planminimum_put",
            "brewsuggestion_accept",
        ] {
            assert!(scopes::route_of(id).is_some(), "{id} is not an operation");
            assert_eq!(route(id, ws, &[ws]), None, "{id}");
            assert_eq!(route(id, ws, &[]), None, "{id}");
        }
    }

    #[test]
    fn no_listed_operation_is_destructive_or_protected() {
        const FORBIDDEN: &[&str] = &[
            "publish",
            "approve",
            "reject",
            "release",
            "delete",
            "clear",
            "transition",
            "move",
            "deduct",
            "receive",
            "correction",
            "restore",
            "revoke",
            "status",
            "decide",
            "deliver",
            "load",
            "close",
            "adjust",
        ];
        for (id, _) in scopes::OPERATION_SCOPES {
            let (method, _) = scopes::route_of(id).unwrap();
            assert_ne!(method, Method::DELETE, "{id}");
            assert!(!FORBIDDEN.iter().any(|word| id.contains(word)), "{id}");
            let spec = modules::operation(id).unwrap();
            assert!(
                !matches!(
                    spec.permission,
                    Some(
                        "recipe.approve"
                            | "users.manage"
                            | "workspace.manage"
                            | "billing.manage"
                            | "support.grant"
                            | "devices.manage"
                    )
                ),
                "{id}: {:?}",
                spec.permission
            );
        }
    }

    #[test]
    fn a_path_takes_the_workspace_of_the_token_and_its_parameters() {
        let ws = Uuid::now_v7();
        let id = Uuid::now_v7();
        assert_eq!(
            route("recipe_get", ws, &[id]),
            Some((Method::GET, format!("/v1/workspaces/{ws}/recipes/{id}")))
        );
        assert_eq!(route("recipe_get", ws, &[]), None);
        assert_eq!(route("recipe_get", ws, &[id, id]), None);
    }
}
