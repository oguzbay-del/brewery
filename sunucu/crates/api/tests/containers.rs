//! Endpoint tests of K2 (containers, scan codes, fills, recall, labels). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::{body::Body, http::StatusCode};
use domain::{World, call_as, get, ipa, post, published_recipe, world};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::PgPool;
use tower::ServiceExt;
use uuid::Uuid;

async fn container_world(pool: &PgPool) -> World {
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
    let mut perms: Vec<&str> = domain::ALL.to_vec();
    perms.extend([
        "stock.move",
        "field.view",
        "container.status",
        "container.manage",
    ]);
    w.auth.add(w.admin, w.ws, &perms);
    w.auth.add(w.other, w.ws, &["field.view"]);
    w
}

async fn package_type(pool: &PgPool, ws: Uuid, name: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO package_types (id, workspace_id, kind, name, volume_l)
         VALUES ($1, $2, 'keg', $3, 30)",
    )
    .bind(id)
    .bind(ws)
    .bind(name)
    .execute(pool)
    .await
    .unwrap();
    id
}

/// Creates a keg package type over HTTP.
async fn package_type_http(w: &World, name: &str) -> Uuid {
    let r = post(
        w,
        "/package-types",
        json!({"kind": "keg", "name": name, "volume_l": 30.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body["id"].as_str().unwrap().parse().unwrap()
}

/// Creates containers `KEG-0001..` and returns (ids, tokens).
async fn create(w: &World, pt: Uuid, count: u32) -> (Vec<String>, Vec<String>) {
    let r = post(
        w,
        "/containers",
        json!({"package_type_id": pt, "prefix": "KEG-", "count": count}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let items = r.body["items"].as_array().unwrap();
    (
        items
            .iter()
            .map(|i| i["container"]["id"].as_str().unwrap().to_owned())
            .collect(),
        items
            .iter()
            .map(|i| i["scan_token"].as_str().unwrap().to_owned())
            .collect(),
    )
}

/// A lot (via the stock API) and a packaging run line (via SQL) for a batch.
async fn lot_and_line(w: &World, pt: Uuid, quantity: i32) -> (String, Uuid, Uuid) {
    let ing = post(
        w,
        "/ingredients",
        json!({"kind": "fermentable", "name": "Pale malt", "detail":
            {"grain_type": "grain", "yield_pct": 80.0, "color_srm": 2.0}}),
    )
    .await;
    let rec = post(
        w,
        "/stock/receipts",
        json!({"ingredient_id": ing.body["id"], "quantity": 5.0, "lot_code": "L-1"}),
    )
    .await;
    assert_eq!(rec.status, StatusCode::CREATED, "{}", rec.body);
    let lot = rec.body["lot"]["id"].as_str().unwrap().to_owned();
    let (_, version) = published_recipe(w, ipa()).await;
    let batch = post(w, "/batches", json!({"recipe_version_id": version})).await;
    let batch_id: Uuid = batch.body["id"].as_str().unwrap().parse().unwrap();
    let run = Uuid::now_v7();
    let line = Uuid::now_v7();
    sqlx::query("INSERT INTO packaging_runs (id, workspace_id) VALUES ($1, $2)")
        .bind(run)
        .bind(w.ws)
        .execute(&w.pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO packaging_run_lines (id, workspace_id, run_id, batch_id, package_type_id,
             quantity, volume_l, lot_code) VALUES ($1, $2, $3, $4, $5, $6, 30, 'P-1')",
    )
    .bind(line)
    .bind(w.ws)
    .bind(run)
    .bind(batch_id)
    .bind(pt)
    .bind(quantity)
    .execute(&w.pool)
    .await
    .unwrap();
    (lot, line, batch_id)
}

async fn scan(w: &World, user: Uuid, path: &str, body: Value) -> support::Reply {
    call_as(w, user, "POST", path, Some(body), &[]).await
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn create_list_counts_detail_and_retire(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type_http(&w, "Keg 30 L").await;
    let (ids, _) = create(&w, pt, 3).await;
    assert_eq!(ids.len(), 3);
    // A used serial number is a conflict.
    let dup = post(
        &w,
        "/containers",
        json!({"package_type_id": pt, "serial_numbers": ["KEG-0002"]}),
    )
    .await;
    assert_eq!(dup.status, StatusCode::CONFLICT, "{}", dup.body);
    // Neither list nor prefix: validation.
    let bad = post(&w, "/containers", json!({"package_type_id": pt})).await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY);

    let list = get(&w, "/containers").await;
    assert_eq!(list.status, StatusCode::OK, "{}", list.body);
    assert_eq!(list.body["items"].as_array().unwrap().len(), 3);
    let counts = list.body["status_counts"].as_array().unwrap();
    assert_eq!(counts.len(), 11);
    assert_eq!(counts[0], json!({"status": "clean", "count": 3}));

    let r = call_as(
        &w,
        w.admin,
        "POST",
        &format!("/containers/{}/retire", ids[0]),
        Some(json!({"note": "bent"})),
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "retired");
    let filtered = get(&w, "/containers?status=retired").await;
    assert_eq!(filtered.body["items"].as_array().unwrap().len(), 1);
    assert_eq!(filtered.body["status_counts"][5]["count"], 1);
    let detail = get(&w, &format!("/containers/{}", ids[0])).await;
    assert_eq!(detail.body["events"][0]["new_status"], "retired");
    // A user without container.manage cannot write.
    let denied = call_as(
        &w,
        w.other,
        "POST",
        &format!("/containers/{}/retire", ids[1]),
        Some(json!({})),
        &[],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn unknown_and_revoked_codes_are_404_and_permissions_shape_actions(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    let (ids, tokens) = create(&w, pt, 1).await;

    let unknown = scan(
        &w,
        w.admin,
        "/scan/resolve",
        json!({"code": "no-such-token"}),
    )
    .await;
    assert_eq!(unknown.status, StatusCode::NOT_FOUND);

    let ok = scan(&w, w.admin, "/scan/resolve", json!({"code": tokens[0]})).await;
    assert_eq!(ok.status, StatusCode::OK, "{}", ok.body);
    assert_eq!(ok.body["kind"], "container");
    assert_eq!(ok.body["id"], json!(ids[0]));
    let actions: Vec<&str> = ok.body["actions"]
        .as_array()
        .unwrap()
        .iter()
        .map(|a| a.as_str().unwrap())
        .collect();
    assert!(actions.contains(&"fill") && actions.contains(&"change_status"));
    // The QR text form resolves too.
    let qr = scan(
        &w,
        w.admin,
        "/scan/resolve",
        json!({"code": format!("gristora://scan/{}", tokens[0])}),
    )
    .await;
    assert_eq!(qr.status, StatusCode::OK);

    // A read-only user gets no write action.
    let ro = scan(&w, w.other, "/scan/resolve", json!({"code": tokens[0]})).await;
    assert_eq!(ro.body["actions"], json!(["view"]));
    assert_eq!(ok.body["label"], "KEG-0001");
    assert_eq!(tokens[0].len(), 26);
    let denied = scan(
        &w,
        w.other,
        "/scan/status",
        json!({"code": tokens[0], "status": "dirty"}),
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);

    // A revoked code is 404.
    sqlx::query("UPDATE scan_code SET revoked_at = now()")
        .execute(&pool)
        .await
        .unwrap();
    let revoked = scan(&w, w.admin, "/scan/resolve", json!({"code": tokens[0]})).await;
    assert_eq!(revoked.status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn status_from_scan_and_batch_scan(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    let (ids, tokens) = create(&w, pt, 2).await;
    let one = scan(
        &w,
        w.admin,
        "/scan/status",
        json!({"code": tokens[0], "status": "out", "note": "pub"}),
    )
    .await;
    assert_eq!(one.status, StatusCode::OK, "{}", one.body);
    assert_eq!(one.body["status"], "out");
    assert_eq!(one.body["out_note"], "pub");
    // Filled needs a fill.
    let filled = scan(
        &w,
        w.admin,
        "/scan/status",
        json!({"code": tokens[0], "status": "filled"}),
    )
    .await;
    assert_eq!(filled.status, StatusCode::UNPROCESSABLE_ENTITY);

    let batch = scan(
        &w,
        w.admin,
        "/scan/status-batch",
        json!({"codes": [tokens[0], tokens[1], "bogus"], "status": "dirty"}),
    )
    .await;
    assert_eq!(batch.status, StatusCode::OK, "{}", batch.body);
    assert_eq!(batch.body["changed"], 2);
    assert_eq!(batch.body["failed"], 1);
    assert_eq!(batch.body["results"][2]["error"], "not_found");
    // A repeat changes nothing.
    let again = scan(
        &w,
        w.admin,
        "/scan/status-batch",
        json!({"codes": [tokens[0]], "status": "dirty"}),
    )
    .await;
    assert_eq!(again.body["changed"], 0);
    assert_eq!(again.body["results"][0]["unchanged"], true);
    let detail = get(&w, &format!("/containers/{}", ids[0])).await;
    assert_eq!(detail.body["events"].as_array().unwrap().len(), 2);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn fill_recall_and_dirty_conflict(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    let (ids, tokens) = create(&w, pt, 3).await;
    let (lot, line, _) = lot_and_line(&w, pt, 3).await;

    // A dirty container cannot be filled.
    scan(
        &w,
        w.admin,
        "/scan/status",
        json!({"code": tokens[2], "status": "dirty"}),
    )
    .await;
    let dirty = post(
        &w,
        "/containers/fill",
        json!({"packaging_run_line_id": line, "lot_id": lot, "container_ids": [ids[2]]}),
    )
    .await;
    assert_eq!(dirty.status, StatusCode::CONFLICT, "{}", dirty.body);
    assert_eq!(dirty.body["errors"][0]["code"], "not_fillable");

    // A clean one and one by scan code are filled.
    let ok = post(
        &w,
        "/containers/fill",
        json!({"packaging_run_line_id": line, "lot_id": lot,
               "container_ids": [ids[0]], "codes": [tokens[1]]}),
    )
    .await;
    assert_eq!(ok.status, StatusCode::OK, "{}", ok.body);
    assert_eq!(ok.body["items"][0]["status"], "filled");
    assert_eq!(ok.body["items"][1]["last_lot_id"], json!(lot));
    // A filled container cannot be filled again.
    let twice = post(
        &w,
        "/containers/fill",
        json!({"packaging_run_line_id": line, "container_ids": [ids[0]]}),
    )
    .await;
    assert_eq!(twice.status, StatusCode::CONFLICT);

    // Recall: each filled container of the lot.
    let recall = get(&w, &format!("/recall/lots/{lot}/containers")).await;
    assert_eq!(recall.status, StatusCode::OK, "{}", recall.body);
    let items = recall.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 2);
    let mut got: Vec<&str> = items.iter().map(|i| i["id"].as_str().unwrap()).collect();
    got.sort_unstable();
    let mut want = vec![ids[0].as_str(), ids[1].as_str()];
    want.sort_unstable();
    assert_eq!(got, want);
    assert!(items[0]["filled_at"].is_string());
    let missing = get(&w, &format!("/recall/lots/{}/containers", Uuid::now_v7())).await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
}

async fn labels_pdf(w: &World, uri: &str, body: Value) -> (StatusCode, Vec<u8>) {
    let request = support::req("POST", uri, Some(w.admin))
        .header("content-type", "application/json")
        .body(Body::from(body.to_string()))
        .unwrap();
    let response = w.app.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    (status, bytes.to_vec())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn labels_return_a_pdf_keep_old_codes_and_retire_revokes_them(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    let (ids, tokens) = create(&w, pt, 30).await;
    let (lot, _, _) = lot_and_line(&w, pt, 1).await;
    let base = format!("/v1/workspaces/{}/labels", w.ws);
    let mut targets: Vec<Value> = ids
        .iter()
        .map(|id| json!({"kind": "container", "id": id}))
        .collect();
    targets.push(json!({"kind": "lot", "id": lot}));
    // 31 labels: two pages on A4.
    let (status, bytes) = labels_pdf(&w, &base, json!({"targets": targets})).await;
    assert_eq!(status, StatusCode::OK);
    assert!(bytes.starts_with(b"%PDF-"));
    assert!(bytes.ends_with(b"%%EOF\n"));
    let text = String::from_utf8_lossy(&bytes);
    assert!(text.contains("/Count 2"));
    assert!(text.contains("/MediaBox [0 0 595.28 841.89]"));
    let (_, letter) = labels_pdf(
        &w,
        &format!("{base}?paper=letter"),
        json!({"targets": targets}),
    )
    .await;
    assert!(String::from_utf8_lossy(&letter).contains("/MediaBox [0 0 612.00 792.00]"));
    let (bad, _) = labels_pdf(&w, &format!("{base}?paper=a3"), json!({"targets": targets})).await;
    assert_eq!(bad, StatusCode::UNPROCESSABLE_ENTITY);
    // A reprint does not revoke the earlier code.
    let old = scan(&w, w.admin, "/scan/resolve", json!({"code": tokens[0]})).await;
    assert_eq!(old.status, StatusCode::OK);
    // One audit row and one outbox event for each of the three label prints that succeeded.
    let audit: i64 =
        sqlx::query_scalar("SELECT count(*) FROM audit_log WHERE action = 'label.issue'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(audit, 2);
    let outbox: i64 =
        sqlx::query_scalar("SELECT count(*) FROM outbox WHERE topic = 'label.issued'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(outbox, 2);
    // Retire revokes every code of the container.
    let r = call_as(
        &w,
        w.admin,
        "POST",
        &format!("/containers/{}/retire", ids[0]),
        Some(json!({})),
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let gone = scan(&w, w.admin, "/scan/resolve", json!({"code": tokens[0]})).await;
    assert_eq!(gone.status, StatusCode::NOT_FOUND);
    let audit: i64 =
        sqlx::query_scalar("SELECT count(*) FROM audit_log WHERE action = 'container.retire'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(audit, 1);
    // An unknown target is a validation error; a retired container has no label.
    let bad = post(
        &w,
        "/labels",
        json!({"targets": [{"kind": "container", "id": Uuid::now_v7()}]}),
    )
    .await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", bad.body);
    let retired = post(
        &w,
        "/labels",
        json!({"targets": [{"kind": "container", "id": ids[0]}]}),
    )
    .await;
    assert_eq!(retired.status, StatusCode::CONFLICT, "{}", retired.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn recall_finds_containers_by_the_batch_that_consumed_the_lot(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    let (ids, _) = create(&w, pt, 3).await;
    let (lot, line, batch) = lot_and_line(&w, pt, 3).await;
    // ids[0] names the lot; ids[1] has no lot but its batch consumed the lot (the second path);
    // ids[2] is not filled.
    let a = post(
        &w,
        "/containers/fill",
        json!({"packaging_run_line_id": line, "lot_id": lot, "container_ids": [ids[0]]}),
    )
    .await;
    assert_eq!(a.status, StatusCode::OK, "{}", a.body);
    let b = post(
        &w,
        "/containers/fill",
        json!({"packaging_run_line_id": line, "container_ids": [ids[1]]}),
    )
    .await;
    assert_eq!(b.status, StatusCode::OK, "{}", b.body);
    let consume = post(
        &w,
        &format!("/stock/lots/{lot}/movements"),
        json!({"kind": "consume", "quantity": 1.0, "batch_id": batch}),
    )
    .await;
    assert_eq!(consume.status, StatusCode::CREATED, "{}", consume.body);
    let recall = get(&w, &format!("/recall/lots/{lot}/containers")).await;
    assert_eq!(recall.status, StatusCode::OK, "{}", recall.body);
    let mut got: Vec<&str> = recall.body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["id"].as_str().unwrap())
        .collect();
    got.sort_unstable();
    let mut want = vec![ids[0].as_str(), ids[1].as_str()];
    want.sort_unstable();
    assert_eq!(got, want, "each container once, by both paths");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_code_of_another_workspace_is_404_and_actions_follow_permissions(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    let (_, tokens) = create(&w, pt, 1).await;
    // The same user is a member of a second workspace and scans the code there.
    let other_ws = Uuid::now_v7();
    support::insert_workspace(&pool, other_ws).await;
    w.auth.add(
        w.admin,
        other_ws,
        &["field.view", "container.status", "container.manage"],
    );
    sqlx::query("UPDATE workspaces SET mode = 'business' WHERE id = $1")
        .bind(other_ws)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO entitlements (id, workspace_id, feature, source, valid_from, valid_until)
         VALUES ($1, $2, $3, 'promo', now() - interval '1 day', now() + interval '1 day')",
    )
    .bind(Uuid::now_v7())
    .bind(other_ws)
    .bind(billing::PAID_FEATURE)
    .execute(&pool)
    .await
    .unwrap();
    let request = support::req(
        "POST",
        &format!("/v1/workspaces/{other_ws}/scan/resolve"),
        Some(w.admin),
    )
    .header("content-type", "application/json")
    .body(Body::from(json!({"code": tokens[0]}).to_string()))
    .unwrap();
    let reply = support::send(&w.app, request).await;
    assert_eq!(reply.status, StatusCode::NOT_FOUND, "{}", reply.body);
    // A caller with only container.status sees change and fill, but not retire or labels.
    let mid = Uuid::now_v7();
    support::insert_user(&pool, mid).await;
    w.auth.add(mid, w.ws, &["field.view", "container.status"]);
    let r = scan(&w, mid, "/scan/resolve", json!({"code": tokens[0]})).await;
    assert_eq!(r.body["actions"], json!(["view", "change_status", "fill"]));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn package_types_list_create_validate_gate_and_replay(pool: PgPool) {
    let w = container_world(&pool).await;
    // A system row, and a row of another workspace.
    let system = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO package_types (id, workspace_id, kind, name, volume_l)
         VALUES ($1, NULL, 'bottle', 'Z system bottle', 0.5)",
    )
    .bind(system)
    .execute(&pool)
    .await
    .unwrap();
    let foreign_ws = Uuid::now_v7();
    support::insert_workspace(&pool, foreign_ws).await;
    package_type(&pool, foreign_ws, "Foreign keg").await;

    let r = post(
        &w,
        "/package-types",
        json!({"kind": "cask", "name": "A cask", "volume_l": 40.5, "single_use": true,
            "material": "oak", "tare_kg": 12.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.body["system"], false);
    assert_eq!(r.body["single_use"], true);
    assert_eq!(r.body["material"], "oak");
    let created = r.body["id"].as_str().unwrap().to_owned();

    let list = get(&w, "/package-types").await;
    assert_eq!(list.status, StatusCode::OK, "{}", list.body);
    let items = list.body["items"].as_array().unwrap();
    let names: Vec<&str> = items.iter().map(|i| i["name"].as_str().unwrap()).collect();
    assert_eq!(names, ["Z system bottle", "A cask"]);
    assert_eq!(items[0]["system"], true);
    assert_eq!(items[1]["id"], created.as_str());

    // A soft-deleted row is not listed.
    sqlx::query("UPDATE package_types SET deleted_at = now() WHERE id = $1")
        .bind(created.parse::<Uuid>().unwrap())
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        get(&w, "/package-types").await.body["items"]
            .as_array()
            .unwrap()
            .len(),
        1
    );

    // Audit row and outbox event.
    let audits: i64 =
        sqlx::query_scalar("SELECT count(*) FROM audit_log WHERE action = 'package_type.create'")
            .fetch_one(&pool)
            .await
            .unwrap();
    let events: i64 =
        sqlx::query_scalar("SELECT count(*) FROM outbox WHERE topic = 'package_type.created'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!((audits, events), (1, 1));

    // Permissions: field.view lists, but cannot create.
    let denied = call_as(
        &w,
        w.other,
        "POST",
        "/package-types",
        Some(json!({"kind": "keg", "name": "X", "volume_l": 1})),
        &[("idempotency-key", &Uuid::now_v7().to_string())],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    let seen = call_as(&w, w.other, "GET", "/package-types", None, &[]).await;
    assert_eq!(seen.status, StatusCode::OK);

    // Validation.
    for body in [
        json!({"kind": "tank", "name": "X", "volume_l": 1}),
        json!({"kind": "keg", "name": "", "volume_l": 1}),
        json!({"kind": "keg", "name": "X", "volume_l": 0}),
        json!({"kind": "keg", "name": "X", "volume_l": 1, "tare_kg": -1}),
        json!({"kind": "keg", "name": "X", "volume_l": 1, "material": "m".repeat(101)}),
    ] {
        let bad = post(&w, "/package-types", body).await;
        assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", bad.body);
    }

    // Idempotent replay returns the same row.
    let key = [("idempotency-key", "pt-replay-1")];
    let body = json!({"kind": "can", "name": "Can 0.44 L", "volume_l": 0.44});
    let first = call_as(
        &w,
        w.admin,
        "POST",
        "/package-types",
        Some(body.clone()),
        &key,
    )
    .await;
    let again = call_as(&w, w.admin, "POST", "/package-types", Some(body), &key).await;
    assert_eq!(first.status, StatusCode::CREATED, "{}", first.body);
    assert_eq!(again.status, StatusCode::CREATED, "{}", again.body);
    assert_eq!(first.body["id"], again.body["id"]);
    let count: i64 =
        sqlx::query_scalar("SELECT count(*) FROM package_types WHERE name = 'Can 0.44 L'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(count, 1);

    // Module gate: Production is off in a Home workspace.
    sqlx::query("UPDATE workspaces SET mode = 'home' WHERE id = $1")
        .bind(w.ws)
        .execute(&pool)
        .await
        .unwrap();
    for gated in [
        get(&w, "/package-types").await,
        get(&w, "/containers").await,
    ] {
        assert_eq!(gated.status, StatusCode::FORBIDDEN);
        assert_eq!(gated.body["code"], "module_disabled");
    }
}

async fn write_type(
    w: &World,
    user: Uuid,
    method: &str,
    id: Uuid,
    body: Option<Value>,
    etag: &str,
) -> support::Reply {
    let path = format!("/package-types/{id}");
    call_as(w, user, method, &path, body, &[("if-match", etag)]).await
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_package_type_is_changed_and_deleted_with_audit(pool: PgPool) {
    let w = container_world(&pool).await;
    let id = package_type_http(&w, "Keg").await;
    let edit = |body: Value, etag: &'static str| {
        let w = &w;
        async move { write_type(w, w.admin, "PATCH", id, Some(body), etag).await }
    };
    let r = edit(
        json!({"name": "Keg 50 L", "volume_l": 50.0, "tare_kg": 12.5}),
        "\"1\"",
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.header("etag"), "\"2\"");
    assert_eq!(r.body["name"], "Keg 50 L");
    assert_eq!(r.body["volume_l"], 50.0);
    assert_eq!(r.body["kind"], "keg");
    let r = edit(json!({"tare_kg": null}), "\"2\"").await;
    assert_eq!(r.body["tare_kg"], Value::Null, "{}", r.body);
    // A stale version, an invalid value and a server field are refused.
    let r = edit(json!({"name": "X"}), "\"1\"").await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED, "{}", r.body);
    assert_eq!(r.body["current"]["name"], "Keg 50 L");
    for (body, field) in [
        (json!({"volume_l": 0}), "/volume_l"),
        (json!({"kind": "tank"}), "/kind"),
        (json!({"system": true}), "/system"),
    ] {
        let r = edit(body, "\"3\"").await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], field);
    }
    let r = write_type(&w, w.other, "DELETE", id, None, "\"3\"").await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    let r = write_type(&w, w.admin, "DELETE", id, None, "\"3\"").await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.body);
    let r = write_type(&w, w.admin, "DELETE", id, None, "\"4\"").await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
    assert_eq!(
        get(&w, "/package-types").await.body["items"]
            .as_array()
            .unwrap()
            .len(),
        0
    );
    let actions: Vec<String> = sqlx::query_scalar(
        "SELECT action FROM audit_log WHERE record_kind = 'package_type' ORDER BY seq",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        actions,
        [
            "package_type.create",
            "record.update",
            "record.update",
            "record.delete"
        ]
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_used_package_type_keeps_its_volume_and_stays(pool: PgPool) {
    let w = container_world(&pool).await;
    let used = package_type_http(&w, "Keg").await;
    let (kegs, _) = create(&w, used, 1).await;
    // The name can change. The litres and the type cannot.
    let r = write_type(
        &w,
        w.admin,
        "PATCH",
        used,
        Some(json!({"name": "Keg A"})),
        "\"1\"",
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    for (body, field) in [
        (json!({"volume_l": 20.0}), "/volume_l"),
        (json!({"kind": "cask"}), "/kind"),
    ] {
        let r = write_type(&w, w.admin, "PATCH", used, Some(body), "\"2\"").await;
        assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], field);
        assert_eq!(r.body["errors"][0]["code"], "package_type_in_use");
    }
    let r = write_type(&w, w.admin, "DELETE", used, None, "\"2\"").await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    // A retired container does not hold the type. Its record keeps the name.
    let retire = format!("/containers/{}/retire", kegs[0]);
    let r = call_as(&w, w.admin, "POST", &retire, Some(json!({})), &[]).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let r = write_type(&w, w.admin, "DELETE", used, None, "\"2\"").await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.body);
    let r = get(&w, &format!("/containers/{}", kegs[0])).await;
    assert!(r.body.to_string().contains("Keg A"), "{}", r.body);

    // An open batch with a packaging run holds the type.
    let packed = package_type_http(&w, "Can").await;
    let (_, _, batch) = lot_and_line(&w, packed, 4).await;
    sqlx::query("UPDATE packaging_runs SET batch_id = $1, package_type_id = $2")
        .bind(batch)
        .bind(packed)
        .execute(&pool)
        .await
        .unwrap();
    let r = write_type(&w, w.admin, "DELETE", packed, None, "\"1\"").await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);

    // A shared row is read-only and a row of another workspace is not visible.
    let shared = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO package_types (id, workspace_id, kind, name, volume_l)
         VALUES ($1, NULL, 'bottle', 'Bottle', 0.5)",
    )
    .bind(shared)
    .execute(&pool)
    .await
    .unwrap();
    let foreign_ws = Uuid::now_v7();
    support::insert_workspace(&pool, foreign_ws).await;
    let foreign = package_type(&pool, foreign_ws, "Foreign keg").await;
    for (id, status) in [
        (shared, StatusCode::FORBIDDEN),
        (foreign, StatusCode::NOT_FOUND),
    ] {
        let r = write_type(&w, w.admin, "DELETE", id, None, "\"1\"").await;
        assert_eq!(r.status, status, "{}", r.body);
        let body = Some(json!({"name": "X"}));
        let r = write_type(&w, w.admin, "PATCH", id, body, "\"1\"").await;
        assert_eq!(r.status, status, "{}", r.body);
    }
}

/// Percent-encodes a query value so that a cursor can go into the URL.
fn encode_query(value: &str) -> String {
    value
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                char::from(b).to_string()
            }
            other => format!("%{other:02X}"),
        })
        .collect()
}

/// A CIP run body for containers or vessels.
fn cip_body(kind: &str, targets: &[&str], result: &str) -> Value {
    json!({
        "target_kind": kind,
        "target_ids": targets,
        "program": "caustic-rinse",
        "started_at": "2026-12-03T08:00:00Z",
        "ended_at": "2026-12-03T08:30:00Z",
        "result": result
    })
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn failed_cip_blocks_fill_and_vessel_status_follows_the_result(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    let (ids, tokens) = create(&w, pt, 3).await;
    let (lot, line, _) = lot_and_line(&w, pt, 3).await;

    // A failed CIP: the container is dirty and the fill gives 409 `cip_failed` with the run.
    let fail = post(&w, "/cip-runs", cip_body("container", &[&ids[0]], "fail")).await;
    assert_eq!(fail.status, StatusCode::CREATED, "{}", fail.body);
    let blocked = post(
        &w,
        "/containers/fill",
        json!({"packaging_run_line_id": line, "lot_id": lot, "container_ids": [ids[0]]}),
    )
    .await;
    assert_eq!(blocked.status, StatusCode::CONFLICT, "{}", blocked.body);
    assert_eq!(blocked.body["errors"][0]["code"], "cip_failed");
    assert_eq!(
        blocked.body["errors"][0]["params"]["cip_run_id"],
        fail.body["id"]
    );
    assert_eq!(blocked.body["errors"][0]["params"]["overridable"], true);

    // A manual status change does not clear the block: only a new passing run does.
    let clean = scan(
        &w,
        w.admin,
        "/scan/status",
        json!({"code": tokens[0], "status": "clean"}),
    )
    .await;
    assert_eq!(clean.status, StatusCode::OK, "{}", clean.body);
    let still = post(
        &w,
        "/containers/fill",
        json!({"packaging_run_line_id": line, "container_ids": [ids[0]]}),
    )
    .await;
    assert_eq!(still.status, StatusCode::CONFLICT, "{}", still.body);
    assert_eq!(still.body["errors"][0]["code"], "cip_failed");
    let pass = post(&w, "/cip-runs", cip_body("container", &[&ids[0]], "pass")).await;
    assert_eq!(pass.status, StatusCode::CREATED, "{}", pass.body);
    let filled = post(
        &w,
        "/containers/fill",
        json!({"packaging_run_line_id": line, "lot_id": lot, "container_ids": [ids[0]]}),
    )
    .await;
    assert_eq!(filled.status, StatusCode::OK, "{}", filled.body);

    // A CIP run on a filled container is a conflict, and nothing is stored.
    let busy = post(
        &w,
        "/cip-runs",
        cip_body("container", &[&ids[1], &ids[0]], "pass"),
    )
    .await;
    assert_eq!(busy.status, StatusCode::CONFLICT, "{}", busy.body);
    assert_eq!(busy.body["errors"][0]["code"], "container_in_use");
    assert_eq!(busy.body["errors"][0]["field"], "/target_ids/1");
    let runs: i64 = sqlx::query_scalar("SELECT count(*) FROM cip_run")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(runs, 2);

    // Vessels: a pass sets clean with the end time, a fail sets dirty.
    let vessel = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO vessels (id, workspace_id, code, kind, capacity_l, cleaning_status)
         VALUES ($1, $2, 'FV-1', 'fermenter', 100, 'dirty')",
    )
    .bind(vessel)
    .bind(w.ws)
    .execute(&pool)
    .await
    .unwrap();
    let v = vessel.to_string();
    let ok = post(&w, "/cip-runs", cip_body("vessel", &[&v], "pass")).await;
    assert_eq!(ok.status, StatusCode::CREATED, "{}", ok.body);
    let (status, cleaned): (String, Option<chrono::DateTime<chrono::Utc>>) =
        sqlx::query_as("SELECT cleaning_status, cleaned_at FROM vessels WHERE id = $1")
            .bind(vessel)
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(status, "clean");
    assert_eq!(cleaned.unwrap().to_rfc3339(), "2026-12-03T08:30:00+00:00");
    let bad = post(&w, "/cip-runs", cip_body("vessel", &[&v], "fail")).await;
    assert_eq!(bad.status, StatusCode::CREATED, "{}", bad.body);
    let status: String = sqlx::query_scalar("SELECT cleaning_status FROM vessels WHERE id = $1")
        .bind(vessel)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(status, "dirty");

    // Permissions: field.view cannot write a run; without field.view no list.
    let denied = call_as(
        &w,
        w.other,
        "POST",
        "/cip-runs",
        Some(cip_body("container", &[&ids[2]], "pass")),
        &[("idempotency-key", &Uuid::now_v7().to_string())],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    let seen = call_as(&w, w.other, "GET", "/cip-runs", None, &[]).await;
    assert_eq!(seen.status, StatusCode::OK, "{}", seen.body);
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    let blind = call_as(&w, w.other, "GET", "/cip-runs", None, &[]).await;
    assert_eq!(blind.status, StatusCode::FORBIDDEN);

    // Idempotent replay returns the same run and stores one row.
    let key = [("idempotency-key", "cip-replay-1")];
    let body = cip_body("container", &[&ids[2]], "fail");
    let first = call_as(&w, w.admin, "POST", "/cip-runs", Some(body.clone()), &key).await;
    let again = call_as(&w, w.admin, "POST", "/cip-runs", Some(body), &key).await;
    assert_eq!(first.status, StatusCode::CREATED, "{}", first.body);
    assert_eq!(again.status, StatusCode::CREATED, "{}", again.body);
    assert_eq!(first.body["id"], again.body["id"]);
    let same: i64 = sqlx::query_scalar("SELECT count(*) FROM cip_run WHERE $1 = ANY(target_ids)")
        .bind(ids[2].parse::<Uuid>().unwrap())
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(same, 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn failed_cip_fill_passes_with_a_reason_and_keeps_it(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    let (ids, _) = create(&w, pt, 2).await;
    let (lot, line, _) = lot_and_line(&w, pt, 2).await;
    let fail = post(&w, "/cip-runs", cip_body("container", &[&ids[0]], "fail")).await;
    assert_eq!(fail.status, StatusCode::CREATED, "{}", fail.body);

    // A blank or too long reason is refused before any check.
    for reason in ["   ".to_owned(), "x".repeat(501)] {
        let bad = post(
            &w,
            "/containers/fill",
            json!({"packaging_run_line_id": line, "container_ids": [ids[0]],
                   "cip_override_reason": reason}),
        )
        .await;
        assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", bad.body);
        assert_eq!(bad.body["errors"][0]["field"], "/cip_override_reason");
    }

    // K25: with a reason the fill goes on; the reason is in the fill event and the audit log.
    let filled = post(
        &w,
        "/containers/fill",
        json!({"packaging_run_line_id": line, "lot_id": lot, "container_ids": [ids[0], ids[1]],
               "cip_override_reason": "  Re-rinsed by hand, checked by QA  "}),
    )
    .await;
    assert_eq!(filled.status, StatusCode::OK, "{}", filled.body);
    assert_eq!(filled.body["items"][0]["status"], "filled");
    let notes: Vec<Option<String>> = sqlx::query_scalar(
        "SELECT note FROM container_event WHERE event_type = 'fill' ORDER BY container_id",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    let mut want = vec![
        (
            ids[0].clone(),
            Some("Re-rinsed by hand, checked by QA".to_owned()),
        ),
        (ids[1].clone(), None),
    ];
    want.sort();
    assert_eq!(notes, want.into_iter().map(|(_, n)| n).collect::<Vec<_>>());
    let audited: Vec<Option<String>> = sqlx::query_scalar(
        "SELECT new_value ->> 'cip_override_reason' FROM audit_log \
         WHERE action = 'container.fill' ORDER BY record_id",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert!(
        audited.contains(&Some("Re-rinsed by hand, checked by QA".to_owned())),
        "{audited:?}"
    );
    assert!(audited.contains(&None), "{audited:?}");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn cip_run_create_sets_containers_clean_and_list_filters(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    let (ids, tokens) = create(&w, pt, 3).await;
    // One container is dirty before the CIP run.
    let dirty = scan(
        &w,
        w.admin,
        "/scan/status",
        json!({"code": tokens[0], "status": "dirty"}),
    )
    .await;
    assert_eq!(dirty.status, StatusCode::OK, "{}", dirty.body);

    // A repeated target id is stored once. The pass sets both containers to clean.
    let created = post(
        &w,
        "/cip-runs",
        json!({
            "target_kind": "container",
            "target_ids": [ids[0], ids[1], ids[0]],
            "program": "caustic-rinse",
            "chemical": "PBW",
            "concentration": 1.0,
            "temperature": 60.0,
            "started_at": "2026-12-03T08:00:00Z",
            "ended_at": "2026-12-03T08:30:00Z",
            "result": "pass",
            "note": "standard cycle"
        }),
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED, "{}", created.body);
    assert_eq!(created.body["result"], "pass");
    assert_eq!(created.body["program"], "caustic-rinse");
    assert_eq!(created.body["created_by"], json!(w.admin));
    assert_eq!(created.body["target_ids"], json!([ids[0], ids[1]]));
    let run_id = created.body["id"].as_str().unwrap().to_owned();

    // One history row with the old and the new status.
    let detail = get(&w, &format!("/containers/{}", ids[0])).await;
    assert_eq!(detail.body["container"]["status"], "clean");
    assert_eq!(detail.body["events"][0]["old_status"], "dirty");
    assert_eq!(detail.body["events"][0]["new_status"], "clean");

    // K25: a fail run sets the container dirty and writes one history row.
    let fail = post(
        &w,
        "/cip-runs",
        json!({
            "target_kind": "container",
            "target_ids": [ids[2]],
            "program": "acid-rinse",
            "started_at": "2026-12-03T09:00:00Z",
            "ended_at": "2026-12-03T09:10:00Z",
            "result": "fail"
        }),
    )
    .await;
    assert_eq!(fail.status, StatusCode::CREATED, "{}", fail.body);
    let after = get(&w, &format!("/containers/{}", ids[2])).await;
    assert_eq!(after.body["container"]["status"], "dirty");
    assert_eq!(after.body["events"].as_array().unwrap().len(), 1);
    assert_eq!(after.body["events"][0]["new_status"], "dirty");

    // The list returns the runs in creation order and applies both filters.
    let list = get(&w, "/cip-runs").await;
    assert_eq!(list.status, StatusCode::OK, "{}", list.body);
    assert_eq!(list.body["items"].as_array().unwrap().len(), 2);
    assert!(list.body["next_cursor"].is_null());
    let by_target = get(&w, &format!("/cip-runs?target_id={}", ids[1])).await;
    assert_eq!(by_target.status, StatusCode::OK, "{}", by_target.body);
    let items = by_target.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(items[0]["id"], run_id.as_str());
    let other_target = get(&w, &format!("/cip-runs?target_id={}", Uuid::now_v7())).await;
    assert_eq!(other_target.body["items"].as_array().unwrap().len(), 0);
    let inside = get(
        &w,
        "/cip-runs?from=2026-12-03T07:00:00Z&to=2026-12-03T08:45:00Z",
    )
    .await;
    let items = inside.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(items[0]["id"], run_id.as_str());
    let outside = get(&w, "/cip-runs?from=2026-12-03T09:05:00Z").await;
    assert_eq!(outside.body["items"].as_array().unwrap().len(), 0);

    // Validation.
    let good = json!({
        "target_kind": "container",
        "target_ids": [ids[0]],
        "program": "rinse",
        "started_at": "2026-12-03T08:00:00Z",
        "ended_at": "2026-12-03T08:30:00Z",
        "result": "pass"
    });
    let mut bad_kind = good.clone();
    bad_kind["target_kind"] = json!("tank");
    let mut bad_result = good.clone();
    bad_result["result"] = json!("maybe");
    let mut bad_program = good.clone();
    bad_program["program"] = json!("");
    let mut bad_order = good.clone();
    bad_order["ended_at"] = json!("2026-12-03T07:00:00Z");
    let mut no_targets = good.clone();
    no_targets["target_ids"] = json!([]);
    let mut unknown_target = good.clone();
    unknown_target["target_ids"] = json!([Uuid::now_v7()]);
    let mut bad_concentration = good.clone();
    bad_concentration["concentration"] = json!(0.0);
    for body in [
        bad_kind,
        bad_result,
        bad_program,
        bad_order,
        no_targets,
        unknown_target,
        bad_concentration,
    ] {
        let reply = post(&w, "/cip-runs", body).await;
        assert_eq!(
            reply.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{}",
            reply.body
        );
    }

    // field.view reads the log, but cannot record a run.
    let denied = call_as(
        &w,
        w.other,
        "POST",
        "/cip-runs",
        Some(good),
        &[("idempotency-key", &Uuid::now_v7().to_string())],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    let seen = call_as(&w, w.other, "GET", "/cip-runs", None, &[]).await;
    assert_eq!(seen.status, StatusCode::OK, "{}", seen.body);
    assert_eq!(seen.body["items"].as_array().unwrap().len(), 2);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn cip_log_list_pages_with_a_cursor(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    let (ids, _) = create(&w, pt, 1).await;
    let mut created: Vec<String> = Vec::new();
    for hour in 0..3 {
        let r = post(
            &w,
            "/cip-runs",
            json!({
                "target_kind": "container",
                "target_ids": [ids[0]],
                "program": "rinse",
                "started_at": format!("2026-12-03T0{hour}:00:00Z"),
                "ended_at": format!("2026-12-03T0{hour}:30:00Z"),
                "result": "fail"
            }),
        )
        .await;
        assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
        created.push(r.body["id"].as_str().unwrap().to_owned());
    }
    let mut got: Vec<String> = Vec::new();
    let first = get(&w, "/cip-runs?limit=2").await;
    assert_eq!(first.status, StatusCode::OK, "{}", first.body);
    let items = first.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 2);
    got.extend(items.iter().map(|i| i["id"].as_str().unwrap().to_owned()));
    let cursor = first.body["next_cursor"].as_str().unwrap().to_owned();
    let second = get(
        &w,
        &format!("/cip-runs?limit=2&cursor={}", encode_query(&cursor)),
    )
    .await;
    assert_eq!(second.status, StatusCode::OK, "{}", second.body);
    let items = second.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 1);
    got.extend(items.iter().map(|i| i["id"].as_str().unwrap().to_owned()));
    assert!(second.body["next_cursor"].is_null());
    got.sort_unstable();
    created.sort_unstable();
    assert_eq!(got, created);
}

/// A batch over HTTP (from a published recipe).
async fn batch_http(w: &World) -> Uuid {
    let (_, version) = published_recipe(w, ipa()).await;
    let batch = post(w, "/batches", json!({"recipe_version_id": version})).await;
    assert_eq!(batch.status, StatusCode::CREATED, "{}", batch.body);
    batch.body["id"].as_str().unwrap().parse().unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn packaging_run_create_get_totals_validation_and_replay(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    let batch = batch_http(&w).await;

    // Create: 201 with zero totals, no lot, the caller as operator.
    let created = post(
        &w,
        "/packaging-runs",
        json!({"batch_id": batch, "package_type_id": pt, "planned_volume": 100.0}),
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED, "{}", created.body);
    let run: Uuid = created.body["id"].as_str().unwrap().parse().unwrap();
    assert_eq!(created.body["batch_id"], json!(batch));
    assert_eq!(created.body["package_type_id"], json!(pt));
    assert_eq!(created.body["planned_volume"], 100.0);
    assert_eq!(created.body["filled_count"], 0);
    assert_eq!(created.body["filled_volume"], 0.0);
    assert_eq!(created.body["loss_volume"], 0.0);
    assert!(created.body["lot_id"].is_null());
    assert_eq!(created.body["container_ids"], json!([]));
    assert_eq!(created.body["operator_id"], json!(w.admin));
    assert!(
        created
            .header("location")
            .ends_with(&format!("/packaging-runs/{run}"))
    );

    // GET before any fill also has zero totals.
    let unfilled = get(&w, &format!("/packaging-runs/{run}")).await;
    assert_eq!(unfilled.status, StatusCode::OK, "{}", unfilled.body);
    assert_eq!(unfilled.body["filled_count"], 0);
    assert_eq!(unfilled.body["loss_volume"], 0.0);

    // Totals after a line of the run and two fills from it.
    let (ids, _) = create(&w, pt, 3).await;
    let (lot, _, _) = lot_and_line(&w, pt, 3).await;
    let line = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO packaging_run_lines (id, workspace_id, run_id, batch_id, package_type_id,
             quantity, volume_l, lot_code) VALUES ($1, $2, $3, $4, $5, 3, 90, 'P-2')",
    )
    .bind(line)
    .bind(w.ws)
    .bind(run)
    .bind(batch)
    .bind(pt)
    .execute(&pool)
    .await
    .unwrap();
    let fill = post(
        &w,
        "/containers/fill",
        json!({"packaging_run_line_id": line, "lot_id": lot, "container_ids": [ids[0], ids[1]]}),
    )
    .await;
    assert_eq!(fill.status, StatusCode::OK, "{}", fill.body);
    let got = get(&w, &format!("/packaging-runs/{run}")).await;
    assert_eq!(got.status, StatusCode::OK, "{}", got.body);
    assert_eq!(got.body["filled_count"], 3);
    assert_eq!(got.body["filled_volume"], 90.0);
    assert_eq!(got.body["loss_volume"], 10.0);
    assert_eq!(got.body["lot_id"], json!(lot));
    let mut want = vec![ids[0].clone(), ids[1].clone()];
    want.sort_unstable();
    assert_eq!(got.body["container_ids"], json!(want));

    // Loss never goes below zero.
    sqlx::query("UPDATE packaging_runs SET planned_volume_l = 50 WHERE id = $1")
        .bind(run)
        .execute(&pool)
        .await
        .unwrap();
    let over = get(&w, &format!("/packaging-runs/{run}")).await;
    assert_eq!(over.body["loss_volume"], 0.0);

    // Missing batch or package type: 404. A volume of 0 or less: 422 with a pointer.
    for body in [
        json!({"batch_id": Uuid::now_v7(), "package_type_id": pt, "planned_volume": 10.0}),
        json!({"batch_id": batch, "package_type_id": Uuid::now_v7(), "planned_volume": 10.0}),
    ] {
        let missing = post(&w, "/packaging-runs", body).await;
        assert_eq!(missing.status, StatusCode::NOT_FOUND, "{}", missing.body);
    }
    for volume in [0.0, -1.0] {
        let bad = post(
            &w,
            "/packaging-runs",
            json!({"batch_id": batch, "package_type_id": pt, "planned_volume": volume}),
        )
        .await;
        assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", bad.body);
        assert_eq!(bad.body["errors"][0]["field"], "/planned_volume");
    }
    // A package type of another workspace is not visible: 404.
    let foreign_ws = Uuid::now_v7();
    support::insert_workspace(&pool, foreign_ws).await;
    let foreign_pt = package_type(&pool, foreign_ws, "Foreign keg").await;
    let hidden = post(
        &w,
        "/packaging-runs",
        json!({"batch_id": batch, "package_type_id": foreign_pt, "planned_volume": 10.0}),
    )
    .await;
    assert_eq!(hidden.status, StatusCode::NOT_FOUND, "{}", hidden.body);

    // A run of another workspace and an unknown run: 404.
    let foreign_run = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO packaging_runs (id, workspace_id, package_type_id, planned_volume_l,
             created_by) VALUES ($1, $2, $3, 10, $4)",
    )
    .bind(foreign_run)
    .bind(foreign_ws)
    .bind(foreign_pt)
    .bind(w.admin)
    .execute(&pool)
    .await
    .unwrap();
    for id in [foreign_run, Uuid::now_v7()] {
        let r = get(&w, &format!("/packaging-runs/{id}")).await;
        assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
    }

    // Permissions: field.view reads but cannot create; without field.view no read.
    let denied = call_as(
        &w,
        w.other,
        "POST",
        "/packaging-runs",
        Some(json!({"batch_id": batch, "package_type_id": pt, "planned_volume": 10.0})),
        &[("idempotency-key", &Uuid::now_v7().to_string())],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    let seen = call_as(
        &w,
        w.other,
        "GET",
        &format!("/packaging-runs/{run}"),
        None,
        &[],
    )
    .await;
    assert_eq!(seen.status, StatusCode::OK, "{}", seen.body);
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    let blind = call_as(
        &w,
        w.other,
        "GET",
        &format!("/packaging-runs/{run}"),
        None,
        &[],
    )
    .await;
    assert_eq!(blind.status, StatusCode::FORBIDDEN);

    // Idempotent replay returns the same run and stores one row.
    let key = [("idempotency-key", "pr-replay-1")];
    let body = json!({"batch_id": batch, "package_type_id": pt, "planned_volume": 20.0});
    let first = call_as(
        &w,
        w.admin,
        "POST",
        "/packaging-runs",
        Some(body.clone()),
        &key,
    )
    .await;
    let again = call_as(&w, w.admin, "POST", "/packaging-runs", Some(body), &key).await;
    assert_eq!(first.status, StatusCode::CREATED, "{}", first.body);
    assert_eq!(again.status, StatusCode::CREATED, "{}", again.body);
    assert_eq!(first.body["id"], again.body["id"]);
    assert_eq!(first.body["loss_volume"], 0.0);
    assert_eq!(again.body["loss_volume"], 0.0);
    let count: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM packaging_runs WHERE planned_volume_l = 20 AND workspace_id = $1",
    )
    .bind(w.ws)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(count, 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn packaging_run_without_plan_columns_reads_its_lines(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    // `lot_and_line` writes a run with no plan columns and one line (3 x, 30 L).
    let (_, line, batch) = lot_and_line(&w, pt, 3).await;
    let run: Uuid = sqlx::query_scalar("SELECT run_id FROM packaging_run_lines WHERE id = $1")
        .bind(line)
        .fetch_one(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE packaging_run_lines SET created_by = $2 WHERE id = $1")
        .bind(line)
        .bind(w.admin)
        .execute(&pool)
        .await
        .unwrap();
    let got = get(&w, &format!("/packaging-runs/{run}")).await;
    assert_eq!(got.status, StatusCode::OK, "{}", got.body);
    assert_eq!(got.body["batch_id"], json!(batch));
    assert_eq!(got.body["package_type_id"], json!(pt));
    assert_eq!(got.body["planned_volume"], 30.0);
    assert_eq!(got.body["filled_count"], 3);
    assert_eq!(got.body["loss_volume"], 0.0);
    assert_eq!(got.body["operator_id"], json!(w.admin));
    assert!(got.body["lot_id"].is_null());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn packaging_run_line_over_http_lets_a_fill_happen(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    let (ids, _) = create(&w, pt, 2).await;
    let batch = batch_http(&w).await;
    let run = post(
        &w,
        "/packaging-runs",
        json!({"batch_id": batch, "package_type_id": pt, "planned_volume": 60.0}),
    )
    .await;
    assert_eq!(run.status, StatusCode::CREATED, "{}", run.body);
    let run = run.body["id"].as_str().unwrap().to_owned();
    let path = format!("/packaging-runs/{run}/lines");

    let bad = post(&w, &path, json!({"quantity": 0, "lot_code": " "})).await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", bad.body);
    let too_much = post(&w, &path, json!({"quantity": 2, "volume_l": 600.0})).await;
    assert_eq!(
        too_much.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        too_much.body
    );
    let blind = call_as(
        &w,
        w.other,
        "POST",
        &path,
        Some(json!({"quantity": 2})),
        &[("idempotency-key", "line-blind-1")],
    )
    .await;
    assert_eq!(blind.status, StatusCode::FORBIDDEN);

    let line = post(&w, &path, json!({"quantity": 2})).await;
    assert_eq!(line.status, StatusCode::CREATED, "{}", line.body);
    assert_eq!(line.body["volume_l"], 60.0);
    assert_eq!(line.body["batch_id"], json!(batch));
    assert!(!line.body["lot_code"].as_str().unwrap().is_empty());

    let fill = post(
        &w,
        "/containers/fill",
        json!({"packaging_run_line_id": line.body["id"], "container_ids": ids}),
    )
    .await;
    assert_eq!(fill.status, StatusCode::OK, "{}", fill.body);
    let got = get(&w, &format!("/packaging-runs/{run}")).await;
    assert_eq!(got.body["filled_count"], 2);

    sqlx::query("UPDATE batches SET stage = 'cancelled' WHERE id = $1")
        .bind(batch)
        .execute(&pool)
        .await
        .unwrap();
    let closed = post(&w, &path, json!({"quantity": 1})).await;
    assert_eq!(closed.status, StatusCode::CONFLICT, "{}", closed.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn status_by_id_follows_the_scan_rules(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    let (ids, _) = create(&w, pt, 1).await;
    let path = format!("/containers/{}/status", ids[0]);

    let out = post(&w, &path, json!({"status": "out", "note": "Bar"})).await;
    assert_eq!(out.status, StatusCode::OK, "{}", out.body);
    assert_eq!(out.body["status"], "out");
    let filled = post(&w, &path, json!({"status": "filled"})).await;
    assert_eq!(
        filled.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        filled.body
    );
    let blind = call_as(
        &w,
        w.other,
        "POST",
        &path,
        Some(json!({"status": "clean"})),
        &[],
    )
    .await;
    assert_eq!(blind.status, StatusCode::FORBIDDEN);
    let missing = post(
        &w,
        &format!("/containers/{}/status", Uuid::now_v7()),
        json!({"status": "clean"}),
    )
    .await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND, "{}", missing.body);
    let retired = post(&w, &path, json!({"status": "retired"})).await;
    assert_eq!(retired.status, StatusCode::OK, "{}", retired.body);
    let back = post(&w, &path, json!({"status": "clean"})).await;
    assert_eq!(back.status, StatusCode::CONFLICT, "{}", back.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_cip_run_keeps_its_steps(pool: PgPool) {
    let w = container_world(&pool).await;
    let pt = package_type(&pool, w.ws, "Keg 30 L").await;
    let (ids, _) = create(&w, pt, 1).await;
    let mut body = cip_body("container", &[&ids[0]], "pass");
    body["steps"] = json!([
        {"kind": "pre_rinse", "started_at": "2026-12-03T08:00:00Z",
         "ended_at": "2026-12-03T08:05:00Z"},
        {"kind": "caustic", "started_at": "2026-12-03T08:05:00Z",
         "ended_at": "2026-12-03T08:25:00Z", "temperature": 65.0, "concentration": 2.0}
    ]);
    let done = post(&w, "/cip-runs", body.clone()).await;
    assert_eq!(done.status, StatusCode::CREATED, "{}", done.body);
    assert_eq!(done.body["steps"][1]["kind"], "caustic");
    assert_eq!(done.body["steps"][1]["temperature"], 65.0);

    // A step outside the time of the run is refused.
    body["steps"][1]["ended_at"] = json!("2026-12-03T09:00:00Z");
    let late = post(&w, "/cip-runs", body).await;
    assert_eq!(
        late.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        late.body
    );
    assert_eq!(late.body["errors"][0]["field"], "/steps/1/ended_at");
}
