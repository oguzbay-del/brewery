//! Finished-goods lots (PS6 and PS11).

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

use domain::{World, call_as, get, patch, world};
use support::Reply;

async fn created(w: &World, path: &str, body: Value) -> Value {
    let r = post(w, path, body, &[]).await;
    assert!(
        r.status == StatusCode::CREATED || r.status == StatusCode::OK,
        "{} {}",
        r.status,
        r.body
    );
    r.body
}

struct Setup {
    w: World,
    line: Uuid,
    product: String,
    batch: Uuid,
}

async fn post(w: &World, path: &str, body: Value, headers: &[(&str, &str)]) -> Reply {
    let key = Uuid::now_v7().to_string();
    let mut all = vec![("idempotency-key", key.as_str())];
    all.extend_from_slice(headers);
    call_as(w, w.admin, "POST", path, Some(body), &all).await
}

/// A packaging line of four 30 litre kegs and a product for that keg.
async fn setup(pool: &PgPool) -> Setup {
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
    w.auth.add(
        w.admin,
        w.ws,
        &[
            "packaging.view",
            "packaging.manage",
            "release.approve",
            "field.view",
        ],
    );
    let recipe = Uuid::now_v7();
    let version = Uuid::now_v7();
    let batch = Uuid::now_v7();
    let package = Uuid::now_v7();
    let run = Uuid::now_v7();
    let line = Uuid::now_v7();
    for (sql, ids) in [
        (
            "INSERT INTO recipes (id, workspace_id, name) VALUES ($1, $2, 'Pale')",
            vec![recipe, w.ws],
        ),
        (
            "INSERT INTO recipe_versions (id, workspace_id, recipe_id, number, status, approved_at, \
                 approved_by, batch_volume_l, efficiency_pct) \
             VALUES ($1, $2, $3, 1, 'approved', now(), $4, 120, 72)",
            vec![version, w.ws, recipe, w.admin],
        ),
        (
            "INSERT INTO batches (id, workspace_id, code, recipe_version_id) \
             VALUES ($1, $2, 'B-1', $3)",
            vec![batch, w.ws, version],
        ),
        (
            "INSERT INTO package_types (id, workspace_id, name, kind, volume_l) \
             VALUES ($1, $2, 'Keg 30', 'keg', 30)",
            vec![package, w.ws],
        ),
        (
            "INSERT INTO packaging_runs (id, workspace_id, batch_id, package_type_id) \
             VALUES ($1, $2, $3, $4)",
            vec![run, w.ws, batch, package],
        ),
        (
            "INSERT INTO packaging_run_lines (id, workspace_id, run_id, batch_id, \
                 package_type_id, quantity, volume_l, lot_code) \
             VALUES ($1, $2, $3, $4, $5, 4, 120, 'B-1')",
            vec![line, w.ws, run, batch, package],
        ),
    ] {
        let mut q = sqlx::query(sql);
        for id in ids {
            q = q.bind(id);
        }
        q.execute(pool).await.unwrap();
    }
    let product = created(
        &w,
        "/trade/finished-products",
        json!({"code": "PA-30", "name": "Pale 30 l", "package_type_id": package,
               "shelf_life_days": 90}),
    )
    .await["id"]
        .as_str()
        .unwrap()
        .to_owned();
    Setup {
        w,
        line,
        product,
        batch,
    }
}

impl Setup {
    fn lot_body(&self) -> Value {
        json!({"packaging_run_line_id": self.line, "finished_product_id": self.product})
    }

    async fn status(&self, lot: &Value, status: &str) -> Reply {
        let etag = format!("\"{}\"", lot["version"]);
        post(
            &self.w,
            &format!(
                "/trade/finished-lots/{}/status",
                lot["id"].as_str().unwrap()
            ),
            json!({"status": status, "reason": "test"}),
            &[("if-match", &etag)],
        )
        .await
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_lot_is_made_one_time_and_waits_for_a_release(pool: PgPool) {
    let s = setup(&pool).await;
    let lot = created(&s.w, "/trade/finished-lots", s.lot_body()).await;
    assert_eq!(lot["quantity"], 4, "{lot}");
    assert_eq!(lot["status"], "quarantine");
    assert_eq!(lot["lot_code"], "B-1");
    assert!(lot["expires_on"].is_string(), "{lot}");
    assert_eq!(lot["movements"][0]["kind"], "produce");
    let r = post(&s.w, "/trade/finished-lots", s.lot_body(), &[]).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);

    // A product of another beer is refused.
    let beer = Uuid::now_v7();
    sqlx::query("INSERT INTO recipes (id, workspace_id, name) VALUES ($1, $2, 'Stout')")
        .bind(beer)
        .bind(s.w.ws)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE finished_products SET recipe_id = $1 WHERE id = $2::uuid")
        .bind(beer)
        .bind(&s.product)
        .execute(&pool)
        .await
        .unwrap();
    let r = post(&s.w, "/trade/finished-lots", s.lot_body(), &[]).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);

