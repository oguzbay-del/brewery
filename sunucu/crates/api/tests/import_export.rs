//! Endpoint tests of T2.26: recipe import (`BeerXML`, `BeerJSON`, Brewfather) with the mapping
//! decisions and the calculated values, the safety limits, and the export job rules. Needs
//! PostgreSQL (`#[sqlx::test]`); the engine runs in process. The files the worker writes are
//! tested in `crates/worker/tests/export.rs`.

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::too_many_lines,
    clippy::float_cmp
)]

mod domain;
mod support;

use axum::{body::Body, http::StatusCode};
use domain::{World, call_as, get, ipa, post, published_recipe, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::{Reply, req, send};
use uuid::Uuid;

const BEERXML: &str = include_str!("../../interchange/tests/fixtures/sample.beerxml");
const BREWFATHER: &str = include_str!("../../interchange/tests/fixtures/brewfather.json");
const BSMX: &str = include_str!("../../interchange/tests/fixtures/bsmx/recipe.bsmx");
const BOMB: &str = include_str!("../../interchange/tests/fixtures/xml_bomb.xml");
const XXE: &str = include_str!("../../interchange/tests/fixtures/xml_external_entity.xml");

async fn exporter_world(pool: &PgPool) -> World {
    let w = world(pool).await;
    let mut perms: Vec<&str> = domain::ALL.to_vec();
    perms.push("reports.export");
    w.auth.add(w.admin, w.ws, &perms);
    w
}

async fn upload(w: &World, query: &str, body: Vec<u8>) -> Reply {
    let request = req(
        "POST",
        &format!("/v1/workspaces/{}/imports{query}", w.ws),
        Some(w.admin),
    )
    .body(Body::from(body))
    .unwrap();
    send(&w.app, request).await
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn beerxml_import_shows_source_and_calculated_values(pool: PgPool) {
    let w = exporter_world(&pool).await;
    let up = upload(&w, "?file_name=sample.beerxml", BEERXML.as_bytes().to_vec()).await;
    assert_eq!(up.status, StatusCode::CREATED, "{}", up.body);
    assert_eq!(up.body["format"], "beerxml");
    assert_eq!(up.body["status"], "parsed");
    assert_eq!(up.body["recipes"][0]["name"], "Test Pale & Hoppy");
    assert_eq!(up.body["recipes"][0]["source"]["og_sg"], 1.052);
    assert_eq!(up.body["recipes"][0]["lines"], json!([2, 2, 1, 1]));
    let id = up.body["id"].as_str().unwrap().to_owned();

    // A library ingredient with the same name as a line is matched.
    let m = post(
        &w,
        "/ingredients",
        json!({"kind": "fermentable", "name": "test pale malt",
               "detail": {"grain_type": "grain", "yield_pct": 79.0, "color_srm": 2.0}}),
    )
    .await;
    assert_eq!(m.status, StatusCode::CREATED, "{}", m.body);

    let apply = post(&w, &format!("/imports/{id}/apply"), json!({})).await;
    assert_eq!(apply.status, StatusCode::CREATED, "{}", apply.body);
    let r = &apply.body["recipes"][0];
    assert_eq!(r["source"]["og_sg"], 1.052);
    let calc = &r["calculated"];
    assert!(calc.is_object(), "no calculated values: {}", apply.body);
    let og = calc["og_sg"].as_f64().unwrap();
    assert!((1.03..1.08).contains(&og), "og {og}");
    assert!(calc["ibu"].as_f64().unwrap() > 10.0);
    assert!(calc["color_srm"].as_f64().unwrap() > 1.0);

    // The decisions are saved in the import source.
    let d = &apply.body["mapping_decisions"];
    assert_eq!(d["recipes"][0]["equipment"]["decision"], "created");
    let matches = d["recipes"][0]["ingredients"].as_array().unwrap();
    let malt = matches
        .iter()
        .find(|m| m["name"] == "Test Pale Malt")
        .unwrap();
    assert_eq!(malt["decision"], "matched");
    let hop = matches.iter().find(|m| m["name"] == "Test Hop A").unwrap();
    assert_eq!(hop["decision"], "kept_file_values");
    let stored = get(&w, &format!("/imports/{id}")).await;
    assert_eq!(stored.body["status"], "applied");
    assert_eq!(stored.body["mapping_decisions"]["format"], "beerxml");

    // The recipe exists with a draft that holds the lines and the targets.
    let recipe_id = r["recipe_id"].as_str().unwrap();
    let rec = get(&w, &format!("/recipes/{recipe_id}")).await;
    assert_eq!(rec.status, StatusCode::OK, "{}", rec.body);
    let v = get(
        &w,
        &format!("/recipe-versions/{}", r["version_id"].as_str().unwrap()),
    )
    .await;
    assert_eq!(v.body["fermentables"].as_array().unwrap().len(), 2);
    assert_eq!(v.body["target_og_sg"], 1.052);

    // A second apply is refused.
    let again = post(&w, &format!("/imports/{id}/apply"), json!({})).await;
    assert_eq!(again.status, StatusCode::CONFLICT, "{}", again.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn brewfather_import_creates_recipe_and_equipment(pool: PgPool) {
    let w = exporter_world(&pool).await;
    let up = upload(&w, "?format=brewfather", BREWFATHER.as_bytes().to_vec()).await;
    assert_eq!(up.status, StatusCode::CREATED, "{}", up.body);
    assert_eq!(up.body["format"], "brewfather");
    assert_eq!(up.body["recipes"][0]["source"]["ibu"], 55.0);
    let id = up.body["id"].as_str().unwrap();
    let apply = post(&w, &format!("/imports/{id}/apply"), json!({})).await;
    assert_eq!(apply.status, StatusCode::CREATED, "{}", apply.body);
    assert!(apply.body["recipes"][0]["equipment_id"].is_string());
    let eq: i64 = sqlx::query_scalar("SELECT count(*) FROM equipment WHERE name = 'Test Rig'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(eq, 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn bsmx_import_shows_source_and_calculated_values(pool: PgPool) {
    let w = exporter_world(&pool).await;
    // The format is detected from the content.
    let up = upload(&w, "?file_name=recipe.bsmx", BSMX.as_bytes().to_vec()).await;
    assert_eq!(up.status, StatusCode::CREATED, "{}", up.body);
    assert_eq!(up.body["format"], "beersmith");
    assert_eq!(up.body["recipes"][0]["name"], "Imperial Coffee Stout");
    assert_eq!(up.body["recipes"][0]["lines"], json!([6, 3, 1, 0]));
    let id = up.body["id"].as_str().unwrap().to_owned();
    let apply = post(&w, &format!("/imports/{id}/apply"), json!({})).await;
    assert_eq!(apply.status, StatusCode::CREATED, "{}", apply.body);
    let r = &apply.body["recipes"][0];
    assert_eq!(r["source"]["og_sg"], 1.1);
    assert_eq!(r["source"]["ibu"], 60.0);
    assert_eq!(r["source"]["srm"], 10.0);
    let calc = &r["calculated"];
    assert!(calc.is_object(), "no calculated values: {}", apply.body);
    assert!(calc["og_sg"].as_f64().unwrap() > 1.0);
    assert!(calc["ibu"].as_f64().unwrap() > 10.0);
    assert!(calc["color_srm"].as_f64().unwrap() > 1.0);
    let d = &apply.body["mapping_decisions"];
    assert_eq!(d["format"], "beersmith");
    let stored = get(&w, &format!("/imports/{id}")).await;
    assert_eq!(stored.body["mapping_decisions"]["format"], "beersmith");

    // An explicit format value works, and an attack is rejected for the format.
    let up = upload(&w, "?format=bsmx", BSMX.as_bytes().to_vec()).await;
    assert_eq!(up.status, StatusCode::CREATED, "{}", up.body);
    let attack =
        "<Selections><Data><Recipe><F_R_NAME>&xxe;</F_R_NAME></Recipe></Data></Selections>";
    let r = upload(&w, "?format=bsmx", attack.as_bytes().to_vec()).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "xml_entity_not_allowed");
    let r = upload(&w, "?format=bsmx", XXE.as_bytes().to_vec()).await;
    assert_eq!(r.body["errors"][0]["code"], "xml_doctype_not_allowed");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn beerjson_import_round_trips_a_beerxml_file(pool: PgPool) {
    let w = exporter_world(&pool).await;
    let doc = interchange::beerxml::parse(BEERXML.as_bytes()).unwrap();
    let json_file = interchange::beerjson::write(&doc.recipes);
    let up = upload(&w, "", json_file.into_bytes()).await;
    assert_eq!(up.status, StatusCode::CREATED, "{}", up.body);
    assert_eq!(up.body["format"], "beerjson");
    assert_eq!(up.body["recipes"][0]["source"]["og_sg"], 1.052);
    assert_eq!(up.body["recipes"][0]["lines"], json!([2, 2, 1, 1]));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn unsafe_xml_and_big_files_are_rejected(pool: PgPool) {
    let w = exporter_world(&pool).await;
    for (file, code) in [
        (BOMB, "xml_doctype_not_allowed"),
        (XXE, "xml_doctype_not_allowed"),
    ] {
        let r = upload(&w, "?format=beerxml", file.as_bytes().to_vec()).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["code"], code);
    }
    let r = upload(
        &w,
        "?format=beerxml",
        b"<RECIPES><RECIPE><NAME>&xxe;</NAME></RECIPE></RECIPES>".to_vec(),
    )
    .await;
    assert_eq!(r.body["errors"][0]["code"], "xml_entity_not_allowed");
    // Larger than the 8 MiB limit of the route.
    let big = vec![b' '; 9 * 1024 * 1024];
    let r = upload(&w, "?format=beerxml", big).await;
    assert_eq!(r.status, StatusCode::PAYLOAD_TOO_LARGE, "{}", r.body);
    // Nothing was stored.
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM import_sources")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(n, 0);
    let r = upload(&w, "?format=beerxml", b"not xml at all".to_vec()).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn import_needs_the_edit_permission(pool: PgPool) {
    let w = exporter_world(&pool).await;
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    let request = req(
        "POST",
        &format!("/v1/workspaces/{}/imports", w.ws),
        Some(w.other),
    )
    .body(Body::from(BEERXML))
    .unwrap();
    assert_eq!(send(&w.app, request).await.status, StatusCode::FORBIDDEN);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn full_export_is_limited_to_one_per_day_but_batch_export_is_not(pool: PgPool) {
    let w = exporter_world(&pool).await;
    let (recipe, version) = published_recipe(&w, ipa()).await;
    let batch = post(
        &w,
        "/batches",
        json!({"recipe_version_id": version, "name": "Export batch"}),
    )
    .await;
    assert_eq!(batch.status, StatusCode::CREATED, "{}", batch.body);
    let batch_id = batch.body["id"].as_str().unwrap().to_owned();

    let first = post(
        &w,
        "/exports",
        json!({"scope": "workspace", "format": "zip"}),
    )
    .await;
    assert_eq!(first.status, StatusCode::ACCEPTED, "{}", first.body);
    assert_eq!(first.body["status"], "queued");
    let second = post(
        &w,
        "/exports",
        json!({"scope": "workspace", "format": "zip"}),
    )
    .await;
    assert_eq!(
        second.status,
        StatusCode::TOO_MANY_REQUESTS,
        "{}",
        second.body
    );
    assert!(second.headers.contains_key("retry-after"));
    assert_eq!(second.body["errors"][0]["code"], "full_export_once_per_day");

    // A batch export (also a date range) works after the full export, as often as needed.
    for _ in 0..3 {
        let b = post(
            &w,
            "/exports",
            json!({"scope": "batch", "scope_id": batch_id, "format": "csv",
                   "from": "2026-01-01T00:00:00Z", "to": "2026-12-31T00:00:00Z"}),
        )
        .await;
        assert_eq!(b.status, StatusCode::ACCEPTED, "{}", b.body);
    }
    let r = post(
        &w,
        "/exports",
        json!({"scope": "recipe", "scope_id": recipe, "format": "beerjson"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::ACCEPTED, "{}", r.body);
    let got = get(&w, &format!("/exports/{}", r.body["id"].as_str().unwrap())).await;
    assert_eq!(got.status, StatusCode::OK);
    assert!(got.body["download"].is_null());

    // A failed full export does not block a new one; another user has their own allowance.
    sqlx::query("UPDATE export_jobs SET status = 'failed' WHERE scope = 'workspace'")
        .execute(&pool)
        .await
        .unwrap();
    let retry = post(
        &w,
        "/exports",
        json!({"scope": "workspace", "format": "zip"}),
    )
    .await;
    assert_eq!(retry.status, StatusCode::ACCEPTED, "{}", retry.body);
    let mut perms: Vec<&str> = domain::ALL.to_vec();
    perms.push("reports.export");
    w.auth.add(w.other, w.ws, &perms);
    let other = call_as(
        &w,
        w.other,
        "POST",
        "/exports",
        Some(json!({"scope": "workspace", "format": "zip"})),
        &[],
    )
    .await;
    assert_eq!(other.status, StatusCode::ACCEPTED, "{}", other.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn export_requests_are_validated(pool: PgPool) {
    let w = exporter_world(&pool).await;
    for body in [
        json!({"scope": "nope", "format": "zip"}),
        json!({"scope": "workspace", "format": "csv"}),
        json!({"scope": "recipe", "format": "beerjson"}),
        json!({"scope": "recipe", "scope_id": uuid::Uuid::now_v7(), "format": "beerjson"}),
        json!({"scope": "batch", "scope_id": uuid::Uuid::now_v7(), "format": "beerxml"}),
        json!({"scope": "workspace", "format": "zip", "from": "2026-01-01T00:00:00Z"}),
    ] {
        let r = post(&w, "/exports", body.clone()).await;
        assert_eq!(
            r.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{body}: {}",
            r.body
        );
    }
    // Without the permission.
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    let r = call_as(
        &w,
        w.other,
        "POST",
        "/exports",
        Some(json!({"scope": "workspace", "format": "zip"})),
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let _: Value = r.body;
}

// --- report runs (#1602) -------------------------------------------------------------------

fn summary_run(from: &str, to: &str, format: &str) -> Value {
    json!({"definition_id": "production-summary", "format": format,
           "parameters": {"from": from, "to": to}})
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn report_definitions_list_only_the_production_summary(pool: PgPool) {
    let w = exporter_world(&pool).await;
    let r = get(&w, "/report-definitions").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(
        r.body,
        json!({"items": [{"id": "production-summary", "kind": "dashboard",
            "title": "Production summary",
            "parameters": [{"name": "from", "type": "date", "required": true},
                           {"name": "to", "type": "date", "required": true}],
            "formats": ["json", "csv"]}]})
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn report_run_is_queued_and_returns_widgets_when_done(pool: PgPool) {
    let w = exporter_world(&pool).await;
    let r = post(
        &w,
        "/report-runs",
        summary_run("2026-01-01", "2026-12-31", "json"),
    )
    .await;
    assert_eq!(r.status, StatusCode::ACCEPTED, "{}", r.body);
    assert_eq!(r.body["definition_id"], "production-summary");
    assert_eq!(r.body["format"], "json");
    assert_eq!(r.body["status"], "queued");
    assert!(r.body["widgets"].is_null());
    assert!(r.body["download"].is_null());
    let id = r.body["id"].as_str().unwrap().to_owned();
    assert_eq!(
        r.headers["location"].to_str().unwrap(),
        format!("/v1/workspaces/{}/report-runs/{id}", w.ws)
    );

    // The job is in the export queue with the definition and the parameters.
    let (scope, params): (String, Value) =
        sqlx::query_as("SELECT scope, params FROM export_jobs WHERE id = $1::uuid")
            .bind(&id)
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(scope, "report");
    assert_eq!(
        params,
        json!({"definition_id": "production-summary",
               "parameters": {"from": "2026-01-01", "to": "2026-12-31"}})
    );

    let queued = get(&w, &format!("/report-runs/{id}")).await;
    assert_eq!(queued.status, StatusCode::OK, "{}", queued.body);
    assert_eq!(queued.body["status"], "queued");

    // The worker finishes the run (tested in `crates/worker/tests/export.rs`).
    let widgets = json!([{"id": "batch_count", "kind": "metric", "title": "Batches", "value": 2}]);
    sqlx::query(
        "UPDATE export_jobs SET status = 'done', result = $2, size_bytes = 10, \
         expires_at = now() + interval '1 day' WHERE id = $1::uuid",
    )
    .bind(&id)
    .bind(&widgets)
    .execute(&pool)
    .await
    .unwrap();
    let done = get(&w, &format!("/report-runs/{id}")).await;
    assert_eq!(done.status, StatusCode::OK, "{}", done.body);
    assert_eq!(done.body["status"], "done");
    assert_eq!(done.body["widgets"], widgets);
    assert_eq!(done.body["size_bytes"], 10);

    // A report run is not an export job.
    let as_export = get(&w, &format!("/exports/{id}")).await;
    assert_eq!(
        as_export.status,
        StatusCode::NOT_FOUND,
        "{}",
        as_export.body
    );
    // An export job is not a report run.
    let (recipe, _) = published_recipe(&w, ipa()).await;
    let e = post(
        &w,
        "/exports",
        json!({"scope": "recipe", "scope_id": recipe, "format": "json"}),
    )
    .await;
    assert_eq!(e.status, StatusCode::ACCEPTED, "{}", e.body);
    let e_id = e.body["id"].as_str().unwrap();
    let as_run = get(&w, &format!("/report-runs/{e_id}")).await;
    assert_eq!(as_run.status, StatusCode::NOT_FOUND, "{}", as_run.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn report_run_requests_are_validated(pool: PgPool) {
    let w = exporter_world(&pool).await;
    let cases = [
        (
            json!({"definition_id": "nope", "format": "json",
                   "parameters": {"from": "2026-01-01", "to": "2026-01-31"}}),
            "/definition_id",
        ),
        (
            json!({"definition_id": "regulatory-ttb", "format": "json",
                   "parameters": {"from": "2026-01-01", "to": "2026-01-31"}}),
            "/definition_id",
        ),
        (summary_run("2026-01-01", "2026-01-31", "pdf"), "/format"),
        (summary_run("2026-01-01", "2026-01-31", "zip"), "/format"),
        (
            json!({"definition_id": "production-summary", "format": "json",
                   "parameters": {"to": "2026-01-31"}}),
            "/parameters/from",
        ),
        (
            json!({"definition_id": "production-summary", "format": "json",
                   "parameters": {"from": "2026-01-01", "to": null}}),
            "/parameters/to",
        ),
        (
            summary_run("01/02/2026", "2026-01-31", "json"),
            "/parameters/from",
        ),
        (
            summary_run("2026-01-01", "2026-02-30", "json"),
            "/parameters/to",
        ),
        (
            json!({"definition_id": "production-summary", "format": "json",
                   "parameters": {"from": 20_260_101, "to": "2026-01-31"}}),
            "/parameters/from",
        ),
        (
            summary_run("2026-02-01", "2026-01-31", "json"),
            "/parameters/from",
        ),
        (
            json!({"definition_id": "production-summary", "format": "json",
                   "parameters": {"from": "2026-01-01", "to": "2026-01-31", "site": "x"}}),
            "/parameters/site",
        ),
        (
            json!({"definition_id": "production-summary", "format": "json",
                   "parameters": ["2026-01-01"]}),
            "/parameters",
        ),
    ];
    for (body, pointer) in cases {
        let r = post(&w, "/report-runs", body.clone()).await;
        assert_eq!(
            r.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{body}: {}",
            r.body
        );
        assert_eq!(r.body["errors"][0]["field"], pointer, "{body}: {}", r.body);
    }
    // The same day as `from` and `to` is a valid range.
    let one_day = post(
        &w,
        "/report-runs",
        summary_run("2026-03-01", "2026-03-01", "csv"),
    )
    .await;
    assert_eq!(one_day.status, StatusCode::ACCEPTED, "{}", one_day.body);
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM export_jobs WHERE scope = 'report'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(count, 1, "an invalid request queued a run");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn report_run_of_another_workspace_or_missing_is_not_found(pool: PgPool) {
    let w = exporter_world(&pool).await;
    let missing = get(&w, &format!("/report-runs/{}", uuid::Uuid::now_v7())).await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND, "{}", missing.body);

    let other_ws = uuid::Uuid::now_v7();
    support::insert_workspace(&pool, other_ws).await;
    let foreign = uuid::Uuid::now_v7();
    sqlx::query(
        "INSERT INTO export_jobs (id, workspace_id, scope, format, params) \
         VALUES ($1, $2, 'report', 'json', $3)",
    )
    .bind(foreign)
    .bind(other_ws)
    .bind(json!({"definition_id": "production-summary",
                 "parameters": {"from": "2026-01-01", "to": "2026-01-31"}}))
    .execute(&pool)
    .await
    .unwrap();
    let r = get(&w, &format!("/report-runs/{foreign}")).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn report_operations_need_the_export_permission(pool: PgPool) {
    let w = exporter_world(&pool).await;
    let run = post(
        &w,
        "/report-runs",
        summary_run("2026-01-01", "2026-01-31", "json"),
    )
    .await;
    assert_eq!(run.status, StatusCode::ACCEPTED, "{}", run.body);
    let id = run.body["id"].as_str().unwrap().to_owned();

    // `other` has every domain permission except `reports.export`.
    w.auth.add(w.other, w.ws, domain::ALL);
    let list = call_as(&w, w.other, "GET", "/report-definitions", None, &[]).await;
    assert_eq!(list.status, StatusCode::FORBIDDEN, "{}", list.body);
    let key = uuid::Uuid::now_v7().to_string();
    let create = call_as(
        &w,
        w.other,
        "POST",
        "/report-runs",
        Some(summary_run("2026-01-01", "2026-01-31", "json")),
        &[("idempotency-key", &key)],
    )
    .await;
    assert_eq!(create.status, StatusCode::FORBIDDEN, "{}", create.body);
    let read = call_as(&w, w.other, "GET", &format!("/report-runs/{id}"), None, &[]).await;
    assert_eq!(read.status, StatusCode::FORBIDDEN, "{}", read.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_user_can_change_the_ingredient_of_a_line(pool: PgPool) {
    let w = exporter_world(&pool).await;
    let ingredient = |kind: &'static str, name: &'static str, detail: Value| json!({"kind": kind, "name": name, "detail": detail});
    let malt = post(
        &w,
        "/ingredients",
        ingredient(
            "fermentable",
            "Test Pale Malt",
            json!({"grain_type": "grain", "yield_pct": 79.0, "color_srm": 2.0}),
        ),
    )
    .await;
    let other = post(
        &w,
        "/ingredients",
        ingredient(
            "hop",
            "My own hop",
            json!({"alpha_pct": 9.0, "form": "pellet"}),
        ),
    )
    .await;
    assert_eq!(other.status, StatusCode::CREATED, "{}", other.body);
    let (malt, hop) = (malt.body["id"].clone(), other.body["id"].clone());

    let up = upload(&w, "", BEERXML.as_bytes().to_vec()).await;
    assert_eq!(up.status, StatusCode::CREATED, "{}", up.body);
    let id = up.body["id"].as_str().unwrap().to_owned();
    let line = |body: &Value, name: &str| {
        body["recipes"][0]["matches"]
            .as_array()
            .unwrap()
            .iter()
            .find(|m| m["name"] == name)
            .unwrap()
            .clone()
    };
    let matched = line(&up.body, "Test Pale Malt");
    assert_eq!(matched["section"], "fermentables");
    assert_eq!(matched["ingredient_id"], malt);
    assert_eq!(matched["ingredient_name"], "Test Pale Malt");
    assert_eq!(matched["decision"], "matched");
    let unmatched = line(&up.body, "Test Hop A");
    assert!(unmatched["ingredient_id"].is_null(), "{unmatched}");
    assert_eq!(unmatched["decision"], "kept_file_values");
    let read = get(&w, &format!("/imports/{id}")).await;
    assert_eq!(read.body["recipes"], up.body["recipes"]);

    // Wrong choices are refused and create nothing.
    let choose = |section: &str, index: i64, ingredient: &Value| {
        json!({"recipes": [{"index": 0, "ingredients": [
            {"section": section, "index": index, "ingredient_id": ingredient}]}]})
    };
    let at = unmatched["index"].as_i64().unwrap();
    for (body, field) in [
        (choose("grains", 0, &malt), "section"),
        (choose("hops", 99, &hop), "index"),
        // A malt is not a hop.
        (choose("hops", at, &malt), "ingredient_id"),
        (choose("hops", at, &json!(Uuid::now_v7())), "ingredient_id"),
    ] {
        let r = post(&w, &format!("/imports/{id}/apply"), body).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(
            r.body["errors"][0]["field"],
            format!("/recipes/0/ingredients/0/{field}"),
            "{}",
            r.body
        );
    }
    let recipes = get(&w, "/recipes").await;
    assert_eq!(recipes.body["items"], json!([]));

    // An ingredient of another workspace is not visible.
    let foreign = exporter_world(&pool).await;
    let theirs = post(
        &foreign,
        "/ingredients",
        ingredient(
            "hop",
            "Foreign hop",
            json!({"alpha_pct": 4.0, "form": "pellet"}),
        ),
    )
    .await;
    assert_eq!(theirs.status, StatusCode::CREATED, "{}", theirs.body);
    let r = post(
        &w,
        &format!("/imports/{id}/apply"),
        choose("hops", at, &theirs.body["id"]),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);

    // One line gets another ingredient, one loses its link, the rest keeps the preview.
    let body = json!({"recipes": [{"index": 0, "ingredients": [
        {"section": "hops", "index": at, "ingredient_id": hop},
        {"section": "fermentables", "index": matched["index"], "ingredient_id": null}]}]});
    let apply = post(&w, &format!("/imports/{id}/apply"), body).await;
    assert_eq!(apply.status, StatusCode::CREATED, "{}", apply.body);
    let decisions = apply.body["mapping_decisions"]["recipes"][0]["ingredients"]
        .as_array()
        .unwrap();
    let decision =
        |name: &str| decisions.iter().find(|m| m["name"] == name).unwrap()["decision"].clone();
    assert_eq!(decision("Test Hop A"), "chosen_by_user");
    assert_eq!(decision("Test Pale Malt"), "unlinked_by_user");
    let version = apply.body["recipes"][0]["version_id"].as_str().unwrap();
    let v = get(&w, &format!("/recipe-versions/{version}")).await;
    let chosen = &v.body["hops"][usize::try_from(at).unwrap()];
    assert_eq!(chosen["ingredient_id"], hop);
    assert_eq!(chosen["name"], "My own hop");
    let malt_line = &v.body["fermentables"][0];
    assert!(malt_line["ingredient_id"].is_null(), "{malt_line}");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_apply_links_the_record_that_the_preview_showed(pool: PgPool) {
    let w = exporter_world(&pool).await;
    let malt = |manufacturer: &str| {
        json!({"kind": "fermentable", "name": "Test Pale Malt", "manufacturer": manufacturer,
            "detail": {"grain_type": "grain", "yield_pct": 79.0, "color_srm": 2.0}})
    };
    let first = post(&w, "/ingredients", malt("First Maltings")).await;
    assert_eq!(first.status, StatusCode::CREATED, "{}", first.body);
    let up = upload(&w, "", BEERXML.as_bytes().to_vec()).await;
    assert_eq!(up.status, StatusCode::CREATED, "{}", up.body);
    let lines = up.body["recipes"][0]["matches"].as_array().unwrap().clone();
    let shown = lines
        .iter()
        .find(|m| m["name"] == "Test Pale Malt")
        .unwrap();
    assert_eq!(shown["ingredient_id"], first.body["id"]);
    assert_eq!(shown["ingredient_manufacturer"], "First Maltings");
    assert_eq!(shown["decision"], "matched");

    // A second record with the same name exists only after the preview, and it has a hop name too.
    let second = post(&w, "/ingredients", malt("Second Maltings")).await;
    assert_eq!(second.status, StatusCode::CREATED, "{}", second.body);
    let hop = post(
        &w,
        "/ingredients",
        json!({"kind": "hop", "name": "Test Hop A",
            "detail": {"alpha_pct": 9.0, "form": "pellet"}}),
    )
    .await;
    assert_eq!(hop.status, StatusCode::CREATED, "{}", hop.body);
    let sent: Vec<_> = lines
        .iter()
        .map(|m| {
            json!({"section": m["section"], "index": m["index"],
                "ingredient_id": m["ingredient_id"]})
        })
        .collect();
    let id = up.body["id"].as_str().unwrap();
    let apply = post(
        &w,
        &format!("/imports/{id}/apply"),
        json!({"recipes": [{"index": 0, "ingredients": sent}]}),
    )
    .await;
    assert_eq!(apply.status, StatusCode::CREATED, "{}", apply.body);
    let decisions = apply.body["mapping_decisions"]["recipes"][0]["ingredients"]
        .as_array()
        .unwrap()
        .clone();
    let of = |name: &str| decisions.iter().find(|m| m["name"] == name).unwrap();
    assert_eq!(of("Test Pale Malt")["ingredient_id"], first.body["id"]);
    assert_eq!(of("Test Pale Malt")["decision"], "matched_first_of_many");
    // The user saw no record for the hop: no link, although one exists now.
    assert!(of("Test Hop A")["ingredient_id"].is_null(), "{decisions:?}");
    assert_eq!(of("Test Hop A")["decision"], "unlinked_by_user");
}
