//! Escalation chain of an alert rule in the worker (#1908). Needs PostgreSQL only: the tests call
//! the rule evaluation and the tick directly.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::sync::{Arc, Mutex};

use chrono::{DateTime, Duration, Utc};
use common::{Fake, Seed, seed, worker_pool};
use notifier::{
    alert,
    apns::ApnsConfig,
    deliver::{Deliverer, Outcome, deliver_one},
    enter_workspace,
    smtp::SmtpConfig,
    tick,
};
use serde_json::{Value, json};
use sqlx::PgPool;
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    net::TcpListener,
};
use uuid::Uuid;

/// Business workspace with a second member, a third member with the role `brewer`, a shift with
/// the second member, a rule with three levels and one measurement that fires it.
struct Chain {
    s: Seed,
    second: Uuid,
    brewer: Uuid,
    rule: Uuid,
    start: DateTime<Utc>,
}

async fn member(base: &PgPool, ws: Uuid) -> (Uuid, Uuid) {
    let (user, member) = (Uuid::now_v7(), Uuid::now_v7());
    sqlx::query("INSERT INTO users (id, display_name) VALUES ($1, 'M')")
        .bind(user)
        .execute(base)
        .await
        .unwrap();
    sqlx::query("INSERT INTO workspace_members (id, workspace_id, user_id) VALUES ($1, $2, $3)")
        .bind(member)
        .bind(ws)
        .bind(user)
        .execute(base)
        .await
        .unwrap();
    (user, member)
}

/// A shift with one member on call.
async fn shift_of(base: &PgPool, ws: Uuid, on_call: Uuid) -> Uuid {
    let shift = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO notification_shifts (id, workspace_id, name, days, start_time, end_time,
             timezone)
         VALUES ($1, $2, 'Night', '{1}', '22:00', '06:00', 'UTC')",
    )
    .bind(shift)
    .bind(ws)
    .execute(base)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO notification_shift_members (workspace_id, shift_id, member_id)
         VALUES ($1, $2, $3)",
    )
    .bind(ws)
    .bind(shift)
    .bind(on_call)
    .execute(base)
    .await
    .unwrap();
    shift
}

async fn chain(base: &PgPool) -> Chain {
    let s = seed(base).await;
    let run = |sql: &'static str| sqlx::query(sql);
    run("UPDATE workspaces SET mode = 'business' WHERE id = $1")
        .bind(s.ws)
        .execute(base)
        .await
        .unwrap();
    let (second_user, second) = member(base, s.ws).await;
    let (_, brewer) = member(base, s.ws).await;
    let brewer_role = Uuid::now_v7();
    run("INSERT INTO roles (id, workspace_id, name, template_key) VALUES ($1, $2, 'B', 'brewer')")
        .bind(brewer_role)
        .bind(s.ws)
        .execute(base)
        .await
        .unwrap();
    run(
        "INSERT INTO role_assignments (id, workspace_id, member_id, role_id)
         VALUES ($1, $2, $3, $4)",
    )
    .bind(Uuid::now_v7())
    .bind(s.ws)
    .bind(brewer)
    .bind(brewer_role)
    .execute(base)
    .await
    .unwrap();
    let shift = shift_of(base, s.ws, second).await;
    let rule = Uuid::now_v7();
    run("INSERT INTO alert_rules (id, workspace_id, name, condition) VALUES ($1, $2, 'Warm', $3)")
        .bind(rule)
        .bind(s.ws)
        .bind(json!({"schema_version": 1, "measurement": "temp_c", "op": "gt", "value": 22.0}))
        .execute(base)
        .await
        .unwrap();
    let levels = [
        (1_i16, 10, "user", second_user.to_string(), "push"),
        (2, 30, "role", "brewer".to_owned(), "email"),
        (3, 60, "group", shift.to_string(), "push"),
    ];
    for (level, after, notify, target, channel) in levels {
        run(
            "INSERT INTO alert_rule_escalations (workspace_id, rule_id, level, after_minutes,
                 notify, target_id, channel)
             VALUES ($1, $2, $3, $4, $5, $6, $7)",
        )
        .bind(s.ws)
        .bind(rule)
        .bind(level)
        .bind(after)
        .bind(notify)
        .bind(target)
        .bind(channel)
        .execute(base)
        .await
        .unwrap();
    }
    run("SELECT create_measurement_partition(current_date)")
        .execute(base)
        .await
        .unwrap();
    run(
        "INSERT INTO measurements (id, workspace_id, batch_id, kind, value, measured_at, source,
             created_by)
         VALUES ($1, $2, $3, 'temp_c', 25, now(), 'manual', $4)",
    )
    .bind(Uuid::now_v7())
    .bind(s.ws)
    .bind(s.batch)
    .bind(s.user)
    .execute(base)
    .await
    .unwrap();
    Chain {
        s,
        second,
        brewer,
        rule,
        start: "2026-12-24T12:00:00Z".parse().unwrap(),
    }
}