    // Without a quality decision the lot stays in quarantine.
    let r = s.status(&lot, "sellable").await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);

    // A held batch cannot go on sale.
    sqlx::query(
        "INSERT INTO releases (id, workspace_id, batch_id, decision, decided_by, reason) \
         VALUES ($1, $2, $3, 'held', $4, 'lab')",
    )
    .bind(Uuid::now_v7())
    .bind(s.w.ws)
    .bind(s.batch)
    .bind(s.w.admin)
    .execute(&pool)
    .await
    .unwrap();
    let r = s.status(&lot, "sellable").await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    sqlx::query(
        "INSERT INTO releases (id, workspace_id, batch_id, decision, decided_by) \
         VALUES ($1, $2, $3, 'released', $4)",
    )
    .bind(Uuid::now_v7())
    .bind(s.w.ws)
    .bind(s.batch)
    .bind(s.w.admin)
    .execute(&pool)
    .await
    .unwrap();

    // Only a releaser makes a lot sellable.
    s.w.auth
        .add(s.w.admin, s.w.ws, &["packaging.view", "packaging.manage"]);
    let r = s.status(&lot, "sellable").await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    // The quality role releases without the right to manage packaging.
    s.w.auth
        .add(s.w.admin, s.w.ws, &["packaging.view", "release.approve"]);
    // A deviation that holds the batch also stops the lot, after the release of the batch too.
    let deviation = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO deviations (id, workspace_id, batch_id, kind, holds_batch) \
         VALUES ($1, $2, $3, 'manual', true)",
    )
    .bind(deviation)
    .bind(s.w.ws)
    .bind(s.batch)
    .execute(&pool)
    .await
    .unwrap();
    let r = s.status(&lot, "sellable").await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "batch_on_hold", "{}", r.body);
    sqlx::query(
        "UPDATE deviations SET status = 'closed', decision = 'return', closed_at = now() \
         WHERE id = $1",
    )
    .bind(deviation)
    .execute(&pool)
    .await
    .unwrap();
    let r = s.status(&lot, "sellable").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let sellable = r.body;
    let stock = get(&s.w, "/trade/finished-stock").await.body;
    assert_eq!(stock[0]["sellable"], 4, "{stock}");
    assert_eq!(stock[0]["quarantine"], 0);

    // The old version is refused.
    let r = s.status(&lot, "blocked").await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED, "{}", r.body);

    // A later hold blocks the lot.
    s.w.auth
        .add(s.w.admin, s.w.ws, &["packaging.view", "batch.record"]);
    let r = post(
        &s.w,
        &format!("/batches/{}/quality/release", s.batch),
        json!({"decision": "held", "reason": "lab"}),
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let path = format!("/trade/finished-lots/{}", sellable["id"].as_str().unwrap());
    let now = get(&s.w, &path).await.body;
    assert_eq!(now["status"], "blocked", "{now}");
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_correction_and_a_destruction_are_movements(pool: PgPool) {
    let s = setup(&pool).await;
    let lot = created(&s.w, "/trade/finished-lots", s.lot_body()).await;
    let path = format!("/trade/finished-lots/{}", lot["id"].as_str().unwrap());
    let adjust = format!("{path}/adjustments");
    let r = post(
        &s.w,
        &adjust,
        json!({"quantity": -5, "reason": "count"}),
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    let r = post(
        &s.w,
        &adjust,
        json!({"quantity": -1, "reason": "leak"}),
        &[],
    )
    .await;
    assert_eq!(r.body["quantity"], 3, "{}", r.body);

    let r = s.status(&r.body, "destroyed").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["quantity"], 0);
    assert_eq!(r.body["movements"].as_array().unwrap().len(), 3);
    let r = post(&s.w, &adjust, json!({"quantity": 1, "reason": "no"}), &[]).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);

    // Another workspace does not see the lot.
    let other = setup(&pool).await;
    let r = get(&other.w, &path).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_batch_with_a_lot_is_never_purged(pool: PgPool) {
    let s = setup(&pool).await;
    created(&s.w, "/trade/finished-lots", s.lot_body()).await;
    sqlx::query("UPDATE batches SET deleted_at = now() - interval '40 days' WHERE id = $1")
        .bind(s.batch)
        .execute(&pool)
        .await
        .unwrap();
    db::maintenance::purge_expired_soft_deletes(
        &pool,
        chrono::Utc::now() - chrono::Duration::days(30),
    )
    .await
    .unwrap();
    let lots = "SELECT count(*) FROM finished_goods_movements WHERE workspace_id = $1";
    let count: i64 = sqlx::query_scalar(lots)
        .bind(s.w.ws)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(count, 1);
    // The deletion of the workspace still takes the lot and its ledger.
    sqlx::query("DELETE FROM workspaces WHERE id = $1")
        .bind(s.w.ws)
        .execute(&pool)
        .await
        .unwrap();
    let count: i64 = sqlx::query_scalar(lots)
        .bind(s.w.ws)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(count, 0);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_wrong_date_is_corrected_and_the_batch_stays(pool: PgPool) {
    let s = setup(&pool).await;
    let mut body = s.lot_body();
    body["expires_on"] = json!("2001-01-01");
    let r = post(&s.w, "/trade/finished-lots", body, &[]).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);

    // The filling date is the time of the packaging line, not the plan of the run.
    sqlx::query("UPDATE packaging_runs SET packaged_at = now() - interval '20 days'")
        .execute(&pool)
        .await
        .unwrap();
    let lot = created(&s.w, "/trade/finished-lots", s.lot_body()).await;
    let today = chrono::Utc::now().date_naive();
    assert_eq!(
        lot["expires_on"],
        json!(today + chrono::Duration::days(90)),
        "{lot}"
    );

    let path = format!("/trade/finished-lots/{}", lot["id"].as_str().unwrap());
    let etag = format!("\"{}\"", lot["version"]);
    let r = patch(&s.w, &path, json!({"expires_on": "2030-01-01"}), &etag).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["expires_on"], "2030-01-01");
    let r = patch(&s.w, &path, json!({"quantity": 9}), &etag).await;
    assert_ne!(r.status, StatusCode::OK, "{}", r.body);

    s.w.auth
        .add(s.w.admin, s.w.ws, &["batch.plan", "field.view"]);
    let batch = format!("/batches/{}", s.batch);
    let r = call_as(
        &s.w,
        s.w.admin,
        "DELETE",
        &batch,
        None,
        &[("if-match", "\"1\"")],
    )
    .await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
}

