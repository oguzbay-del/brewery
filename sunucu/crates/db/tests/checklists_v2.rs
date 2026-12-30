//! Migrations 0309 (checklists) and 0310 (permissions v2): the database keeps the rules that an
//! API handler can miss, also under concurrency.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::{Role, create_workspace, id, pool_as, run, set_context, sqlstate};
use sqlx::{PgPool, types::Uuid};

/// Runs `sql` and returns the SQLSTATE, `None` when it succeeds.
async fn state(app: &PgPool, ws: Uuid, sql: &str) -> Option<String> {
    run(app, ws, None, sql)
        .await
        .err()
        .map(|e| sqlstate(&e).unwrap_or_else(|| panic!("no SQLSTATE: {e}")))
}

async fn ok(app: &PgPool, ws: Uuid, sql: &str) {
    run(app, ws, None, sql)
        .await
        .unwrap_or_else(|e| panic!("{sql}: {e}"));
}

const IMMUTABLE: Option<&str> = Some("23000");

/// Workspace 1, template 10, open run 20 with a required checkbox (21) and an optional number
/// with limits 1 to 5 (22).
async fn open_run(pool: &PgPool) -> (PgPool, Uuid) {
    let app = pool_as(pool, Role::Api).await;
    let ws = id(1);
    create_workspace(&app, ws, "Checklists").await.unwrap();
    let (template, run_id) = (id(10), id(20));
    ok(
        &app,
        ws,
        &format!(
            "INSERT INTO checklist_templates (id, workspace_id, code, name)
             VALUES ('{template}', '{ws}', 'T', 'Before fill');
             INSERT INTO checklist_runs (id, workspace_id, template_id)
             VALUES ('{run_id}', '{ws}', '{template}');
             INSERT INTO checklist_run_steps
                 (id, workspace_id, run_id, position, kind, prompt, required, min_value, max_value)
             VALUES ('{}', '{ws}', '{run_id}', 1, 'checkbox', 'Valve closed', true, NULL, NULL),
                    ('{}', '{ws}', '{run_id}', 2, 'number', 'Pressure', false, 1, 5);",
            id(21),
            id(22)
        ),
    )
    .await;
    (app, ws)
}

fn complete() -> String {
    format!(
        "UPDATE checklist_runs SET status = 'completed', completed_at = now() WHERE id = '{}'",
        id(20)
    )
}

fn tick(value: bool) -> String {
    format!(
        "UPDATE checklist_run_steps SET answer_boolean = {value} WHERE id = '{}'",
        id(21)
    )
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_required_step_cannot_be_bypassed(pool: PgPool) {
    let (app, ws) = open_run(&pool).await;
    let step = id(21);
    assert_eq!(state(&app, ws, &complete()).await.as_deref(), IMMUTABLE);
    // An unticked box is an empty step.
    ok(&app, ws, &tick(false)).await;
    assert_eq!(state(&app, ws, &complete()).await.as_deref(), IMMUTABLE);
    // The step definition is fixed: no "not required", no removal, no wider limits.
    for sql in [
        format!("UPDATE checklist_run_steps SET required = false WHERE id = '{step}'"),
        format!("UPDATE checklist_run_steps SET deleted_at = now() WHERE id = '{step}'"),
        format!("DELETE FROM checklist_run_steps WHERE id = '{step}'"),
        format!(
            "UPDATE checklist_run_steps SET max_value = 99 WHERE id = '{}'",
            id(22)
        ),
    ] {
        assert_eq!(state(&app, ws, &sql).await.as_deref(), IMMUTABLE, "{sql}");
    }
    // A run cannot start completed and cannot complete without steps.
    let (template, other) = (id(10), id(30));
    assert_eq!(
        state(
            &app,
            ws,
            &format!(
                "INSERT INTO checklist_runs (id, workspace_id, template_id, status, completed_at)
                 VALUES ('{other}', '{ws}', '{template}', 'completed', now())"
            )
        )
        .await
        .as_deref(),
        IMMUTABLE
    );
    assert_eq!(
        state(
            &app,
            ws,
            &format!(
                "INSERT INTO checklist_runs (id, workspace_id, template_id)
                 VALUES ('{other}', '{ws}', '{template}');
                 UPDATE checklist_runs SET status = 'completed' WHERE id = '{other}'"
            )
        )
        .await
        .as_deref(),
        IMMUTABLE
    );

    ok(&app, ws, &tick(true)).await;
    ok(&app, ws, &complete()).await;
    assert_eq!(state(&app, ws, &tick(false)).await.as_deref(), IMMUTABLE);
    assert_eq!(
        state(
            &app,
            ws,
            &format!(
                "UPDATE checklist_runs SET status = 'in_progress' WHERE id = '{}'",
                id(20)
            )
        )
        .await
        .as_deref(),
        IMMUTABLE
    );
}

/// An answer that waits for a completion in another transaction must not change the closed run.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_answer_does_not_race_the_completion(pool: PgPool) {
    let (app, ws) = open_run(&pool).await;
    ok(&app, ws, &tick(true)).await;

    let mut closing = app.begin().await.unwrap();
    set_context(&mut closing, Some(ws), None).await.unwrap();
    sqlx::raw_sql(sqlx::AssertSqlSafe(complete()))
        .execute(&mut *closing)
        .await
        .unwrap();
    let answer = tokio::spawn({
        let app = app.clone();
        async move { state(&app, ws, &tick(false)).await }
    });
    wait_for_lock(&pool).await;
    closing.commit().await.unwrap();
    assert_eq!(answer.await.unwrap().as_deref(), IMMUTABLE);
}