async fn evaluate(pool: &PgPool, c: &Chain, now: DateTime<Utc>) -> usize {
    let mut tx = pool.begin().await.unwrap();
    enter_workspace(&mut tx, c.s.ws).await.unwrap();
    let created = alert::evaluate_batch(&mut tx, c.s.ws, c.s.batch, now)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    created
}

/// Runs the tick `minutes` after the start of the alert.
async fn tick_at(pool: &PgPool, c: &Chain, minutes: i64) {
    let d = Deliverer::new(None, None);
    tick::run_due(pool, &d, c.start + Duration::minutes(minutes))
        .await
        .unwrap();
}

/// The escalation notifications: level, member and channel.
async fn sent(base: &PgPool) -> Vec<(i64, Uuid, String)> {
    sqlx::query_as(
        "SELECT (params->>'escalation_level')::bigint, recipient_member_id, channel
         FROM notifications WHERE params ? 'escalation_level' ORDER BY 1, 2",
    )
    .fetch_all(base)
    .await
    .unwrap()
}

async fn states(base: &PgPool) -> Vec<(i16, Option<DateTime<Utc>>, bool)> {
    sqlx::query_as(
        "SELECT next_level, due_at, stopped_at IS NOT NULL FROM alert_escalations ORDER BY id",
    )
    .fetch_all(base)
    .await
    .unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn each_level_goes_out_once_also_after_a_restart_and_with_two_workers(base: PgPool) {
    let c = chain(&base).await;
    let pool = worker_pool(&base).await;
    assert_eq!(evaluate(&pool, &c, c.start).await, 3);
    assert_eq!(
        states(&base).await,
        [(1, Some(c.start + Duration::minutes(10)), false)]
    );

    tick_at(&pool, &c, 9).await;
    assert!(sent(&base).await.is_empty());

    // A row that another worker holds is left alone.
    let mut held = base.begin().await.unwrap();
    sqlx::query("SELECT id FROM alert_escalations FOR UPDATE")
        .execute(&mut *held)
        .await
        .unwrap();
    tick_at(&pool, &c, 10).await;
    assert!(sent(&base).await.is_empty());
    held.rollback().await.unwrap();

    // Two workers at the same time.
    let second_worker = worker_pool(&base).await;
    tokio::join!(tick_at(&pool, &c, 10), tick_at(&second_worker, &c, 10));
    tick_at(&pool, &c, 11).await;
    let level1 = (1, c.second, "push".to_owned());
    assert_eq!(sent(&base).await, std::slice::from_ref(&level1));

    // The worker restarts: a new pool reads the state from the database. A new measurement event
    // in a later cooldown window joins the running chain.
    pool.close().await;
    let pool = worker_pool(&base).await;
    assert_eq!(
        evaluate(&pool, &c, c.start + Duration::minutes(70)).await,
        3
    );
    assert_eq!(states(&base).await.len(), 1);
    // The changed rule does not change the running chain.
    sqlx::query("DELETE FROM alert_rule_escalations WHERE rule_id = $1")
        .bind(c.rule)
        .execute(&base)
        .await
        .unwrap();
    // Both following levels are overdue: one level for each tick.
    tick_at(&pool, &c, 70).await;
    let level2 = (2, c.brewer, "email".to_owned());
    assert_eq!(sent(&base).await, [level1.clone(), level2.clone()]);
    tick_at(&pool, &c, 70).await;
    tick_at(&pool, &c, 90).await;
    assert_eq!(
        sent(&base).await,
        [level1, level2, (3, c.second, "push".to_owned())]
    );
    assert_eq!(states(&base).await, [(4, None, false)]);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_acknowledged_alert_stops_the_chain(base: PgPool) {
    let c = chain(&base).await;
    let pool = worker_pool(&base).await;
    evaluate(&pool, &c, c.start).await;
    tick_at(&pool, &c, 10).await;
    // Another member than the first recipients of level 1 acknowledges the first alert.
    sqlx::query(
        "UPDATE notifications SET status = 'acknowledged'
         WHERE recipient_member_id = $1 AND NOT params ? 'escalation_level'",
    )
    .bind(c.s.member)
    .execute(&base)
    .await
    .unwrap();
    tick_at(&pool, &c, 120).await;
    assert_eq!(sent(&base).await.len(), 1);
    assert_eq!(states(&base).await, [(2, None, true)]);

    // The next alert of the rule starts a new chain; closing an escalated notification stops it.
    let later = c.start + Duration::minutes(180);
    evaluate(&pool, &c, later).await;
    tick_at(&pool, &c, 190).await;
    sqlx::query(
        "UPDATE notifications SET status = 'resolved'
         WHERE params ? 'escalation_level' AND status = 'open'",
    )
    .execute(&base)
    .await
    .unwrap();
    tick_at(&pool, &c, 300).await;
    assert_eq!(sent(&base).await.len(), 2);
    assert_eq!(states(&base).await, [(2, None, true), (2, None, true)]);
}

/// A longer cooldown starts its window before the old chain started. The new alert still gets a
/// chain.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_changed_cooldown_does_not_suppress_the_chain_of_a_new_alert(base: PgPool) {
    let c = chain(&base).await;
    let pool = worker_pool(&base).await;
    evaluate(&pool, &c, c.start).await;
    sqlx::query("UPDATE notifications SET status = 'dismissed'")
        .execute(&base)
        .await
        .unwrap();
    // The same window gives no second chain.
    evaluate(&pool, &c, c.start + Duration::minutes(1)).await;
    assert_eq!(states(&base).await.len(), 1);
    sqlx::query(
        "UPDATE alert_rules SET condition = condition || '{\"cooldown_min\": 1440}' WHERE id = $1",
    )
    .bind(c.rule)
    .execute(&base)
    .await
    .unwrap();
    assert_eq!(
        evaluate(&pool, &c, c.start + Duration::minutes(60)).await,
        3
    );
    assert_eq!(states(&base).await.len(), 2);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_home_workspace_and_a_rule_without_levels_start_no_chain(base: PgPool) {
    let c = chain(&base).await;
    sqlx::query("UPDATE workspaces SET mode = 'home' WHERE id = $1")
        .bind(c.s.ws)
        .execute(&base)
        .await
        .unwrap();
    let pool = worker_pool(&base).await;
    assert_eq!(evaluate(&pool, &c, c.start).await, 3);
    assert!(states(&base).await.is_empty());
    let linked: Value = sqlx::query_scalar(
        "SELECT to_jsonb(count(*)) FROM notifications WHERE alert_escalation_id IS NOT NULL",
    )
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!(linked, json!(0));
}

/// The channel of a level selects the delivery: an `email` level sends no push.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_channel_of_a_level_selects_the_delivery(base: PgPool) {
    let c = chain(&base).await;
    let fake = Fake::start(|_| (200, json!({}))).await;
    let d = Deliverer::new(
        Some(ApnsConfig {
            base_url: Some(fake.url.clone()),
            topic: "app.demleme.test".to_owned(),
            signer: None,
        }),
        None,
    );
    sqlx::query(
        "INSERT INTO push_targets (id, user_id, environment, token)
         SELECT gen_random_uuid(), user_id, 'sandbox', 'ab' || replace(id::text, '-', '')
         FROM workspace_members WHERE workspace_id = $1",
    )
    .bind(c.s.ws)
    .execute(&base)
    .await
    .unwrap();
    let pool = worker_pool(&base).await;
    evaluate(&pool, &c, c.start).await;
    tick_at(&pool, &c, 10).await;
    tick_at(&pool, &c, 30).await;
    let rows: Vec<(Uuid, Option<String>)> =
        sqlx::query_as("SELECT id, channel FROM notifications WHERE params ? 'escalation_level'")
            .fetch_all(&base)
            .await
            .unwrap();
    assert_eq!(rows.len(), 2);
    for (id, channel) in rows {
        sqlx::query("UPDATE notifications SET delivered_at = NULL WHERE id = $1")
            .bind(id)
            .execute(&base)
            .await
            .unwrap();
        let mut tx = pool.begin().await.unwrap();
        enter_workspace(&mut tx, c.s.ws).await.unwrap();
        let far = Utc::now() + Duration::days(1);
        let outcome = deliver_one(&mut tx, &d, c.s.ws, id, far).await.unwrap();
        tx.rollback().await.unwrap();
        let pushes = usize::from(channel.as_deref() == Some("push"));
        assert_eq!(
            outcome,
            Outcome::Delivered {
                pushes,
                email: false
            },
            "{channel:?}"
        );
    }
}

fn apns_to(fake: &Fake) -> Deliverer {
    Deliverer::new(
        Some(ApnsConfig {
            base_url: Some(fake.url.clone()),
            topic: "app.demleme.test".to_owned(),
            signer: None,
        }),
        None,
    )
}

async fn push_targets_for_all(base: &PgPool, ws: Uuid) {
    sqlx::query(
        "INSERT INTO push_targets (id, user_id, environment, token)
         SELECT gen_random_uuid(), user_id, 'sandbox', 'ab' || replace(id::text, '-', '')
         FROM workspace_members WHERE workspace_id = $1",
    )
    .bind(ws)
    .execute(base)
    .await
    .unwrap();
}

/// Makes one notification due again and delivers it, as after quiet hours.
async fn deliver_again(
    base: &PgPool,
    pool: &PgPool,
    d: &Deliverer,
    c: &Chain,
    id: Uuid,
) -> Outcome {
    sqlx::query("UPDATE notifications SET delivered_at = NULL WHERE id = $1")
        .bind(id)
        .execute(base)
        .await
        .unwrap();
    let mut tx = pool.begin().await.unwrap();
    enter_workspace(&mut tx, c.s.ws).await.unwrap();
    let far = Utc::now() + Duration::days(1);
    let outcome = deliver_one(&mut tx, d, c.s.ws, id, far).await.unwrap();
    tx.commit().await.unwrap();
    outcome
}

async fn level_notification(base: &PgPool, level: i64) -> Uuid {
    sqlx::query_scalar(
        "SELECT id FROM notifications WHERE (params->>'escalation_level')::bigint = $1",
    )
    .bind(level)
    .fetch_one(base)
    .await
    .unwrap()
}

async fn handled(base: &PgPool, id: Uuid) -> bool {
    sqlx::query_scalar("SELECT delivered_at IS NOT NULL FROM notifications WHERE id = $1")
        .bind(id)
        .fetch_one(base)
        .await
        .unwrap()
}

const ONE_PUSH: Outcome = Outcome::Delivered {
    pushes: 1,
    email: false,
};

/// A deferred notification is not sent after the alert was answered; the last level of a chain
/// that only ran out still goes.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_answered_alert_sends_no_deferred_notification(base: PgPool) {
    let c = chain(&base).await;
    push_targets_for_all(&base, c.s.ws).await;
    let fake = Fake::start(|_| (200, json!({}))).await;
    let d = apns_to(&fake);
    let pool = worker_pool(&base).await;
    evaluate(&pool, &c, c.start).await;
    for minutes in [10, 30, 60] {
        tick_at(&pool, &c, minutes).await;
    }
    assert_eq!(states(&base).await, [(4, None, false)]);
    let last = level_notification(&base, 3).await;
    assert_eq!(deliver_again(&base, &pool, &d, &c, last).await, ONE_PUSH);

    sqlx::query("UPDATE notifications SET status = 'acknowledged' WHERE id = $1")
        .bind(level_notification(&base, 1).await)
        .execute(&base)
        .await
        .unwrap();
    let pushes = fake.seen().len();
    assert_eq!(
        deliver_again(&base, &pool, &d, &c, last).await,
        Outcome::Skipped
    );
    assert_eq!(fake.seen().len(), pushes);
    assert!(handled(&base, last).await);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_member_who_left_gets_nothing(base: PgPool) {
    let c = chain(&base).await;
    push_targets_for_all(&base, c.s.ws).await;
    let fake = Fake::start(|_| (200, json!({}))).await;
    let d = apns_to(&fake);
    let pool = worker_pool(&base).await;
    evaluate(&pool, &c, c.start).await;
    tick_at(&pool, &c, 10).await;
    let id = level_notification(&base, 1).await;
    for change in [
        "UPDATE workspace_members SET status = 'disabled' WHERE id = $1",
        "UPDATE workspace_members SET status = 'active', deleted_at = now() WHERE id = $1",
    ] {
        sqlx::query(change)
            .bind(c.second)
            .execute(&base)
            .await
            .unwrap();
        assert_eq!(
            deliver_again(&base, &pool, &d, &c, id).await,
            Outcome::Skipped,
            "{change}"
        );
        assert!(handled(&base, id).await, "{change}");
    }
    assert!(fake.seen().is_empty());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_closed_batch_or_workspace_stops_the_chain(base: PgPool) {
    let c = chain(&base).await;
    let pool = worker_pool(&base).await;
    evaluate(&pool, &c, c.start).await;
    let cases = [
        (
            "UPDATE batches SET stage = 'completed', completed_at = now() WHERE workspace_id = $1",
            "UPDATE batches SET stage = 'planned', completed_at = NULL WHERE workspace_id = $1",
        ),
        (
            "UPDATE batches SET stage = 'cancelled' WHERE workspace_id = $1",
            "UPDATE batches SET stage = 'planned' WHERE workspace_id = $1",
        ),
        (
            "UPDATE batches SET deleted_at = now() WHERE workspace_id = $1",
            "UPDATE batches SET deleted_at = NULL WHERE workspace_id = $1",
        ),
        (
            "UPDATE workspaces SET deleted_at = now() WHERE id = $1",
            "UPDATE workspaces SET deleted_at = NULL WHERE id = $1",
        ),
    ];
    for (close, reopen) in cases {
        sqlx::query(close)
            .bind(c.s.ws)
            .execute(&base)
            .await
            .unwrap();
        tick_at(&pool, &c, 10).await;
        assert_eq!(states(&base).await, [(1, None, true)], "{close}");
        assert!(sent(&base).await.is_empty(), "{close}");
        sqlx::query(reopen)
            .bind(c.s.ws)
            .execute(&base)
            .await
            .unwrap();
        sqlx::query("UPDATE alert_escalations SET stopped_at = NULL, due_at = $1")
            .bind(c.start + Duration::minutes(10))
            .execute(&base)
            .await
            .unwrap();
    }
}

/// An evaluation waits for the worker that ends the running chain, and then does not join it.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_evaluation_does_not_join_a_chain_that_ends_now(base: PgPool) {
    let c = chain(&base).await;
    let pool = worker_pool(&base).await;
    evaluate(&pool, &c, c.start).await;
    let mut ending = base.begin().await.unwrap();
    sqlx::query("UPDATE alert_escalations SET due_at = NULL")
        .execute(&mut *ending)
        .await
        .unwrap();
    let commit = async {
        tokio::time::sleep(std::time::Duration::from_millis(500)).await;
        ending.commit().await.unwrap();
    };
    let (created, ()) = tokio::join!(evaluate(&pool, &c, c.start + Duration::minutes(70)), commit);
    assert_eq!(created, 3);
    assert_eq!(states(&base).await.len(), 2);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn one_chain_for_each_batch_and_cooldown_window(base: PgPool) {
    let c = chain(&base).await;
    let pool = worker_pool(&base).await;
    evaluate(&pool, &c, c.start).await;
    sqlx::query("UPDATE notifications SET status = 'acknowledged'")
        .execute(&base)
        .await
        .unwrap();
    // A new member gets the alert in the same window, but no second chain starts.
    member(&base, c.s.ws).await;
    assert_eq!(evaluate(&pool, &c, c.start + Duration::minutes(5)).await, 1);
    assert_eq!(states(&base).await.len(), 1);

    // A second batch has its own alert and chain in the same window.
    let other = second_batch(&base, &c).await;
    let c2 = Chain {
        s: Seed {
            batch: other,
            ..c.s
        },
        ..c
    };
    assert_eq!(
        evaluate(&pool, &c2, c.start + Duration::minutes(5)).await,
        4
    );
    assert_eq!(states(&base).await.len(), 2);
}

/// A second batch of the same recipe version with a measurement that fires the rule.
async fn second_batch(base: &PgPool, c: &Chain) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO batches (id, workspace_id, code, recipe_version_id)
         SELECT $1, workspace_id, 'B-002', recipe_version_id FROM batches WHERE id = $2",
    )
    .bind(id)
    .bind(c.s.batch)
    .execute(base)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO measurements (id, workspace_id, batch_id, kind, value, measured_at, source,
             created_by)
         VALUES ($1, $2, $3, 'temp_c', 26, now(), 'manual', $4)",
    )
    .bind(Uuid::now_v7())
    .bind(c.s.ws)
    .bind(id)
    .bind(c.s.user)
    .execute(base)
    .await
    .unwrap();
    id
}