/// Records an OG result with the recipe limit 1.048 to 1.054.
async fn record_og(s: &Setup, value: f64) {
    let r = call_as(
        &s.w,
        s.w.admin,
        "PUT",
        &format!("/batches/{}/quality/results/og", s.batch),
        Some(json!({"value": value, "unit": "sg", "measured_at": "2026-12-01T09:00:00Z"})),
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_failed_result_blocks_the_sellable_lot(pool: PgPool) {
    let s = setup(&pool).await;
    s.w.auth.add(
        s.w.admin,
        s.w.ws,
        &[
            "packaging.view",
            "packaging.manage",
            "release.approve",
            "batch.record",
        ],
    );
    sqlx::query(
        "INSERT INTO quality_specs (id, workspace_id, recipe_id, parameter, min_value, max_value) \
         SELECT $1, workspace_id, id, 'og', 1.048, 1.054 FROM recipes WHERE workspace_id = $2",
    )
    .bind(Uuid::now_v7())
    .bind(s.w.ws)
    .execute(&pool)
    .await
    .unwrap();
    let lot = created(&s.w, "/trade/finished-lots", s.lot_body()).await;
    let path = format!("/trade/finished-lots/{}", lot["id"].as_str().unwrap());
    let release = format!("/batches/{}/quality/release", s.batch);
    let r = post(&s.w, &release, json!({"decision": "released"}), &[]).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let r = s.status(&lot, "sellable").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);

    // A result inside the limit changes nothing.
    record_og(&s, 1.050).await;
    assert_eq!(get(&s.w, &path).await.body["status"], "sellable");

    // A result outside the limit blocks the lot, and the lot cannot go back on sale.
    record_og(&s, 1.060).await;
    let blocked = get(&s.w, &path).await.body;
    assert_eq!(blocked["status"], "blocked", "{blocked}");
    let audited: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND record_kind = 'finished_lot' \
           AND new_value->>'reason' = 'quality_result_failed'",
    )
    .bind(s.w.ws)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(audited, 1);
    let r = s.status(&blocked, "sellable").await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);

    // A corrected result does not put the lot on sale by itself; a releaser does.
    record_og(&s, 1.051).await;
    assert_eq!(get(&s.w, &path).await.body["status"], "blocked");
    let r = s.status(&blocked, "sellable").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
}
