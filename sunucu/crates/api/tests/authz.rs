//! End to end tests of T2.13 (ADR-0009 rules 6 and 8): preset roles against the plan's permission
//! matrix, role editing and copying, assignments and scopes, the last-administrator and
//! self-lockout protections, invitations, Home sharing, cost field hiding and audit rows.
//! Needs PostgreSQL (`#[sqlx::test]`), the compose Redis and, for one test, mailpit.

#![allow(clippy::unwrap_used, clippy::expect_used)]
#![allow(clippy::items_after_statements, clippy::too_many_lines)]

mod support;

use std::{collections::BTreeSet, sync::Arc};

use api::{
    ApiConfig, AppState, RequestContext,
    auth::{
        AuthServices,
        email::{Mail, MailError, Mailer, MemoryMailer, SmtpMailer},
    },
    authz::{Permission, Target},
    context::BoxFuture,
    redis_client::Redis,
};
use axum::{
    Json, Router,
    body::Body,
    extract::Path,
    http::{Request, StatusCode, header},
    routing::get,
};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::{Reply, app_pool, redis_url, send};
use uuid::Uuid;

const ORIGIN: &str = "https://app.example.com";

struct World {
    app: Router,
    mail: Arc<MemoryMailer>,
    /// Owner pool, used to give test users a passkey and a fresh second step.
    pool: PgPool,
}

/// Sends every mail to memory and, when set, to a real SMTP relay as well.
struct Tee {
    memory: Arc<MemoryMailer>,
    smtp: Option<SmtpMailer>,
}

impl Mailer for Tee {
    fn send<'a>(&'a self, mail: &'a Mail) -> BoxFuture<'a, Result<(), MailError>> {
        Box::pin(async move {
            self.memory.send(mail).await?;
            if let Some(s) = &self.smtp {
                s.send(mail).await?;
            }
            Ok(())
        })
    }
}

async fn world_with(pool: &PgPool, redis: Redis, smtp: Option<SmtpMailer>) -> World {
    let map: std::collections::HashMap<String, String> = [
        ("DATABASE_URL", "postgres://unused"),
        ("TRUST_FORWARDED_FOR", "true"),
        ("WEB_BASE_URL", ORIGIN),
        ("CSRF_HMAC_KEY", "test-csrf-key-0123456789"),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_owned(), v.to_owned()))
    .collect();
    let cfg = ApiConfig::from_lookup(|n| map.get(n).cloned()).unwrap();
    let app_db = app_pool(pool).await;
    let mail = Arc::new(MemoryMailer::default());
    let tee = Arc::new(Tee {
        memory: mail.clone(),
        smtp,
    });
    let svc = AuthServices::new(app_db.clone(), redis.clone(), cfg.auth.clone(), tee).unwrap();
    let svc = Arc::new(svc);
    let state = AppState::new(app_db, redis, svc.clone(), cfg).with_auth_services(svc.clone());
    // Probe routes stand in for resource endpoints: they show what the authenticator found and
    // how scopes and cost hiding behave.
    let probes = api::authenticated(
        &state,
        Router::new()
            .route(
                "/v1/workspaces/{ws}/probe",
                get(|ctx: RequestContext| async move {
                    Json(json!({"permissions": ctx.permissions, "scoped": ctx.scoped.len()}))
                }),
            )
            .route(
                "/v1/workspaces/{ws}/recipes/{id}/view",
                get(
                    |ctx: RequestContext, Path((_, id)): Path<(Uuid, Uuid)>| async move {
                        ctx.require_for(Permission::RecipeView, &Target::recipe(id))
                            .map(|()| Json(json!({"ok": true})))
                    },
                ),
            )
            .route(
                "/v1/workspaces/{ws}/recipes/{id}/edit",
                get(
                    |ctx: RequestContext, Path((_, id)): Path<(Uuid, Uuid)>| async move {
                        ctx.require_for(Permission::RecipeEdit, &Target::recipe(id))
                            .map(|()| Json(json!({"ok": true})))
                    },
                ),
            )
            .route(
                "/v1/workspaces/{ws}/costs",
                get(|ctx: RequestContext| async move {
                    ctx.redacted_json(
                        &json!({"name": "Malt", "unit_cost": 1.5, "cost_currency": "USD",
                        "lines": [{"kg": 2, "price": 3}]}),
                    )
                    .map(Json)
                }),
            ),
    );
    let app = api::build(state.clone(), probes);
    World {
        app,
        mail,
        pool: pool.clone(),
    }
}

async fn world(pool: &PgPool) -> World {
    world_with(pool, Redis::disabled(), None).await
}

// --- helpers --------------------------------------------------------------------------------

struct User {
    token: String,
    id: Uuid,
}

async fn call(
    w: &World,
    method: &str,
    path: &str,
    token: Option<&str>,
    body: Option<Value>,
    extra: &[(&str, String)],
) -> Reply {
    let mut b = Request::builder()
        .method(method)
        .uri(path)
        .header("x-forwarded-for", Uuid::new_v4().to_string());
    if let Some(t) = token {
        b = b.header(header::AUTHORIZATION, format!("Bearer {t}"));
    }
    for (k, v) in extra {
        b = b.header(*k, v.as_str());
    }
    let req = match body {
        Some(v) => b
            .header(
                header::CONTENT_TYPE,
                if method == "PATCH" {
                    "application/merge-patch+json"
                } else {
                    "application/json"
                },
            )
            .body(Body::from(v.to_string()))
            .unwrap(),
        None => b.body(Body::empty()).unwrap(),
    };
    send(&w.app, req).await
}

async fn get_as(w: &World, path: &str, u: &User) -> Reply {
    call(w, "GET", path, Some(&u.token), None, &[]).await
}

async fn post_as(w: &World, path: &str, u: &User, body: Value) -> Reply {
    let key = ("idempotency-key", Uuid::new_v4().to_string());
    call(w, "POST", path, Some(&u.token), Some(body), &[key]).await
}

async fn delete_as(w: &World, path: &str, u: &User) -> Reply {
    call(w, "DELETE", path, Some(&u.token), None, &[]).await
}

async fn patch_as(w: &World, path: &str, u: &User, version: Option<i64>, body: Value) -> Reply {
    let extra: Vec<_> = version
        .map(|v| ("if-match", format!("\"{v}\"")))
        .into_iter()
        .collect();
    call(w, "PATCH", path, Some(&u.token), Some(body), &extra).await
}

fn unique_email() -> String {
    format!("friend-{}@example.com", Uuid::new_v4().simple())
}