/// A scoped role assignment counts only for a batch that its scope holds.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_role_scope_limits_the_recipients(base: PgPool) {
    let c = chain(&base).await;
    let pool = worker_pool(&base).await;
    let other = second_batch(&base, &c).await;
    let (area, vessel) = (Uuid::now_v7(), Uuid::now_v7());
    sqlx::query("INSERT INTO production_areas (id, workspace_id, name) VALUES ($1, $2, 'Cellar')")
        .bind(area)
        .bind(c.s.ws)
        .execute(&base)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO vessels (id, workspace_id, code, kind, capacity_l, area_id)
         VALUES ($1, $2, 'FV1', 'fermenter', 80, $3)",
    )
    .bind(vessel)
    .bind(c.s.ws)
    .bind(area)
    .execute(&base)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO vessel_occupancies (id, workspace_id, batch_id, vessel_id, status, period,
             volume_l)
         VALUES ($1, $2, $3, $4, 'actual', tstzrange(now() - interval '1 day', NULL, '[)'), 20)",
    )
    .bind(Uuid::now_v7())
    .bind(c.s.ws)
    .bind(c.s.batch)
    .bind(vessel)
    .execute(&base)
    .await
    .unwrap();
    let recipe: Uuid = sqlx::query_scalar(
        "SELECT v.recipe_id FROM batches b JOIN recipe_versions v ON v.id = b.recipe_version_id
         WHERE b.id = $1",
    )
    .bind(c.s.batch)
    .fetch_one(&base)
    .await
    .unwrap();
    let role: Uuid = sqlx::query_scalar("SELECT id FROM roles WHERE workspace_id = $1")
        .bind(c.s.ws)
        .fetch_one(&base)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO role_permissions (workspace_id, role_id, permission)
         VALUES ($1, $2, 'batch.record')",
    )
    .bind(c.s.ws)
    .bind(role)
    .execute(&base)
    .await
    .unwrap();
    let mut expected = vec![c.brewer];
    for (kind, id, matches) in [
        ("batch", c.s.batch, true),
        ("recipe", recipe, true),
        ("vessel", vessel, true),
        ("area", area, true),
        ("batch", other, false),
    ] {
        let (_, m) = member(&base, c.s.ws).await;
        sqlx::query(
            "INSERT INTO role_assignments (id, workspace_id, member_id, role_id, scope_kind,
                 scope_id)
             VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(Uuid::now_v7())
        .bind(c.s.ws)
        .bind(m)
        .bind(role)
        .bind(kind)
        .bind(id)
        .execute(&base)
        .await
        .unwrap();
        if matches {
            expected.push(m);
        }
    }
    expected.sort();
    // Alert recipients (the permission) and the `role` level.
    assert_eq!(evaluate(&pool, &c, c.start).await, expected.len());
    tick_at(&pool, &c, 10).await;
    tick_at(&pool, &c, 30).await;
    let level2: Vec<Uuid> = sent(&base)
        .await
        .into_iter()
        .filter(|(level, ..)| *level == 2)
        .map(|(_, member, _)| member)
        .collect();
    assert_eq!(level2, expected);
}

