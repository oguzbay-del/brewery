//! Helpers of the trade endpoint tests (packaging, complaints, planning): a Business workspace
//! with the paid feature, and records made through the HTTP routes.

#![allow(dead_code)] // each test binary uses a subset

use axum::http::StatusCode;
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

use crate::domain::{self, World, ipa, post, published_recipe, world};

pub const PERMISSIONS: &[&str] = &[
    "stock.move",
    "field.view",
    "container.status",
    "container.manage",
    "quality.record",
    "packaging.view",
    "packaging.manage",
    "planning.view",
    "planning.manage",
    "complaints.view",
    "complaints.create",
    "complaints.manage",
    "complaints.return",
];

/// A Business workspace. `other` can only read recipes.
pub async fn trade_world(pool: &PgPool) -> World {
    let w = world(pool).await;
    sqlx::query("UPDATE workspaces SET mode = 'business' WHERE id = $1")
        .bind(w.ws)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO entitlements (id, workspace_id, feature, source, valid_from, valid_until)
         VALUES ($1, $2, $3, 'promo', now() - interval '1 day', now() + interval '1 day')",
    )
    .bind(Uuid::now_v7())
    .bind(w.ws)
    .bind(billing::PAID_FEATURE)
    .execute(pool)
    .await
    .unwrap();
    let mut permissions = domain::ALL.to_vec();
    permissions.extend_from_slice(PERMISSIONS);
    w.auth.add(w.admin, w.ws, &permissions);
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    w
}

#[track_caller]
pub fn created(reply: &crate::support::Reply) -> Value {
    assert_eq!(reply.status, StatusCode::CREATED, "{}", reply.body);
    reply.body.clone()
}

#[track_caller]
pub fn ok(reply: &crate::support::Reply) -> Value {
    assert_eq!(reply.status, StatusCode::OK, "{}", reply.body);
    reply.body.clone()
}

pub fn id(value: &Value) -> String {
    value["id"].as_str().unwrap().to_owned()
}

/// A 30 l keg product with its package type, made through the routes.
pub struct Product {
    pub id: String,
    pub package_type_id: String,
    pub recipe_id: String,
    pub recipe_version_id: String,
}

pub async fn product(w: &World, code: &str) -> Product {
    let (recipe_id, recipe_version_id) = published_recipe(w, ipa()).await;
    let package = created(
        &post(
            w,
            "/package-types",
            json!({"kind": "keg", "name": format!("Keg {code}"), "volume_l": 30.0}),
        )
        .await,
    );
    let product = created(
        &post(
            w,
            "/packaging/products",
            json!({"code": code, "name": format!("IPA {code}"), "recipe_id": recipe_id,
                "package_type_id": package["id"], "shelf_life_days": 90}),
        )
        .await,
    );
    Product {
        id: id(&product),
        package_type_id: id(&package),
        recipe_id,
        recipe_version_id,
    }
}

pub async fn batch(w: &World, product: &Product) -> String {
    id(&created(
        &post(
            w,
            "/batches",
            json!({"recipe_version_id": product.recipe_version_id}),
        )
        .await,
    ))
}

/// The existing packaging record: a run with one line.
pub async fn run_line(w: &World, product: &Product, batch: &str, quantity: u32) -> String {
    let run = created(
        &post(
            w,
            "/packaging-runs",
            json!({"batch_id": batch, "package_type_id": product.package_type_id,
                "planned_volume": 30 * quantity}),
        )
        .await,
    );
    id(&created(
        &post(
            w,
            &format!("/packaging-runs/{}/lines", id(&run)),
            json!({"quantity": quantity}),
        )
        .await,
    ))
}

pub async fn work_order(w: &World, product: &Product, extra: Value) -> String {
    let mut body = json!({"code": format!("PW-{}", Uuid::now_v7()),
        "finished_product_id": product.id, "planned_quantity": 4});
    for (key, value) in extra.as_object().unwrap() {
        body[key] = value.clone();
    }
    id(&created(&post(w, "/packaging/work-orders", body).await))
}

/// A finished lot of `quantity` packs: batch, run line, work order and fill.
pub async fn lot(w: &World, product: &Product, quantity: u32) -> Value {
    let batch = batch(w, product).await;
    let line = run_line(w, product, &batch, quantity).await;
    let order = work_order(w, product, json!({"batch_id": batch})).await;
    created(
        &post(
            w,
            &format!("/packaging/work-orders/{order}/fills"),
            json!({"packaging_run_line_id": line}),
        )
        .await,
    )
}
