//! History and restore of every settings resource (W2-RS-23): one table-driven test. For each
//! resource and for workspace/user settings the test creates a record, changes one field twice,
//! lists the history (newest first, cursor paging), restores the oldest entry and asserts the
//! restored value, the grown version number and the new history entry.
//!
//! The setup mirrors `tests/settings.rs` (the closest settings test) and the helpers of
//! `tests/support/mod.rs`. Needs PostgreSQL (`#[sqlx::test]`).

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::too_many_lines,
    dead_code
)]

mod support;

use std::sync::Arc;

use api::redis_client::Redis;
use axum::{
    Router,
    body::Body,
    http::{StatusCode, header},
};
use serde_json::{Map, Value, json};
use sqlx::PgPool;
use support::{FakeAuth, Reply, config, insert_user, insert_workspace, req, send, state_with};
use uuid::Uuid;

struct World {
    app: Router,
    auth: Arc<FakeAuth>,
    admin: Uuid,
    ws: Uuid,
}

const ALL: &[&str] = &["recipe.view", "settings.equipment", "workspace.manage"];

async fn world(pool: &PgPool) -> World {
    let admin = Uuid::now_v7();
    let ws = Uuid::now_v7();
    insert_user(pool, admin).await;
    insert_workspace(pool, ws).await;
    let auth = Arc::new(FakeAuth::default());
    auth.add(admin, ws, ALL);
    let state = state_with(
        pool,
        Redis::disabled(),
        auth.clone(),
        config("postgres://unused"),
    )
    .await;
    World {
        app: api::router(state),
        auth,
        admin,
        ws,
    }
}

async fn call(
    w: &World,
    method: &str,
    path: &str,
    user: Uuid,
    body: Option<Value>,
    extra: &[(&str, &str)],
) -> Reply {
    // User settings live under `/v1/me`; every other resource is workspace-scoped.
    let url = match path.strip_prefix("/me") {
        Some(rest) => format!("/v1/me{rest}"),
        None => format!("/v1/workspaces/{}{path}", w.ws),
    };
    let mut b = req(method, &url, Some(user));
    for (k, v) in extra {
        b = b.header(*k, *v);
    }
    let request = match body {
        Some(v) => {
            let ct = if method == "PATCH" {
                "application/merge-patch+json"
            } else {
                "application/json"
            };
            b.header(header::CONTENT_TYPE, ct)
                .body(Body::from(v.to_string()))
                .unwrap()
        }
        None => b.body(Body::empty()).unwrap(),
    };
    send(&w.app, request).await
}

async fn post(w: &World, path: &str, body: Value) -> Reply {
    let key = Uuid::now_v7().to_string();
    call(
        w,
        "POST",
        path,
        w.admin,
        Some(body),
        &[("idempotency-key", &key)],
    )
    .await
}

async fn patch(w: &World, path: &str, body: Value) -> Reply {
    call(w, "PATCH", path, w.admin, Some(body), &[]).await
}

async fn get(w: &World, path: &str) -> Reply {
    call(w, "GET", path, w.admin, None, &[]).await
}

fn one(key: &str, value: Value) -> Value {
    let mut m = Map::new();
    m.insert(key.to_owned(), value);
    Value::Object(m)
}

/// Compare two JSON values. Numeric values compare by value, because `serde_json` keeps `80` and
/// `80.0` distinct. Other values compare with strict equality.
fn assert_number_eq(actual: &Value, expected: &Value, label: &str) {
    match (actual.as_f64(), expected.as_f64()) {
        (Some(a), Some(e)) => assert!((a - e).abs() < f64::EPSILON, "{label}: {a} != {e}"),
        _ => assert_eq!(actual, expected, "{label}"),
    }
}

struct Case {
    label: &'static str,
    base: &'static str,
    settings: bool,
    create: Option<Value>,
    field: &'static str,
    first: Value,
    second: Value,
    restored: Value,
}

