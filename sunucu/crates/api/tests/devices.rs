//! Device intake end to end (T2.25): register and pair a device with the API, send an iSpindel
//! request to `ingest`, the worker consumer writes the measurement, and the SSE stream shows it.
//! A key rotation makes the old address stop working. Needs PostgreSQL, Redis-free, and NATS
//! (`NATS_URL`, compose default `nats://127.0.0.1:4222`); the engine runs in process.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use std::{sync::Arc, time::Duration};

use async_nats::jetstream;
use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header},
};
use domain::{ALL, World, call_as, get, ipa, post, published_recipe, world};
use events::{consumer, relay};
use http_body_util::BodyExt;
use ingest::IngestState;
use serde_json::{Value, json};
use sqlx::{PgPool, postgres::PgPoolOptions};
use tokio::sync::watch;
use tower::ServiceExt;
use uuid::Uuid;

fn nats_url() -> String {
    std::env::var("NATS_URL").unwrap_or_else(|_| "nats://127.0.0.1:4222".to_owned())
}

struct Stack {
    ingest: Router,
    sse: Router,
    worker: PgPool,
    js: jetstream::Context,
    ingest_pool: PgPool,
    stop: watch::Sender<bool>,
    task: tokio::task::JoinHandle<()>,
}

async fn stack(w: &World) -> Stack {
    let mut perms: Vec<&str> = ALL.to_vec();
    perms.push("devices.manage");
    w.auth.add(w.admin, w.ws, &perms);
    let client = events::connect(&nats_url()).await.unwrap();
    let js = jetstream::new(client);
    events::ensure_streams(&js, 1).await.unwrap();
    let ingest_pool = support::app_pool(&w.pool).await;
    let worker = PgPoolOptions::new()
        .max_connections(4)
        .after_connect(|conn, _| {
            Box::pin(async move {
                sqlx::query("SET ROLE app_worker").execute(conn).await?;
                Ok(())
            })
        })
        .connect_with((*w.pool.connect_options()).clone())
        .await
        .unwrap();
    let state = support::state_with(
        &w.pool,
        api::redis_client::Redis::disabled(),
        w.auth.clone(),
        support::config("postgres://unused"),
    )
    .await
    .with_events(js.clone());
    let ingest = ingest::router_with(IngestState {
        pool: ingest_pool.clone(),
        apple: ingest::jws::JwsVerifier::apple(),
        bundle_id: None,
        apple_environment: "Production".to_owned(),
        apple_product_ids: Vec::new(),
        apple_product_plans: std::collections::HashMap::new(),
        web_payment: None,
        github_secret: None,
    });
    let (stop, rx) = watch::channel(false);
    let task = tokio::spawn(consumer::run(
        worker.clone(),
        js.clone(),
        consumer::ConsumerConfig::new(
            &format!("dev-{}", Uuid::now_v7().simple()),
            &events::workspace_filter(w.ws),
        ),
        Arc::new(devices::apply::ReadingHandler),
        async move {
            let mut rx = rx;
            let _ = rx.wait_for(|s| *s).await;
        },
    ));
    Stack {
        ingest,
        sse: api::router(state),
        worker,
        js,
        ingest_pool,
        stop,
        task,
    }
}

impl Stack {
    async fn relay(&self) {
        relay::run_once(&self.worker, &self.js, 100).await.unwrap();
    }

    async fn send(&self, path: &str, body: &str) -> (StatusCode, Value) {
        let r = self
            .ingest
            .clone()
            .oneshot(
                Request::post(path)
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(body.to_owned()))
                    .unwrap(),
            )
            .await
            .unwrap();
        let status = r.status();
        let bytes = r.into_body().collect().await.unwrap().to_bytes();
        (
            status,
            serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        )
    }

    async fn finish(self) {
        let _ = self.stop.send(true);
        let _ = self.task.await;
        let _ = &self.ingest_pool;
    }
}

struct Sse {
    body: Body,
    buf: String,
}

