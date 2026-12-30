//! Migrations 0311 (purchase and sales v2) and 0312 (keg card): call-off totals, customer sales
//! block, keg states, tenant references and workspace purge.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::{Role, create_user, create_workspace, id, pool_as, run, set_context, sqlstate};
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

/// Workspace 1 with supplier 10 and the open contracts 11 and 12 (100 kg each).
async fn contracts(pool: &PgPool) -> (PgPool, Uuid) {
    let app = pool_as(pool, Role::Api).await;
    let ws = id(1);
    create_workspace(&app, ws, "Trade").await.unwrap();
    ok(
        &app,
        ws,
        &format!(
            "INSERT INTO suppliers (id, workspace_id, code, legal_name)
             VALUES ('{0}', '{ws}', 'S', 'Hop farm');
             INSERT INTO supplier_contracts
                 (id, workspace_id, supplier_id, contract_number, title, valid_to, total_quantity)
             VALUES ('{1}', '{ws}', '{0}', 'C-1', 'Hops', '2999-01-01', 100),
                    ('{2}', '{ws}', '{0}', 'C-2', 'Hops', '2999-01-01', 100)",
            id(10),
            id(11),
            id(12)
        ),
    )
    .await;
    (app, ws)
}

fn call_off(ws: Uuid, n: u128, contract: u128, quantity: u32) -> String {
    format!(
        "INSERT INTO supplier_contract_call_offs
             (id, workspace_id, contract_id, call_number, quantity, unit)
         VALUES ('{}', '{ws}', '{}', 'N-{n}', {quantity}, 'kg')",
        id(n),
        id(contract)
    )
}

async fn called(pool: &PgPool, contract: u128) -> (i64, i64) {
    sqlx::query_as(
        "SELECT called_quantity::bigint, remaining_quantity::bigint
         FROM supplier_contracts WHERE id = $1",
    )
    .bind(id(contract))
    .fetch_one(pool)
    .await
    .unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn call_offs_keep_the_contract_total(pool: PgPool) {
    let (app, ws) = contracts(&pool).await;
    ok(&app, ws, &call_off(ws, 20, 11, 60)).await;
    assert_eq!(called(&pool, 11).await, (60, 40));
    // More than the total, a direct change and another unit are refused.
    assert_eq!(
        state(&app, ws, &call_off(ws, 21, 11, 41)).await.as_deref(),
        Some("23514")
    );
    for sql in [
        format!(
            "UPDATE supplier_contracts SET called_quantity = 0 WHERE id = '{}'",
            id(11)
        ),
        format!(
            "UPDATE supplier_contracts SET unit = 'g' WHERE id = '{}'",
            id(11)
        ),
        format!(
            "INSERT INTO supplier_contracts (id, workspace_id, supplier_id, contract_number,
                 title, valid_to, total_quantity, called_quantity)
             VALUES ('{}', '{ws}', '{}', 'C-3', 'Hops', '2999-01-01', 100, 5)",
            id(13),
            id(10)
        ),
    ] {
        assert_eq!(
            state(&app, ws, &sql).await.as_deref(),
            Some("23000"),
            "{sql}"
        );
    }
    // A move recalculates both contracts; a soft delete gives the quantity back.
    ok(
        &app,
        ws,
        &format!(
            "UPDATE supplier_contract_call_offs SET contract_id = '{}' WHERE id = '{}'",
            id(12),
            id(20)
        ),
    )
    .await;
    assert_eq!(called(&pool, 11).await, (0, 100));
    assert_eq!(called(&pool, 12).await, (60, 40));
    ok(
        &app,
        ws,
        &format!(
            "UPDATE supplier_contract_call_offs SET deleted_at = now() WHERE id = '{}';
             UPDATE supplier_contracts SET status = 'closed' WHERE id = '{}'",
            id(20),
            id(12)
        ),
    )
    .await;
    assert_eq!(called(&pool, 12).await, (0, 100));
    // A closed contract takes no call-off.
    assert_eq!(
        state(&app, ws, &call_off(ws, 22, 12, 1)).await.as_deref(),
        Some("23514")
    );
}

