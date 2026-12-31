//! E42 audit read endpoint: scoped safe projection, filters and keyset paging.
//! Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod support;

use std::sync::Arc;

use api::{
    pagination::{Cursor, SortSpec},
    redis_client::Redis,
};
use axum::{Router, body::Body, http::StatusCode};
use chrono::{DateTime, SecondsFormat, Utc};
use sqlx::PgPool;
use support::{FakeAuth, config, insert_user, insert_workspace, req, send, state_with};
use uuid::Uuid;

struct World {
    pool: PgPool,
    app: Router,
    ws: Uuid,
    user: Uuid,
}

async fn world(pool: PgPool, permissions: &[&str]) -> World {
    let (ws, user) = (Uuid::now_v7(), Uuid::now_v7());
    insert_workspace(&pool, ws).await;
    insert_user(&pool, user).await;
    let auth = Arc::new(FakeAuth::default());
    auth.add(user, ws, permissions);
    let state = state_with(&pool, Redis::disabled(), auth, config("postgres://unused")).await;
    World {
        app: api::build(state, Router::new()),
        pool,
        ws,
        user,
    }
}

struct AuditSeed<'a> {
    ws: Uuid,
    seq: i64,
    created_at: DateTime<Utc>,
    action: &'a str,
    record_kind: &'a str,
    actor_id: Option<Uuid>,
    record_id: Option<Uuid>,
}

/// Inserts one audit row. The `#[sqlx::test]` role bypasses RLS and grants, as the shared
/// fixtures already rely on.
async fn insert_audit(pool: &PgPool, seed: AuditSeed<'_>) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO audit_log
            (id, workspace_id, seq, created_at, actor_kind, actor_id,
             action, record_kind, record_id, prev_hash, hash)
         VALUES ($1, $2, $3, $4, 'user', $5, $6, $7, $8, $9, $9)",
    )
    .bind(id)
    .bind(seed.ws)
    .bind(seed.seq)
    .bind(seed.created_at)
    .bind(seed.actor_id)
    .bind(seed.action)
    .bind(seed.record_kind)
    .bind(seed.record_id)
    .bind(vec![0_u8; 32])
    .execute(pool)
    .await
    .unwrap();
    id
}

fn at(secs: i64) -> DateTime<Utc> {
    DateTime::<Utc>::from_timestamp(secs, 0).unwrap()
}

fn rfc3339(value: DateTime<Utc>) -> String {
    value.to_rfc3339_opts(SecondsFormat::Secs, true)
}

async fn get(w: &World, query: &str) -> support::Reply {
    let uri = format!("/v1/workspaces/{}/audit-entries{}", w.ws, query);
    send(
        &w.app,
        req("GET", &uri, Some(w.user)).body(Body::empty()).unwrap(),
    )
    .await
}