impl Sse {
    async fn open(app: &Router, ws: Uuid, user: Uuid) -> Self {
        let r = app
            .clone()
            .oneshot(
                Request::get(format!("/v1/workspaces/{ws}/events"))
                    .header(header::AUTHORIZATION, format!("Bearer {user}"))
                    .header("X-Forwarded-For", "10.0.0.1")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(r.status(), StatusCode::OK);
        Self {
            body: r.into_body(),
            buf: String::new(),
        }
    }

    async fn next(&mut self, wait: Duration) -> Option<String> {
        loop {
            while let Some(pos) = self.buf.find("\n\n") {
                let block = self.buf[..pos].to_owned();
                self.buf.drain(..pos + 2);
                if !block.trim_start().starts_with(':') {
                    return Some(block);
                }
            }
            let frame = tokio::time::timeout(wait, self.body.frame()).await.ok()??;
            if let Ok(data) = frame.unwrap().into_data() {
                self.buf.push_str(std::str::from_utf8(&data).unwrap());
            }
        }
    }
}

fn field<'a>(block: &'a str, name: &str) -> Option<&'a str> {
    block
        .lines()
        .find_map(|l| l.strip_prefix(&format!("{name}: ")))
}

async fn device_measurements(pool: &PgPool, device: &str) -> Vec<(String, f64, String)> {
    sqlx::query_as(
        "SELECT kind, value, source FROM measurements WHERE device_id = $1::uuid ORDER BY kind",
    )
    .bind(device)
    .fetch_all(pool)
    .await
    .unwrap()
}