/// Two call-offs at the same time: the second one waits and counts the first one.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn concurrent_call_offs_do_not_lose_a_quantity(pool: PgPool) {
    let (app, ws) = contracts(&pool).await;
    let mut first = app.begin().await.unwrap();
    set_context(&mut first, Some(ws), None).await.unwrap();
    sqlx::raw_sql(sqlx::AssertSqlSafe(call_off(ws, 20, 11, 60)))
        .execute(&mut *first)
        .await
        .unwrap();
    let second = tokio::spawn({
        let app = app.clone();
        async move { state(&app, ws, &call_off(ws, 21, 11, 60)).await }
    });
    wait_for_lock(&pool).await;
    first.commit().await.unwrap();
    assert_eq!(second.await.unwrap().as_deref(), Some("23514"));
    assert_eq!(called(&pool, 11).await, (60, 40));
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
async fn customer_status_and_active_stay_equal(pool: PgPool) {
    let app = pool_as(&pool, Role::Api).await;
    let ws = id(1);
    create_workspace(&app, ws, "Customers").await.unwrap();
    let customer = id(30);
    ok(
        &app,
        ws,
        &format!(
            "INSERT INTO customers (id, workspace_id, code, name)
             VALUES ('{customer}', '{ws}', 'B', 'Bar')"
        ),
    )
    .await;
    let set = |sql: &str| format!("UPDATE customers SET {sql} WHERE id = '{customer}'");
    assert_eq!(
        state(
            &app,
            ws,
            &set("status = 'sales_blocked', blocked_reason = ' '")
        )
        .await
        .as_deref(),
        Some("23514")
    );
    for (change, status, active, blocked) in [
        (
            "status = 'sales_blocked', blocked_reason = 'Overdue kegs'",
            "sales_blocked",
            true,
            true,
        ),
        ("active = false", "passive", false, false),
        ("active = true", "active", true, false),
        ("status = 'passive'", "passive", false, false),
        ("status = 'candidate'", "candidate", true, false),
    ] {
        ok(&app, ws, &set(change)).await;
        let row: (String, bool, bool) = sqlx::query_as(
            "SELECT status, active, blocked_at IS NOT NULL FROM customers WHERE id = $1",
        )
        .bind(customer)
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(row, (status.to_owned(), active, blocked), "{change}");
    }
    // The backfill of 0311 lifts FORCE for one statement and puts it back.
    let forced: bool = sqlx::query_scalar(
        "SELECT relrowsecurity AND relforcerowsecurity FROM pg_class
         WHERE oid = 'customers'::regclass",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert!(forced);
}

/// Workspaces 1 and 2, user 3, package type 40 and container 41 (workspace 1, clean).
async fn keg(pool: &PgPool) -> (PgPool, Uuid, Uuid) {
    let app = pool_as(pool, Role::Api).await;
    let owner = pool_as(pool, Role::Owner).await;
    let (ws, other) = (id(1), id(2));
    create_workspace(&app, ws, "Kegs").await.unwrap();
    create_workspace(&app, other, "Other").await.unwrap();
    create_user(&app, id(3)).await.unwrap();
    sqlx::query(
        "INSERT INTO package_types (id, workspace_id, kind, name, volume_l, single_use)
         VALUES ($1, NULL, 'keg', 'Keg 30 L', 30, false)",
    )
    .bind(id(40))
    .execute(&owner)
    .await
    .unwrap();
    ok(
        &app,
        ws,
        &format!(
            "INSERT INTO container (id, workspace_id, serial_number, package_type_id)
             VALUES ('{}', '{ws}', 'K-1', '{}')",
            id(41),
            id(40)
        ),
    )
    .await;
    (app, ws, other)
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn every_keg_state_is_valid_and_only_a_usable_keg_is_filled(pool: PgPool) {
    let (app, ws, _) = keg(&pool).await;
    let keg_id = id(41);
    let set = |s: &str| format!("UPDATE container SET status = '{s}' WHERE id = '{keg_id}'");
    for (n, (status, fillable)) in (0_u128..).zip([
        ("clean", true),
        ("out", true),
        ("allocated", true),
        ("on_vehicle", true),
        ("dirty", false),
        ("maintenance", false),
        ("retired", false),
        ("with_customer", false),
        ("return_transit", false),
        ("lost", false),
    ]) {
        ok(&app, ws, &set(status)).await;
        ok(
            &app,
            ws,
            &format!(
                "INSERT INTO container_event (id, workspace_id, container_id,
                     container_serial_snapshot, event_type, old_status, new_status)
                 VALUES ('{}', '{ws}', '{keg_id}', 'K-1', 'status_changed', '{status}', '{status}')",
                id(100 + n)
            ),
        )
        .await;
        let refused = state(&app, ws, &set("filled")).await;
        assert_eq!(
            refused.as_deref(),
            if fillable { None } else { Some("23000") },
            "{status}"
        );
    }
    // One name for each state.
    for alias in ["empty_dirty", "full", "scrapped"] {
        assert_eq!(state(&app, ws, &set(alias)).await.as_deref(), Some("23514"));
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_wash_record_cannot_reference_a_cip_run_of_another_workspace(pool: PgPool) {
    let (app, ws, other) = keg(&pool).await;
    for (cip, owner_ws) in [(id(50), ws), (id(51), other)] {
        ok(
            &app,
            owner_ws,
            &format!(
                "INSERT INTO cip_run (id, workspace_id, target_kind, target_ids, program,
                                      started_at, ended_at, result, created_by)
                 VALUES ('{cip}', '{owner_ws}', 'container', ARRAY['{}'::uuid], 'Keg wash',
                         now(), now(), 'pass', '{}')",
                id(41),
                id(3)
            ),
        )
        .await;
    }
    let wash = |n: u128, cip: Uuid| {
        format!(
            "INSERT INTO container_wash_records (id, workspace_id, container_id, cip_record_id)
             VALUES ('{}', '{ws}', '{}', '{cip}')",
            id(n),
            id(41)
        )
    };
    ok(&app, ws, &wash(60, id(50))).await;
    assert_eq!(
        state(&app, ws, &wash(61, id(51))).await.as_deref(),
        Some("23503")
    );
}

/// `container_event` is append-only, but the links of 0303 and 0312 must not stop the purge.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_workspace_with_linked_keg_events_can_be_purged(pool: PgPool) {
    let (app, ws, _) = keg(&pool).await;
    let (keg_id, customer, position, loss) = (id(41), id(70), id(71), id(72));
    let (deposit, wash, maintenance, event) = (id(73), id(74), id(75), id(76));
    ok(
        &app,
        ws,
        &format!(
            "INSERT INTO customers (id, workspace_id, code, name)
             VALUES ('{customer}', '{ws}', 'B', 'Bar');
             INSERT INTO customer_container_positions (id, workspace_id, customer_id, container_id)
             VALUES ('{position}', '{ws}', '{customer}', '{keg_id}');
             INSERT INTO container_loss_records
                 (id, workspace_id, customer_id, container_id, position_id, reason)
             VALUES ('{loss}', '{ws}', '{customer}', '{keg_id}', '{position}', 'Not returned');
             INSERT INTO customer_deposit_ledger (id, workspace_id, customer_id, container_id,
                 position_id, direction, source, amount, currency)
             VALUES ('{deposit}', '{ws}', '{customer}', '{keg_id}', '{position}', 'debit',
                     'delivery', 50, 'USD');
             INSERT INTO container_wash_records (id, workspace_id, container_id)
             VALUES ('{wash}', '{ws}', '{keg_id}');
             INSERT INTO container_maintenance_records (id, workspace_id, container_id, description)
             VALUES ('{maintenance}', '{ws}', '{keg_id}', 'Valve');
             INSERT INTO container_event (id, workspace_id, container_id,
                 container_serial_snapshot, event_type, customer_id,
                 customer_container_position_id, container_loss_record_id,
                 customer_deposit_ledger_id, container_wash_record_id,
                 container_maintenance_record_id)
             VALUES ('{event}', '{ws}', '{keg_id}', 'K-1', 'note', '{customer}', '{position}',
                     '{loss}', '{deposit}', '{wash}', '{maintenance}')"
        ),
    )
    .await;
    // Deleting a linked record empties the link and keeps the event.
    ok(
        &app,
        ws,
        &format!("DELETE FROM container_maintenance_records WHERE id = '{maintenance}'"),
    )
    .await;
    let links: (Option<Uuid>, Option<Uuid>) = sqlx::query_as(
        "SELECT container_maintenance_record_id, container_wash_record_id
         FROM container_event WHERE id = $1",
    )
    .bind(event)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(links, (None, Some(wash)));

    ok(
        &app,
        ws,
        &format!("UPDATE workspaces SET deleted_at = now() WHERE id = '{ws}'"),
    )
    .await;
    let worker = pool_as(&pool, Role::Worker).await;
    sqlx::query("SELECT purge_workspace($1)")
        .bind(ws)
        .execute(&worker)
        .await
        .unwrap();
    let left: i64 = sqlx::query_scalar("SELECT count(*) FROM container_event")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(left, 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_loss_decision_names_another_approver(pool: PgPool) {
    let (app, ws, _) = keg(&pool).await;
    let loss = id(80);
    create_user(&app, id(4)).await.unwrap();
    ok(
        &app,
        ws,
        &format!(
            "INSERT INTO container_loss_records (id, workspace_id, container_id, reason, created_by)
             VALUES ('{loss}', '{ws}', '{}', 'Damaged', '{}')",
            id(41),
            id(3)
        ),
    )
    .await;
    let set = |sql: String| format!("UPDATE container_loss_records SET {sql} WHERE id = '{loss}'");
    for sql in [
        "approval_status = 'approved'".to_owned(),
        // An approver on a record without a decision.
        format!("approved_by = '{}', approved_at = now()", id(4)),
        // The reporter approves the own record.
        format!(
            "approval_status = 'approved', approved_by = '{}', approved_at = now()",
            id(3)
        ),
    ] {
        assert_eq!(
            state(&app, ws, &set(sql.clone())).await.as_deref(),
            Some("23514"),
            "{sql}"
        );
    }
    ok(
        &app,
        ws,
        &set(format!(
            "approval_status = 'approved', approved_by = '{}', approved_at = now()",
            id(4)
        )),
    )
    .await;
}