async fn login(w: &World) -> User {
    let email = unique_email();
    let r = call(
        w,
        "POST",
        "/v1/auth/email/start",
        None,
        Some(json!({"email": email, "client": "ios"})),
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::ACCEPTED, "{:?}", r.body);
    let mail = w.mail.sent().into_iter().rfind(|m| m.to == email).unwrap();
    let token = mail.text.split("token=").nth(1).unwrap();
    let token = token.split_whitespace().next().unwrap();
    let r = call(
        w,
        "POST",
        "/v1/auth/email/verify",
        None,
        Some(json!({"token": token, "client": "ios"})),
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    let user = User {
        token: r.body["session"]["token"].as_str().unwrap().to_owned(),
        id: r.body["user"]["id"].as_str().unwrap().parse().unwrap(),
    };
    // Role, member, assignment and invitation changes need a passkey and a fresh second step
    // (ADR-0009 rule 5.3). Every test user holds both unless a test removes the second step.
    sqlx::query(
        "INSERT INTO passkeys (id, user_id, credential_id, public_key) VALUES ($1, $2, $3, $3)",
    )
    .bind(Uuid::now_v7())
    .bind(user.id)
    .bind(Uuid::now_v7().as_bytes().to_vec())
    .execute(&w.pool)
    .await
    .unwrap();
    fresh_step_up(w, &user).await;
    user
}

/// Marks every session of `u` as having passed the second step just now.
async fn fresh_step_up(w: &World, u: &User) {
    sqlx::query("UPDATE sessions SET step_up_at = now() WHERE user_id = $1")
        .bind(u.id)
        .execute(&w.pool)
        .await
        .unwrap();
}

/// Removes the second step of every session of `u` (a stale second step).
async fn stale_step_up(w: &World, u: &User) {
    sqlx::query(
        "UPDATE sessions SET step_up_at = now() - interval '16 minutes' WHERE user_id = $1",
    )
    .bind(u.id)
    .execute(&w.pool)
    .await
    .unwrap();
}

async fn workspace(w: &World, owner: &User, mode: &str) -> Uuid {
    let r = post_as(
        w,
        "/v1/workspaces",
        owner,
        json!({"name": "Brewery", "mode": mode, "region": "us", "country": "US",
               "time_zone": "America/New_York"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    r.body["id"].as_str().unwrap().parse().unwrap()
}

async fn roles(w: &World, ws: Uuid, admin: &User) -> Vec<Value> {
    let r = get_as(w, &format!("/v1/workspaces/{ws}/roles"), admin).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    r.body["items"].as_array().unwrap().clone()
}

fn role_id(roles: &[Value], template: &str) -> Uuid {
    roles
        .iter()
        .find(|r| r["template_key"] == template)
        .unwrap_or_else(|| panic!("role {template}"))["id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap()
}

/// Invites a fresh user with `body` (role and scope), who accepts. Returns the user and the
/// member id.
async fn join(w: &World, ws: Uuid, admin: &User, mut body: Value) -> (User, Uuid) {
    let email = unique_email();
    body["email"] = json!(email);
    let r = post_as(w, &format!("/v1/workspaces/{ws}/invitations"), admin, body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    let guest = login(w).await;
    let r = accept(w, &guest, &token_for(w, &email)).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    let member = r.body["member_id"].as_str().unwrap().parse().unwrap();
    (guest, member)
}

fn token_for(w: &World, email: &str) -> String {
    let mail = w.mail.sent().into_iter().rfind(|m| m.to == email).unwrap();
    let t = mail.text.split("token=").nth(1).unwrap();
    t.split_whitespace().next().unwrap().to_owned()
}

async fn accept(w: &World, u: &User, token: &str) -> Reply {
    call(
        w,
        "POST",
        "/v1/invitations/accept",
        Some(&u.token),
        Some(json!({"token": token})),
        &[],
    )
    .await
}

async fn probe(w: &World, ws: Uuid, u: &User) -> Reply {
    get_as(w, &format!("/v1/workspaces/{ws}/probe"), u).await
}

fn perms_of(r: &Reply) -> BTreeSet<String> {
    r.body["permissions"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p.as_str().unwrap().to_owned())
        .collect()
}

fn code(r: &Reply) -> &str {
    r.body["errors"][0]["code"].as_str().unwrap_or_default()
}

async fn insert_recipe(pool: &PgPool, ws: Uuid, name: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query("INSERT INTO recipes (id, workspace_id, name) VALUES ($1, $2, $3)")
        .bind(id)
        .bind(ws)
        .bind(name)
        .execute(pool)
        .await
        .unwrap();
    id
}

async fn audit_actions(pool: &PgPool, ws: Uuid) -> Vec<String> {
    sqlx::query_scalar("SELECT action FROM audit_log WHERE workspace_id = $1 ORDER BY seq")
        .bind(ws)
        .fetch_all(pool)
        .await
        .unwrap()
}

// --- the matrix -----------------------------------------------------------------------------

/// The plan matrix with the v2 changes (belgeler/urun-kapsami-v2.md section 7); rows are
/// permissions, the string says which roles have it. a admin, b brewmaster, o operator,
/// q quality, d warehouse, v viewer, s saha.
const MATRIX: [(&str, &str); 20] = [
    ("recipe.view", "aboqdv"),
    ("recipe.edit", "ab"),
    ("recipe.approve", "ab"),
    ("batch.plan", "ab"),
    ("batch.record", "abo"),
    ("batch.correct_closed", "abq"),
    ("quality.record", "aboq"),
    ("release.approve", "aq"),
    ("stock.move", "abd"),
    ("cost.view", "ab"),
    ("reports.export", "abqdv"),
    ("settings.equipment", "ab"),
    ("users.manage", "a"),
    // Not in the matrix: administrator only (ADR-0009 rule 8.1).
    ("workspace.manage", "a"),
    ("billing.manage", "a"),
    ("support.grant", "a"),
    ("devices.manage", "a"),
    ("field.view", "abosqdv"),
    ("container.status", "abosd"),
    ("container.manage", "abod"),
];

const MATRIX_ROLES: [(char, &str); 7] = [
    ('a', "admin"),
    ('b', "brewmaster"),
    ('o', "operator"),
    ('q', "quality"),
    ('d', "warehouse"),
    ('v', "viewer"),
    ('s', "saha"),
];

#[sqlx::test(migrations = "../../migrations")]
async fn every_cell_of_the_matrix_holds_for_every_preset_role(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let all = roles(&w, ws, &owner).await;
    assert_eq!(all.len(), 13);

    for (letter, key) in MATRIX_ROLES {
        let (member, _) = join(&w, ws, &owner, json!({"role_id": role_id(&all, key)})).await;
        let probe_reply = probe(&w, ws, &member).await;
        assert_eq!(probe_reply.status, StatusCode::OK);
        let held = perms_of(&probe_reply);
        for (permission, who) in MATRIX {
            assert_eq!(
                held.contains(permission),
                who.contains(letter),
                "{key} x {permission}"
            );
        }
        // Managing users needs `users.manage`: 200 for the administrator, 403 for the rest.
        let r = get_as(&w, &format!("/v1/workspaces/{ws}/roles"), &member).await;
        assert_eq!(
            r.status,
            if letter == 'a' {
                StatusCode::OK
            } else {
                StatusCode::FORBIDDEN
            },
            "{key}"
        );
        for path in ["members", "invitations"] {
            let r = get_as(&w, &format!("/v1/workspaces/{ws}/{path}"), &member).await;
            assert_eq!(r.status == StatusCode::OK, letter == 'a', "{key} {path}");
        }
        // Cost fields are in the response only with `cost.view` (absent, never null).
        let costs = get_as(&w, &format!("/v1/workspaces/{ws}/costs"), &member).await;
        let has = costs.body.get("unit_cost").is_some();
        assert_eq!(has, "ab".contains(letter), "{key} cost field");
        assert_eq!(costs.body["lines"][0].get("price").is_some(), has);
        assert_eq!(costs.body["name"], "Malt");
    }
    // The code's preset table agrees with the independent matrix.
    for (letter, key) in MATRIX_ROLES {
        for (permission, who) in MATRIX {
            let p = Permission::parse(permission).unwrap();
            assert_eq!(
                api::authz::preset(key).unwrap().permissions.contains(&p),
                who.contains(letter),
                "{key} x {permission}"
            );
        }
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn home_workspaces_cannot_list_team_roles(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "home").await;
    let reply = get_as(&w, &format!("/v1/workspaces/{ws}/roles"), &owner).await;
    assert_eq!(
        (
            reply.status,
            reply.body["code"].as_str().unwrap_or_default()
        ),
        (StatusCode::FORBIDDEN, "module_disabled")
    );
}

// --- 403 and 404 ----------------------------------------------------------------------------

#[sqlx::test(migrations = "../../migrations")]
async fn missing_permission_is_403_and_foreign_workspace_records_are_404(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let other_owner = login(&w).await;
    let other_ws = workspace(&w, &other_owner, "business").await;
    let all = roles(&w, ws, &owner).await;
    let other_roles = roles(&w, other_ws, &other_owner).await;

    let (viewer, _) = join(&w, ws, &owner, json!({"role_id": role_id(&all, "viewer")})).await;
    let base = format!("/v1/workspaces/{ws}");
    // A member without `users.manage`: 403 on every management endpoint.
    assert_eq!(
        get_as(&w, &format!("{base}/roles"), &viewer).await.status,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        post_as(
            &w,
            &format!("{base}/roles"),
            &viewer,
            json!({"name": "X", "permissions": []})
        )
        .await
        .status,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        post_as(
            &w,
            &format!("{base}/invitations"),
            &viewer,
            json!({"email": unique_email(), "role_id": role_id(&all, "viewer")})
        )
        .await
        .status,
        StatusCode::FORBIDDEN
    );
    // A stranger sees 404 for everything, as if the workspace did not exist.
    assert_eq!(
        get_as(&w, &format!("{base}/roles"), &other_owner)
            .await
            .status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        probe(&w, ws, &other_owner).await.status,
        StatusCode::NOT_FOUND
    );
    // A role of another workspace is 404 in this one, for reading, copying, editing, deleting.
    let foreign = role_id(&other_roles, "operator");
    let foreign_etag = other_roles
        .iter()
        .find(|r| r["id"] == foreign.to_string())
        .unwrap()["version"]
        .as_i64()
        .unwrap();
    assert_eq!(
        post_as(
            &w,
            &format!("{base}/roles/{foreign}/copy"),
            &owner,
            json!({"name": "Mine"})
        )
        .await
        .status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        patch_as(
            &w,
            &format!("{base}/roles/{foreign}"),
            &owner,
            Some(foreign_etag),
            json!({"name": "Mine"})
        )
        .await
        .status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        delete_as(&w, &format!("{base}/roles/{foreign}"), &owner)
            .await
            .status,
        StatusCode::NOT_FOUND
    );
    // Assigning a foreign role is a validation error, not a leak.
    let owner_member = get_as(&w, &format!("{base}/members"), &owner).await.body["items"][0]["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let r = post_as(
        &w,
        &format!("{base}/members/{owner_member}/assignments"),
        &owner,
        json!({"role_id": foreign}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    // And the other workspace is untouched.
    assert_eq!(roles(&w, other_ws, &other_owner).await.len(), 13);
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_member_list_shows_names_of_its_own_workspace_only(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let roles = roles(&w, ws, &owner).await;
    let body = json!({"role_id": role_id(&roles, "viewer")});
    join(&w, ws, &owner, body).await;
    let other = login(&w).await;
    let other_ws = workspace(&w, &other, "business").await;

    let base = format!("/v1/workspaces/{ws}/members");
    let first = get_as(&w, &base, &owner).await.body["items"][0].clone();
    let owner_id: Uuid = first["user_id"].as_str().unwrap().parse().unwrap();
    let other_list = format!("/v1/workspaces/{other_ws}/members");
    let other_id: Uuid = get_as(&w, &other_list, &other).await.body["items"][0]["user_id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();
    // The owner has a name, the second member has none, the outsider has another name.
    sqlx::query("UPDATE users SET display_name = ''")
        .execute(&pool)
        .await
        .unwrap();
    for (id, name) in [(owner_id, "Ada Brewer"), (other_id, "Outsider")] {
        sqlx::query("UPDATE users SET display_name = $2 WHERE id = $1")
            .bind(id)
            .bind(name)
            .execute(&pool)
            .await
            .unwrap();
    }

    let r = get_as(&w, &base, &owner).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    let items = r.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 2);
    assert_eq!(items[0]["display_name"], "Ada Brewer");
    assert_eq!(items[1]["display_name"], Value::Null);
    assert!(items[1].as_object().unwrap().contains_key("display_name"));
    let text = r.body.to_string();
    assert!(!text.contains("Outsider") && !text.contains('@'), "{text}");

    // The database function gives nothing for a workspace that is not the request workspace.
    let mut tx = pool.begin().await.unwrap();
    sqlx::query("SET LOCAL ROLE app_api")
        .execute(&mut *tx)
        .await
        .unwrap();
    sqlx::query("SELECT set_config('app.workspace_id', $1, true)")
        .bind(ws.to_string())
        .execute(&mut *tx)
        .await
        .unwrap();
    let foreign: i64 = sqlx::query_scalar("SELECT count(*) FROM workspace_member_names($1)")
        .bind(other_ws)
        .fetch_one(&mut *tx)
        .await
        .unwrap();
    assert_eq!(foreign, 0);
}

// --- last administrator and self protection ------------------------------------------------

#[sqlx::test(migrations = "../../migrations")]
async fn the_last_administrator_cannot_be_removed_and_nobody_locks_themselves_out(pool: PgPool) {
    let w = world(&pool).await;
    let a = login(&w).await;
    let ws = workspace(&w, &a, "business").await;
    let base = format!("/v1/workspaces/{ws}");
    let all = roles(&w, ws, &a).await;
    let admin_role = role_id(&all, "admin");
    let members = get_as(&w, &format!("{base}/members"), &a).await.body["items"].clone();
    let a_member = members[0]["id"].as_str().unwrap().to_owned();
    let a_assignment = members[0]["assignments"][0]["id"]
        .as_str()
        .unwrap()
        .to_owned();

    // The only administrator: every way out is refused with `last_admin`.
    let r = delete_as(
        &w,
        &format!("{base}/members/{a_member}/assignments/{a_assignment}"),
        &a,
    )
    .await;
    assert_eq!((r.status, code(&r)), (StatusCode::CONFLICT, "last_admin"));
    let r = patch_as(
        &w,
        &format!("{base}/members/{a_member}"),
        &a,
        None,
        json!({"status": "disabled"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    let r = delete_as(&w, &format!("{base}/members/{a_member}"), &a).await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    let admin_etag = all
        .iter()
        .find(|r| r["id"] == admin_role.to_string())
        .unwrap()["version"]
        .as_i64()
        .unwrap();
    let without: Vec<_> = Permission::ALL
        .iter()
        .filter(|p| **p != Permission::UsersManage)
        .map(|p| p.as_str())
        .collect();
    let r = patch_as(
        &w,
        &format!("{base}/roles/{admin_role}"),
        &a,
        Some(admin_etag),
        json!({"permissions": without}),
    )
    .await;
    assert_eq!((r.status, code(&r)), (StatusCode::CONFLICT, "last_admin"));
    // Nothing changed (the transaction rolled back).
    assert!(perms_of(&probe(&w, ws, &a).await).contains("users.manage"));

    // With a second administrator the first still cannot drop their own `users.manage`.
    let (b, b_member) = join(&w, ws, &a, json!({"role_id": admin_role})).await;
    let r = delete_as(
        &w,
        &format!("{base}/members/{a_member}/assignments/{a_assignment}"),
        &a,
    )
    .await;
    assert_eq!((r.status, code(&r)), (StatusCode::CONFLICT, "self_lockout"));
    let r = patch_as(
        &w,
        &format!("{base}/members/{a_member}"),
        &a,
        None,
        json!({"status": "disabled"}),
    )
    .await;
    assert_eq!((r.status, code(&r)), (StatusCode::CONFLICT, "self_lockout"));
    let r = delete_as(&w, &format!("{base}/members/{a_member}"), &a).await;
    assert_eq!((r.status, code(&r)), (StatusCode::CONFLICT, "self_lockout"));
    let r = patch_as(
        &w,
        &format!("{base}/roles/{admin_role}"),
        &a,
        Some(admin_etag),
        json!({"permissions": without}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CONFLICT);

    // The second administrator can demote the first; then they are the last one.
    let r = delete_as(
        &w,
        &format!("{base}/members/{a_member}/assignments/{a_assignment}"),
        &b,
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{:?}", r.body);
    assert_eq!(probe(&w, ws, &a).await.status, StatusCode::OK);
    assert!(perms_of(&probe(&w, ws, &a).await).is_empty());
    let b_assignment = get_as(&w, &format!("{base}/members"), &b).await.body["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["id"] == b_member.to_string())
        .unwrap()["assignments"][0]["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let r = delete_as(
        &w,
        &format!("{base}/members/{b_member}/assignments/{b_assignment}"),
        &b,
    )
    .await;
    assert_eq!((r.status, code(&r)), (StatusCode::CONFLICT, "last_admin"));
    let _ = a;
}

// --- roles ----------------------------------------------------------------------------------

#[sqlx::test(migrations = "../../migrations")]
async fn roles_can_be_created_copied_edited_and_deleted_and_changes_apply_at_once(pool: PgPool) {
    // Real Redis: the permission cache must retire itself when authz_version moves.
    let w = world_with(&pool, Redis::connect_lazy(&redis_url()).unwrap(), None).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let base = format!("/v1/workspaces/{ws}");
    let all = roles(&w, ws, &owner).await;

    // Copy a preset, then edit the copy.
    let operator = role_id(&all, "operator");
    let r = post_as(
        &w,
        &format!("{base}/roles/{operator}/copy"),
        &owner,
        json!({"name": "Night shift"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    assert_eq!(r.body["template_key"], "operator");
    assert_eq!(
        r.body["permissions"],
        json!([
            "batch.record",
            "checklists.view",
            "container.manage",
            "container.status",
            "field.view",
            "packaging.manage",
            "packaging.view",
            "planning.view",
            "purchasing.request",
            "quality.record",
            "recipe.view",
        ])
    );
    let copy = r.body["id"].as_str().unwrap().to_owned();
    // Names are unique ignoring case.
    let r = post_as(
        &w,
        &format!("{base}/roles/{operator}/copy"),
        &owner,
        json!({"name": "night SHIFT"}),
    )
    .await;
    assert_eq!((r.status, code(&r)), (StatusCode::CONFLICT, "name_taken"));
    // Unknown permission codes and bad names are validation errors.
    let r = post_as(
        &w,
        &format!("{base}/roles"),
        &owner,
        json!({"name": " ", "permissions": ["recipe.view", "nope"]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    let fields: Vec<_> = r.body["errors"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["field"].as_str().unwrap().to_owned())
        .collect();
    assert_eq!(fields, ["/name", "/permissions/1"]);

    let (worker, _) = join(&w, ws, &owner, json!({"role_id": copy})).await;
    assert!(!perms_of(&probe(&w, ws, &worker).await).contains("stock.move"));

    // PATCH needs If-Match (428), a stale one is 412, a fresh one works.
    let path = format!("{base}/roles/{copy}");
    let r = patch_as(
        &w,
        &path,
        &owner,
        None,
        json!({"permissions": ["recipe.view", "stock.move"]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED);
    let r = patch_as(&w, &path, &owner, Some(99), json!({"name": "x"})).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED);
    let r = patch_as(
        &w,
        &path,
        &owner,
        Some(1),
        json!({"permissions": ["recipe.view", "stock.move"], "landing_screen": "stock"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    assert_eq!(r.body["permissions"], json!(["recipe.view", "stock.move"]));
    assert_eq!(r.body["landing_screen"], "stock");
    assert_eq!(r.body["version"], 2);
    // The holder sees the change on the very next request, cache or not.
    let held = perms_of(&probe(&w, ws, &worker).await);
    assert_eq!(
        held,
        ["recipe.view", "stock.move"]
            .iter()
            .map(|s| (*s).to_owned())
            .collect()
    );
    let r = patch_as(
        &w,
        &path,
        &owner,
        Some(2),
        json!({"landing_screen": null, "bogus": 1}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    let r = patch_as(&w, &path, &owner, Some(2), json!({"landing_screen": null})).await;
    assert!(r.body["landing_screen"].is_null());

    // A role in use cannot be deleted; an unused one can (and its invitations die with it).
    let r = call(
        &w,
        "DELETE",
        &path,
        Some(&owner.token),
        None,
        &[("if-match", "\"3\"".to_owned())],
    )
    .await;
    assert_eq!((r.status, code(&r)), (StatusCode::CONFLICT, "role_in_use"));
    let members = get_as(&w, &format!("{base}/members"), &owner).await.body["items"].clone();
    let worker_member = members
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["user_id"] == worker.id.to_string())
        .unwrap()
        .clone();
    let aid = worker_member["assignments"][0]["id"].as_str().unwrap();
    let wm = worker_member["id"].as_str().unwrap();
    assert_eq!(
        delete_as(
            &w,
            &format!("{base}/members/{wm}/assignments/{aid}"),
            &owner
        )
        .await
        .status,
        StatusCode::NO_CONTENT
    );
    assert!(perms_of(&probe(&w, ws, &worker).await).is_empty());
    let r = post_as(
        &w,
        &format!("{base}/invitations"),
        &owner,
        json!({"email": unique_email(), "role_id": copy}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED);
    let r = call(
        &w,
        "DELETE",
        &path,
        Some(&owner.token),
        None,
        &[("if-match", "\"3\"".to_owned())],
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{:?}", r.body);
    assert_eq!(
        get_as(&w, &format!("{base}/invitations"), &owner)
            .await
            .body["items"],
        json!([])
    );
    assert_eq!(roles(&w, ws, &owner).await.len(), 13);

    // Role, assignment and invitation changes are in the audit chain.
    let actions = audit_actions(&pool, ws).await;
    for expected in [
        "role.create",
        "role.permissions_set",
        "role.update",
        "role.assign",
        "role.unassign",
        "role.delete",
        "invitation.create",
        "member.status_change",
    ] {
        assert!(
            actions.iter().any(|a| a == expected),
            "{expected} in {actions:?}"
        );
    }
    // Personal fields are marked as changed; no digest of the value is written (F2.1 finding 9).
    let with_digest: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM audit_log
         WHERE previous_value::text LIKE '%digest%' OR new_value::text LIKE '%digest%'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(with_digest, 0);
    let marked: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM audit_log WHERE new_value::text LIKE '%\"changed\": true%'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert!(marked > 0);
    let mut conn = pool.acquire().await.unwrap();
    assert!(db::verify_chain(&mut conn, ws).await.unwrap().is_ok());
}

// --- scope ----------------------------------------------------------------------------------

#[sqlx::test(migrations = "../../migrations")]
async fn a_scoped_assignment_only_holds_inside_its_scope(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let base = format!("/v1/workspaces/{ws}");
    let all = roles(&w, ws, &owner).await;
    let (recipe_a, recipe_b) = (
        insert_recipe(&pool, ws, "A").await,
        insert_recipe(&pool, ws, "B").await,
    );
    let brewmaster = role_id(&all, "brewmaster");

    // A scoped invitation: the role holds for recipe A only.
    let (guest, member) = join(
        &w,
        ws,
        &owner,
        json!({"role_id": brewmaster, "scope_kind": "recipe", "scope_id": recipe_a}),
    )
    .await;
    let p = probe(&w, ws, &guest).await;
    assert_eq!(p.status, StatusCode::OK);
    assert!(perms_of(&p).is_empty(), "no workspace-wide permission");
    assert_eq!(p.body["scoped"], 1);
    let edit = |id: Uuid| format!("{base}/recipes/{id}/edit");
    assert_eq!(
        get_as(&w, &edit(recipe_a), &guest).await.status,
        StatusCode::OK
    );
    assert_eq!(
        get_as(&w, &format!("{base}/recipes/{recipe_a}/view"), &guest)
            .await
            .status,
        StatusCode::OK
    );
    // Outside the scope the record does not exist for the guest.
    assert_eq!(
        get_as(&w, &edit(recipe_b), &guest).await.status,
        StatusCode::NOT_FOUND
    );
    // Management stays closed.
    assert_eq!(
        get_as(&w, &format!("{base}/roles"), &guest).await.status,
        StatusCode::FORBIDDEN
    );
    // The same guest, also scoped to B with another role, now reaches B too.
    let viewer = role_id(&all, "viewer");
    let r = post_as(
        &w,
        &format!("{base}/members/{member}/assignments"),
        &owner,
        json!({"role_id": viewer, "scope_kind": "recipe", "scope_id": recipe_b}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    assert_eq!(
        get_as(&w, &format!("{base}/recipes/{recipe_b}/view"), &guest)
            .await
            .status,
        StatusCode::OK
    );
    assert_eq!(
        get_as(&w, &edit(recipe_b), &guest).await.status,
        StatusCode::FORBIDDEN,
        "viewer cannot edit B"
    );
    // Same assignment twice is a conflict.
    let r = post_as(
        &w,
        &format!("{base}/members/{member}/assignments"),
        &owner,
        json!({"role_id": viewer, "scope_kind": "recipe", "scope_id": recipe_b}),
    )
    .await;
    assert_eq!(
        (r.status, code(&r)),
        (StatusCode::CONFLICT, "already_assigned")
    );
    // A workspace-wide role (administrator) cannot be scoped; unknown targets are refused;
    // a half-given scope is a validation error.
    let admin = role_id(&all, "admin");
    let r = post_as(
        &w,
        &format!("{base}/members/{member}/assignments"),
        &owner,
        json!({"role_id": admin, "scope_kind": "recipe", "scope_id": recipe_a}),
    )
    .await;
    assert_eq!(
        (r.status, code(&r)),
        (StatusCode::UNPROCESSABLE_ENTITY, "role_not_scopable")
    );
    let r = post_as(
        &w,
        &format!("{base}/members/{member}/assignments"),
        &owner,
        json!({"role_id": viewer, "scope_kind": "recipe", "scope_id": Uuid::now_v7()}),
    )
    .await;
    assert_eq!(
        (r.status, code(&r)),
        (StatusCode::UNPROCESSABLE_ENTITY, "scope_target_not_found")
    );
    let r = post_as(
        &w,
        &format!("{base}/members/{member}/assignments"),
        &owner,
        json!({"role_id": viewer, "scope_kind": "recipe"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    // Another workspace's recipe cannot be a scope here.
    let other = login(&w).await;
    let other_ws = workspace(&w, &other, "business").await;
    let foreign = insert_recipe(&pool, other_ws, "Z").await;
    let r = post_as(
        &w,
        &format!("{base}/members/{member}/assignments"),
        &owner,
        json!({"role_id": viewer, "scope_kind": "recipe", "scope_id": foreign}),
    )
    .await;
    assert_eq!(
        (r.status, code(&r)),
        (StatusCode::UNPROCESSABLE_ENTITY, "scope_target_not_found")
    );
}

// --- invitations ----------------------------------------------------------------------------

#[sqlx::test(migrations = "../../migrations")]
async fn an_invitation_works_once_for_seven_days_and_can_be_revoked(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let base = format!("/v1/workspaces/{ws}");
    let all = roles(&w, ws, &owner).await;
    let role = role_id(&all, "operator");
    let (wr, ow, bs) = (&w, &owner, &base);
    let invite = |email: String| async move {
        let body = json!({"email": email, "role_id": role});
        post_as(wr, &format!("{bs}/invitations"), ow, body).await
    };

    // Created with a 7 day life; the mail carries the link; only a digest of the token is stored.
    let email = unique_email();
    let r = invite(email.clone()).await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    assert_eq!(r.body["email_sent"], true);
    let expires: chrono::DateTime<chrono::Utc> =
        r.body["expires_at"].as_str().unwrap().parse().unwrap();
    let days = (expires - chrono::Utc::now()).num_hours();
    assert!((167..=168).contains(&days), "{days}");
    let mail = w.mail.sent().into_iter().rfind(|m| m.to == email).unwrap();
    assert!(mail.text.contains("/invite?token="));
    assert!(mail.text.contains("7 days"));
    let token = token_for(&w, &email);
    let stored: i64 =
        sqlx::query_scalar("SELECT count(*) FROM invitations WHERE token_hash = sha256($1::bytea)")
            .bind(token.as_bytes())
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(stored, 1, "token_hash is the SHA-256 of the token");
    assert_eq!(
        get_as(&w, &format!("{base}/invitations"), &owner)
            .await
            .body["items"]
            .as_array()
            .unwrap()
            .len(),
        1
    );

    // Bad addresses are refused; the address is not stored anywhere.
    assert_eq!(
        invite("not an address".into()).await.status,
        StatusCode::UNPROCESSABLE_ENTITY
    );

    // Accepting needs a sign-in; garbage and unknown tokens are 404.
    let guest = login(&w).await;
    let r = call(
        &w,
        "POST",
        "/v1/invitations/accept",
        None,
        Some(json!({"token": token})),
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    assert_eq!(
        accept(&w, &guest, "garbage").await.status,
        StatusCode::NOT_FOUND
    );
    // The first use works, the second (same or another user) is 404.
    let r = accept(&w, &guest, &token).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    assert_eq!(r.body["workspace_id"], ws.to_string());
    assert_eq!(
        accept(&w, &guest, &token).await.status,
        StatusCode::NOT_FOUND
    );
    let second = login(&w).await;
    assert_eq!(
        accept(&w, &second, &token).await.status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(probe(&w, ws, &second).await.status, StatusCode::NOT_FOUND);
    assert_eq!(perms_of(&probe(&w, ws, &guest).await).len(), 11);
    assert!(
        get_as(&w, &format!("{base}/invitations"), &owner)
            .await
            .body["items"]
            .as_array()
            .unwrap()
            .is_empty()
    );

    // Concurrent use of one token joins exactly one account.
    let email = unique_email();
    invite(email.clone()).await;
    let token = token_for(&w, &email);
    let (u1, u2) = (login(&w).await, login(&w).await);
    let (a, b) = tokio::join!(accept(&w, &u1, &token), accept(&w, &u2, &token));
    let mut statuses = [a.status, b.status];
    statuses.sort();
    assert_eq!(statuses, [StatusCode::OK, StatusCode::NOT_FOUND]);

    // After 7 days the token is dead (and `expires_at` is what decides).
    let email = unique_email();
    invite(email.clone()).await;
    let token = token_for(&w, &email);
    sqlx::query(
        "UPDATE invitations SET expires_at = now() - interval '1 second' WHERE accepted_at IS NULL",
    )
    .execute(&pool)
    .await
    .unwrap();
    let late = login(&w).await;
    assert_eq!(
        accept(&w, &late, &token).await.status,
        StatusCode::NOT_FOUND
    );
    assert!(
        get_as(&w, &format!("{base}/invitations"), &owner)
            .await
            .body["items"]
            .as_array()
            .unwrap()
            .is_empty()
    );

    // A revoked invitation is dead too; revoking twice is 404; strangers cannot revoke.
    let email = unique_email();
    let r = invite(email.clone()).await;
    let id = r.body["id"].as_str().unwrap().to_owned();
    let token = token_for(&w, &email);
    assert_eq!(
        delete_as(&w, &format!("{base}/invitations/{id}"), &guest)
            .await
            .status,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        delete_as(&w, &format!("{base}/invitations/{id}"), &owner)
            .await
            .status,
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        delete_as(&w, &format!("{base}/invitations/{id}"), &owner)
            .await
            .status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        accept(&w, &late, &token).await.status,
        StatusCode::NOT_FOUND
    );

    // A disabled member cannot rejoin through a new invitation; a removed one can.
    let members = get_as(&w, &format!("{base}/members"), &owner).await.body["items"].clone();
    let guest_member = members
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["user_id"] == guest.id.to_string())
        .unwrap()["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let r = patch_as(
        &w,
        &format!("{base}/members/{guest_member}"),
        &owner,
        None,
        json!({"status": "disabled"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    assert_eq!(
        probe(&w, ws, &guest).await.status,
        StatusCode::NOT_FOUND,
        "disabled loses access at once"
    );
    let email = unique_email();
    invite(email.clone()).await;
    let r = accept(&w, &guest, &token_for(&w, &email)).await;
    assert_eq!(
        (r.status, code(&r)),
        (StatusCode::CONFLICT, "member_disabled")
    );
    // The conflict rolled back: the token is still usable by someone else.
    let r = accept(&w, &late, &token_for(&w, &email)).await;
    assert_eq!(r.status, StatusCode::OK);
    let r = patch_as(
        &w,
        &format!("{base}/members/{guest_member}"),
        &owner,
        None,
        json!({"status": "active"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(probe(&w, ws, &guest).await.status, StatusCode::OK);
    assert_eq!(
        delete_as(&w, &format!("{base}/members/{guest_member}"), &owner)
            .await
            .status,
        StatusCode::NO_CONTENT
    );
    assert_eq!(probe(&w, ws, &guest).await.status, StatusCode::NOT_FOUND);
    let email = unique_email();
    invite(email.clone()).await;
    assert_eq!(
        accept(&w, &guest, &token_for(&w, &email)).await.status,
        StatusCode::OK
    );
    assert_eq!(probe(&w, ws, &guest).await.status, StatusCode::OK);
}

#[sqlx::test(migrations = "../../migrations")]
async fn invitation_preview_shows_status_to_the_token_holder(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let base = format!("/v1/workspaces/{ws}");
    let all = roles(&w, ws, &owner).await;
    let role = role_id(&all, "operator");
    let email = unique_email();
    let r = post_as(
        &w,
        &format!("{base}/invitations"),
        &owner,
        json!({"email": email, "role_id": role}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    let token = token_for(&w, &email);
    let preview = |t: String| {
        let w = &w;
        async move {
            call(
                w,
                "POST",
                "/v1/invitations/preview",
                None,
                Some(json!({"token": t})),
                &[],
            )
            .await
        }
    };

    // No session needed; the body has exactly four fields and no address, token or inviter.
    let r = preview(token.clone()).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    assert_eq!(r.body["status"], "pending");
    assert!(
        r.body["workspace_name"]
            .as_str()
            .is_some_and(|n| !n.is_empty())
    );
    assert!(r.body["role_name"].as_str().is_some_and(|n| !n.is_empty()));
    assert!(r.body["expires_at"].as_str().is_some());
    let mut keys: Vec<_> = r.body.as_object().unwrap().keys().cloned().collect();
    keys.sort();
    assert_eq!(
        keys,
        ["expires_at", "role_name", "status", "workspace_name"]
    );
    assert!(!r.body.to_string().contains(&email));
    assert!(!r.body.to_string().contains(&token));

    // Unknown and over-long tokens are 404.
    assert_eq!(
        preview("garbage".into()).await.status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(preview("a".repeat(257)).await.status, StatusCode::NOT_FOUND);

    // Expired: preview says so, accept still answers 404.
    sqlx::query(
        "UPDATE invitations SET expires_at = now() - interval '1 second' WHERE accepted_at IS NULL",
    )
    .execute(&pool)
    .await
    .unwrap();
    let r = preview(token.clone()).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    assert_eq!(r.body["status"], "expired");
    let late = login(&w).await;
    assert_eq!(
        accept(&w, &late, &token).await.status,
        StatusCode::NOT_FOUND
    );

    // Accepted and revoked invitations stay 404.
    let email = unique_email();
    post_as(
        &w,
        &format!("{base}/invitations"),
        &owner,
        json!({"email": email, "role_id": role}),
    )
    .await;
    let token = token_for(&w, &email);
    let guest = login(&w).await;
    assert_eq!(accept(&w, &guest, &token).await.status, StatusCode::OK);
    assert_eq!(preview(token).await.status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = "../../migrations")]
async fn invitation_mail_reaches_mailpit(pool: PgPool) {
    let smtp = SmtpMailer::new("127.0.0.1", 1025, "GRISTORA <no-reply@gristora.local>");
    let w = world_with(&pool, Redis::disabled(), Some(smtp)).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let all = roles(&w, ws, &owner).await;
    let to = unique_email();
    let r = post_as(
        &w,
        &format!("/v1/workspaces/{ws}/invitations"),
        &owner,
        json!({"email": to, "role_id": role_id(&all, "viewer")}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    assert_eq!(r.body["email_sent"], true);
    let client = reqwest::Client::new();
    let mut found = None;
    for _ in 0..30 {
        let listed: Value = client
            .get(format!(
                "http://127.0.0.1:8025/api/v1/search?query=to%3A{}",
                to.replace('@', "%40")
            ))
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap();
        if let Some(m) = listed["messages"].as_array().and_then(|m| m.first()) {
            found = Some(m.clone());
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    let found = found.expect("invitation arrived in mailpit");
    assert_eq!(found["Subject"], "You have been invited to a brewery");
}

// --- Home sharing ---------------------------------------------------------------------------

/// One version for a recipe that [`insert_recipe`] made: approved by `approver`, else a draft.
async fn insert_version(pool: &PgPool, ws: Uuid, recipe: Uuid, approver: Option<Uuid>) -> Uuid {
    let version = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO recipe_versions (id, workspace_id, recipe_id, number, status, \
             batch_volume_l, efficiency_pct, approved_by, approved_at) \
         VALUES ($1, $2, $3, 1, CASE WHEN $4::uuid IS NULL THEN 'draft' ELSE 'approved' END, \
             20, 72, $4, CASE WHEN $4::uuid IS NULL THEN NULL ELSE now() END)",
    )
    .bind(version)
    .bind(ws)
    .bind(recipe)
    .bind(approver)
    .execute(pool)
    .await
    .unwrap();
    version
}

async fn insert_batch(pool: &PgPool, ws: Uuid, version: Uuid, batch_code: &str) -> Uuid {
    let batch = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO batches (id, workspace_id, code, recipe_version_id) VALUES ($1, $2, $3, $4)",
    )
    .bind(batch)
    .bind(ws)
    .bind(batch_code)
    .bind(version)
    .execute(pool)
    .await
    .unwrap();
    batch
}

/// The owner shares a record and a fresh friend accepts the mailed link.
async fn share(w: &World, ws: Uuid, owner: &User, kind: &str, id: Uuid, access: &str) -> User {
    let email = unique_email();
    let r = post_as(
        w,
        &format!("/v1/workspaces/{ws}/shares"),
        owner,
        json!({"kind": kind, "id": id, "access": access, "email": email}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    assert_eq!(
        (&r.body["scope_kind"], &r.body["scope_id"]),
        (&json!(kind), &json!(id))
    );
    let friend = login(w).await;
    let r = accept(w, &friend, &token_for(w, &email)).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    assert_eq!(
        (&r.body["scope_kind"], &r.body["scope_id"]),
        (&json!(kind), &json!(id))
    );
    friend
}

/// The friend holds nothing for the whole workspace, so no list or other resource opens.
async fn assert_only_the_share_is_open(w: &World, ws: Uuid, friend: &User) {
    let base = format!("/v1/workspaces/{ws}");
    for tail in [
        "recipes",
        "batches",
        "search?q=a",
        "ingredients",
        "attachments",
        "scanned-documents",
        "events",
        "notification-shifts",
        "stock/lots",
        "equipment",
        "trash",
        "calendar?from=2026-01-01&to=2026-01-31",
        "members",
        "roles",
        "invitations",
    ] {
        let r = get_as(w, &format!("{base}/{tail}"), friend).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{tail}: {:?}", r.body);
    }
    // A friend cannot share or invite further.
    let r = post_as(
        w,
        &format!("{base}/shares"),
        friend,
        json!({"kind": "recipe", "id": Uuid::now_v7(), "access": "viewer",
               "email": unique_email()}),
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{:?}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn home_owner_shares_a_recipe_as_editor_or_viewer(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "home").await;
    let base = format!("/v1/workspaces/{ws}");
    let recipe = insert_recipe(&pool, ws, "IPA").await;
    let version = insert_version(&pool, ws, recipe, None).await;
    let other = insert_recipe(&pool, ws, "Secret stout").await;
    let other_version = insert_version(&pool, ws, other, None).await;
    let brewed = insert_recipe(&pool, ws, "Brewed").await;
    let brewed_version = insert_version(&pool, ws, brewed, Some(owner.id)).await;
    let batch = insert_batch(&pool, ws, brewed_version, "B-1").await;

    for access in ["editor", "viewer"] {
        let friend = share(&w, ws, &owner, "recipe", recipe, access).await;
        // The shared recipe and its versions open.
        for tail in [
            format!("recipes/{recipe}"),
            format!("recipes/{recipe}/versions"),
            format!("recipe-versions/{version}"),
        ] {
            let r = get_as(&w, &format!("{base}/{tail}"), &friend).await;
            assert_eq!(r.status, StatusCode::OK, "{access} {tail}: {:?}", r.body);
        }
        // Another recipe and a batch look absent, for reads and for writes.
        for tail in [
            format!("recipes/{other}"),
            format!("recipes/{other}/versions"),
            format!("recipe-versions/{other_version}"),
            format!("batches/{batch}"),
            format!("batches/{batch}/summary"),
        ] {
            let r = get_as(&w, &format!("{base}/{tail}"), &friend).await;
            assert_eq!(r.status, StatusCode::NOT_FOUND, "{access} {tail}");
        }
        for tail in [
            format!("recipes/{other}"),
            format!("recipe-versions/{other_version}"),
        ] {
            let r = patch_as(
                &w,
                &format!("{base}/{tail}"),
                &friend,
                Some(1),
                json!({"notes": "x"}),
            )
            .await;
            assert_eq!(r.status, StatusCode::NOT_FOUND, "{access} {tail}");
        }
        assert_only_the_share_is_open(&w, ws, &friend).await;

        // Only the editor changes the recipe. Delete and publish stay with the owner.
        let path = format!("{base}/recipes/{recipe}");
        let current = get_as(&w, &path, &friend).await.body["version"].as_i64();
        let r = patch_as(&w, &path, &friend, current, json!({"notes": access})).await;
        let expected = if access == "editor" {
            StatusCode::OK
        } else {
            StatusCode::FORBIDDEN
        };
        assert_eq!(r.status, expected, "{access}: {:?}", r.body);
        let r = delete_as(&w, &path, &friend).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{access}");
        let r = post_as(
            &w,
            &format!("{base}/recipe-versions/{version}/publish"),
            &friend,
            json!({}),
        )
        .await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{access}");
    }
    let notes: Option<String> = sqlx::query_scalar("SELECT notes FROM recipes WHERE id = $1")
        .bind(recipe)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(notes.as_deref(), Some("editor"));

    // The other Team routes stay closed in Home, also for the owner.
    for tail in ["roles", "members", "invitations"] {
        let r = get_as(&w, &format!("{base}/{tail}"), &owner).await;
        assert_eq!(
            (r.status, r.body["code"].as_str().unwrap_or_default()),
            (StatusCode::FORBIDDEN, "module_disabled"),
            "{tail}"
        );
    }
    let r = post_as(
        &w,
        &format!("{base}/invitations"),
        &owner,
        json!({"email": unique_email(), "role_id": Uuid::now_v7()}),
    )
    .await;
    assert_eq!(r.body["code"], "module_disabled", "{:?}", r.body);

    // Business workspaces have no sharing endpoint effect.
    let biz_owner = login(&w).await;
    let biz = workspace(&w, &biz_owner, "business").await;
    let recipe = insert_recipe(&pool, biz, "Lager").await;
    let r = post_as(
        &w,
        &format!("/v1/workspaces/{biz}/shares"),
        &biz_owner,
        json!({"kind": "recipe", "id": recipe, "access": "viewer", "email": unique_email()}),
    )
    .await;
    assert_eq!(
        (r.status, code(&r)),
        (StatusCode::CONFLICT, "home_mode_only")
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn home_owner_shares_a_batch_as_editor_or_viewer(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "home").await;
    let base = format!("/v1/workspaces/{ws}");
    let recipe = insert_recipe(&pool, ws, "IPA").await;
    let version = insert_version(&pool, ws, recipe, Some(owner.id)).await;
    let batch = insert_batch(&pool, ws, version, "B-1").await;
    let other = insert_batch(&pool, ws, version, "B-2").await;
    let reading = |value: f64| {
        json!({"items": [{"id": Uuid::now_v7(), "kind": "sg", "value": value,
            "measured_at": "2026-12-01T10:00:00Z", "source": "manual"}]})
    };

    for access in ["editor", "viewer"] {
        let friend = share(&w, ws, &owner, "batch", batch, access).await;
        for tail in ["", "/steps", "/actuals", "/measurements", "/summary"] {
            let r = get_as(&w, &format!("{base}/batches/{batch}{tail}"), &friend).await;
            assert_eq!(r.status, StatusCode::OK, "{access} {tail}: {:?}", r.body);
            let r = get_as(&w, &format!("{base}/batches/{other}{tail}"), &friend).await;
            assert_eq!(r.status, StatusCode::NOT_FOUND, "{access} {tail}");
        }
        // The share of a batch does not open its recipe.
        for tail in [
            format!("recipes/{recipe}"),
            format!("recipe-versions/{version}"),
        ] {
            let r = get_as(&w, &format!("{base}/{tail}"), &friend).await;
            assert_eq!(r.status, StatusCode::NOT_FOUND, "{access} {tail}");
        }
        assert_only_the_share_is_open(&w, ws, &friend).await;

        let path = |id: Uuid| format!("{base}/batches/{id}/measurements");
        let r = post_as(&w, &path(batch), &friend, reading(1.050)).await;
        let expected = if access == "editor" {
            StatusCode::OK
        } else {
            StatusCode::FORBIDDEN
        };
        assert_eq!(r.status, expected, "{access}: {:?}", r.body);
        let r = post_as(&w, &path(other), &friend, reading(1.050)).await;
        assert_eq!(r.status, StatusCode::NOT_FOUND, "{access}");
        // The plan of the batch and its deletion stay with the owner.
        let r = patch_as(
            &w,
            &format!("{base}/batches/{batch}"),
            &friend,
            Some(1),
            json!({"name": "Mine"}),
        )
        .await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{access}");
        let r = delete_as(&w, &format!("{base}/batches/{batch}"), &friend).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{access}");
    }
}

/// Removing the share (the assignment) leaves a member with no permission at all. That member
/// must not fall back to the routes that check no permission.
#[sqlx::test(migrations = "../../migrations")]
async fn a_removed_share_closes_every_route(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "home").await;
    let base = format!("/v1/workspaces/{ws}");
    let recipe = insert_recipe(&pool, ws, "IPA").await;
    let version = insert_version(&pool, ws, recipe, None).await;
    let friend = share(&w, ws, &owner, "recipe", recipe, "editor").await;
    let path = format!("{base}/recipes/{recipe}");
    assert_eq!(get_as(&w, &path, &friend).await.status, StatusCode::OK);

    let (member, assignment): (Uuid, Uuid) = sqlx::query_as(
        "SELECT a.member_id, a.id FROM role_assignments a \
         JOIN workspace_members m ON m.id = a.member_id WHERE m.user_id = $1",
    )
    .bind(friend.id)
    .fetch_one(&pool)
    .await
    .unwrap();
    // The Team module is off in Home, but the owner can still end the access.
    let r = delete_as(
        &w,
        &format!("{base}/members/{member}/assignments/{assignment}"),
        &owner,
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{:?}", r.body);

    assert_only_the_share_is_open(&w, ws, &friend).await;
    for tail in [
        format!("recipes/{recipe}"),
        format!("recipe-versions/{version}"),
    ] {
        let r = get_as(&w, &format!("{base}/{tail}"), &friend).await;
        assert_ne!(r.status, StatusCode::OK, "{tail}");
    }

    // A removed member is no member.
    let r = delete_as(&w, &format!("{base}/members/{member}"), &owner).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{:?}", r.body);
    let r = get_as(&w, &format!("{base}/ingredients"), &friend).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
}

async fn shares_of(w: &World, ws: Uuid, u: &User) -> Vec<Value> {
    let r = get_as(w, &format!("/v1/workspaces/{ws}/shares"), u).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    r.body["items"].as_array().unwrap().clone()
}

fn share_id(items: &[Value], status: &str, record: Uuid) -> String {
    items
        .iter()
        .find(|s| s["status"] == status && s["record_id"] == json!(record))
        .unwrap_or_else(|| panic!("{status} {record}: {items:?}"))["id"]
        .as_str()
        .unwrap()
        .to_owned()
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_owner_lists_and_removes_the_home_shares(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "home").await;
    let base = format!("/v1/workspaces/{ws}");
    let recipe = insert_recipe(&pool, ws, "IPA").await;
    let version = insert_version(&pool, ws, recipe, Some(owner.id)).await;
    let batch = insert_batch(&pool, ws, version, "B-7").await;
    assert!(shares_of(&w, ws, &owner).await.is_empty());

    let friend = share(&w, ws, &owner, "recipe", recipe, "editor").await;
    sqlx::query("UPDATE users SET display_name = 'Sam Friend' WHERE id = $1")
        .bind(friend.id)
        .execute(&pool)
        .await
        .unwrap();
    let email = unique_email();
    let r = post_as(
        &w,
        &format!("{base}/shares"),
        &owner,
        json!({"kind": "batch", "id": batch, "access": "viewer", "email": email}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);

    let items = shares_of(&w, ws, &owner).await;
    assert_eq!(items.len(), 2, "{items:?}");
    // No address and no user or member id: exactly these fields.
    let fields: BTreeSet<&str> = items[0]
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    assert_eq!(
        fields,
        BTreeSet::from([
            "access",
            "created_at",
            "expires_at",
            "friend_name",
            "id",
            "kind",
            "record_id",
            "record_name",
            "status",
        ])
    );
    let row = |record: Uuid| {
        let s = items.iter().find(|s| s["record_id"] == json!(record));
        let s = s.unwrap();
        (
            s["kind"].clone(),
            s["record_name"].clone(),
            s["access"].clone(),
            s["status"].clone(),
            s["friend_name"].clone(),
            s["expires_at"].is_null(),
        )
    };
    assert_eq!(
        row(recipe),
        (
            json!("recipe"),
            json!("IPA"),
            json!("editor"),
            json!("accepted"),
            json!("Sam Friend"),
            true
        )
    );
    assert_eq!(
        row(batch),
        (
            json!("batch"),
            json!("B-7"),
            json!("viewer"),
            json!("pending"),
            Value::Null,
            false
        )
    );

    // An open invitation ends: the mailed link no longer works.
    let pending = share_id(&items, "pending", batch);
    let r = delete_as(&w, &format!("{base}/shares/{pending}"), &owner).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{:?}", r.body);
    let late = login(&w).await;
    let r = accept(&w, &late, &token_for(&w, &email)).await;
    assert_ne!(r.status, StatusCode::OK, "{:?}", r.body);

    // An accepted share ends: the friend holds nothing else, so the membership ends too.
    let accepted = share_id(&items, "accepted", recipe);
    let path = format!("{base}/shares/{accepted}");
    let r = delete_as(&w, &path, &owner).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{:?}", r.body);
    let r = get_as(&w, &format!("{base}/recipes/{recipe}"), &friend).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{:?}", r.body);
    assert!(shares_of(&w, ws, &owner).await.is_empty());
    let r = delete_as(&w, &path, &owner).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{:?}", r.body);
    let actions = audit_actions(&pool, ws).await;
    for action in ["invitation.revoke", "role.unassign", "member.remove"] {
        assert!(actions.iter().any(|a| a == action), "{action}: {actions:?}");
    }

    // The same friend can get the record again.
    let email = unique_email();
    let r = post_as(
        &w,
        &format!("{base}/shares"),
        &owner,
        json!({"kind": "recipe", "id": recipe, "access": "viewer", "email": email}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    let r = accept(&w, &friend, &token_for(&w, &email)).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    let r = get_as(&w, &format!("{base}/recipes/{recipe}"), &friend).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
}

/// A friend with two records keeps the other one.
#[sqlx::test(migrations = "../../migrations")]
async fn removing_one_share_keeps_the_other_share_of_the_friend(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "home").await;
    let base = format!("/v1/workspaces/{ws}");
    let first = insert_recipe(&pool, ws, "IPA").await;
    let second = insert_recipe(&pool, ws, "Stout").await;
    let friend = share(&w, ws, &owner, "recipe", first, "viewer").await;
    let email = unique_email();
    let r = post_as(
        &w,
        &format!("{base}/shares"),
        &owner,
        json!({"kind": "recipe", "id": second, "access": "viewer", "email": email}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    let r = accept(&w, &friend, &token_for(&w, &email)).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);

    let id = share_id(&shares_of(&w, ws, &owner).await, "accepted", first);
    let r = delete_as(&w, &format!("{base}/shares/{id}"), &owner).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{:?}", r.body);
    let r = get_as(&w, &format!("{base}/recipes/{first}"), &friend).await;
    assert_ne!(r.status, StatusCode::OK, "{:?}", r.body);
    let r = get_as(&w, &format!("{base}/recipes/{second}"), &friend).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
}

/// Only `users.manage` of this Home workspace reads or ends a share, and only a share.
#[sqlx::test(migrations = "../../migrations")]
async fn others_cannot_list_or_remove_home_shares(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "home").await;
    let base = format!("/v1/workspaces/{ws}");
    let recipe = insert_recipe(&pool, ws, "IPA").await;
    let viewer = share(&w, ws, &owner, "recipe", recipe, "viewer").await;
    let editor = share(&w, ws, &owner, "recipe", recipe, "editor").await;
    let items = shares_of(&w, ws, &owner).await;
    let id = items[0]["id"].as_str().unwrap().to_owned();
    let path = format!("{base}/shares/{id}");
    let list = format!("{base}/shares");

    // A friend sees no list, not even the own row, and ends no share.
    for friend in [&viewer, &editor] {
        let r = get_as(&w, &list, friend).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{:?}", r.body);
        for share in &items {
            let id = share["id"].as_str().unwrap();
            let r = delete_as(&w, &format!("{list}/{id}"), friend).await;
            assert_eq!(r.status, StatusCode::FORBIDDEN, "{:?}", r.body);
        }
    }
    // No sign-in, and a user who is no member.
    let r = call(&w, "GET", &list, None, None, &[]).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED, "{:?}", r.body);
    let r = call(&w, "DELETE", &path, None, None, &[]).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED, "{:?}", r.body);
    let stranger = login(&w).await;
    let r = get_as(&w, &list, &stranger).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{:?}", r.body);
    let r = delete_as(&w, &path, &stranger).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{:?}", r.body);
    // The owner of another Home workspace cannot reach the id through the own workspace.
    let other = workspace(&w, &stranger, "home").await;
    assert!(shares_of(&w, other, &stranger).await.is_empty());
    let r = delete_as(
        &w,
        &format!("/v1/workspaces/{other}/shares/{id}"),
        &stranger,
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{:?}", r.body);

    // A role for the whole workspace is not a share.
    let own: Uuid = sqlx::query_scalar(
        "SELECT a.id FROM role_assignments a \
         JOIN workspace_members m ON m.id = a.member_id \
         WHERE a.workspace_id = $1 AND m.user_id = $2",
    )
    .bind(ws)
    .bind(owner.id)
    .fetch_one(&pool)
    .await
    .unwrap();
    let r = delete_as(&w, &format!("{list}/{own}"), &owner).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{:?}", r.body);

    // Removal needs a fresh second step.
    stale_step_up(&w, &owner).await;
    let r = delete_as(&w, &path, &owner).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{:?}", r.body);
    assert_eq!(top_code(&r), "step_up_required");

    // Nothing was removed.
    assert_eq!(shares_of(&w, ws, &owner).await.len(), 2);
}

/// A member of the whole workspace without `users.manage` is refused, and so is every caller in a
/// Business workspace: there the Team routes and their module limits apply.
#[sqlx::test(migrations = "../../migrations")]
async fn share_management_needs_users_manage_and_home_mode(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let base = format!("/v1/workspaces/{ws}");
    let all = roles(&w, ws, &owner).await;
    let recipe = insert_recipe(&pool, ws, "IPA").await;
    let (brewer, _) = join(
        &w,
        ws,
        &owner,
        json!({"role_id": role_id(&all, "operator")}),
    )
    .await;
    let r = post_as(
        &w,
        &format!("{base}/invitations"),
        &owner,
        json!({"email": unique_email(), "role_id": role_id(&all, "operator"),
               "scope_kind": "recipe", "scope_id": recipe}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    let invitation = r.body["id"].as_str().unwrap().to_owned();

    let r = get_as(&w, &format!("{base}/shares"), &owner).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{:?}", r.body);
    assert_eq!(code(&r), "home_mode_only");
    let r = delete_as(&w, &format!("{base}/shares/{invitation}"), &owner).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{:?}", r.body);
    assert_eq!(code(&r), "home_mode_only");

    switch_mode(&w, ws, &owner, "home").await;
    let r = get_as(&w, &format!("{base}/shares"), &brewer).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{:?}", r.body);
    let r = delete_as(&w, &format!("{base}/shares/{invitation}"), &brewer).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{:?}", r.body);
    // The owner still sees and ends the open scoped invitation from before the change.
    let items = shares_of(&w, ws, &owner).await;
    assert_eq!(items.len(), 1, "{items:?}");
    let r = delete_as(&w, &format!("{base}/shares/{invitation}"), &owner).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{:?}", r.body);
}

/// A change to Business ends the Home shares: the friend leaves and an open link dies.
#[sqlx::test(migrations = "../../migrations")]
async fn a_change_to_business_ends_the_home_shares(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "home").await;
    let base = format!("/v1/workspaces/{ws}");
    let recipe = insert_recipe(&pool, ws, "IPA").await;
    insert_version(&pool, ws, recipe, None).await;
    let friend = share(&w, ws, &owner, "recipe", recipe, "viewer").await;
    let email = unique_email();
    let r = post_as(
        &w,
        &format!("{base}/shares"),
        &owner,
        json!({"kind": "recipe", "id": recipe, "access": "viewer", "email": email}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);

    switch_mode(&w, ws, &owner, "business").await;

    for tail in [format!("recipes/{recipe}"), "ingredients".to_owned()] {
        let r = get_as(&w, &format!("{base}/{tail}"), &friend).await;
        assert_eq!(r.status, StatusCode::NOT_FOUND, "{tail}: {:?}", r.body);
    }
    let late = login(&w).await;
    let r = accept(&w, &late, &token_for(&w, &email)).await;
    assert_ne!(r.status, StatusCode::OK, "{:?}", r.body);
    let r = get_as(&w, &format!("{base}/recipes/{recipe}"), &owner).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
}

/// The versions of a recipe that the owner deleted are closed, for reads and for writes.
#[sqlx::test(migrations = "../../migrations")]
async fn a_deleted_recipe_closes_its_shared_versions(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "home").await;
    let base = format!("/v1/workspaces/{ws}");
    let recipe = insert_recipe(&pool, ws, "IPA").await;
    let version = insert_version(&pool, ws, recipe, None).await;
    let friend = share(&w, ws, &owner, "recipe", recipe, "editor").await;
    let path = format!("{base}/recipe-versions/{version}");
    assert_eq!(get_as(&w, &path, &friend).await.status, StatusCode::OK);
    sqlx::query("UPDATE recipes SET deleted_at = now() WHERE id = $1")
        .bind(recipe)
        .execute(&pool)
        .await
        .unwrap();
    for tail in ["", "/calculation-explanation"] {
        let r = get_as(&w, &format!("{path}{tail}"), &friend).await;
        assert_eq!(r.status, StatusCode::NOT_FOUND, "{tail}: {:?}", r.body);
    }
    let r = patch_as(&w, &path, &friend, Some(1), json!({"change_note": "x"})).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{:?}", r.body);
}

/// The id kinds are not interchangeable, and another spelling of a path opens nothing.
#[sqlx::test(migrations = "../../migrations")]
async fn a_shared_id_opens_only_its_own_kind_and_path(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "home").await;
    let base = format!("/v1/workspaces/{ws}");
    let recipe = insert_recipe(&pool, ws, "IPA").await;
    let version = insert_version(&pool, ws, recipe, Some(owner.id)).await;
    let batch = insert_batch(&pool, ws, version, "B-1").await;
    let secret = insert_recipe(&pool, ws, "Secret stout").await;
    let secret_version = insert_version(&pool, ws, secret, None).await;
    let friend = share(&w, ws, &owner, "recipe", recipe, "editor").await;

    let encoded = |id: Uuid| {
        let id = id.to_string();
        format!("%{:02X}{}", id.as_bytes()[0], &id[1..])
    };
    for tail in [
        // The id of one kind in the path of another kind.
        format!("recipe-versions/{recipe}"),
        format!("recipes/{version}"),
        format!("batches/{recipe}"),
        format!("batches/{version}"),
        // Another spelling of a path.
        format!("recipes/{}", encoded(secret)),
        format!("recipes/{}", encoded(recipe)),
        format!("recipe-versions/{}", encoded(secret_version)),
        format!("%72ecipes/{secret}"),
        format!("recipes/{recipe}/"),
        format!("recipes//{secret}"),
        format!("recipes/{recipe}/../{secret}"),
        format!("recipes/{recipe}%2F..%2F{secret}"),
        format!("recipes/{recipe};/{secret}"),
        // A route that reads a second record.
        format!("recipe-versions/{version}/compare/{secret_version}"),
        format!("batches/{batch}/quality"),
    ] {
        let r = get_as(&w, &format!("{base}/{tail}"), &friend).await;
        assert!(
            matches!(r.status, StatusCode::FORBIDDEN | StatusCode::NOT_FOUND),
            "{tail}: {} {:?}",
            r.status,
            r.body
        );
    }
    // Each accepted spelling of an id names the same record for the filter and the handler.
    for (id, expected) in [(recipe, StatusCode::OK), (secret, StatusCode::NOT_FOUND)] {
        for spelling in [
            id.simple().to_string(),
            id.to_string().to_uppercase(),
            format!("urn:uuid:{id}"),
        ] {
            let r = get_as(&w, &format!("{base}/recipes/{spelling}"), &friend).await;
            assert_eq!(r.status, expected, "{spelling}");
        }
    }
    // The grant does not work through another workspace, also not one of the friend.
    let other = workspace(&w, &friend, "home").await;
    let r = get_as(
        &w,
        &format!("/v1/workspaces/{other}/recipes/{recipe}"),
        &friend,
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    // HEAD follows the rules of GET.
    for (id, expected) in [(recipe, StatusCode::OK), (secret, StatusCode::NOT_FOUND)] {
        let path = format!("{base}/recipes/{id}");
        let r = call(&w, "HEAD", &path, Some(&friend.token), None, &[]).await;
        assert_eq!(r.status, expected);
    }
}

/// A body of an allowed write cannot pull a private record of the owner into the shared recipe.
#[sqlx::test(migrations = "../../migrations")]
async fn a_shared_write_cannot_reference_another_private_record(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "home").await;
    let base = format!("/v1/workspaces/{ws}");
    let recipe = insert_recipe(&pool, ws, "IPA").await;
    let version = insert_version(&pool, ws, recipe, None).await;
    let equipment = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO equipment (id, workspace_id, name, batch_volume_l, efficiency_pct) \
         VALUES ($1, $2, 'Secret kettle', 33, 72)",
    )
    .bind(equipment)
    .bind(ws)
    .execute(&pool)
    .await
    .unwrap();
    let ingredient = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO ingredients (id, workspace_id, kind, name, source) \
         VALUES ($1, $2, 'fermentable', 'Secret malt', 'user')",
    )
    .bind(ingredient)
    .bind(ws)
    .execute(&pool)
    .await
    .unwrap();
    let r = post_as(
        &w,
        &format!("{base}/folders"),
        &owner,
        json!({"name": "Secret folder"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    let folder = r.body["id"].clone();
    let friend = share(&w, ws, &owner, "recipe", recipe, "editor").await;

    let path = format!("{base}/recipe-versions/{version}");
    for (body, pointer) in [
        (json!({"equipment_id": equipment}), "/equipment_id"),
        (
            json!({"fermentables": [{"ingredient_id": ingredient, "amount_kg": 1.0,
                "name": "x", "grain_type": "grain", "yield_pct": 80.0}]}),
            "/fermentables/0/ingredient_id",
        ),
    ] {
        let r = patch_as(&w, &path, &friend, Some(1), body).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{:?}", r.body);
        assert_eq!(r.body["errors"][0]["field"], pointer, "{:?}", r.body);
        assert_eq!(r.body["errors"][0]["code"], "not_found", "{:?}", r.body);
        assert!(!r.body.to_string().contains("Secret"), "{:?}", r.body);
    }
    let path = format!("{base}/recipes/{recipe}");
    let r = patch_as(&w, &path, &friend, Some(1), json!({"folder_id": folder})).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{:?}", r.body);

    // The owner makes the same change. After that the friend can send the present values back.
    let r = patch_as(&w, &path, &owner, Some(1), json!({"folder_id": folder})).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    let current = r.body["version"].as_i64();
    let body = json!({"folder_id": folder, "notes": "mine"});
    let r = patch_as(&w, &path, &friend, current, body).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
}

/// Grants do not mix: edit of one record and view of another stay separate, and a grant adds to
/// a workspace-wide role only inside its record.
#[sqlx::test(migrations = "../../migrations")]
async fn several_grants_of_one_friend_stay_separate(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "home").await;
    let base = format!("/v1/workspaces/{ws}");
    let edited = insert_recipe(&pool, ws, "Edited").await;
    let viewed = insert_recipe(&pool, ws, "Viewed").await;
    let version = insert_version(&pool, ws, viewed, Some(owner.id)).await;
    let batch = insert_batch(&pool, ws, version, "B-1").await;
    let friend = share(&w, ws, &owner, "recipe", edited, "editor").await;
    for (kind, id) in [("recipe", viewed), ("batch", batch)] {
        let email = unique_email();
        let r = post_as(
            &w,
            &format!("{base}/shares"),
            &owner,
            json!({"kind": kind, "id": id, "access": "viewer", "email": email}),
        )
        .await;
        assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
        let r = accept(&w, &friend, &token_for(&w, &email)).await;
        assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    }
    let write = async |id: Uuid| {
        let path = format!("{base}/recipes/{id}");
        let current = get_as(&w, &path, &friend).await.body["version"].as_i64();
        patch_as(&w, &path, &friend, current, json!({"notes": "n"}))
            .await
            .status
    };
    assert_eq!(write(edited).await, StatusCode::OK);
    assert_eq!(write(viewed).await, StatusCode::FORBIDDEN);
    let r = patch_as(
        &w,
        &format!("{base}/batches/{batch}"),
        &friend,
        Some(1),
        json!({"tasting_note": "n"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    assert_only_the_share_is_open(&w, ws, &friend).await;

    // The session names each grant; the workspace-wide list stays empty.
    let r = get_as(&w, "/v1/me/session", &friend).await;
    let entry = &r.body["workspaces"][0];
    assert_eq!(entry["permissions"], json!([]));
    let shares = entry["shares"].as_array().unwrap();
    assert_eq!(shares.len(), 3, "{shares:?}");
    let of = |id: Uuid| shares.iter().find(|s| s["id"] == json!(id)).unwrap();
    assert_eq!(of(edited)["kind"], "recipe");
    assert_eq!(
        of(edited)["permissions"],
        json!(["batch.record", "recipe.edit", "recipe.view"])
    );
    assert_eq!(of(viewed)["permissions"], json!(["recipe.view"]));
    assert_eq!(of(batch)["kind"], "batch");
    let r = get_as(&w, "/v1/me/session", &owner).await;
    assert_eq!(r.body["workspaces"][0]["shares"], json!([]));

    // A workspace-wide viewer role opens every record for reading. The write stays in the grant.
    sqlx::query(
        "INSERT INTO role_assignments (id, workspace_id, member_id, role_id) \
         SELECT $1, $2, m.id, r.id FROM workspace_members m JOIN roles r \
           ON r.workspace_id = m.workspace_id AND r.template_key = 'share_viewer' \
         WHERE m.workspace_id = $2 AND m.user_id = $3",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(friend.id)
    .execute(&pool)
    .await
    .unwrap();
    let r = get_as(&w, &format!("{base}/recipes"), &friend).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    assert_eq!(write(edited).await, StatusCode::OK);
    assert_eq!(write(viewed).await, StatusCode::FORBIDDEN);
    let r = post_as(
        &w,
        &format!("{base}/recipes"),
        &friend,
        json!({"name": "x"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{:?}", r.body);
}

/// A scoped member of a Business workspace keeps the behavior of before: the Home share rules
/// neither open the record endpoints nor close the endpoints without a permission.
#[sqlx::test(migrations = "../../migrations")]
async fn home_share_rules_do_not_touch_a_business_workspace(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let recipe = insert_recipe(&pool, ws, "Lager").await;
    let all = roles(&w, ws, &owner).await;
    let (member, _) = join(
        &w,
        ws,
        &owner,
        json!({"role_id": role_id(&all, "viewer"), "scope_kind": "recipe", "scope_id": recipe}),
    )
    .await;
    let base = format!("/v1/workspaces/{ws}");
    let r = get_as(&w, &format!("{base}/recipes/{recipe}"), &member).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    // The session does not announce a grant that the record endpoints do not accept.
    let r = get_as(&w, "/v1/me/session", &member).await;
    assert_eq!(r.body["workspaces"][0]["shares"], json!([]));
    let r = get_as(&w, &format!("{base}/ingredients"), &member).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn access_changes_need_a_fresh_second_step(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let base = format!("/v1/workspaces/{ws}");
    let all = roles(&w, ws, &owner).await;
    let role = role_id(&all, "operator");
    let (guest, member) = join(&w, ws, &owner, json!({"role_id": role})).await;
    let copy = post_as(
        &w,
        &format!("{base}/roles/{role}/copy"),
        &owner,
        json!({"name": "Mine"}),
    )
    .await
    .body;
    let copy_id = copy["id"].as_str().unwrap().to_owned();
    let member_version = |m: Value| m["version"].as_i64().unwrap();
    let members = get_as(&w, &format!("{base}/members"), &owner).await.body;
    let guest_row = members["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["user_id"] == json!(guest.id))
        .unwrap()
        .clone();
    let version = member_version(guest_row);
    let _ = member;

    // A stale second step: each endpoint answers 403 step_up_required.
    stale_step_up(&w, &owner).await;
    let denied = |r: &Reply| {
        (
            r.status,
            r.body["code"].as_str().unwrap_or_default().to_owned(),
        )
    };
    let expected = (StatusCode::FORBIDDEN, "step_up_required".to_owned());
    let r = post_as(
        &w,
        &format!("{base}/invitations"),
        &owner,
        json!({"email": unique_email(), "role_id": role}),
    )
    .await;
    assert_eq!(denied(&r), expected, "invitation");
    let r = patch_as(
        &w,
        &format!("{base}/roles/{copy_id}"),
        &owner,
        Some(copy["version"].as_i64().unwrap()),
        json!({"name": "Renamed"}),
    )
    .await;
    assert_eq!(denied(&r), expected, "role");
    let r = patch_as(
        &w,
        &format!("{base}/members/{member}"),
        &owner,
        Some(version),
        json!({"status": "disabled"}),
    )
    .await;
    assert_eq!(denied(&r), expected, "member");
    let r = post_as(
        &w,
        &format!("{base}/members/{member}/assignments"),
        &owner,
        json!({"role_id": copy_id}),
    )
    .await;
    assert_eq!(denied(&r), expected, "assignment");

    // A fresh second step: the same calls work.
    fresh_step_up(&w, &owner).await;
    let r = post_as(
        &w,
        &format!("{base}/invitations"),
        &owner,
        json!({"email": unique_email(), "role_id": role}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    let r = patch_as(
        &w,
        &format!("{base}/roles/{copy_id}"),
        &owner,
        Some(copy["version"].as_i64().unwrap()),
        json!({"name": "Renamed"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    let r = patch_as(
        &w,
        &format!("{base}/members/{member}"),
        &owner,
        Some(version),
        json!({"status": "disabled"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    let r = post_as(
        &w,
        &format!("{base}/members/{member}/assignments"),
        &owner,
        json!({"role_id": copy_id}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn support_grant_and_full_export_need_a_fresh_second_step(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let base = format!("/v1/workspaces/{ws}");
    let grants = format!("{base}/support/grants");
    let exports = format!("{base}/exports");
    let full = json!({"scope": "workspace", "format": "zip"});
    let step_up_required = |r: &Reply| {
        (
            r.status,
            r.body["code"].as_str().unwrap_or_default().to_owned(),
        )
    };
    let expected = (StatusCode::FORBIDDEN, "step_up_required".to_owned());

    stale_step_up(&w, &owner).await;
    let r = post_as(&w, &grants, &owner, json!({"hours": 1})).await;
    assert_eq!(step_up_required(&r), expected, "support grant");
    let r = post_as(&w, &exports, &owner, full.clone()).await;
    assert_eq!(step_up_required(&r), expected, "full export");

    fresh_step_up(&w, &owner).await;
    let r = post_as(&w, &grants, &owner, json!({"hours": 1})).await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    let r = post_as(&w, &exports, &owner, full).await;
    assert_eq!(r.status, StatusCode::ACCEPTED, "{:?}", r.body);
}

async fn access_snapshot(pool: &PgPool, ws: Uuid) -> Value {
    sqlx::query_scalar(
        "SELECT jsonb_build_array(
            (SELECT jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)) FROM roles t WHERE workspace_id = $1),
            (SELECT jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)) FROM role_permissions t WHERE workspace_id = $1),
            (SELECT jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)) FROM workspace_members t WHERE workspace_id = $1),
            (SELECT jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)) FROM role_assignments t WHERE workspace_id = $1),
            (SELECT jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)) FROM invitations t WHERE workspace_id = $1),
            (SELECT authz_version FROM workspaces WHERE id = $1)
        )",
    )
    .bind(ws)
    .fetch_one(pool)
    .await
    .unwrap()
}

#[sqlx::test(migrations = "../../migrations")]
async fn remaining_access_actions_need_step_up(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let base = format!("/v1/workspaces/{ws}");
    let role = role_id(&roles(&w, ws, &owner).await, "operator");
    let (_, member) = join(&w, ws, &owner, json!({"role_id": role})).await;
    let members = get_as(&w, &format!("{base}/members"), &owner).await.body;
    let assignment = members["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["id"] == json!(member))
        .unwrap()["assignments"][0]["id"]
        .as_str()
        .unwrap();
    let unused = post_as(
        &w,
        &format!("{base}/roles"),
        &owner,
        json!({"name": "Unused", "permissions": []}),
    )
    .await;
    assert_eq!(unused.status, StatusCode::CREATED);
    let unused_id = unused.body["id"].as_str().unwrap();
    let invitation = post_as(
        &w,
        &format!("{base}/invitations"),
        &owner,
        json!({"email": unique_email(), "role_id": role}),
    )
    .await;
    assert_eq!(invitation.status, StatusCode::CREATED);
    let invitation_id = invitation.body["id"].as_str().unwrap();
    let cases = [
        (
            "POST",
            format!("{base}/roles"),
            Some(json!({"name": "New role", "permissions": []})),
            StatusCode::CREATED,
        ),
        (
            "POST",
            format!("{base}/roles/{role}/copy"),
            Some(json!({"name": "New copy"})),
            StatusCode::CREATED,
        ),
        (
            "DELETE",
            format!("{base}/roles/{unused_id}"),
            None,
            StatusCode::NO_CONTENT,
        ),
        (
            "DELETE",
            format!("{base}/members/{member}/assignments/{assignment}"),
            None,
            StatusCode::NO_CONTENT,
        ),
        (
            "DELETE",
            format!("{base}/members/{member}"),
            None,
            StatusCode::NO_CONTENT,
        ),
        (
            "DELETE",
            format!("{base}/invitations/{invitation_id}"),
            None,
            StatusCode::NO_CONTENT,
        ),
    ];
    for (method, path, body, success) in cases {
        stale_step_up(&w, &owner).await;
        let before = audit_actions(&pool, ws).await;
        let data_before = access_snapshot(&pool, ws).await;
        let mut headers = vec![("idempotency-key", Uuid::new_v4().to_string())];
        if method == "DELETE" && path == format!("{base}/roles/{unused_id}") {
            headers.push(("if-match", "\"1\"".to_owned()));
        }
        let r = call(
            &w,
            method,
            &path,
            Some(&owner.token),
            body.clone(),
            &headers,
        )
        .await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{path}: {:?}", r.body);
        assert_eq!(r.body["code"], "step_up_required");
        assert_eq!(code(&r), "passkey_required");
        assert_eq!(audit_actions(&pool, ws).await, before);
        assert_eq!(access_snapshot(&pool, ws).await, data_before, "{path}");
        fresh_step_up(&w, &owner).await;
        headers[0].1 = Uuid::new_v4().to_string();
        let r = call(&w, method, &path, Some(&owner.token), body, &headers).await;
        assert_eq!(r.status, success, "{path}: {:?}", r.body);
    }
}

/// Session workspace summary of `ws`, as the permission list.
fn session_permissions(r: &Reply, ws: Uuid) -> Vec<String> {
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    r.body["workspaces"]
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["id"] == json!(ws))
        .unwrap_or_else(|| panic!("workspace {ws} in session"))["permissions"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p.as_str().unwrap().to_owned())
        .collect()
}

#[sqlx::test(migrations = "../../migrations")]
async fn session_lists_sorted_permissions_for_each_workspace(pool: PgPool) {
    let w = world(&pool).await;
    let owner_a = login(&w).await;
    let ws_a = workspace(&w, &owner_a, "business").await;
    let owner_b = login(&w).await;
    let ws_b = workspace(&w, &owner_b, "business").await;
    let roles_a = roles(&w, ws_a, &owner_a).await;
    let roles_b = roles(&w, ws_b, &owner_b).await;

    // One member with a role: the list equals what the request context holds.
    let (viewer, _) = join(
        &w,
        ws_a,
        &owner_a,
        json!({"role_id": role_id(&roles_a, "viewer")}),
    )
    .await;
    let held = perms_of(&probe(&w, ws_a, &viewer).await);
    let listed = session_permissions(&get_as(&w, "/v1/me/session", &viewer).await, ws_a);
    assert!(!listed.is_empty());
    assert_eq!(listed.iter().cloned().collect::<BTreeSet<_>>(), held);
    let mut sorted = listed.clone();
    sorted.sort();
    assert_eq!(listed, sorted);

    // The same user joins a second workspace with another role: two separate lists.
    let email = unique_email();
    let r = post_as(
        &w,
        &format!("/v1/workspaces/{ws_b}/invitations"),
        &owner_b,
        json!({"email": email, "role_id": role_id(&roles_b, "brewmaster")}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    let r = accept(&w, &viewer, &token_for(&w, &email)).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    let session = get_as(&w, "/v1/me/session", &viewer).await;
    assert_eq!(session.body["workspaces"].as_array().unwrap().len(), 2);
    let in_a = session_permissions(&session, ws_a);
    let in_b = session_permissions(&session, ws_b);
    assert_eq!(in_a, listed);
    assert_eq!(
        in_b.iter().cloned().collect::<BTreeSet<_>>(),
        perms_of(&probe(&w, ws_b, &viewer).await)
    );
    assert_ne!(in_a, in_b);
}

// --- workspace mode (E58) -------------------------------------------------------------------

/// The problem code of an answer (not the code of a field).
fn top_code(r: &Reply) -> &str {
    r.body["code"].as_str().unwrap_or_default()
}

async fn mode_of(w: &World, ws: Uuid, u: &User) -> Reply {
    get_as(w, &format!("/v1/workspaces/{ws}/mode"), u).await
}

async fn set_mode(w: &World, ws: Uuid, u: &User, version: Option<i64>, mode: &str) -> Reply {
    let extra: Vec<_> = version
        .map(|v| ("if-match", format!("\"{v}\"")))
        .into_iter()
        .collect();
    call(
        w,
        "PUT",
        &format!("/v1/workspaces/{ws}/mode"),
        Some(&u.token),
        Some(json!({"mode": mode})),
        &extra,
    )
    .await
}

/// Changes the mode with the current version and returns the answer.
async fn switch_mode(w: &World, ws: Uuid, u: &User, mode: &str) -> Value {
    let version = mode_of(w, ws, u).await.body["version"].as_i64().unwrap();
    let r = set_mode(w, ws, u, Some(version), mode).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    r.body
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_home_workspace_becomes_a_business_workspace_with_the_preset_roles(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "home").await;
    let recipe = insert_recipe(&pool, ws, "IPA").await;
    // An older Home administrator role has no container permissions (migration 0252).
    sqlx::query(
        "DELETE FROM role_permissions WHERE workspace_id = $1 \
         AND permission IN ('field.view', 'container.status', 'container.manage')",
    )
    .bind(ws)
    .execute(&pool)
    .await
    .unwrap();

    let changed = switch_mode(&w, ws, &owner, "business").await;
    assert_eq!(changed["mode"], "business");

    let all = roles(&w, ws, &owner).await;
    for key in [
        "admin",
        "brewmaster",
        "operator",
        "quality",
        "warehouse",
        "viewer",
        "saha",
        "share_editor",
        "share_viewer",
    ] {
        assert_eq!(
            all.iter().filter(|r| r["template_key"] == key).count(),
            1,
            "{key}"
        );
    }
    let viewer = all.iter().find(|r| r["template_key"] == "viewer").unwrap();
    assert_eq!(viewer["name"], "Viewer (Business)");
    assert!(perms_of(&probe(&w, ws, &owner).await).contains("container.manage"));
    let kept: i64 = sqlx::query_scalar("SELECT count(*) FROM recipes WHERE id = $1")
        .bind(recipe)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(kept, 1);
    let modes: (Value, Value) = sqlx::query_as(
        "SELECT previous_value, new_value FROM audit_log \
         WHERE workspace_id = $1 AND action = 'workspace.mode_change'",
    )
    .bind(ws)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(
        (&modes.0["mode"], &modes.1["mode"]),
        (&json!("home"), &json!("business"))
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_change_to_home_hides_the_business_records_and_a_change_back_shows_them(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let all = roles(&w, ws, &owner).await;
    let (operator, _) = join(
        &w,
        ws,
        &owner,
        json!({"role_id": role_id(&all, "operator")}),
    )
    .await;
    // The administrator removed one preset role; it must not come back.
    let quality = all.iter().find(|r| r["template_key"] == "quality").unwrap();
    let r = call(
        &w,
        "DELETE",
        &format!(
            "/v1/workspaces/{ws}/roles/{}",
            quality["id"].as_str().unwrap()
        ),
        Some(&owner.token),
        None,
        &[("if-match", format!("\"{}\"", quality["version"]))],
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{:?}", r.body);

    let home = switch_mode(&w, ws, &owner, "home").await;
    assert_eq!(
        (&home["mode"], &home["other_members"]),
        (&json!("home"), &json!(1))
    );
    let r = get_as(&w, &format!("/v1/workspaces/{ws}/roles"), &owner).await;
    assert_eq!(
        (r.status, top_code(&r)),
        (StatusCode::FORBIDDEN, "module_disabled")
    );
    // The member keeps the access of the role.
    assert!(perms_of(&probe(&w, ws, &operator).await).contains("batch.record"));

    switch_mode(&w, ws, &owner, "business").await;
    let after = roles(&w, ws, &owner).await;
    assert!(after.iter().all(|r| r["template_key"] != "quality"));
    // The roles of before stay, and Home added its two sharing roles once.
    assert_eq!(after.len(), all.len() - 1 + 2);
    assert_eq!(role_id(&after, "operator"), role_id(&all, "operator"));
    let changes = audit_actions(&pool, ws)
        .await
        .into_iter()
        .filter(|a| a == "workspace.mode_change")
        .count();
    assert_eq!(changes, 2);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_mode_change_does_not_move_the_end_of_the_trial(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    for first in ["home", "business"] {
        let other = if first == "home" { "business" } else { "home" };
        let ws = workspace(&w, &owner, first).await;
        let path = format!("/v1/workspaces/{ws}/subscription");
        let before = get_as(&w, &path, &owner).await.body["trial_ends_at"].clone();
        assert!(before.is_string(), "{before:?}");
        // Two changes: the second one must not replace the stored first mode.
        for mode in [other, first, other] {
            switch_mode(&w, ws, &owner, mode).await;
            assert_eq!(
                get_as(&w, &path, &owner).await.body["trial_ends_at"],
                before,
                "{first} -> {mode}"
            );
        }
        let stored: Option<String> =
            sqlx::query_scalar("SELECT trial_mode FROM workspaces WHERE id = $1")
                .bind(ws)
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(stored.as_deref(), Some(first));
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_mode_change_needs_the_permission_the_second_step_and_the_version(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let all = roles(&w, ws, &owner).await;
    let (brewmaster, _) = join(
        &w,
        ws,
        &owner,
        json!({"role_id": role_id(&all, "brewmaster")}),
    )
    .await;
    let stranger = login(&w).await;
    let version = mode_of(&w, ws, &owner).await.body["version"]
        .as_i64()
        .unwrap();

    let r = set_mode(&w, ws, &brewmaster, Some(version), "home").await;
    assert_eq!(
        (r.status, top_code(&r)),
        (StatusCode::FORBIDDEN, "forbidden")
    );
    assert_eq!(
        mode_of(&w, ws, &brewmaster).await.status,
        StatusCode::FORBIDDEN
    );
    let r = set_mode(&w, ws, &stranger, Some(version), "home").await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = set_mode(&w, ws, &owner, Some(version), "club").await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{:?}", r.body);
    let r = set_mode(&w, ws, &owner, None, "home").await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED, "{:?}", r.body);
    let r = set_mode(&w, ws, &owner, Some(version - 1), "home").await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED, "{:?}", r.body);
    assert_eq!(r.body["current"]["mode"], "business");

    stale_step_up(&w, &owner).await;
    let r = set_mode(&w, ws, &owner, Some(version), "home").await;
    assert_eq!(
        (r.status, top_code(&r)),
        (StatusCode::FORBIDDEN, "step_up_required")
    );
    assert_eq!(mode_of(&w, ws, &owner).await.body["mode"], "business");

    // A retry with the old version finds the mode already set: no error and no second record.
    fresh_step_up(&w, &owner).await;
    let first = set_mode(&w, ws, &owner, Some(version), "home").await;
    let retry = set_mode(&w, ws, &owner, Some(version), "home").await;
    assert_eq!(
        (first.status, retry.status),
        (StatusCode::OK, StatusCode::OK)
    );
    assert_eq!(first.body, retry.body);
    let changes = audit_actions(&pool, ws)
        .await
        .into_iter()
        .filter(|a| a == "workspace.mode_change")
        .count();
    assert_eq!(changes, 1);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_workspace_invitation_waits_while_the_workspace_is_in_home_mode(pool: PgPool) {
    let w = world(&pool).await;
    let owner = login(&w).await;
    let ws = workspace(&w, &owner, "business").await;
    let all = roles(&w, ws, &owner).await;
    let email = unique_email();
    let r = post_as(
        &w,
        &format!("/v1/workspaces/{ws}/invitations"),
        &owner,
        json!({"email": email, "role_id": role_id(&all, "operator")}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    let token = token_for(&w, &email);
    let guest = login(&w).await;

    switch_mode(&w, ws, &owner, "home").await;
    assert_eq!(
        accept(&w, &guest, &token).await.status,
        StatusCode::NOT_FOUND
    );
    switch_mode(&w, ws, &owner, "business").await;
    assert_eq!(accept(&w, &guest, &token).await.status, StatusCode::OK);
}
