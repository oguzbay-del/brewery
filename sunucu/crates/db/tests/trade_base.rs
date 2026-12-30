//! Security and data review of the trade base migrations (0295 to 0299): administrator
//! backfill, document counters, permanent deletion, approval rules, goods receipt links and
//! races, customer references.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::time::Duration;

use common::{
    Role, create_recipe, create_user, create_workspace, id, pool_as, run, set_context, sqlstate,
};
use sqlx::{AssertSqlSafe, PgPool};

const INTEGRITY: &str = "23000";
const FOREIGN_KEY: &str = "23503";
const UNIQUE: &str = "23505";
const CHECK: &str = "23514";
const PERMISSION_DENIED: &str = "42501";

const WS: u128 = 1;
const BUYER: u128 = 2;
const LOT: u128 = 110;
const OTHER_LOT: u128 = 111;
const SUPPLIER: u128 = 200;
const ORDER: u128 = 210;
const LINE: u128 = 211;
const RECEIPT: u128 = 220;

/// Runs `sql` as the API in the test workspace.
async fn api(app: &PgPool, sql: &str) -> sqlx::Result<()> {
    run(app, id(WS), None, sql).await
}

/// SQLSTATE of the refusal of `sql`; a success is a test failure.
async fn refused(app: &PgPool, sql: &str) -> String {
    let error = api(app, sql).await.expect_err(sql);
    sqlstate(&error).expect("database error")
}

async fn workspace(pool: &PgPool) -> PgPool {
    let app = pool_as(pool, Role::Api).await;
    create_workspace(&app, id(WS), "A").await.unwrap();
    create_user(&app, id(BUYER)).await.unwrap();
    app
}

/// A sent order with one line of 100 kg, an empty receipt of that order and two stock lots.
async fn with_order(pool: &PgPool) -> PgPool {
    let app = workspace(pool).await;
    let owner = pool_as(pool, Role::Owner).await;
    sqlx::query(
        "INSERT INTO ingredients (id, workspace_id, kind, name, source)
         VALUES ($1, NULL, 'fermentable', 'Pale Malt', 'library')",
    )
    .bind(id(100))
    .execute(&owner)
    .await
    .unwrap();
    let (ws, malt) = (id(WS), id(100));
    let (lot, other_lot) = (id(LOT), id(OTHER_LOT));
    let (supplier, order, line, receipt) = (id(SUPPLIER), id(ORDER), id(LINE), id(RECEIPT));
    api(
        &app,
        &format!(
            "INSERT INTO stock_lots (id, workspace_id, ingredient_id, lot_code)
             VALUES ('{lot}', '{ws}', '{malt}', 'L1'), ('{other_lot}', '{ws}', '{malt}', 'L2');
             INSERT INTO suppliers (id, workspace_id, code, legal_name, tax_number)
             VALUES ('{supplier}', '{ws}', 'S1', 'Malt Ltd', 'TR123');
             INSERT INTO purchase_orders (id, workspace_id, order_number, supplier_id, status)
             VALUES ('{order}', '{ws}', 'SA-2026-00001', '{supplier}', 'sent');
             INSERT INTO purchase_order_lines
                 (id, workspace_id, order_id, line_no, description, quantity, unit)
             VALUES ('{line}', '{ws}', '{order}', 1, 'Malt', 100, 'kg');
             INSERT INTO purchase_receipts
                 (id, workspace_id, supplier_id, purchase_order_id, client_receipt_id)
             VALUES ('{receipt}', '{ws}', '{supplier}', '{order}', 'R-1');"
        ),
    )
    .await
    .unwrap();
    app
}

fn receipt_line(n: u128, quantity: &str) -> String {
    format!(
        "INSERT INTO purchase_receipt_lines
             (id, workspace_id, receipt_id, order_line_id, quantity, unit)
         VALUES ('{}', '{}', '{}', '{}', {quantity}, 'kg');",
        id(n),
        id(WS),
        id(RECEIPT),
        id(LINE)
    )
}

fn reversal(n: u128, receipt_line: u128, quantity: &str) -> String {
    format!(
        "INSERT INTO purchase_receipt_reversals
             (id, workspace_id, receipt_id, receipt_line_id, quantity)
         VALUES ('{}', '{}', '{}', '{}', {quantity});",
        id(n),
        id(WS),
        id(RECEIPT),
        id(receipt_line)
    )
}

fn movement(n: u128, lot: u128, kind: &str, quantity: f64) -> String {
    format!(
        "INSERT INTO stock_movements (id, workspace_id, lot_id, kind, quantity)
         VALUES ('{}', '{}', '{}', '{kind}', {quantity});",
        id(n),
        id(WS),
        id(lot)
    )
}