/// Waits until one session of this database waits for a lock.
async fn wait_for_lock(pool: &PgPool) {
    for _ in 0..600 {
        let waiting: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM pg_stat_activity
                            WHERE datname = current_database() AND wait_event_type = 'Lock')",
        )
        .fetch_one(pool)
        .await
        .unwrap();
        if waiting {
            return;
        }
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }
    panic!("the second transaction did not wait for the row lock");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_task_is_done_only_with_a_completed_run(pool: PgPool) {
    let (app, ws) = open_run(&pool).await;
    let task = id(40);
    ok(
        &app,
        ws,
        &format!(
            "INSERT INTO checklist_tasks (id, workspace_id, template_id, due_at)
             VALUES ('{task}', '{ws}', '{}', now())",
            id(10)
        ),
    )
    .await;
    let done = format!(
        "UPDATE checklist_tasks SET status = 'done', run_id = '{}', completed_at = now()
         WHERE id = '{task}'",
        id(20)
    );
    assert_eq!(state(&app, ws, &done).await.as_deref(), IMMUTABLE);
    ok(&app, ws, &tick(true)).await;
    ok(&app, ws, &complete()).await;
    ok(&app, ws, &done).await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_run_keeps_the_real_instruction_version(pool: PgPool) {
    let (app, ws) = open_run(&pool).await;
    let (instruction, version, run_id) = (id(50), id(51), id(52));
    let insert_version = |status: &str| {
        format!(
            "INSERT INTO work_instruction_versions
                 (id, workspace_id, instruction_id, version_no, body, status, approved_at)
             VALUES ('{version}', '{ws}', '{instruction}', 3, 'Text', '{status}', now())"
        )
    };
    ok(
        &app,
        ws,
        &format!(
            "INSERT INTO work_instructions (id, workspace_id, code, title)
             VALUES ('{instruction}', '{ws}', 'I', 'Keg wash')"
        ),
    )
    .await;
    // Approval is a separate step.
    assert_eq!(
        state(&app, ws, &insert_version("approved"))
            .await
            .as_deref(),
        IMMUTABLE
    );
    ok(&app, ws, &insert_version("draft")).await;
    ok(
        &app,
        ws,
        &format!("UPDATE work_instruction_versions SET status = 'approved' WHERE id = '{version}'"),
    )
    .await;
    // The client sends a wrong copy; the stored copy comes from the version.
    ok(
        &app,
        ws,
        &format!(
            "INSERT INTO checklist_runs (id, workspace_id, template_id, instruction_version_id,
                                         instruction_version_no, instruction_title)
             VALUES ('{run_id}', '{ws}', '{}', '{version}', 99, 'Forged')",
            id(10)
        ),
    )
    .await;
    let copy: (i32, String) = sqlx::query_as(
        "SELECT instruction_version_no, instruction_title FROM checklist_runs WHERE id = $1",
    )
    .bind(run_id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(copy, (3, "Keg wash".to_owned()));
}

/// The worker deletes a workspace that has open and completed runs.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_workspace_with_checklist_runs_can_be_purged(pool: PgPool) {
    let (app, ws) = open_run(&pool).await;
    ok(&app, ws, &tick(true)).await;
    ok(&app, ws, &complete()).await;
    ok(
        &app,
        ws,
        &format!(
            "INSERT INTO checklist_runs (id, workspace_id, template_id)
             VALUES ('{0}', '{ws}', '{1}');
             INSERT INTO checklist_run_steps (id, workspace_id, run_id, position, kind, prompt)
             VALUES ('{2}', '{ws}', '{0}', 1, 'checkbox', 'Open');
             UPDATE workspaces SET deleted_at = now() WHERE id = '{ws}'",
            id(60),
            id(10),
            id(61)
        ),
    )
    .await;
    let worker = pool_as(&pool, Role::Worker).await;
    sqlx::query("SELECT purge_workspace($1)")
        .bind(ws)
        .execute(&worker)
        .await
        .unwrap();
    let left: i64 = sqlx::query_scalar("SELECT count(*) FROM checklist_run_steps")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(left, 0);
}