async fn wait_for_measurements(s: &Stack, pool: &PgPool, device: &str, n: usize) {
    for _ in 0..100 {
        s.relay().await;
        if device_measurements(pool, device).await.len() >= n {
            return;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    panic!("measurements did not arrive");
}

const ISPINDEL: &str = r#"{"name":"iSpindel000","ID":1234,"token":"unused","angle":40.1,
    "temperature":20.5,"temp_units":"C","battery":4.05,"gravity":1.0123,"interval":900,"RSSI":-70}"#;

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn ispindel_reading_becomes_a_measurement_and_an_sse_event(pool: PgPool) {
    let w = world(&pool).await;
    let s = stack(&w).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let batch = post(&w, "/batches", json!({"recipe_version_id": version})).await;
    assert_eq!(batch.status, StatusCode::CREATED, "{}", batch.body);
    let batch_id = batch.body["id"].as_str().unwrap().to_owned();

    // Register and pair. The key shows once; the list never shows it.
    let created = call_as(
        &w,
        w.admin,
        "POST",
        "/devices",
        Some(json!({"kind": "ispindel", "name": "Green iSpindel", "batch_id": batch_id})),
        &[],
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED, "{}", created.body);
    let device_id = created.body["id"].as_str().unwrap().to_owned();
    let key = created.body["ingest_key"].as_str().unwrap().to_owned();
    assert_eq!(created.body["ingest_path"], format!("/v1/ingest/{key}"));
    assert_eq!(created.body["batch_id"], batch_id);
    let list = get(&w, "/devices").await;
    assert_eq!(list.body["items"].as_array().unwrap().len(), 1);
    assert!(!list.body.to_string().contains(&key));
    assert!(get(&w, &format!("/devices/{device_id}")).await.body["ingest_key"].is_null());

    let mut sse = Sse::open(&s.sse, w.ws, w.admin).await;

    // Out-of-range values are rejected and write nothing.
    let (status, body) = s
        .send(
            &format!("/v1/ingest/{key}"),
            r#"{"temperature":20.5,"gravity":0.5}"#,
        )
        .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
    assert_eq!(body["issues"][0]["field"], "gravity");
    let (status, _) = s.send(&format!("/v1/ingest/{key}"), "not json").await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    let stored: i64 =
        sqlx::query_scalar("SELECT count(*) FROM external_events WHERE source = 'device'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(stored, 0);

    // The real reading.
    let (status, body) = s.send(&format!("/v1/ingest/{key}"), ISPINDEL).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    wait_for_measurements(&s, &pool, &device_id, 4).await;
    let rows = device_measurements(&pool, &device_id).await;
    let kinds: Vec<&str> = rows.iter().map(|r| r.0.as_str()).collect();
    assert_eq!(kinds, ["battery_v", "sg", "signal_dbm", "temp_c"]);
    assert!(rows.iter().all(|r| r.2 == "device"));
    assert!((rows[1].1 - 1.0123).abs() < 1e-9);
    let last: Option<chrono::DateTime<chrono::Utc>> =
        sqlx::query_scalar("SELECT last_data_at FROM devices WHERE id = $1::uuid")
            .bind(&device_id)
            .fetch_one(&pool)
            .await
            .unwrap();
    assert!(last.is_some());

    // The SSE client sees the measurement of the batch.
    let mut seen = None;
    for _ in 0..20 {
        s.relay().await;
        let Some(block) = sse.next(Duration::from_millis(500)).await else {
            continue;
        };
        if field(&block, "event") == Some("batch.measurement_added") {
            seen = Some(block);
            break;
        }
    }
    let block = seen.expect("batch.measurement_added reaches SSE");
    let data: Value = serde_json::from_str(field(&block, "data").unwrap()).unwrap();
    assert_eq!(data["entity"]["kind"], "batch");
    assert_eq!(data["entity"]["id"], batch_id);

    // The measurement shows in the batch list with source `device`.
    let list = get(&w, &format!("/batches/{batch_id}/measurements")).await;
    assert_eq!(list.body["items"].as_array().unwrap().len(), 4);

    // Rotation: the old key is rejected, the new key works.
    let rotated = call_as(
        &w,
        w.admin,
        "POST",
        &format!("/devices/{device_id}/rotate-key"),
        None,
        &[],
    )
    .await;
    assert_eq!(rotated.status, StatusCode::OK, "{}", rotated.body);
    let new_key = rotated.body["ingest_key"].as_str().unwrap().to_owned();
    assert_ne!(new_key, key);
    let (status, _) = s.send(&format!("/v1/ingest/{key}"), ISPINDEL).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    let (status, _) = s.send(&format!("/v1/ingest/{new_key}"), ISPINDEL).await;
    assert_eq!(status, StatusCode::OK);
    let audits: i64 =
        sqlx::query_scalar("SELECT count(*) FROM audit_log WHERE action = 'device_key.renew'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(audits, 1);

    // Unknown key, and a deleted device.
    let (status, _) = s
        .send(&format!("/v1/ingest/{}", devices::new_key()), ISPINDEL)
        .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    let del = call_as(
        &w,
        w.admin,
        "DELETE",
        &format!("/devices/{device_id}"),
        None,
        &[],
    )
    .await;
    assert_eq!(del.status, StatusCode::NO_CONTENT);
    let (status, _) = s.send(&format!("/v1/ingest/{new_key}"), ISPINDEL).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    s.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn rapt_and_brewfather_formats_and_unpaired_devices(pool: PgPool) {
    let w = world(&pool).await;
    let s = stack(&w).await;
    let make = |kind: &'static str| {
        let w = &w;
        async move {
            let r = call_as(
                w,
                w.admin,
                "POST",
                "/devices",
                Some(json!({"kind": kind, "name": kind})),
                &[],
            )
            .await;
            assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
            (
                r.body["id"].as_str().unwrap().to_owned(),
                r.body["ingest_key"].as_str().unwrap().to_owned(),
            )
        }
    };
    let (rapt_id, rapt_key) = make("rapt").await;
    let (tilt_id, tilt_key) = make("tilt").await;
    let (status, _) = s
        .send(
            &format!("/v1/ingest/{rapt_key}"),
            r#"{"temperature":19.5,"gravity":1048.5,"battery":88,"rssi":-60}"#,
        )
        .await;
    assert_eq!(status, StatusCode::OK);
    // The Brewfather format is the default of a Tilt bridge; a wrong unit is malformed.
    let (status, _) = s
        .send(
            &format!("/v1/ingest/{tilt_key}"),
            r#"{"name":"Tilt","temp":68,"temp_unit":"F","gravity":1.05}"#,
        )
        .await;
    assert_eq!(status, StatusCode::OK);
    let (status, _) = s
        .send(
            &format!("/v1/ingest/{tilt_key}"),
            r#"{"temp":1,"temp_unit":"X"}"#,
        )
        .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    let (status, _) = s
        .send(&format!("/v1/ingest/{tilt_key}/nope"), r#"{"temp":1}"#)
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    // Nobody paired the devices: the readings only set `last_data_at`.
    let mut done: i64 = 0;
    for _ in 0..50 {
        s.relay().await;
        done = sqlx::query_scalar(
            "SELECT count(*) FROM external_events WHERE source = 'device' AND processed_at IS NOT NULL",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        if done == 2 {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    // Without this, the check below passes when the events are never processed.
    assert_eq!(done, 2, "the device events were not processed");
    assert!(device_measurements(&pool, &rapt_id).await.is_empty());
    let last: Option<chrono::DateTime<chrono::Utc>> =
        sqlx::query_scalar("SELECT last_data_at FROM devices WHERE id = $1::uuid")
            .bind(&rapt_id)
            .fetch_one(&pool)
            .await
            .unwrap();
    assert!(last.is_some());
    // The Tilt reading sets the data time of its own device too.
    let tilt_last: Option<chrono::DateTime<chrono::Utc>> =
        sqlx::query_scalar("SELECT last_data_at FROM devices WHERE id = $1::uuid")
            .bind(&tilt_id)
            .fetch_one(&pool)
            .await
            .unwrap();
    assert!(tilt_last.is_some(), "the Tilt device got no data time");
    s.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn device_endpoints_check_permission_and_input(pool: PgPool) {
    let w = world(&pool).await;
    // `world` gives no `devices.manage`: reads work, writes do not.
    let denied = call_as(
        &w,
        w.admin,
        "POST",
        "/devices",
        Some(json!({"kind": "rapt", "name": "x"})),
        &[],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    assert_eq!(get(&w, "/devices").await.status, StatusCode::OK);
    let mut perms: Vec<&str> = ALL.to_vec();
    perms.push("devices.manage");
    w.auth.add(w.admin, w.ws, &perms);
    let bad = call_as(
        &w,
        w.admin,
        "POST",
        "/devices",
        Some(json!({"kind": "toaster", "name": " "})),
        &[],
    )
    .await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY);
    let unknown_batch = call_as(
        &w,
        w.admin,
        "POST",
        "/devices",
        Some(json!({"kind": "rapt", "name": "x", "batch_id": Uuid::now_v7()})),
        &[],
    )
    .await;
    assert_eq!(unknown_batch.status, StatusCode::UNPROCESSABLE_ENTITY);
    let ok = call_as(
        &w,
        w.admin,
        "POST",
        "/devices",
        Some(json!({"kind": "rapt", "name": "x"})),
        &[],
    )
    .await;
    let id = ok.body["id"].as_str().unwrap();
    let renamed = call_as(
        &w,
        w.admin,
        "PATCH",
        &format!("/devices/{id}"),
        Some(
            json!({"name": "Renamed", "calibration": {"schema_version": 1, "gravity_unit": "sg"}}),
        ),
        &[],
    )
    .await;
    assert_eq!(renamed.status, StatusCode::OK, "{}", renamed.body);
    assert_eq!(renamed.body["name"], "Renamed");
    let readonly = call_as(
        &w,
        w.admin,
        "PATCH",
        &format!("/devices/{id}"),
        Some(json!({"kind": "tilt"})),
        &[],
    )
    .await;
    assert_eq!(readonly.status, StatusCode::UNPROCESSABLE_ENTITY);
    // Another workspace cannot see the device.
    let other_ws = Uuid::now_v7();
    support::insert_workspace(&pool, other_ws).await;
    w.auth.add(w.other, other_ws, &perms);
    let r = support::send(
        &w.app,
        support::req(
            "GET",
            &format!("/v1/workspaces/{other_ws}/devices/{id}"),
            Some(w.other),
        )
        .body(Body::empty())
        .unwrap(),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn device_key_ignores_foreign_workspace_and_batch_fields(pool: PgPool) {
    let owner = world(&pool).await;
    let foreign = world(&pool).await;
    let s = stack(&owner).await;
    let (_, owner_version) = published_recipe(&owner, ipa()).await;
    let own_batch = post(
        &owner,
        "/batches",
        json!({"recipe_version_id": owner_version}),
    )
    .await;
    assert_eq!(own_batch.status, StatusCode::CREATED, "{}", own_batch.body);
    let (_, foreign_version) = published_recipe(&foreign, ipa()).await;
    let foreign_batch = post(
        &foreign,
        "/batches",
        json!({"recipe_version_id": foreign_version}),
    )
    .await;
    assert_eq!(
        foreign_batch.status,
        StatusCode::CREATED,
        "{}",
        foreign_batch.body
    );
    let created = call_as(
        &owner,
        owner.admin,
        "POST",
        "/devices",
        Some(
            json!({"kind": "ispindel", "name": "Scoped sensor", "batch_id": own_batch.body["id"]}),
        ),
        &[],
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED, "{}", created.body);
    let device = created.body["id"].as_str().unwrap();
    let key = created.body["ingest_key"].as_str().unwrap();
    let mut reading: Value = serde_json::from_str(ISPINDEL).unwrap();
    reading["workspace_id"] = json!(foreign.ws);
    reading["batch_id"] = foreign_batch.body["id"].clone();
    let (status, body) = s
        .send(&format!("/v1/ingest/{key}"), &reading.to_string())
        .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    wait_for_measurements(&s, &pool, device, 4).await;
    let scopes: Vec<(Uuid, Uuid)> = sqlx::query_as(
        "SELECT workspace_id, batch_id FROM measurements WHERE device_id = $1::uuid",
    )
    .bind(device)
    .fetch_all(&pool)
    .await
    .unwrap();
    let owner_batch: Uuid = own_batch.body["id"].as_str().unwrap().parse().unwrap();
    assert_eq!(scopes.len(), 4);
    assert!(scopes.iter().all(|scope| *scope == (owner.ws, owner_batch)));
    let foreign_count: i64 =
        sqlx::query_scalar("SELECT count(*) FROM measurements WHERE workspace_id = $1")
            .bind(foreign.ws)
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(foreign_count, 0);
    s.finish().await;
}

// --- tests without NATS: the consumer runs `devices::apply::apply` directly -----------------

/// A pool with the role of the worker consumer (`app_worker`).
async fn worker_pool(base: &PgPool) -> PgPool {
    PgPoolOptions::new()
        .max_connections(2)
        .after_connect(|conn, _| {
            Box::pin(async move {
                sqlx::query("SET ROLE app_worker").execute(conn).await?;
                Ok(())
            })
        })
        .connect_with((*base.connect_options()).clone())
        .await
        .unwrap()
}

/// A batch and a device paired with it. Returns (batch id, device id, ingest key).
async fn paired_device(w: &World, kind: &str) -> (String, String, String) {
    let mut perms: Vec<&str> = ALL.to_vec();
    perms.push("devices.manage");
    w.auth.add(w.admin, w.ws, &perms);
    let (_, version) = published_recipe(w, ipa()).await;
    let batch = post(w, "/batches", json!({"recipe_version_id": version})).await;
    assert_eq!(batch.status, StatusCode::CREATED, "{}", batch.body);
    let batch_id = batch.body["id"].as_str().unwrap().to_owned();
    let created = call_as(
        w,
        w.admin,
        "POST",
        "/devices",
        Some(json!({"kind": kind, "name": "Paired", "batch_id": batch_id})),
        &[],
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED, "{}", created.body);
    (
        batch_id,
        created.body["id"].as_str().unwrap().to_owned(),
        created.body["ingest_key"].as_str().unwrap().to_owned(),
    )
}

/// Runs the consumer step for one reading of `device` in `ws`.
async fn apply_reading(
    worker: &PgPool,
    ws: Uuid,
    device: &str,
    readings: &[(&str, f64)],
    at: chrono::DateTime<chrono::Utc>,
) -> u32 {
    let batch = devices::ReadingBatch {
        schema_version: devices::SCHEMA_VERSION,
        device_id: device.parse().unwrap(),
        workspace_id: ws,
        received_at: at,
        device_time: None,
        readings: readings
            .iter()
            .map(|(kind, value)| devices::Reading {
                kind: (*kind).to_owned(),
                value: *value,
            })
            .collect(),
    };
    let mut tx = worker.begin().await.unwrap();
    let n = devices::apply::apply(&mut tx, &batch).await.unwrap();
    tx.commit().await.unwrap();
    n
}

/// #1541: the kinds of the newer device formats are stored and the measurement read endpoint
/// shows them.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn new_device_measurement_kinds_are_stored_and_read(pool: PgPool) {
    let w = world(&pool).await;
    let worker = worker_pool(&pool).await;
    let (batch, device, _) = paired_device(&w, "other").await;
    let values = [
        ("aux_temp_c", 18.5),
        ("ext_temp_c", 4.0),
        ("battery_pct", 88.0),
        ("bpm", 60.0),
    ];
    let at = chrono::Utc::now() - chrono::Duration::minutes(1);
    assert_eq!(apply_reading(&worker, w.ws, &device, &values, at).await, 4);

    for (kind, value) in values {
        let r = get(&w, &format!("/batches/{batch}/measurements?kind={kind}")).await;
        assert_eq!(r.status, StatusCode::OK, "{kind}: {}", r.body);
        let items = r.body["items"].as_array().unwrap();
        assert_eq!(items.len(), 1, "{kind}: {}", r.body);
        assert_eq!(items[0]["kind"], kind);
        assert_eq!(items[0]["value"], value);
        assert_eq!(items[0]["source"], "device");
    }
    // An unknown kind is still refused by the database.
    let bad = sqlx::query(
        "INSERT INTO measurements (id, workspace_id, batch_id, kind, value, measured_at, source)
         VALUES (gen_random_uuid(), $1, $2::uuid, 'humidity_pct', 50, now(), 'manual')",
    )
    .bind(w.ws)
    .bind(&batch)
    .execute(&pool)
    .await;
    assert!(bad.is_err());
}

/// A hard vessel deletion clears its device link and keeps the workspace and device.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn deleting_a_vessel_detaches_its_device(pool: PgPool) {
    let w = world(&pool).await;
    let worker = worker_pool(&pool).await;
    let (_, device, _) = paired_device(&w, "other").await;
    let vessel = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO vessels (id, workspace_id, code, kind, capacity_l)
         VALUES ($1, $2, 'FV-DELETE', 'fermenter', 100)",
    )
    .bind(vessel)
    .bind(w.ws)
    .execute(&pool)
    .await
    .unwrap();
    // Set the existing schema link directly; this test does not depend on API pairing.
    sqlx::query("UPDATE devices SET batch_id = NULL, vessel_id = $2 WHERE id = $1::uuid")
        .bind(&device)
        .bind(vessel)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("DELETE FROM vessels WHERE id = $1")
        .bind(vessel)
        .execute(&pool)
        .await
        .unwrap();
    let (workspace, link, deleted): (Uuid, Option<Uuid>, bool) = sqlx::query_as(
        "SELECT workspace_id, vessel_id, deleted_at IS NOT NULL FROM devices WHERE id = $1::uuid",
    )
    .bind(&device)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(workspace, w.ws);
    assert_eq!(link, None);
    assert!(!deleted);
    assert_eq!(
        apply_reading(
            &worker,
            w.ws,
            &device,
            &[("temp_c", 20.0)],
            chrono::Utc::now(),
        )
        .await,
        0,
    );
    assert!(device_measurements(&pool, &device).await.is_empty());
}

async fn test_vessel(pool: &PgPool, ws: Uuid, code: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO vessels (id, workspace_id, code, kind, capacity_l)
         VALUES ($1, $2, $3, 'fermenter', 100)",
    )
    .bind(id)
    .bind(ws)
    .bind(code)
    .execute(pool)
    .await
    .unwrap();
    id
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn vessel_pairing_validates_workspace_and_requires_explicit_target_switch(pool: PgPool) {
    let w = world(&pool).await;
    let (batch, device, _) = paired_device(&w, "other").await;
    let vessel = test_vessel(&pool, w.ws, "FV-PAIR").await;
    let other_ws = Uuid::now_v7();
    support::insert_workspace(&pool, other_ws).await;
    let foreign = test_vessel(&pool, other_ws, "FV-FOREIGN").await;
    for target in [foreign, Uuid::now_v7()] {
        let created = call_as(
            &w,
            w.admin,
            "POST",
            "/devices",
            Some(json!({"kind": "other", "name": "Invalid", "vessel_id": target})),
            &[],
        )
        .await;
        assert_eq!(
            created.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{}",
            created.body
        );
        let patched = call_as(
            &w,
            w.admin,
            "PATCH",
            &format!("/devices/{device}"),
            Some(json!({"batch_id": null, "vessel_id": target})),
            &[],
        )
        .await;
        assert_eq!(
            patched.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{}",
            patched.body
        );
    }
    let both = call_as(
        &w,
        w.admin,
        "POST",
        "/devices",
        Some(json!({"kind": "other", "name": "Both", "batch_id": batch, "vessel_id": vessel})),
        &[],
    )
    .await;
    assert_eq!(both.status, StatusCode::UNPROCESSABLE_ENTITY);
    let implicit = call_as(
        &w,
        w.admin,
        "PATCH",
        &format!("/devices/{device}"),
        Some(json!({"vessel_id": vessel})),
        &[],
    )
    .await;
    assert_eq!(implicit.status, StatusCode::UNPROCESSABLE_ENTITY);
    let switched = call_as(
        &w,
        w.admin,
        "PATCH",
        &format!("/devices/{device}"),
        Some(json!({"batch_id": null, "vessel_id": vessel})),
        &[],
    )
    .await;
    assert_eq!(switched.status, StatusCode::OK, "{}", switched.body);
    assert_eq!(switched.body["vessel_id"], vessel.to_string());
    assert!(switched.body["batch_id"].is_null());
    let implicit_back = call_as(
        &w,
        w.admin,
        "PATCH",
        &format!("/devices/{device}"),
        Some(json!({"batch_id": batch})),
        &[],
    )
    .await;
    assert_eq!(implicit_back.status, StatusCode::UNPROCESSABLE_ENTITY);
    let back = call_as(
        &w,
        w.admin,
        "PATCH",
        &format!("/devices/{device}"),
        Some(json!({"batch_id": batch, "vessel_id": null})),
        &[],
    )
    .await;
    assert_eq!(back.status, StatusCode::OK, "{}", back.body);
    assert!(back.body["vessel_id"].is_null());
    let created = call_as(
        &w,
        w.admin,
        "POST",
        "/devices",
        Some(json!({"kind": "other", "name": "Tank", "vessel_id": vessel})),
        &[],
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED, "{}", created.body);
    assert_eq!(created.body["vessel_id"], vessel.to_string());
    sqlx::query("UPDATE vessels SET deleted_at = now() WHERE id = $1")
        .bind(vessel)
        .execute(&pool)
        .await
        .unwrap();
    let deleted = call_as(
        &w,
        w.admin,
        "PATCH",
        &format!("/devices/{device}"),
        Some(json!({"batch_id": null, "vessel_id": vessel})),
        &[],
    )
    .await;
    assert_eq!(deleted.status, StatusCode::UNPROCESSABLE_ENTITY);
    // A device on a deleted vessel can still change other fields; the stored link is not checked again.
    let renamed = call_as(
        &w,
        w.admin,
        "PATCH",
        &format!("/devices/{}", created.body["id"].as_str().unwrap()),
        Some(json!({"name": "Tank 2"})),
        &[],
    )
    .await;
    assert_eq!(renamed.status, StatusCode::OK, "{}", renamed.body);
    assert_eq!(renamed.body["vessel_id"], vessel.to_string());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn vessel_readings_follow_actual_occupancy_and_stop_after_deletion(pool: PgPool) {
    let w = world(&pool).await;
    let worker = worker_pool(&pool).await;
    let (batch, device, _) = paired_device(&w, "other").await;
    let vessel = test_vessel(&pool, w.ws, "FV-READ").await;
    let paired = call_as(
        &w,
        w.admin,
        "PATCH",
        &format!("/devices/{device}"),
        Some(json!({"batch_id": null, "vessel_id": vessel})),
        &[],
    )
    .await;
    assert_eq!(paired.status, StatusCode::OK, "{}", paired.body);
    let at = chrono::Utc::now() - chrono::Duration::minutes(10);
    let occupancy = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO vessel_occupancies
         (id, workspace_id, batch_id, vessel_id, status, period, volume_l)
         VALUES ($1, $2, $3::uuid, $4, 'planned', tstzrange($5, $6, '[)'), 80)",
    )
    .bind(occupancy)
    .bind(w.ws)
    .bind(&batch)
    .bind(vessel)
    .bind(at)
    .bind(at + chrono::Duration::minutes(5))
    .execute(&pool)
    .await
    .unwrap();
    let values = [("temp_c", 20.0)];
    // A plan is not an actual occupancy.
    assert_eq!(apply_reading(&worker, w.ws, &device, &values, at).await, 0);
    sqlx::query("UPDATE vessel_occupancies SET status = 'actual' WHERE id = $1")
        .bind(occupancy)
        .execute(&pool)
        .await
        .unwrap();
    // The range is half-open. A reading at its upper boundary has no target.
    assert_eq!(
        apply_reading(
            &worker,
            w.ws,
            &device,
            &values,
            at + chrono::Duration::minutes(5)
        )
        .await,
        0
    );
    assert_eq!(apply_reading(&worker, w.ws, &device, &values, at).await, 1);
    let stored: Vec<Uuid> =
        sqlx::query_scalar("SELECT batch_id FROM measurements WHERE device_id = $1::uuid")
            .bind(&device)
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(stored, vec![batch.parse::<Uuid>().unwrap()]);
    sqlx::query("UPDATE vessel_occupancies SET deleted_at = now() WHERE id = $1")
        .bind(occupancy)
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        apply_reading(
            &worker,
            w.ws,
            &device,
            &values,
            at + chrono::Duration::seconds(1)
        )
        .await,
        0
    );
    sqlx::query("UPDATE vessel_occupancies SET deleted_at = NULL WHERE id = $1")
        .bind(occupancy)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE vessels SET deleted_at = now() WHERE id = $1")
        .bind(vessel)
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        apply_reading(
            &worker,
            w.ws,
            &device,
            &values,
            at + chrono::Duration::seconds(2)
        )
        .await,
        0
    );
    let count: i64 =
        sqlx::query_scalar("SELECT count(*) FROM measurements WHERE device_id = $1::uuid")
            .bind(&device)
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(count, 1);
}

/// K50: a second value of the same device and kind in the same minute is a repeat.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn repeated_reading_in_the_same_minute_is_stored_once(pool: PgPool) {
    let w = world(&pool).await;
    let worker = worker_pool(&pool).await;
    let (_, device, _) = paired_device(&w, "other").await;
    let minute = chrono::DurationRound::duration_trunc(
        chrono::Utc::now() - chrono::Duration::minutes(10),
        chrono::Duration::minutes(1),
    )
    .unwrap();
    let at = |seconds| minute + chrono::Duration::seconds(seconds);
    let first = [("sg", 1.050)];
    assert_eq!(
        apply_reading(&worker, w.ws, &device, &first, at(1)).await,
        1
    );
    // The same value again, and a changed value, in the same minute.
    assert_eq!(
        apply_reading(&worker, w.ws, &device, &first, at(2)).await,
        0
    );
    let changed = [("sg", 1.049), ("temp_c", 19.0)];
    assert_eq!(
        apply_reading(&worker, w.ws, &device, &changed, at(59)).await,
        1
    );
    // The next minute is a new reading.
    assert_eq!(
        apply_reading(&worker, w.ws, &device, &first, at(60)).await,
        1
    );
    let stored = device_measurements(&pool, &device).await;
    assert_eq!(stored.len(), 3, "{stored:?}");
}

/// #1890: the repeat check reads one partition through an index and does not scan the table.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn repeat_check_reads_only_the_partition_of_the_reading(pool: PgPool) {
    let w = world(&pool).await;
    let (batch, device, _) = paired_device(&w, "other").await;
    let at = chrono::Utc::now();
    let (from, to) = devices::apply::minute_bounds(at);
    assert!(from <= at && at < to && to - from == chrono::Duration::minutes(1));
    // Without sequential scans the plan shows if the index can be used at all.
    let mut tx = pool.begin().await.unwrap();
    sqlx::query("SET LOCAL enable_seqscan = off")
        .execute(&mut *tx)
        .await
        .unwrap();
    let plan: Vec<String> = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
        "EXPLAIN {}",
        devices::apply::INSERT_READING_SQL
    )))
    .bind(Uuid::now_v7())
    .bind(w.ws)
    .bind(batch.parse::<Uuid>().unwrap())
    .bind("sg")
    .bind(1.05)
    .bind(at)
    .bind(device.parse::<Uuid>().unwrap())
    .bind(from)
    .bind(to)
    .fetch_all(&mut *tx)
    .await
    .unwrap();
    let plan = plan.join("\n");
    let scans = plan.lines().filter(|l| l.contains("Scan")).count();
    assert_eq!(scans, 1, "{plan}");
    let condition = plan.lines().find(|l| l.contains("Index Cond")).unwrap();
    assert!(condition.contains("measured_at"), "{plan}");
}