async fn over_tolerance(pool: &PgPool, n: u128) -> bool {
    sqlx::query_scalar("SELECT over_tolerance FROM purchase_receipt_lines WHERE id = $1")
        .bind(id(n))
        .fetch_one(pool)
        .await
        .unwrap()
}

/// Runs `first` in an open transaction, then `second` from another connection. Checks that
/// `second` waits, commits `first` and returns the result of `second`.
async fn race(app: &PgPool, first: &str, second: &str) -> sqlx::Result<()> {
    let mut tx = app.begin().await?;
    set_context(&mut tx, Some(id(WS)), None).await?;
    sqlx::raw_sql(AssertSqlSafe(first.to_owned()))
        .execute(&mut *tx)
        .await?;
    let waiter = {
        let (app, second) = (app.clone(), second.to_owned());
        tokio::spawn(async move { api(&app, &second).await })
    };
    tokio::time::sleep(Duration::from_millis(500)).await;
    assert!(!waiter.is_finished(), "the second transaction must wait");
    tx.commit().await?;
    waiter.await.unwrap()
}

// --- 0295 ---------------------------------------------------------------------------------

#[sqlx::test(migrations = false)]
async fn existing_full_administrators_get_the_trade_permissions(pool: PgPool) -> sqlx::Result<()> {
    let apply = async |from: i64, to: i64| -> sqlx::Result<()> {
        for m in db::MIGRATOR
            .iter()
            .filter(|m| (from..to).contains(&m.version))
        {
            let mut tx = pool.begin().await?;
            sqlx::raw_sql(m.sql.clone()).execute(&mut *tx).await?;
            tx.commit().await?;
        }
        Ok(())
    };
    apply(0, 295).await?;
    let app = workspace(&pool).await;
    let ws = id(WS);
    let old = "'recipe.view', 'recipe.edit', 'recipe.approve', 'batch.plan', 'batch.record',
        'batch.correct_closed', 'quality.record', 'release.approve', 'stock.move', 'cost.view',
        'reports.export', 'settings.equipment', 'users.manage', 'workspace.manage',
        'billing.manage', 'support.grant', 'devices.manage', 'field.view', 'container.status',
        'container.manage'";
    api(
        &app,
        &format!(
            "INSERT INTO roles (id, workspace_id, name, template_key)
             VALUES ('{0}', '{ws}', 'Administrator', 'admin'), ('{1}', '{ws}', 'Reduced', 'admin');
             INSERT INTO role_permissions (workspace_id, role_id, permission)
             SELECT '{ws}', '{0}', p FROM unnest(ARRAY[{old}]) p;
             INSERT INTO role_permissions (workspace_id, role_id, permission)
             SELECT '{ws}', '{1}', p FROM unnest(ARRAY[{old}]) p WHERE p <> 'users.manage';",
            id(10),
            id(11)
        ),
    )
    .await?;
    apply(295, 296).await?;

    for (role, expected) in [(10, 28_i64), (11, 19)] {
        let n: i64 = sqlx::query_scalar("SELECT count(*) FROM role_permissions WHERE role_id = $1")
            .bind(id(role))
            .fetch_one(&pool)
            .await?;
        assert_eq!(n, expected, "role {role}");
    }
    let forced: bool = sqlx::query_scalar(
        "SELECT bool_and(relforcerowsecurity) FROM pg_class
         WHERE oid IN ('roles'::regclass, 'role_permissions'::regclass)",
    )
    .fetch_one(&pool)
    .await?;
    assert!(forced, "the backfill must turn FORCE on again");
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_document_counter_cannot_restart(pool: PgPool) -> sqlx::Result<()> {
    let app = workspace(&pool).await;
    let counter = |n: u128| {
        format!(
            "INSERT INTO document_number_counters (id, workspace_id, doc_type, period_year, last_number)
             VALUES ('{}', '{}', 'SA', 2026, 7);",
            id(n),
            id(WS)
        )
    };
    api(&app, &counter(20)).await?;
    api(
        &app,
        "UPDATE document_number_counters SET deleted_at = now()",
    )
    .await?;
    assert_eq!(refused(&app, &counter(21)).await, UNIQUE);
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_ingredient_has_one_purchase_item_of_a_visible_card(pool: PgPool) -> sqlx::Result<()> {
    let app = with_order(&pool).await;
    let foreign = id(9);
    create_workspace(&app, foreign, "B").await?;
    run(
        &app,
        foreign,
        None,
        &format!(
            "INSERT INTO ingredients (id, workspace_id, kind, name, source)
             VALUES ('{}', '{foreign}', 'hop', 'Secret', 'user')",
            id(101)
        ),
    )
    .await?;
    let item = |n: u128, ingredient: u128| {
        format!(
            "INSERT INTO purchase_items (id, workspace_id, code, name, base_unit, ingredient_id)
             VALUES ('{}', '{}', 'I{n}', 'Malt', 'kg', '{}');",
            id(n),
            id(WS),
            id(ingredient)
        )
    };
    api(&app, &item(30, 100)).await?;
    assert_eq!(refused(&app, &item(31, 100)).await, UNIQUE);
    assert_eq!(refused(&app, &item(32, 101)).await, FOREIGN_KEY);
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_finished_product_does_not_block_the_deletion_of_a_recipe(
    pool: PgPool,
) -> sqlx::Result<()> {
    let app = workspace(&pool).await;
    let owner = pool_as(&pool, Role::Owner).await;
    sqlx::query(
        "INSERT INTO package_types (id, workspace_id, kind, name, volume_l, single_use)
         VALUES ($1, NULL, 'can', 'Test can', 0.33, false)",
    )
    .bind(id(40))
    .execute(&owner)
    .await?;
    create_recipe(&app, id(WS), 50, "draft", None).await?;
    api(
        &app,
        &format!(
            "INSERT INTO finished_products (id, workspace_id, code, name, recipe_id, package_type_id)
             VALUES ('{}', '{}', 'P1', 'Pale can', '{}', '{}');",
            id(41),
            id(WS),
            id(50),
            id(40)
        ),
    )
    .await?;
    api(
        &app,
        &format!("DELETE FROM recipes WHERE id = '{}'", id(50)),
    )
    .await?;
    let kept: i64 =
        sqlx::query_scalar("SELECT count(*) FROM finished_products WHERE recipe_id IS NULL")
            .fetch_one(&pool)
            .await?;
    assert_eq!(kept, 1);
    Ok(())
}

// --- rights -------------------------------------------------------------------------------

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_application_cannot_delete_trade_history(pool: PgPool) -> sqlx::Result<()> {
    let app = with_order(&pool).await;
    for table in [
        "purchase_items",
        "warehouses",
        "finished_products",
        "document_number_counters",
        "suppliers",
        "purchase_requests",
        "purchase_orders",
        "purchase_order_revisions",
        "purchase_approval_settings",
        "purchase_receipts",
        "purchase_receipt_lines",
        "purchase_receipt_reversals",
        "customers",
    ] {
        let sql = format!("DELETE FROM {table}");
        assert_eq!(refused(&app, &sql).await, PERMISSION_DENIED, "{table}");
    }
    for table in ["purchase_order_revisions", "purchase_receipt_reversals"] {
        let sql = format!("UPDATE {table} SET reason = 'x'");
        assert_eq!(refused(&app, &sql).await, PERMISSION_DENIED, "{table}");
    }
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_workspace_with_trade_records_can_be_purged(pool: PgPool) -> sqlx::Result<()> {
    let app = with_order(&pool).await;
    let ws = id(WS);
    api(
        &app,
        &format!(
            "INSERT INTO purchase_order_revisions
                 (id, workspace_id, order_id, revision_no, order_version, snapshot)
             VALUES ('{}', '{ws}', '{}', 1, 1, '{{}}');
             {}{}
             UPDATE workspaces SET deleted_at = now() WHERE id = '{ws}';",
            id(60),
            id(ORDER),
            receipt_line(61, "10"),
            reversal(62, 61, "4"),
        ),
    )
    .await?;
    let worker = pool_as(&pool, Role::Worker).await;
    sqlx::query("SELECT purge_workspace($1, $2, 'test')")
        .bind(ws)
        .bind(id(BUYER))
        .execute(&worker)
        .await?;
    let left: i64 = sqlx::query_scalar("SELECT count(*) FROM purchase_receipt_reversals")
        .fetch_one(&pool)
        .await?;
    assert_eq!(left, 0);
    Ok(())
}

// --- 0297 ---------------------------------------------------------------------------------

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_own_order_is_approved_only_with_a_recorded_reason(pool: PgPool) -> sqlx::Result<()> {
    let app = with_order(&pool).await;
    let approve = |reason: &str| {
        format!(
            "UPDATE purchase_orders SET created_by = '{0}', approved_by = '{0}',
                 approved_at = now(), self_approval_reason = {reason}",
            id(BUYER)
        )
    };
    assert_eq!(refused(&app, &approve("NULL")).await, CHECK);
    assert_eq!(refused(&app, &approve("'  '")).await, CHECK);
    api(&app, &approve("'Only one manager'")).await?;
    // The supplier confirmation is a state of the order flow.
    api(
        &app,
        "UPDATE purchase_orders SET status = 'confirmed', confirmed_date = current_date",
    )
    .await
}

// --- 0298 ---------------------------------------------------------------------------------

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_over_delivery_is_marked_and_not_refused(pool: PgPool) -> sqlx::Result<()> {
    let app = with_order(&pool).await;
    api(&app, &receipt_line(70, "105")).await?;
    assert!(!over_tolerance(&pool, 70).await, "105 of 100 is inside 5%");
    api(&app, &receipt_line(71, "0.0001")).await?;
    assert!(over_tolerance(&pool, 71).await);
    // A reversal makes room again.
    api(&app, &reversal(72, 70, "50")).await?;
    api(&app, &receipt_line(73, "49")).await?;
    assert!(!over_tolerance(&pool, 73).await);
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn two_receipts_at_the_same_time_see_each_other(pool: PgPool) -> sqlx::Result<()> {
    let app = with_order(&pool).await;
    race(&app, &receipt_line(70, "60"), &receipt_line(71, "60")).await?;
    assert!(!over_tolerance(&pool, 70).await);
    assert!(over_tolerance(&pool, 71).await);
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn two_reversals_at_the_same_time_cannot_exceed_the_receipt(
    pool: PgPool,
) -> sqlx::Result<()> {
    let app = with_order(&pool).await;
    api(&app, &receipt_line(70, "60")).await?;
    let error = race(&app, &reversal(71, 70, "40"), &reversal(72, 70, "40"))
        .await
        .unwrap_err();
    assert_eq!(sqlstate(&error).as_deref(), Some(INTEGRITY));
    // The received quantity cannot go below the reversed quantity.
    let shrink = "UPDATE purchase_receipt_lines SET quantity = 39";
    assert_eq!(refused(&app, shrink).await, INTEGRITY);
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_receipt_needs_an_open_order(pool: PgPool) -> sqlx::Result<()> {
    let app = with_order(&pool).await;
    for status in [
        "draft",
        "pending_approval",
        "rejected",
        "cancelled",
        "closed",
    ] {
        api(
            &app,
            &format!("UPDATE purchase_orders SET status = '{status}'"),
        )
        .await?;
        assert_eq!(
            refused(&app, &receipt_line(70, "1")).await,
            INTEGRITY,
            "{status}"
        );
    }
    api(&app, "UPDATE purchase_orders SET status = 'sent'").await?;
    // A cancellation in progress wins against a receipt that starts later.
    let cancel = "UPDATE purchase_orders SET status = 'cancelled'";
    let error = race(&app, cancel, &receipt_line(70, "1"))
        .await
        .unwrap_err();
    assert_eq!(sqlstate(&error).as_deref(), Some(INTEGRITY));
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_receipt_line_matches_its_order_unit_and_movement(pool: PgPool) -> sqlx::Result<()> {
    let app = with_order(&pool).await;
    let ws = id(WS);
    api(
        &app,
        &format!(
            "INSERT INTO suppliers (id, workspace_id, code, legal_name)
             VALUES ('{0}', '{ws}', 'S2', 'Hop Ltd');
             INSERT INTO purchase_orders (id, workspace_id, order_number, supplier_id, status)
             VALUES ('{1}', '{ws}', 'SA-2026-00002', '{0}', 'sent');
             INSERT INTO purchase_receipts (id, workspace_id, supplier_id, purchase_order_id)
             VALUES ('{2}', '{ws}', '{0}', '{1}');",
            id(201),
            id(212),
            id(221)
        ),
    )
    .await?;
    let foreign = receipt_line(70, "1").replace(&id(RECEIPT).to_string(), &id(221).to_string());
    assert_eq!(refused(&app, &foreign).await, INTEGRITY);
    let pallet = receipt_line(70, "1").replace("'kg'", "'pallet'");
    assert_eq!(refused(&app, &pallet).await, CHECK);

    let linked = |n: u128, movement: u128, lot: u128| {
        format!(
            "INSERT INTO purchase_receipt_lines
                 (id, workspace_id, receipt_id, order_line_id, quantity, stock_movement_id, lot_id)
             VALUES ('{}', '{ws}', '{}', '{}', 5, '{}', '{}');",
            id(n),
            id(RECEIPT),
            id(LINE),
            id(movement),
            id(lot)
        )
    };
    api(&app, &movement(80, LOT, "receive", 5.0)).await?;
    api(&app, &movement(81, LOT, "adjust", -5.0)).await?;
    api(&app, &movement(82, OTHER_LOT, "adjust", -5.0)).await?;
    assert_eq!(refused(&app, &linked(70, 80, OTHER_LOT)).await, INTEGRITY);
    assert_eq!(refused(&app, &linked(70, 81, LOT)).await, INTEGRITY);
    api(&app, &linked(70, 80, LOT)).await?;

    let reverse = |movement: u128| {
        format!(
            "INSERT INTO purchase_receipt_reversals
                 (id, workspace_id, receipt_id, receipt_line_id, quantity, stock_movement_id)
             VALUES ('{}', '{ws}', '{}', '{}', 5, '{}');",
            id(71),
            id(RECEIPT),
            id(70),
            id(movement)
        )
    };
    assert_eq!(refused(&app, &reverse(80)).await, INTEGRITY);
    assert_eq!(refused(&app, &reverse(82)).await, INTEGRITY);
    api(&app, &reverse(81)).await?;

    // The header cannot move to a different order after its lines exist.
    let move_header = format!(
        "UPDATE purchase_receipts SET purchase_order_id = '{}' WHERE id = '{}'",
        id(212),
        id(RECEIPT)
    );
    assert_eq!(refused(&app, &move_header).await, INTEGRITY);
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_client_receipt_id_works_one_time_also_after_a_soft_delete(
    pool: PgPool,
) -> sqlx::Result<()> {
    let app = with_order(&pool).await;
    api(&app, "UPDATE purchase_receipts SET deleted_at = now()").await?;
    let replay = format!(
        "INSERT INTO purchase_receipts (id, workspace_id, client_receipt_id)
         VALUES ('{}', '{}', 'R-1');",
        id(222),
        id(WS)
    );
    assert_eq!(refused(&app, &replay).await, UNIQUE);
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_received_order_line_stays(pool: PgPool) -> sqlx::Result<()> {
    let app = with_order(&pool).await;
    let set = |change: &str| format!("UPDATE purchase_order_lines SET {change}");
    let error = race(&app, &receipt_line(70, "40"), &set("quantity = 39"))
        .await
        .unwrap_err();
    assert_eq!(sqlstate(&error).as_deref(), Some(INTEGRITY));
    for change in ["deleted_at = now()", "unit = 'l'"] {
        assert_eq!(refused(&app, &set(change)).await, INTEGRITY, "{change}");
    }
    api(&app, &set("quantity = 40")).await?;
    // After a full reversal the line is free again.
    api(&app, &reversal(71, 70, "40")).await?;
    api(&app, &set("deleted_at = now()")).await
}

// --- 0299 ---------------------------------------------------------------------------------

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn customer_records_stay_with_their_customer(pool: PgPool) -> sqlx::Result<()> {
    let app = workspace(&pool).await;
    let ws = id(WS);
    let customer = |n: u128, tax: &str| {
        format!(
            "INSERT INTO customers (id, workspace_id, code, name, tax_number)
             VALUES ('{}', '{ws}', 'C{n}', 'Bar', '{tax}');",
            id(n)
        )
    };
    api(&app, &(customer(90, "gb1") + &customer(91, "GB2"))).await?;
    assert_eq!(refused(&app, &customer(92, " GB1 ")).await, UNIQUE);
    api(
        &app,
        &format!(
            "INSERT INTO customer_delivery_points (id, workspace_id, customer_id, code, name)
             VALUES ('{}', '{ws}', '{}', 'D1', 'Back door');",
            id(93),
            id(90)
        ),
    )
    .await?;
    let licence = |customer: u128| {
        format!(
            "INSERT INTO customer_licences
                 (id, workspace_id, customer_id, delivery_point_id, licence_number, expires_on)
             VALUES ('{}', '{ws}', '{}', '{}', 'N1', '2027-12-31');",
            id(94),
            id(customer),
            id(93)
        )
    };
    let visit = |customer: u128| {
        format!(
            "INSERT INTO customer_visits (id, workspace_id, customer_id, delivery_point_id)
             VALUES ('{}', '{ws}', '{}', '{}');",
            id(95),
            id(customer),
            id(93)
        )
    };
    assert_eq!(refused(&app, &licence(91)).await, FOREIGN_KEY);
    assert_eq!(refused(&app, &visit(91)).await, FOREIGN_KEY);
    api(&app, &(licence(90) + &visit(90))).await
}