/// Migration 0310: a complete administrator role gets the new codes, in Home too (no container
/// permissions there, migration 0252). A reduced role stays as it is.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn complete_administrators_get_the_new_permissions(pool: PgPool) {
    const BASE: &str = "'recipe.view', 'recipe.edit', 'recipe.approve', 'batch.plan',
        'batch.record', 'batch.correct_closed', 'quality.record', 'release.approve',
        'stock.move', 'cost.view', 'reports.export', 'settings.equipment', 'users.manage',
        'workspace.manage', 'billing.manage', 'support.grant', 'devices.manage',
        'purchasing.view', 'purchasing.manage', 'purchasing.approve', 'sales.view',
        'sales.manage', 'sales.approve', 'delivery.perform', 'warehouse.manage'";
    const CONTAINER: &str = "'field.view', 'container.status', 'container.manage'";
    let app = pool_as(&pool, Role::Api).await;
    // (role, codes, codes to leave out, expected count)
    let cases = [
        (id(110), format!("{BASE}, {CONTAINER}"), "", 41_i64),
        (id(111), BASE.to_owned(), "", 38),
        (id(112), format!("{BASE}, {CONTAINER}"), "cost.view", 27),
        (id(113), BASE.to_owned(), "cost.view", 24),
    ];
    for (n, (role, codes, left_out, _)) in (0_u128..).zip(&cases) {
        let ws = id(100 + n);
        create_workspace(&app, ws, "Admin").await.unwrap();
        ok(
            &app,
            ws,
            &format!(
                "INSERT INTO roles (id, workspace_id, name, template_key)
                 VALUES ('{role}', '{ws}', 'Administrator', 'admin');
                 INSERT INTO role_permissions (workspace_id, role_id, permission)
                 SELECT '{ws}', '{role}', c FROM unnest(ARRAY[{codes}]) c WHERE c <> '{left_out}'"
            ),
        )
        .await;
    }
    // The test database has the migration already: run its text again on the old roles.
    sqlx::raw_sql(sqlx::AssertSqlSafe(format!(
        "BEGIN; {} COMMIT;",
        include_str!("../../../migrations/0310_yetkiler_v2.sql")
    )))
    .execute(&pool)
    .await
    .unwrap();
    for (role, _, left_out, expected) in cases {
        let count: i64 =
            sqlx::query_scalar("SELECT count(*) FROM role_permissions WHERE role_id = $1")
                .bind(role)
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(count, expected, "left out: {left_out:?}");
    }
}