fn cases() -> Vec<Case> {
    vec![
        Case {
            label: "equipment",
            base: "/equipment",
            settings: false,
            create: Some(
                json!({"name": "Brewhouse", "batch_volume_l": 20.0, "efficiency_pct": 72.0}),
            ),
            field: "efficiency_pct",
            first: json!(80.0),
            second: json!(85.0),
            restored: json!(72.0),
        },
        Case {
            label: "mash profile",
            base: "/mash-profiles",
            settings: false,
            create: Some(json!({"name": "Base mash"})),
            field: "name",
            first: json!("Mash one"),
            second: json!("Mash two"),
            restored: json!("Base mash"),
        },
        Case {
            label: "fermentation profile",
            base: "/fermentation-profiles",
            settings: false,
            create: Some(json!({"name": "Base ferm"})),
            field: "name",
            first: json!("Ferm one"),
            second: json!("Ferm two"),
            restored: json!("Base ferm"),
        },
        Case {
            label: "water profile",
            base: "/water-profiles",
            settings: false,
            create: Some(json!({"name": "Tap", "kind": "source", "calcium_mg_l": 50.0})),
            field: "calcium_mg_l",
            first: json!(60.0),
            second: json!(70.0),
            restored: json!(50.0),
        },
        Case {
            label: "carbonation profile",
            base: "/carbonation-profiles",
            settings: false,
            create: Some(json!({"name": "Bottle", "method": "priming", "target_co2_vols": 2.4})),
            field: "target_co2_vols",
            first: json!(2.6),
            second: json!(2.8),
            restored: json!(2.4),
        },
        Case {
            label: "vessel",
            base: "/vessels",
            settings: false,
            create: Some(json!({"code": "FV-1", "kind": "fermenter", "capacity_l": 30.0})),
            field: "capacity_l",
            first: json!(35.0),
            second: json!(40.0),
            restored: json!(30.0),
        },
        Case {
            label: "workspace settings",
            base: "/settings",
            settings: true,
            create: None,
            field: "unit_system",
            first: json!("metric"),
            second: json!("us"),
            restored: Value::Null,
        },
        Case {
            label: "user settings",
            base: "/me/settings",
            settings: true,
            create: None,
            field: "temperature_unit",
            first: json!("fahrenheit"),
            second: json!("celsius"),
            restored: Value::Null,
        },
    ]
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn w2_history_restore_table(pool: PgPool) {
    let w = world(&pool).await;
    for case in cases() {
        let Case {
            label,
            base,
            settings,
            create,
            field,
            first,
            second,
            restored,
        } = case;

        // Create the record (resources) or read the singleton (settings).
        let (record_path, base_version) = if settings {
            let g = get(&w, base).await;
            assert_eq!(g.status, StatusCode::OK, "{label}: {}", g.body);
            (base.to_owned(), g.body["version"].as_i64().unwrap())
        } else {
            let r = post(&w, base, create.unwrap()).await;
            assert_eq!(r.status, StatusCode::CREATED, "{label}: {}", r.body);
            let id = r.body["id"].as_str().unwrap().to_owned();
            let v = r.body["version"].as_i64().unwrap();
            (format!("{base}/{id}"), v)
        };

        // Change one field twice.
        let p1 = patch(&w, &record_path, one(field, first.clone())).await;
        assert_eq!(
            p1.status,
            StatusCode::OK,
            "{label} first change: {}",
            p1.body
        );
        let p2 = patch(&w, &record_path, one(field, second.clone())).await;
        assert_eq!(
            p2.status,
            StatusCode::OK,
            "{label} second change: {}",
            p2.body
        );

        // History, newest first.
        let history_path = format!("{record_path}/history");
        let h = get(&w, &history_path).await;
        assert_eq!(h.status, StatusCode::OK, "{label} history: {}", h.body);
        let items = h.body["items"].as_array().unwrap();
        assert_eq!(items.len(), 2, "{label} history rows");
        assert!(
            items[0]["record_version"].as_i64().unwrap()
                > items[1]["record_version"].as_i64().unwrap(),
            "{label} newest first"
        );
        let newest_prev = items[0]["previous_value"]
            .as_object()
            .unwrap()
            .get(field)
            .cloned()
            .unwrap_or(Value::Null);
        assert_number_eq(&newest_prev, &first, &format!("{label} newest previous"));
        let oldest_prev = items[1]["previous_value"]
            .as_object()
            .unwrap()
            .get(field)
            .cloned()
            .unwrap_or(Value::Null);
        assert_number_eq(&oldest_prev, &restored, &format!("{label} oldest previous"));

        // Cursor paging on the same two rows.
        let page1 = get(&w, &format!("{history_path}?limit=1")).await;
        assert_eq!(page1.body["items"].as_array().unwrap().len(), 1);
        let cursor = page1.body["next_cursor"].as_str().unwrap().to_owned();
        let page2 = get(&w, &format!("{history_path}?limit=1&cursor={cursor}")).await;
        assert_eq!(
            page2.body["items"].as_array().unwrap().len(),
            1,
            "{label} second page"
        );
        assert_eq!(
            page2.body["items"][0]["record_version"].as_i64().unwrap(),
            base_version + 1,
            "{label} cursor order"
        );

        // Restore the oldest entry.
        let hid = items[1]["id"].as_str().unwrap().to_owned();
        let r = call(
            &w,
            "POST",
            &format!("{record_path}/history/{hid}/restore"),
            w.admin,
            None,
            &[],
        )
        .await;
        assert_eq!(r.status, StatusCode::OK, "{label} restore: {}", r.body);
        assert_eq!(
            r.body["version"].as_i64().unwrap(),
            base_version + 3,
            "{label} version grew"
        );
        if settings {
            let settings = r.body["settings"].as_object().unwrap();
            assert!(settings.get(field).is_none(), "{label} key removed");
        } else {
            assert_number_eq(
                &r.body[field],
                &restored,
                &format!("{label} restored value"),
            );
        }

        // The restore wrote a new history entry.
        let h2 = get(&w, &history_path).await;
        let items2 = h2.body["items"].as_array().unwrap();
        assert_eq!(items2.len(), 3, "{label} post-restore rows");
        assert_eq!(
            items2[0]["record_version"].as_i64().unwrap(),
            base_version + 3,
            "{label} restore row version"
        );
        let restore_prev = items2[0]["previous_value"]
            .as_object()
            .unwrap()
            .get(field)
            .cloned()
            .unwrap_or(Value::Null);
        assert_number_eq(&restore_prev, &second, &format!("{label} restore previous"));
    }
}