fn ids(reply: &support::Reply) -> Vec<String> {
    reply.body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|item| item["id"].as_str().unwrap().to_owned())
        .collect()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn audit_requires_workspace_manage(pool: PgPool) {
    let w = world(pool, &[]).await;
    let r = get(&w, "").await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn audit_empty_list(pool: PgPool) {
    let w = world(pool, &["workspace.manage"]).await;
    let r = get(&w, "").await;
    assert_eq!(r.status, StatusCode::OK);
    assert!(ids(&r).is_empty());
    assert!(r.body["next_cursor"].is_null());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn audit_serves_safe_scoped_projection(pool: PgPool) {
    let w = world(pool, &["workspace.manage"]).await;
    let actor = Uuid::now_v7();
    let record = Uuid::now_v7();

    let visible = insert_audit(
        &w.pool,
        AuditSeed {
            ws: w.ws,
            seq: 1,
            created_at: at(1_700_000_000),
            action: "recipe.approve",
            record_kind: "recipe",
            actor_id: Some(actor),
            record_id: Some(record),
        },
    )
    .await;
    // An action outside the first projection stays hidden.
    insert_audit(
        &w.pool,
        AuditSeed {
            ws: w.ws,
            seq: 2,
            created_at: at(1_700_000_001),
            action: "user.login",
            record_kind: "user",
            actor_id: Some(actor),
            record_id: Some(record),
        },
    )
    .await;
    // A missing actor or a missing record stays hidden.
    insert_audit(
        &w.pool,
        AuditSeed {
            ws: w.ws,
            seq: 3,
            created_at: at(1_700_000_002),
            action: "recipe.archive",
            record_kind: "recipe",
            actor_id: None,
            record_id: Some(record),
        },
    )
    .await;
    insert_audit(
        &w.pool,
        AuditSeed {
            ws: w.ws,
            seq: 4,
            created_at: at(1_700_000_003),
            action: "recipe.archive",
            record_kind: "recipe",
            actor_id: Some(actor),
            record_id: None,
        },
    )
    .await;

    let r = get(&w, "").await;
    assert_eq!(r.status, StatusCode::OK);
    let list = r.body["items"].as_array().unwrap();
    assert_eq!(list.len(), 1);
    let item = &list[0];
    assert_eq!(item["id"].as_str(), Some(visible.to_string().as_str()));
    assert_eq!(
        item["actor"]["id"].as_str(),
        Some(actor.to_string().as_str())
    );
    assert_eq!(item["actor"]["display_name"].as_str(), Some(""));
    assert_eq!(item["request_id"].as_str(), Some(""));
    assert_eq!(item["action"].as_str(), Some("recipe.approve"));
    assert_eq!(item["summary"].as_str(), Some("recipe.approve"));
    assert_eq!(item["resource_type"].as_str(), Some("recipe"));
    assert_eq!(
        item["resource_id"].as_str(),
        Some(record.to_string().as_str())
    );
    for key in [
        "reason",
        "previous_value",
        "new_value",
        "prev_hash",
        "hash",
        "actor_name",
        "actor_email",
        "seq",
    ] {
        assert!(item.get(key).is_none(), "unexpected field: {key}");
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn audit_isolates_workspaces(pool: PgPool) {
    let w = world(pool, &["workspace.manage"]).await;
    let actor = Uuid::now_v7();
    let record = Uuid::now_v7();

    let mine = insert_audit(
        &w.pool,
        AuditSeed {
            ws: w.ws,
            seq: 1,
            created_at: at(1_700_000_000),
            action: "recipe.approve",
            record_kind: "recipe",
            actor_id: Some(actor),
            record_id: Some(record),
        },
    )
    .await;

    let other_ws = Uuid::now_v7();
    insert_workspace(&w.pool, other_ws).await;
    insert_audit(
        &w.pool,
        AuditSeed {
            ws: other_ws,
            seq: 1,
            created_at: at(1_700_000_001),
            action: "recipe.approve",
            record_kind: "recipe",
            actor_id: Some(actor),
            record_id: Some(record),
        },
    )
    .await;

    let r = get(&w, "").await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(ids(&r), vec![mine.to_string()]);
}

/// Inserts an OAuth client and returns its row id.
async fn insert_client(pool: &PgPool, name: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO oauth_clients (id, client_id, kind, client_name, redirect_uris)
         VALUES ($1, $2, 'dcr', $3, ARRAY['https://agent.example/cb'])",
    )
    .bind(id)
    .bind(id.to_string())
    .bind(name)
    .execute(pool)
    .await
    .unwrap();
    id
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn audit_shows_channel_and_client_of_connected_apps(pool: PgPool) {
    let w = world(pool, &["workspace.manage"]).await;
    let other_ws = Uuid::now_v7();
    insert_workspace(&w.pool, other_ws).await;
    let mcp = insert_client(&w.pool, "Agent One").await;
    let open = insert_client(&w.pool, "Sync Tool").await;
    let foreign = insert_client(&w.pool, "Other Workspace Agent").await;

    // (workspace, seq, action, channel, client)
    let rows = [
        (w.ws, 1_i64, "oauth.grant", "app", Some(mcp)),
        (w.ws, 2, "oauth.write", "mcp", Some(mcp)),
        (w.ws, 3, "oauth.write", "api", Some(open)),
        (w.ws, 4, "oauth.grant_revoke", "app", Some(open)),
        (w.ws, 5, "oauth.refresh_reuse", "app", Some(open)),
        (w.ws, 6, "mcp.switch", "app", None),
        (w.ws, 7, "recipe.approve", "app", None),
        (other_ws, 1, "oauth.write", "mcp", Some(foreign)),
    ];
    for (ws, seq, action, via, client) in rows {
        sqlx::query(
            "INSERT INTO audit_log
                (id, workspace_id, seq, created_at, actor_kind, actor_id, action, record_kind,
                 record_id, prev_hash, hash, via, oauth_client_id)
             VALUES ($1, $2, $3, $4, 'user', $5, $6, 'recipe', $7, $8, $8, $9, $10)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(seq)
        .bind(at(1_700_000_000 + seq))
        .bind(w.user)
        .bind(action)
        .bind(Uuid::now_v7())
        .bind(vec![0_u8; 32])
        .bind(via)
        .bind(client)
        .execute(&w.pool)
        .await
        .unwrap();
    }

    let r = get(&w, "").await;
    assert_eq!(r.status, StatusCode::OK);
    let got: Vec<(&str, &str, Option<&str>)> = r.body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|item| {
            (
                item["action"].as_str().unwrap(),
                item["via"].as_str().unwrap(),
                item["client_name"].as_str(),
            )
        })
        .collect();
    assert_eq!(
        got,
        vec![
            ("recipe.approve", "app", None),
            ("mcp.switch", "app", None),
            ("oauth.refresh_reuse", "app", Some("Sync Tool")),
            ("oauth.grant_revoke", "app", Some("Sync Tool")),
            ("oauth.write", "api", Some("Sync Tool")),
            ("oauth.write", "mcp", Some("Agent One")),
            ("oauth.grant", "app", Some("Agent One")),
        ]
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn audit_filters(pool: PgPool) {
    let w = world(pool, &["workspace.manage"]).await;
    let u1 = Uuid::now_v7();
    let u2 = Uuid::now_v7();
    let rec_a = Uuid::now_v7();
    let rec_b = Uuid::now_v7();
    let rec_c = Uuid::now_v7();
    let base = 1_700_000_000_i64;

    let a = insert_audit(
        &w.pool,
        AuditSeed {
            ws: w.ws,
            seq: 1,
            created_at: at(base + 10),
            action: "recipe.approve",
            record_kind: "recipe",
            actor_id: Some(u1),
            record_id: Some(rec_a),
        },
    )
    .await;
    let b = insert_audit(
        &w.pool,
        AuditSeed {
            ws: w.ws,
            seq: 2,
            created_at: at(base + 20),
            action: "recipe.archive",
            record_kind: "recipe",
            actor_id: Some(u2),
            record_id: Some(rec_b),
        },
    )
    .await;
    let c = insert_audit(
        &w.pool,
        AuditSeed {
            ws: w.ws,
            seq: 3,
            created_at: at(base + 30),
            action: "recipe.approve",
            record_kind: "batch",
            actor_id: Some(u1),
            record_id: Some(rec_c),
        },
    )
    .await;

    let r = get(&w, &format!("?actor_id={u1}")).await;
    assert_eq!(ids(&r), vec![c.to_string(), a.to_string()]);

    let r = get(&w, "?action=recipe.archive").await;
    assert_eq!(ids(&r), vec![b.to_string()]);

    let r = get(&w, "?resource_type=batch").await;
    assert_eq!(ids(&r), vec![c.to_string()]);

    let r = get(&w, &format!("?resource_id={rec_b}")).await;
    assert_eq!(ids(&r), vec![b.to_string()]);

    let from = rfc3339(at(base + 20));
    let to = rfc3339(at(base + 31));
    let r = get(&w, &format!("?from={from}&to={to}")).await;
    assert_eq!(ids(&r), vec![c.to_string(), b.to_string()]);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn audit_cursor_paging_is_stable(pool: PgPool) {
    let w = world(pool, &["workspace.manage"]).await;
    let actor = Uuid::now_v7();
    let record = Uuid::now_v7();

    let mut inserted = Vec::new();
    for n in 0_i64..5 {
        // Three rows share a timestamp and span a page boundary at limit 2.
        let created_at = at(1_700_000_000 + n / 3);
        let id = insert_audit(
            &w.pool,
            AuditSeed {
                ws: w.ws,
                seq: n + 1,
                created_at,
                action: "recipe.approve",
                record_kind: "recipe",
                actor_id: Some(actor),
                record_id: Some(record),
            },
        )
        .await;
        inserted.push((created_at, id));
    }
    inserted.sort_unstable();
    let expected: Vec<String> = inserted
        .iter()
        .rev()
        .map(|(_, id)| id.to_string())
        .collect();

    let mut query = "?limit=2".to_owned();
    let mut seen: Vec<String> = Vec::new();
    loop {
        let r = get(&w, &query).await;
        assert_eq!(r.status, StatusCode::OK);
        seen.extend(ids(&r));
        match r.body["next_cursor"].as_str() {
            Some(cursor) if !cursor.is_empty() => {
                let sort = SortSpec {
                    field: "created_at",
                    descending: true,
                };
                let decoded = Cursor::decode(cursor, &sort).expect("shared audit cursor");
                let last = r.body["items"].as_array().unwrap().last().unwrap();
                assert_eq!(decoded.key, last["occurred_at"]);
                assert_eq!(decoded.id.to_string(), last["id"].as_str().unwrap());
                query = format!("?limit=2&cursor={cursor}");
            }
            _ => break,
        }
    }

    assert_eq!(seen, expected);
    let mut deduped = seen.clone();
    deduped.sort();
    deduped.dedup();
    assert_eq!(deduped.len(), seen.len(), "no duplicate rows across pages");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn audit_rejects_invalid_inputs(pool: PgPool) {
    let w = world(pool, &["workspace.manage"]).await;

    for query in ["?limit=0", "?limit=201"] {
        let r = get(&w, query).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "query {query}");
    }

    let sort = SortSpec {
        field: "created_at",
        descending: true,
    };
    let wrong_sort = SortSpec {
        descending: false,
        ..sort.clone()
    };
    let invalid_timestamp = Cursor {
        key: serde_json::json!("bad time"),
        id: Uuid::now_v7(),
    };
    for cursor in [
        "garbage".to_owned(),
        invalid_timestamp.encode(&sort),
        Cursor {
            key: serde_json::json!(at(1_700_000_000)),
            id: Uuid::now_v7(),
        }
        .encode(&wrong_sort),
    ] {
        let r = get(&w, &format!("?cursor={cursor}")).await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST);
        assert_eq!(r.body["code"], "malformed_request");
        assert_eq!(r.body["errors"][0]["field"], "cursor");
        assert_eq!(r.body["errors"][0]["code"], "invalid_cursor");
    }

    let from = rfc3339(at(1_700_000_100));
    let to = rfc3339(at(1_700_000_000));
    let r = get(&w, &format!("?from={from}&to={to}")).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
}