/// A relay that accepts every mail and keeps its `DATA`.
async fn fake_smtp() -> (u16, Arc<Mutex<Vec<String>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let mails: Arc<Mutex<Vec<String>>> = Arc::default();
    let kept = mails.clone();
    tokio::spawn(async move {
        while let Ok((stream, _)) = listener.accept().await {
            let (read, mut write) = stream.into_split();
            let mut lines = BufReader::new(read).lines();
            write.write_all(b"220 fake\r\n").await.unwrap();
            let mut data: Option<String> = None;
            while let Ok(Some(line)) = lines.next_line().await {
                let answer: &[u8] = match &mut data {
                    Some(body) if line == "." => {
                        kept.lock().unwrap().push(body.clone());
                        data = None;
                        b"250 ok\r\n"
                    }
                    Some(body) => {
                        body.push_str(&line);
                        body.push('\n');
                        continue;
                    }
                    None if line == "DATA" => {
                        data = Some(String::new());
                        b"354 go\r\n"
                    }
                    None => b"250 ok\r\n",
                };
                if write.write_all(answer).await.is_err() {
                    break;
                }
            }
        }
    });
    (port, mails)
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_email_level_sends_one_mail_without_content(base: PgPool) {
    let c = chain(&base).await;
    sqlx::query(
        "UPDATE users SET contact_email = 'brewer@example.com', contact_email_verified_at = now()
         WHERE id = (SELECT user_id FROM workspace_members WHERE id = $1)",
    )
    .bind(c.brewer)
    .execute(&base)
    .await
    .unwrap();
    let pool = worker_pool(&base).await;
    let (port, mails) = fake_smtp().await;
    let d = Deliverer::new(
        None,
        Some(SmtpConfig {
            host: "127.0.0.1".to_owned(),
            port,
            from: "no-reply@gristora.local".to_owned(),
        }),
    );
    evaluate(&pool, &c, c.start).await;
    tick_at(&pool, &c, 10).await;
    tick_at(&pool, &c, 30).await;
    let id = level_notification(&base, 2).await;
    let outcome = deliver_again(&base, &pool, &d, &c, id).await;
    assert_eq!(
        outcome,
        Outcome::Delivered {
            pushes: 0,
            email: true
        }
    );
    let mails = mails.lock().unwrap().clone();
    assert_eq!(mails.len(), 1);
    let mail = &mails[0];
    assert!(mail.contains("To: <brewer@example.com>"), "{mail}");
    assert!(mail.contains("An alert waits for an answer"), "{mail}");
    let body = mail.split_once("\n\n").unwrap().1;
    assert!(!body.contains("Warm") && !body.contains("25"), "{mail}");
}
