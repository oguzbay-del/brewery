//! Helpers of the purchasing endpoint tests: a Business workspace in its trial, users with
//! different permissions, purchase items by SQL and request shortcuts.

#![allow(clippy::unwrap_used, clippy::expect_used)]
#![allow(dead_code)] // each test binary uses a subset

use std::sync::Arc;

use api::redis_client::Redis;
use axum::{Router, body::Body, http::header};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

use crate::support::{
    FakeAuth, Reply, config, insert_user, insert_workspace, req, send, state_with,
};

pub const BUYER: &[&str] = &[
    "purchasing.view",
    "purchasing.manage",
    "purchasing.approve",
    "purchasing.request",
    "warehouse.manage",
    "stock.move",
    "cost.view",
    "reports.export",
    "sales.view",
    "sales.manage",
    "sales.approve",
];
pub const NO_COST: &[&str] = &["purchasing.view", "stock.move"];

pub struct World {
    pub app: Router,
    pub ws: Uuid,
    /// All purchasing permissions.
    pub buyer: Uuid,
    /// A second person with the same permissions.
    pub boss: Uuid,
    /// Views purchasing and receives goods, without `cost.view`.
    pub clerk: Uuid,
    pub pool: PgPool,
}

pub async fn world(pool: &PgPool) -> World {
    let (ws, buyer, boss, clerk) = (
        Uuid::now_v7(),
        Uuid::now_v7(),
        Uuid::now_v7(),
        Uuid::now_v7(),
    );
    insert_workspace(pool, ws).await;
    for user in [buyer, boss, clerk] {
        insert_user(pool, user).await;
    }
    let auth = Arc::new(FakeAuth::default());
    auth.add(buyer, ws, BUYER);
    auth.add(boss, ws, BUYER);
    auth.add(clerk, ws, NO_COST);
    let state = state_with(pool, Redis::disabled(), auth, config("postgres://unused")).await;
    World {
        app: api::router(state),
        ws,
        buyer,
        boss,
        clerk,
        pool: pool.clone(),
    }
}

pub async fn call(
    w: &World,
    user: Uuid,
    method: &str,
    path: &str,
    body: Option<Value>,
    extra: &[(&str, &str)],
) -> Reply {
    let mut b = req(
        method,
        &format!("/v1/workspaces/{}{path}", w.ws),
        Some(user),
    );
    for (k, v) in extra {
        b = b.header(*k, *v);
    }
    let request = match body {
        Some(v) => {
            let kind = if method == "PATCH" {
                "application/merge-patch+json"
            } else {
                "application/json"
            };
            b.header(header::CONTENT_TYPE, kind)
                .body(Body::from(v.to_string()))
                .unwrap()
        }
        None => b.body(Body::empty()).unwrap(),
    };
    send(&w.app, request).await
}

pub async fn get(w: &World, user: Uuid, path: &str) -> Reply {
    call(w, user, "GET", path, None, &[]).await
}

pub async fn post(w: &World, user: Uuid, path: &str, body: Value) -> Reply {
    let key = Uuid::now_v7().to_string();
    call(
        w,
        user,
        "POST",
        path,
        Some(body),
        &[("idempotency-key", &key)],
    )
    .await
}

/// A state change with `If-Match`.
pub async fn act(w: &World, user: Uuid, path: &str, version: i64, body: Value) -> Reply {
    let etag = format!("\"{version}\"");
    call(w, user, "POST", path, Some(body), &[("if-match", &etag)]).await
}

pub async fn patch(w: &World, user: Uuid, path: &str, version: i64, body: Value) -> Reply {
    let etag = format!("\"{version}\"");
    call(w, user, "PATCH", path, Some(body), &[("if-match", &etag)]).await
}

pub fn id(reply: &Reply) -> String {
    reply.body["id"].as_str().unwrap().to_owned()
}

pub fn version(reply: &Reply) -> i64 {
    reply.body["version"].as_i64().unwrap()
}

/// A purchase item with base unit kg and a `sack` of 25 kg.
pub async fn item(w: &World, code: &str, name: &str, min_stock: f64) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO purchase_items (id, workspace_id, code, name, base_unit, min_stock)
         VALUES ($1, $2, $3, $4, 'kg', $5::float8::numeric)",
    )
    .bind(id)
    .bind(w.ws)
    .bind(code)
    .bind(name)
    .bind(min_stock)
    .execute(&w.pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO purchase_item_units (id, workspace_id, item_id, unit, factor)
         VALUES ($1, $2, $3, 'sack', 25)",
    )
    .bind(Uuid::now_v7())
    .bind(w.ws)
    .bind(id)
    .execute(&w.pool)
    .await
    .unwrap();
    id
}

pub async fn supplier(w: &World, code: &str) -> String {
    let r = post(
        w,
        w.buyer,
        "/suppliers",
        json!({"code": code, "legal_name": format!("Supplier {code}"), "status": "approved"}),
    )
    .await;
    assert_eq!(r.status, 201, "{}", r.body);
    id(&r)
}
