//! Endpoint tests of T2.23 (stock, ledger, deduction, shopping list). Needs
//! PostgreSQL (`#[sqlx::test]`); the engine runs in process.

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::too_many_lines,
    clippy::float_cmp
)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, ipa, post, published_recipe, world};
use serde_json::{Value, json};
use sqlx::PgPool;

async fn stock_world(pool: &PgPool) -> World {
    let w = world(pool).await;
    let mut perms: Vec<&str> = domain::ALL.to_vec();
    perms.extend(["stock.move", "cost.view"]);
    w.auth.add(w.admin, w.ws, &perms);
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    w
}

async fn ingredient(w: &World, kind: &str, name: &str, detail: Value) -> String {
    let r = post(
        w,
        "/ingredients",
        json!({"kind": kind, "name": name, "detail": detail}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body["id"].as_str().unwrap().to_owned()
}

async fn malt(w: &World, name: &str) -> String {
    ingredient(
        w,
        "fermentable",
        name,
        json!({"grain_type": "grain", "yield_pct": 80.0, "color_srm": 2.0}),
    )
    .await
}

async fn receive(w: &World, ingredient: &str, quantity: f64) -> Value {
    let r = post(
        w,
        "/stock/receipts",
        json!({"ingredient_id": ingredient, "quantity": quantity}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body
}

async fn receive_count(w: &World, ingredient: &str, quantity: f64) -> Value {
    let r = post(
        w,
        "/stock/receipts",
        json!({"ingredient_id": ingredient, "quantity": quantity, "unit": "count"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body
}

async fn put(w: &World, id: &str, line: &str, amount: f64) -> support::Reply {
    call_as(
        w,
        w.admin,
        "PUT",
        &format!("/batches/{id}/actuals/fermentable/{line}"),
        Some(json!({"actual_amount_kg": amount})),
        &[],
    )
    .await
}

async fn movement(w: &World, lot: &str, body: Value) -> support::Reply {
    post(w, &format!("/stock/lots/{lot}/movements"), body).await
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn receipt_count_adjust_and_negative_warning(pool: PgPool) {
    let w = stock_world(&pool).await;
    let m = malt(&w, "Pale malt").await;
    let first = receive(&w, &m, 10.0).await;
    let lot = first["lot"]["id"].as_str().unwrap().to_owned();
    assert_eq!(first["lot"]["quantity"], 10.0);
    assert_eq!(first["lot"]["lot_code"], "default");
    // The same lot code adds to the same lot.
    let second = receive(&w, &m, 5.0).await;
    assert_eq!(second["lot"]["id"], json!(lot));
    assert_eq!(second["lot"]["quantity"], 15.0);
    // A different unit for the same lot is refused.
    let bad = post(
        &w,
        "/stock/receipts",
        json!({"ingredient_id": m, "quantity": 1.0, "unit": "l"}),
    )
    .await;
    assert_eq!(bad.status, StatusCode::CONFLICT, "{}", bad.body);

    // Stock count: the server calculates the difference.
    let c = movement(&w, &lot, json!({"kind": "count", "counted_quantity": 12.0})).await;
    assert_eq!(c.status, StatusCode::CREATED, "{}", c.body);
    assert_eq!(c.body["movement"]["quantity"], -3.0);
    assert_eq!(c.body["lot"]["quantity"], 12.0);
    assert_eq!(c.body["warnings"], json!([]));

    // An adjustment needs a reason.
    let a = movement(&w, &lot, json!({"kind": "adjust", "quantity": -1.0})).await;
    assert_eq!(a.status, StatusCode::UNPROCESSABLE_ENTITY);
    let a = movement(
        &w,
        &lot,
        json!({"kind": "adjust", "quantity": -1.0, "reason": "spilled"}),
    )
    .await;
    assert_eq!(a.body["lot"]["quantity"], 11.0);

    // A negative stock is allowed and warns.
    let n = movement(&w, &lot, json!({"kind": "consume", "quantity": 15.0})).await;
    assert_eq!(n.status, StatusCode::CREATED, "{}", n.body);
    assert_eq!(n.body["lot"]["quantity"], -4.0);
    assert_eq!(n.body["warnings"][0]["kind"], "negative_stock");
    let neg = get(&w, "/stock/lots?negative=true").await;
    assert_eq!(neg.body["items"].as_array().unwrap().len(), 1);
    let totals = get(&w, "/stock/totals").await;
    assert_eq!(totals.body["items"][0]["quantity"], -4.0);
    assert_eq!(totals.body["items"][0]["cached_quantity"], -4.0);
    assert_eq!(totals.body["warnings"][0]["kind"], "negative_stock");
    let ledger = get(&w, &format!("/stock/movements?lot_id={lot}&sort=id")).await;
    let kinds: Vec<&str> = ledger.body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["kind"].as_str().unwrap())
        .collect();
    assert_eq!(kinds, ["receive", "receive", "count", "adjust", "consume"]);

    // A member without `stock.move` reads but does not write.
    let denied = call_as(
        &w,
        w.other,
        "POST",
        "/stock/receipts",
        Some(json!({"ingredient_id": m, "quantity": 1.0})),
        &[("idempotency-key", "k-denied")],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    let read = call_as(&w, w.other, "GET", &format!("/stock/lots/{lot}"), None, &[]).await;
    assert_eq!(read.status, StatusCode::OK);
    assert!(read.body["unit_cost"].is_null());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn two_movements_at_the_same_time_give_the_right_total(pool: PgPool) {
    let w = stock_world(&pool).await;
    let m = malt(&w, "Munich malt").await;
    let lot = receive(&w, &m, 100.0).await["lot"]["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let mut calls = Vec::new();
    for i in 0..20 {
        let body = if i % 2 == 0 {
            json!({"kind": "consume", "quantity": 2.0})
        } else {
            json!({"kind": "receive", "quantity": 1.0})
        };
        calls.push(movement(&w, &lot, body));
    }
    for r in futures_util::future::join_all(calls).await {
        assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    }
    // 100 - 10 * 2 + 10 * 1
    let l = get(&w, &format!("/stock/lots/{lot}")).await;
    assert_eq!(l.body["quantity"], 90.0);
    let totals = get(&w, "/stock/totals").await;
    assert_eq!(totals.body["items"][0]["quantity"], 90.0);
    assert_eq!(totals.body["items"][0]["cached_quantity"], 90.0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn batch_deduction_is_safe_to_repeat(pool: PgPool) {
    let w = stock_world(&pool).await;
    let m = malt(&w, "Pale ale malt").await;
    let mut body = ipa();
    body["version"]["fermentables"][0]["ingredient_id"] = json!(m);
    let (_, version) = published_recipe(&w, body).await;
    let v = get(&w, &format!("/recipe-versions/{version}")).await.body;
    let line = v["fermentables"][0]["id"].as_str().unwrap().to_owned();
    let b = post(&w, "/batches", json!({"recipe_version_id": version})).await;
    let id = b.body["id"].as_str().unwrap().to_owned();
    assert_eq!(put(&w, &id, &line, 4.5).await.status, StatusCode::OK);

    // No lot yet: the line is skipped.
    let none = post(&w, &format!("/batches/{id}/stock-deduction"), json!({})).await;
    assert_eq!(none.status, StatusCode::OK, "{}", none.body);
    assert_eq!(none.body["skipped"][0]["reason"], "no_lot");

    let lot = receive(&w, &m, 10.0).await["lot"]["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let d = post(&w, &format!("/batches/{id}/stock-deduction"), json!({})).await;
    assert_eq!(
        d.body["movements"].as_array().unwrap().len(),
        1,
        "{}",
        d.body
    );
    assert_eq!(d.body["movements"][0]["quantity"], -4.5);
    assert_eq!(
        get(&w, &format!("/stock/lots/{lot}")).await.body["quantity"],
        5.5
    );
    // Repeat: nothing moves.
    let again = post(&w, &format!("/batches/{id}/stock-deduction"), json!({})).await;
    assert_eq!(again.body["movements"], json!([]));
    assert_eq!(again.body["skipped"][0]["reason"], "already_deducted");
    // A larger actual amount deducts the difference, and a shortage warns.
    assert_eq!(put(&w, &id, &line, 16.0).await.status, StatusCode::OK);
    let more = post(&w, &format!("/batches/{id}/stock-deduction"), json!({})).await;
    assert_eq!(more.body["movements"][0]["quantity"], -11.5);
    assert_eq!(more.body["warnings"][0]["kind"], "negative_stock");
    let by_batch = get(&w, &format!("/stock/movements?batch_id={id}")).await;
    assert_eq!(by_batch.body["items"].as_array().unwrap().len(), 2);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn packaged_yeast_deducts_rounded_packs_from_count_lot_and_is_idempotent(pool: PgPool) {
    let w = stock_world(&pool).await;
    let yeast = ingredient(
        &w,
        "yeast",
        "US-05",
        json!({"form": "dry", "min_attenuation_pct": 73.0, "max_attenuation_pct": 80.0}),
    )
    .await;
    let mut body = ipa();
    body["version"]["yeasts"][0]["ingredient_id"] = json!(yeast);
    body["version"]["yeasts"][0]["use_packages"] = json!(true);
    body["version"]["yeasts"][0]["packs"] = json!(1.2);
    let (_, version) = published_recipe(&w, body).await;
    let v = get(&w, &format!("/recipe-versions/{version}")).await.body;
    let line = v["yeasts"][0]["id"].as_str().unwrap().to_owned();
    let batch = post(&w, "/batches", json!({"recipe_version_id": version})).await;
    let batch_id = batch.body["id"].as_str().unwrap().to_owned();
    let actual = call_as(
        &w,
        w.admin,
        "PUT",
        &format!("/batches/{batch_id}/actuals/yeast/{line}"),
        Some(json!({"actual_amount_kg": 0.01})),
        &[],
    )
    .await;
    assert_eq!(actual.status, StatusCode::OK, "{}", actual.body);

    let lot = receive_count(&w, &yeast, 5.0).await["lot"]["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let deduction = post(
        &w,
        &format!("/batches/{batch_id}/stock-deduction"),
        json!({}),
    )
    .await;
    assert_eq!(deduction.status, StatusCode::OK, "{}", deduction.body);
    assert_eq!(deduction.body["movements"].as_array().unwrap().len(), 1);
    assert_eq!(deduction.body["movements"][0]["quantity"], -2.0);
    assert_eq!(
        get(&w, &format!("/stock/lots/{lot}")).await.body["quantity"],
        3.0
    );

    let repeated = post(
        &w,
        &format!("/batches/{batch_id}/stock-deduction"),
        json!({}),
    )
    .await;
    assert_eq!(repeated.body["movements"], json!([]));
    assert_eq!(repeated.body["skipped"][0]["reason"], "already_deducted");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn mass_based_yeast_does_not_deduct_a_count_lot(pool: PgPool) {
    let w = stock_world(&pool).await;
    let yeast = ingredient(
        &w,
        "yeast",
        "US-05",
        json!({"form": "dry", "min_attenuation_pct": 73.0, "max_attenuation_pct": 80.0}),
    )
    .await;
    let mut body = ipa();
    body["version"]["yeasts"][0]["ingredient_id"] = json!(yeast);
    body["version"]["yeasts"][0]["use_packages"] = json!(false);
    body["version"]["yeasts"][0]["amount_kg"] = json!(0.05);
    let (_, version) = published_recipe(&w, body).await;
    let v = get(&w, &format!("/recipe-versions/{version}")).await.body;
    let line = v["yeasts"][0]["id"].as_str().unwrap().to_owned();
    let batch = post(&w, "/batches", json!({"recipe_version_id": version})).await;
    let batch_id = batch.body["id"].as_str().unwrap().to_owned();
    let actual = call_as(
        &w,
        w.admin,
        "PUT",
        &format!("/batches/{batch_id}/actuals/yeast/{line}"),
        Some(json!({"actual_amount_kg": 0.05})),
        &[],
    )
    .await;
    assert_eq!(actual.status, StatusCode::OK, "{}", actual.body);
    receive_count(&w, &yeast, 5.0).await;

    let deduction = post(
        &w,
        &format!("/batches/{batch_id}/stock-deduction"),
        json!({}),
    )
    .await;
    assert_eq!(deduction.body["movements"], json!([]));
    assert_eq!(deduction.body["skipped"][0]["reason"], "unit_mismatch");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn shopping_list_from_recipe_subtracts_stock(pool: PgPool) {
    let w = stock_world(&pool).await;
    let m = malt(&w, "Pilsner malt").await;
    let h = ingredient(&w, "hop", "Saaz", json!({"alpha_pct": 3.5})).await;
    let mut body = ipa();
    body["version"]["fermentables"][0]["ingredient_id"] = json!(m);
    body["version"]["hops"][0]["ingredient_id"] = json!(h);
    let (_, version) = published_recipe(&w, body).await;
    receive(&w, &m, 2.0).await;
    let r = post(
        &w,
        "/shopping-list/from-recipe",
        json!({"recipe_version_id": version}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let items = r.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 2);
    let malt_item = items
        .iter()
        .find(|i| i["ingredient_id"] == json!(m))
        .unwrap();
    assert!((malt_item["quantity"].as_f64().unwrap() - 2.5).abs() < 1e-9);
    assert!(r.body["unlinked"].as_array().unwrap().len() >= 2);
    // Repeat renews the items and adds none.
    let again = post(
        &w,
        "/shopping-list/from-recipe",
        json!({"recipe_version_id": version}),
    )
    .await;
    assert_eq!(again.body["items"].as_array().unwrap().len(), 2);
    let list = get(&w, "/shopping-list").await;
    assert_eq!(list.body["items"].as_array().unwrap().len(), 2);
    // Enough stock: the item leaves the list.
    receive(&w, &m, 10.0).await;
    let covered = post(
        &w,
        "/shopping-list/from-recipe",
        json!({"recipe_version_id": version}),
    )
    .await;
    assert_eq!(covered.body["covered"][0]["ingredient_id"], json!(m));
    let list = get(&w, "/shopping-list").await;
    assert_eq!(list.body["items"].as_array().unwrap().len(), 1);
    // Tick off the remaining item.
    let item = list.body["items"][0].clone();
    let id = item["id"].as_str().unwrap();
    let p = call_as(
        &w,
        w.admin,
        "PATCH",
        &format!("/shopping-list/{id}"),
        Some(json!({"checked": true})),
        &[("if-match", &format!("\"{}\"", item["version"]))],
    )
    .await;
    assert_eq!(p.status, StatusCode::OK, "{}", p.body);
    assert_eq!(p.body["checked"], true);
}

/// A Business workspace with the Production module, for the lot trace.
async fn trace_world(pool: &PgPool) -> World {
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
    .bind(uuid::Uuid::now_v7())
    .bind(w.ws)
    .bind(billing::PAID_FEATURE)
    .execute(pool)
    .await
    .unwrap();
    let mut perms: Vec<&str> = domain::ALL.to_vec();
    perms.extend([
        "stock.move",
        "cost.view",
        "field.view",
        "container.status",
        "container.manage",
    ]);
    w.auth.add(w.admin, w.ws, &perms);
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    w
}

async fn new_batch(w: &World, version: &str) -> String {
    let r = post(w, "/batches", json!({"recipe_version_id": version})).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body["id"].as_str().unwrap().to_owned()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn lot_trace_lists_ledger_batches_and_containers(pool: PgPool) {
    let w = trace_world(&pool).await;
    let malt_id = malt(&w, "Pale").await;
    let lot = receive(&w, &malt_id, 20.0).await["lot"]["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let (_, version) = published_recipe(&w, ipa()).await;
    let first = new_batch(&w, &version).await;
    let second = new_batch(&w, &version).await;
    for (kind, quantity, batch) in [
        ("consume", 3.0, &first),
        ("consume", 2.0, &first),
        ("consume", 4.0, &second),
        ("adjust", -1.0, &second),
    ] {
        let r = movement(
            &w,
            &lot,
            json!({"kind": kind, "quantity": quantity, "batch_id": batch,
                   "reason": "trace test"}),
        )
        .await;
        assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    }

    // Two containers filled from a line of the first batch.
    let pt = uuid::Uuid::now_v7();
    sqlx::query(
        "INSERT INTO package_types (id, workspace_id, kind, name, volume_l)
         VALUES ($1, $2, 'keg', 'Keg 30 L', 30)",
    )
    .bind(pt)
    .bind(w.ws)
    .execute(&pool)
    .await
    .unwrap();
    let created = post(
        &w,
        "/containers",
        json!({"package_type_id": pt, "prefix": "KEG-", "count": 3}),
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED, "{}", created.body);
    let ids: Vec<String> = created.body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["container"]["id"].as_str().unwrap().to_owned())
        .collect();
    let (run, line) = (uuid::Uuid::now_v7(), uuid::Uuid::now_v7());
    sqlx::query("INSERT INTO packaging_runs (id, workspace_id) VALUES ($1, $2)")
        .bind(run)
        .bind(w.ws)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO packaging_run_lines (id, workspace_id, run_id, batch_id, package_type_id,
             quantity, volume_l, lot_code) VALUES ($1, $2, $3, $4, $5, 3, 90, 'P-1')",
    )
    .bind(line)
    .bind(w.ws)
    .bind(run)
    .bind(first.parse::<uuid::Uuid>().unwrap())
    .bind(pt)
    .execute(&pool)
    .await
    .unwrap();
    let fill = post(
        &w,
        "/containers/fill",
        json!({"packaging_run_line_id": line, "container_ids": [ids[0], ids[1]]}),
    )
    .await;
    assert_eq!(fill.status, StatusCode::OK, "{}", fill.body);

    let trace = get(&w, &format!("/stock/lots/{lot}/trace")).await;
    assert_eq!(trace.status, StatusCode::OK, "{}", trace.body);
    assert_eq!(trace.body["lot"]["id"], lot.as_str());
    let kinds: Vec<&str> = trace.body["movements"]
        .as_array()
        .unwrap()
        .iter()
        .map(|m| m["kind"].as_str().unwrap())
        .collect();
    assert_eq!(
        kinds,
        ["receive", "consume", "consume", "consume", "adjust"]
    );
    // Only `consume` rows count; the adjust row of the second batch does not.
    let batches = trace.body["batches"].as_array().unwrap();
    assert_eq!(batches.len(), 2);
    assert_eq!(batches[0]["batch_id"], first.as_str());
    assert_eq!(batches[0]["quantity"], 5.0);
    assert_eq!(batches[1]["batch_id"], second.as_str());
    assert_eq!(batches[1]["quantity"], 4.0);
    assert!(batches[0]["consumed_at"].is_string());
    let items = trace.body["containers"]["items"].as_array().unwrap();
    let mut got: Vec<&str> = items.iter().map(|i| i["id"].as_str().unwrap()).collect();
    got.sort_unstable();
    let mut want = vec![ids[0].as_str(), ids[1].as_str()];
    want.sort_unstable();
    assert_eq!(got, want);
    assert!(trace.body["containers"]["next_cursor"].is_null());
    assert!(trace.body["generated_at"].is_string());

    // The container page uses `limit` and `cursor`.
    let page = get(
        &w,
        &format!("/stock/lots/{lot}/trace?direction=forward&limit=1"),
    )
    .await;
    assert_eq!(page.status, StatusCode::OK, "{}", page.body);
    assert_eq!(
        page.body["containers"]["items"].as_array().unwrap().len(),
        1
    );
    let cursor = page.body["containers"]["next_cursor"]
        .as_str()
        .unwrap()
        .to_owned();
    let next = get(
        &w,
        &format!(
            "/stock/lots/{lot}/trace?limit=1&cursor={}",
            cursor
                .replace('=', "%3D")
                .replace('+', "%2B")
                .replace('/', "%2F")
        ),
    )
    .await;
    assert_eq!(next.status, StatusCode::OK, "{}", next.body);
    let second_page = next.body["containers"]["items"].as_array().unwrap();
    assert_eq!(second_page.len(), 1);
    assert_ne!(
        second_page[0]["id"],
        page.body["containers"]["items"][0]["id"]
    );

    // Backward: the ledger only.
    let back = get(&w, &format!("/stock/lots/{lot}/trace?direction=backward")).await;
    assert_eq!(back.status, StatusCode::OK, "{}", back.body);
    assert_eq!(back.body["batches"], json!([]));
    assert_eq!(back.body["containers"]["items"], json!([]));
    assert_eq!(back.body["movements"].as_array().unwrap().len(), 5);

    // Unknown lot: 404. A bad direction: 422 or 400.
    let missing = get(&w, &format!("/stock/lots/{}/trace", uuid::Uuid::now_v7())).await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND, "{}", missing.body);
    let bad = get(&w, &format!("/stock/lots/{lot}/trace?direction=sideways")).await;
    assert!(bad.status.is_client_error(), "{}", bad.body);

    // `recipe.view` without `field.view` and `field.view` without `recipe.view`: 403.
    let denied = call_as(
        &w,
        w.other,
        "GET",
        &format!("/stock/lots/{lot}/trace"),
        None,
        &[],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    w.auth.add(w.other, w.ws, &["field.view"]);
    let denied = call_as(
        &w,
        w.other,
        "GET",
        &format!("/stock/lots/{lot}/trace"),
        None,
        &[],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn lot_trace_needs_field_view_in_home_mode(pool: PgPool) {
    let w = stock_world(&pool).await;
    let malt_id = malt(&w, "Pale").await;
    let lot = receive(&w, &malt_id, 5.0).await["lot"]["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let denied = call_as(
        &w,
        w.other,
        "GET",
        &format!("/stock/lots/{lot}/trace"),
        None,
        &[],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_barcode_names_one_ingredient_of_the_workspace(pool: PgPool) {
    let w = stock_world(&pool).await;
    let first = malt(&w, "Pale").await;
    let second = malt(&w, "Munich").await;
    let set = |user, ingredient: &str| {
        let body = json!({"ingredient_id": ingredient});
        let w = &w;
        async move {
            call_as(
                w,
                user,
                "PUT",
                "/ingredient-barcodes/036000291452",
                Some(body),
                &[],
            )
            .await
        }
    };

    let unknown = get(&w, "/ingredient-barcodes/036000291452").await;
    assert_eq!(unknown.status, StatusCode::NOT_FOUND, "{}", unknown.body);
    let done = set(w.admin, &first).await;
    assert_eq!(done.status, StatusCode::OK, "{}", done.body);
    // The same GTIN with a zero in front (EAN-13) is the same code.
    let read = get(&w, "/ingredient-barcodes/0036000291452").await;
    assert_eq!(read.body["gtin"], "00036000291452", "{}", read.body);
    assert_eq!(read.body["ingredient_id"], first.as_str());
    // A second link moves the code.
    assert_eq!(set(w.admin, &second).await.status, StatusCode::OK);
    let read = get(&w, "/ingredient-barcodes/036000291452").await;
    assert_eq!(read.body["ingredient_id"], second.as_str());

    // A wrong check digit, an unknown ingredient and a user without the right.
    let bad = get(&w, "/ingredient-barcodes/036000291453").await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", bad.body);
    let missing = set(w.admin, &uuid::Uuid::now_v7().to_string()).await;
    assert_eq!(
        missing.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        missing.body
    );
    let forbidden = set(w.other, &first).await;
    assert_eq!(
        forbidden.status,
        StatusCode::FORBIDDEN,
        "{}",
        forbidden.body
    );
}
