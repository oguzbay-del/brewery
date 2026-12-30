//! Integrity of the sales tables (migrations 0300 to 0304): stock reservation and shipment races,
//! append-only ledgers, references between records of one workspace, double export, purge.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::time::Duration;

use common::{Role, create_user, create_workspace, id, pool_as, run, set_context, sqlstate};
use sqlx::{PgPool, types::Uuid};

const INTEGRITY: &str = "23000";
const FOREIGN_KEY: &str = "23503";
const UNIQUE: &str = "23505";
const CHECK: &str = "23514";
const PRIVILEGE: &str = "42501";

const PACKAGE: u128 = 10;
const PRODUCT: u128 = 11;
const OTHER_PRODUCT: u128 = 12;
const CUSTOMER: u128 = 20;
const OTHER_CUSTOMER: u128 = 21;
const POINT: u128 = 22;
const OTHER_POINT: u128 = 23;
const LOT: u128 = 30;
const ORDER: u128 = 40;
const LINE: u128 = 41;
const ORDER_2: u128 = 42;
const LINE_2: u128 = 43;

fn ws() -> Uuid {
    id(1)
}

/// Runs `sql` as the API; `{n}` stands for `id(n)` and `{ws}` for the workspace.
async fn exec(pool: &PgPool, sql: &str) -> sqlx::Result<()> {
    run(pool, ws(), None, &expand(sql)).await
}

fn expand(sql: &str) -> String {
    let mut out = String::new();
    let mut rest = sql;
    while let Some(start) = rest.find('{') {
        let end = start + rest[start..].find('}').expect("closing brace");
        out.push_str(&rest[..start]);
        let key = &rest[start + 1..end];
        let value = if key == "ws" {
            ws()
        } else {
            id(key.parse().expect("numeric id"))
        };
        out.push('\'');
        out.push_str(&value.to_string());
        out.push('\'');
        rest = &rest[end + 1..];
    }
    out + rest
}

#[track_caller]
fn assert_code(result: sqlx::Result<()>, code: &str) {
    let error = result.expect_err("the statement must be rejected");
    assert_eq!(sqlstate(&error).as_deref(), Some(code), "{error}");
}

async fn scalar<T>(pool: &PgPool, sql: &str) -> T
where
    T: Send + Unpin + sqlx::Type<sqlx::Postgres> + for<'r> sqlx::Decode<'r, sqlx::Postgres>,
{
    let mut tx = pool.begin().await.unwrap();
    set_context(&mut tx, Some(ws()), None).await.unwrap();
    sqlx::query_scalar(sqlx::AssertSqlSafe(expand(sql)))
        .fetch_one(&mut *tx)
        .await
        .unwrap()
}

/// Two products, two customers, one sellable lot of 10 and two approved orders of 10.
async fn setup(pool: &PgPool) -> PgPool {
    let app = pool_as(pool, Role::Api).await;
    create_user(&app, id(2)).await.unwrap();
    create_workspace(&app, ws(), "Brewery").await.unwrap();
    exec(
        &app,
        &format!(
            "INSERT INTO package_types (id, workspace_id, kind, name, volume_l)
             VALUES ({{{PACKAGE}}}, {{ws}}, 'keg', 'Keg', 30);
             INSERT INTO finished_products (id, workspace_id, code, name, package_type_id) VALUES
                 ({{{PRODUCT}}}, {{ws}}, 'A', 'Ale', {{{PACKAGE}}}),
                 ({{{OTHER_PRODUCT}}}, {{ws}}, 'B', 'Stout', {{{PACKAGE}}});
             INSERT INTO customers (id, workspace_id, code, name) VALUES
                 ({{{CUSTOMER}}}, {{ws}}, 'C1', 'Bar'), ({{{OTHER_CUSTOMER}}}, {{ws}}, 'C2', 'Pub');
             INSERT INTO customer_delivery_points (id, workspace_id, customer_id, code, name) VALUES
                 ({{{POINT}}}, {{ws}}, {{{CUSTOMER}}}, 'P', 'Door'),
                 ({{{OTHER_POINT}}}, {{ws}}, {{{OTHER_CUSTOMER}}}, 'P', 'Door');
             INSERT INTO finished_goods_lots (id, workspace_id, finished_product_id, lot_code, status)
             VALUES ({{{LOT}}}, {{ws}}, {{{PRODUCT}}}, 'L1', 'sellable');
             INSERT INTO finished_goods_movements (id, workspace_id, lot_id, kind, quantity)
             VALUES (gen_random_uuid(), {{ws}}, {{{LOT}}}, 'produce', 10);
             INSERT INTO sales_orders (id, workspace_id, order_no, customer_id, currency, status) VALUES
                 ({{{ORDER}}}, {{ws}}, 'SS-1', {{{CUSTOMER}}}, 'USD', 'approved'),
                 ({{{ORDER_2}}}, {{ws}}, 'SS-2', {{{OTHER_CUSTOMER}}}, 'USD', 'approved');
             INSERT INTO sales_order_lines
                 (id, workspace_id, order_id, line_no, finished_product_id, quantity, unit_price) VALUES
                 ({{{LINE}}}, {{ws}}, {{{ORDER}}}, 1, {{{PRODUCT}}}, 10, 5),
                 ({{{LINE_2}}}, {{ws}}, {{{ORDER_2}}}, 1, {{{PRODUCT}}}, 10, 5);"
        ),
    )
    .await
    .unwrap();
    app
}

fn reserve(reservation: u128, line: u128, lot: u128, quantity: &str) -> String {
    format!(
        "INSERT INTO sales_order_reservations
             (id, workspace_id, sales_order_line_id, finished_goods_lot_id, quantity)
         VALUES ({{{reservation}}}, {{ws}}, {{{line}}}, {{{lot}}}, {quantity});"
    )
}

fn movement(lot: u128, kind: &str, quantity: i32) -> String {
    format!(
        "INSERT INTO finished_goods_movements (id, workspace_id, lot_id, kind, quantity)
         VALUES (gen_random_uuid(), {{ws}}, {{{lot}}}, '{kind}', {quantity});"
    )
}

fn sellable_lot(lot: u128, product: u128, quantity: i32) -> String {
    format!(
        "INSERT INTO finished_goods_lots (id, workspace_id, finished_product_id, lot_code, status)
         VALUES ({{{lot}}}, {{ws}}, {{{product}}}, 'L{lot}', 'sellable');
         {}",
        movement(lot, "produce", quantity)
    )
}

/// Runs `first` in an open transaction, starts `second`, checks that it waits, commits the first
/// one and returns the result of the second one.
async fn race(app: &PgPool, first: &str, second: &str) -> sqlx::Result<()> {
    let mut tx = app.begin().await?;
    set_context(&mut tx, Some(ws()), None).await?;
    sqlx::raw_sql(sqlx::AssertSqlSafe(expand(first)))
        .execute(&mut *tx)
        .await?;
    let (pool, sql) = (app.clone(), second.to_owned());
    let task = tokio::spawn(async move { exec(&pool, &sql).await });
    tokio::time::sleep(Duration::from_millis(400)).await;
    assert!(!task.is_finished(), "the second transaction must wait");
    tx.commit().await?;
    task.await.expect("join")
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_finished_goods_ledger_is_the_only_way_to_change_stock(pool: PgPool) {
    let app = setup(&pool).await;
    assert_code(
        exec(
            &app,
            "INSERT INTO finished_goods_lots (id, workspace_id, finished_product_id, lot_code, quantity)
             VALUES ({31}, {ws}, {11}, 'L2', 5)",
        )
        .await,
        INTEGRITY,
    );
    assert_code(
        exec(&app, "UPDATE finished_goods_lots SET quantity = 99").await,
        INTEGRITY,
    );
    // The negative stock check also holds for the ledger.
    assert_code(exec(&app, &movement(LOT, "destroy", -11)).await, CHECK);

    // A blocked lot does not leave the brewery; a loss can still be recorded.
    exec(&app, "UPDATE finished_goods_lots SET status = 'blocked'")
        .await
        .unwrap();
    assert_code(exec(&app, &movement(LOT, "ship", -1)).await, INTEGRITY);
    exec(&app, &movement(LOT, "destroy", -1)).await.unwrap();
}

/// A hard delete would cascade into the append-only ledgers.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn application_roles_cannot_delete_trade_records(pool: PgPool) {
    for table in [
        "finished_goods_lots",
        "sales_orders",
        "sales_order_lines",
        "sales_order_reservations",
        "vehicles",
        "shipments",
        "shipment_stops",
        "shipment_load_lines",
        "deliveries",
        "shipment_cash_records",
        "customer_container_positions",
        "container_loss_records",
        "accounting_export_batches",
    ] {
        for role in ["app_api", "app_worker"] {
            let allowed: bool = sqlx::query_scalar("SELECT has_table_privilege($1, $2, 'DELETE')")
                .bind(role)
                .bind(table)
                .fetch_one(&pool)
                .await
                .unwrap();
            assert!(!allowed, "{role} can delete from {table}");
        }
    }
    let app = setup(&pool).await;
    assert_code(exec(&app, "DELETE FROM sales_orders").await, PRIVILEGE);
    assert_code(
        exec(&app, "UPDATE shipment_cash_records SET amount = 0").await,
        PRIVILEGE,
    );
}

/// SAT-03: the last units go to one order, also when two users reserve at the same time.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn concurrent_reservations_do_not_share_stock(pool: PgPool) {
    let app = setup(&pool).await;
    let second = race(
        &app,
        &reserve(50, LINE, LOT, "10"),
        &reserve(51, LINE_2, LOT, "10"),
    )
    .await;
    assert_code(second, INTEGRITY);
}

/// Two users allocate the same order line from two lots at the same time.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn one_order_line_is_not_reserved_twice(pool: PgPool) {
    let app = setup(&pool).await;
    exec(&app, &sellable_lot(31, PRODUCT, 10)).await.unwrap();
    let second = race(
        &app,
        &reserve(50, LINE, LOT, "10"),
        &reserve(51, LINE, 31, "10"),
    )
    .await;
    assert_code(second, INTEGRITY);
}

/// SAT-04: a cancel opens the reservations; a concurrent reservation cannot slip in after it.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_cancelled_order_holds_no_stock(pool: PgPool) {
    let app = setup(&pool).await;
    let cancel = format!(
        "UPDATE sales_orders SET status = 'cancelled', cancelled_at = now(), cancelled_by = {{2}}
         WHERE id = {{{ORDER}}};"
    );
    exec(&app, &reserve(50, LINE, LOT, "4")).await.unwrap();
    let second = race(&app, &cancel, &reserve(51, LINE, LOT, "1")).await;
    assert_code(second, INTEGRITY);
    let state: String = scalar(
        &app,
        "SELECT status FROM sales_order_reservations WHERE id = {50} AND released_at IS NOT NULL",
    )
    .await;
    assert_eq!(state, "released");
    // The stock is free for the other order.
    exec(&app, &reserve(52, LINE_2, LOT, "10")).await.unwrap();

    // A removed line releases its stock too.
    exec(
        &app,
        &format!("UPDATE sales_order_lines SET deleted_at = now() WHERE id = {{{LINE_2}}}"),
    )
    .await
    .unwrap();
    let active: i64 = scalar(
        &app,
        "SELECT count(*) FROM sales_order_reservations WHERE status = 'active'",
    )
    .await;
    assert_eq!(active, 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_reservation_matches_its_line_and_keeps_its_final_state(pool: PgPool) {
    let app = setup(&pool).await;
    exec(&app, &sellable_lot(31, OTHER_PRODUCT, 10))
        .await
        .unwrap();
    // Wrong product, more than ordered, part of a package.
    assert_code(exec(&app, &reserve(50, LINE, 31, "1")).await, INTEGRITY);
    exec(&app, &movement(LOT, "produce", 5)).await.unwrap();
    assert_code(exec(&app, &reserve(50, LINE, LOT, "11")).await, INTEGRITY);
    assert_code(exec(&app, &reserve(50, LINE, LOT, "1.5")).await, CHECK);

    // Not sellable.
    exec(&app, "UPDATE finished_goods_lots SET status = 'quarantine'")
        .await
        .unwrap();
    assert_code(exec(&app, &reserve(50, LINE, LOT, "1")).await, INTEGRITY);
    exec(&app, "UPDATE finished_goods_lots SET status = 'sellable'")
        .await
        .unwrap();

    exec(&app, &reserve(50, LINE, LOT, "4")).await.unwrap();
    assert_code(
        exec(
            &app,
            &format!("UPDATE sales_order_lines SET quantity = 3 WHERE id = {{{LINE}}}"),
        )
        .await,
        INTEGRITY,
    );
    exec(
        &app,
        "UPDATE sales_order_reservations SET status = 'consumed'",
    )
    .await
    .unwrap();
    for status in ["active", "released"] {
        assert_code(
            exec(
                &app,
                &format!("UPDATE sales_order_reservations SET status = '{status}'"),
            )
            .await,
            INTEGRITY,
        );
    }
}

/// A shipment cannot take the stock that another order holds.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_shipment_does_not_use_reserved_stock(pool: PgPool) {
    let app = setup(&pool).await;
    exec(&app, &reserve(50, LINE, LOT, "8")).await.unwrap();
    assert_code(exec(&app, &movement(LOT, "ship", -3)).await, INTEGRITY);
    exec(&app, &movement(LOT, "ship", -2)).await.unwrap();
    // The order consumes its own reservation first, in the same transaction.
    exec(
        &app,
        &format!(
            "UPDATE sales_order_reservations SET status = 'consumed' WHERE id = {{50}}; {}",
            movement(LOT, "ship", -8)
        ),
    )
    .await
    .unwrap();
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_shipment_waits_for_a_concurrent_reservation(pool: PgPool) {
    let app = setup(&pool).await;
    let second = race(
        &app,
        &reserve(50, LINE, LOT, "10"),
        &movement(LOT, "ship", -1),
    )
    .await;
    assert_code(second, INTEGRITY);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_sales_order_needs_its_approval_and_its_own_delivery_point(pool: PgPool) {
    let app = setup(&pool).await;
    let order = |extra_columns: &str, extra_values: &str| {
        format!(
            "INSERT INTO sales_orders (id, workspace_id, order_no, customer_id, currency, {extra_columns})
             VALUES (gen_random_uuid(), {{ws}}, 'SS-9', {{{CUSTOMER}}}, 'USD', {extra_values})"
        )
    };
    assert_code(
        exec(&app, &order("delivery_point_id", "{23}")).await,
        FOREIGN_KEY,
    );
    exec(&app, &order("delivery_point_id", "{22}"))
        .await
        .unwrap();
    assert_code(
        exec(
            &app,
            &order("approval_required, status", "true, 'approved'"),
        )
        .await,
        CHECK,
    );
    assert_code(exec(&app, &order("status", "'cancelled'")).await, CHECK);
    assert_code(
        exec(&app, "UPDATE sales_order_lines SET fulfilled_quantity = 11").await,
        CHECK,
    );
}

/// Shipments 60 and 70, stops 61 and 71, 10 kegs loaded on shipment 60 (load line 62).
async fn setup_shipments(app: &PgPool) {
    exec(
        app,
        &format!(
            "INSERT INTO shipments (id, workspace_id, number, status) VALUES
                 ({{60}}, {{ws}}, 'SVK-2026-00001', 'in_transit'),
                 ({{70}}, {{ws}}, 'SVK-2026-00002', 'loading');
             INSERT INTO shipment_stops (id, workspace_id, shipment_id, seq, name) VALUES
                 ({{61}}, {{ws}}, {{60}}, 1, 'Bar'), ({{71}}, {{ws}}, {{70}}, 1, 'Pub');
             INSERT INTO shipment_load_lines
                 (id, workspace_id, shipment_id, stop_id, finished_product_id, quantity)
             VALUES ({{62}}, {{ws}}, {{60}}, {{61}}, {{{PRODUCT}}}, 10);"
        ),
    )
    .await
    .unwrap();
}

fn deliver(delivery: u128, product: u128, quantity: u32, returned: u32) -> String {
    format!(
        "INSERT INTO deliveries (id, workspace_id, shipment_id, stop_id, finished_product_id,
                                 quantity, returned_quantity, receiver_name)
         VALUES ({{{delivery}}}, {{ws}}, {{60}}, {{61}}, {{{product}}}, {quantity}, {returned}, 'Ann');"
    )
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_delivery_does_not_exceed_the_load(pool: PgPool) {
    let app = setup(&pool).await;
    setup_shipments(&app).await;
    // The first delivery alone, and a product that was not loaded.
    assert_code(exec(&app, &deliver(80, PRODUCT, 11, 0)).await, INTEGRITY);
    assert_code(
        exec(&app, &deliver(80, OTHER_PRODUCT, 1, 0)).await,
        INTEGRITY,
    );
    exec(&app, &deliver(80, PRODUCT, 6, 0)).await.unwrap();
    assert_code(exec(&app, &deliver(81, PRODUCT, 4, 1)).await, INTEGRITY);

    // A deleted delivery comes back only if the load still covers it.
    exec(
        &app,
        "UPDATE deliveries SET deleted_at = now() WHERE id = {80}",
    )
    .await
    .unwrap();
    exec(&app, &deliver(81, PRODUCT, 6, 0)).await.unwrap();
    assert_code(
        exec(
            &app,
            "UPDATE deliveries SET deleted_at = NULL WHERE id = {80}",
        )
        .await,
        INTEGRITY,
    );

    // The load does not shrink below the delivered goods.
    for change in ["quantity = 5", "deleted_at = now()", "unit = 'l'"] {
        assert_code(
            exec(
                &app,
                &format!("UPDATE shipment_load_lines SET {change} WHERE id = {{62}}"),
            )
            .await,
            INTEGRITY,
        );
    }
    exec(
        &app,
        "UPDATE shipment_load_lines SET quantity = 6 WHERE id = {62}",
    )
    .await
    .unwrap();
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn concurrent_deliveries_do_not_share_the_load(pool: PgPool) {
    let app = setup(&pool).await;
    setup_shipments(&app).await;
    let second = race(
        &app,
        &deliver(80, PRODUCT, 10, 0),
        &deliver(81, PRODUCT, 10, 0),
    )
    .await;
    assert_code(second, INTEGRITY);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_shipment_closes_only_when_the_goods_are_explained(pool: PgPool) {
    let app = setup(&pool).await;
    setup_shipments(&app).await;
    exec(&app, &deliver(80, PRODUCT, 6, 2)).await.unwrap();
    let close = "UPDATE shipments SET status = 'completed', completed_at = now()";
    assert_code(
        exec(&app, &format!("{close} WHERE id = {{60}}")).await,
        INTEGRITY,
    );
    assert_code(
        exec(
            &app,
            &format!("{close}, variance_reason = 'broken' WHERE id = {{60}}"),
        )
        .await,
        INTEGRITY,
    );
    assert_code(
        exec(
            &app,
            "UPDATE shipments SET status = 'cancelled' WHERE id = {60}",
        )
        .await,
        INTEGRITY,
    );
    exec(
        &app,
        &format!(
            "{close}, variance_reason = 'broken', variance_approved_by = {{2}},
             variance_approved_at = now() WHERE id = {{60}}"
        ),
    )
    .await
    .unwrap();
    assert_code(
        exec(
            &app,
            "UPDATE shipment_load_lines SET quantity = 20 WHERE id = {62}",
        )
        .await,
        INTEGRITY,
    );
    // A balanced (here empty) shipment needs no reason.
    exec(&app, &format!("{close} WHERE id = {{70}}"))
        .await
        .unwrap();
}

/// The stop, delivery and cash rows belong to the same shipment.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn shipment_rows_do_not_mix_shipments(pool: PgPool) {
    let app = setup(&pool).await;
    setup_shipments(&app).await;
    assert_code(
        exec(
            &app,
            "INSERT INTO shipment_load_lines
                 (id, workspace_id, shipment_id, stop_id, finished_product_id, quantity)
             VALUES ({63}, {ws}, {60}, {71}, {11}, 1)",
        )
        .await,
        FOREIGN_KEY,
    );
    assert_code(
        exec(
            &app,
            "INSERT INTO deliveries (id, workspace_id, shipment_id, stop_id, finished_product_id,
                                     quantity, receiver_name)
             VALUES ({80}, {ws}, {60}, {71}, {11}, 1, 'Ann')",
        )
        .await,
        FOREIGN_KEY,
    );
    exec(&app, &deliver(80, PRODUCT, 1, 0)).await.unwrap();
    for (column, value) in [("stop_id", "{61}"), ("delivery_id", "{80}")] {
        assert_code(
            exec(
                &app,
                &format!(
                    "INSERT INTO shipment_cash_records
                         (id, workspace_id, shipment_id, {column}, kind, amount)
                     VALUES (gen_random_uuid(), {{ws}}, {{70}}, {value}, 'deposit', 5)"
                ),
            )
            .await,
            FOREIGN_KEY,
        );
    }
}

/// One reservation is on one truck, and one load line leaves the stock one time.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_order_is_not_shipped_twice(pool: PgPool) {
    let app = setup(&pool).await;
    setup_shipments(&app).await;
    exec(&app, &reserve(50, LINE, LOT, "4")).await.unwrap();
    let load = |line: u128, shipment: u128, stop: u128, product: u128, quantity: u32| {
        format!(
            "INSERT INTO shipment_load_lines (id, workspace_id, shipment_id, stop_id,
                 finished_product_id, quantity, sales_order_reservation_id)
             VALUES ({{{line}}}, {{ws}}, {{{shipment}}}, {{{stop}}}, {{{product}}}, {quantity}, {{50}});"
        )
    };
    assert_code(exec(&app, &load(63, 60, 61, PRODUCT, 5)).await, INTEGRITY);
    assert_code(
        exec(&app, &load(63, 60, 61, OTHER_PRODUCT, 4)).await,
        INTEGRITY,
    );
    let second = race(
        &app,
        &load(63, 70, 71, PRODUCT, 4),
        &load(64, 60, 61, PRODUCT, 4),
    )
    .await;
    assert_code(second, UNIQUE);

    // A cancelled shipment frees the reservation for another truck.
    exec(
        &app,
        "UPDATE shipments SET status = 'cancelled' WHERE id = {70}",
    )
    .await
    .unwrap();
    exec(&app, &load(64, 60, 61, PRODUCT, 4)).await.unwrap();

    let ship = format!(
        "INSERT INTO finished_goods_movements
             (id, workspace_id, lot_id, kind, quantity, reference_kind, reference_id)
         VALUES (gen_random_uuid(), {{ws}}, {{{LOT}}}, 'ship', -4, 'shipment_load_line', {{64}});"
    );
    exec(
        &app,
        &format!("UPDATE sales_order_reservations SET status = 'consumed'; {ship}"),
    )
    .await
    .unwrap();
    assert_code(exec(&app, &ship).await, UNIQUE);
}

/// Keg 90 at customer 20 (position 91).
async fn setup_keg(app: &PgPool) {
    exec(
        app,
        &format!(
            "INSERT INTO container (id, workspace_id, serial_number, package_type_id) VALUES
                 ({{90}}, {{ws}}, 'K1', {{{PACKAGE}}}), ({{92}}, {{ws}}, 'K2', {{{PACKAGE}}});
             INSERT INTO customer_container_positions (id, workspace_id, customer_id, container_id)
             VALUES ({{91}}, {{ws}}, {{{CUSTOMER}}}, {{90}});"
        ),
    )
    .await
    .unwrap();
}

fn deposit(source: &str, direction: &str, customer: u128, keg: &str, position: &str) -> String {
    format!(
        "INSERT INTO customer_deposit_ledger (id, workspace_id, customer_id, container_id,
             position_id, direction, source, amount, currency)
         VALUES (gen_random_uuid(), {{ws}}, {{{customer}}}, {keg}, {position},
                 '{direction}', '{source}', 30, 'USD');"
    )
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn deposit_and_loss_rows_follow_the_keg_position(pool: PgPool) {
    let app = setup(&pool).await;
    setup_keg(&app).await;
    let ok = |source: &str, direction: &str| deposit(source, direction, CUSTOMER, "{90}", "{91}");
    for (source, direction) in [
        ("delivery", "debit"),
        ("return", "credit"),
        ("loss", "debit"),
    ] {
        exec(&app, &ok(source, direction)).await.unwrap();
        assert_code(exec(&app, &ok(source, direction)).await, UNIQUE);
    }
    // Another customer or another keg than the position.
    assert_code(
        exec(
            &app,
            &deposit("adjustment", "debit", OTHER_CUSTOMER, "{90}", "{91}"),
        )
        .await,
        FOREIGN_KEY,
    );
    assert_code(
        exec(
            &app,
            &deposit("adjustment", "debit", CUSTOMER, "{92}", "{91}"),
        )
        .await,
        FOREIGN_KEY,
    );
    // A keg delivery without a position would avoid the "one time" rule.
    assert_code(
        exec(
            &app,
            &deposit("delivery", "debit", CUSTOMER, "{90}", "NULL"),
        )
        .await,
        CHECK,
    );
    exec(&app, &deposit("opening", "debit", CUSTOMER, "{90}", "NULL"))
        .await
        .unwrap();
    // A deposit of goods that are not tracked one by one (crates).
    exec(
        &app,
        &deposit("delivery", "debit", CUSTOMER, "NULL", "NULL"),
    )
    .await
    .unwrap();

    let loss = |customer: u128, charged: bool| {
        format!(
            "INSERT INTO container_loss_records
                 (id, workspace_id, customer_id, container_id, position_id, reason, charged)
             VALUES (gen_random_uuid(), {{ws}}, {{{customer}}}, {{90}}, {{91}}, 'lost', {charged})"
        )
    };
    assert_code(exec(&app, &loss(OTHER_CUSTOMER, false)).await, FOREIGN_KEY);
    assert_code(exec(&app, &loss(CUSTOMER, true)).await, CHECK);
    exec(&app, &loss(CUSTOMER, false)).await.unwrap();
}

fn batch(batch: u128, kind: &str) -> String {
    format!(
        "INSERT INTO accounting_export_batches
             (id, workspace_id, export_kind, period_start, period_end)
         VALUES ({{{batch}}}, {{ws}}, '{kind}', '2026-12-01', '2026-12-31');"
    )
}

fn mark(mark: u128, batch: u128, kind: &str, version: u32) -> String {
    format!(
        "INSERT INTO accounting_export_marks
             (id, workspace_id, batch_id, export_kind, record_id, record_version, row_no)
         VALUES ({{{mark}}}, {{ws}}, {{{batch}}}, '{kind}', {{80}}, {version}, 1);"
    )
}

fn correction(batch: u128, record: u128, amount: &str) -> String {
    format!(
        "INSERT INTO accounting_export_correction_rows
             (id, workspace_id, batch_id, export_kind, record_id, record_version, corrects_mark_id,
              correction_kind, amount, currency, row_no)
         VALUES (gen_random_uuid(), {{ws}}, {{{batch}}}, 'delivery', {{{record}}}, 2, {{110}},
                 'adjustment', {amount}, 'USD', 1);"
    )
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_record_is_exported_to_accounting_one_time(pool: PgPool) {
    let app = setup(&pool).await;
    exec(
        &app,
        &[
            batch(100, "delivery"),
            batch(101, "delivery"),
            batch(102, "deposit"),
        ]
        .concat(),
    )
    .await
    .unwrap();
    // The kind of the row is the kind of the batch.
    assert_code(
        exec(&app, &mark(110, 102, "delivery", 1)).await,
        // The open-batch check passes, the composite key does not.
        FOREIGN_KEY,
    );
    let second = race(
        &app,
        &mark(110, 100, "delivery", 1),
        &mark(111, 101, "delivery", 1),
    )
    .await;
    assert_code(second, UNIQUE);

    // A correction can be negative, belongs to the marked record and is written one time.
    assert_code(exec(&app, &correction(101, 81, "-5")).await, FOREIGN_KEY);
    exec(&app, &correction(101, 80, "-5")).await.unwrap();
    exec(&app, &batch(103, "delivery")).await.unwrap();
    assert_code(exec(&app, &correction(103, 80, "-5")).await, UNIQUE);

    // A void batch frees the record and stays void; a closed batch takes no rows.
    exec(
        &app,
        "UPDATE accounting_export_batches SET status = 'void' WHERE id = {100}",
    )
    .await
    .unwrap();
    assert_code(
        exec(
            &app,
            "UPDATE accounting_export_batches SET status = 'draft' WHERE id = {100}",
        )
        .await,
        INTEGRITY,
    );
    assert_code(exec(&app, &mark(112, 100, "delivery", 3)).await, INTEGRITY);
    exec(&app, &mark(112, 103, "delivery", 1)).await.unwrap();
}

/// Only the foreign key action empties a link of the append-only keg history.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_deleted_customer_keeps_the_keg_history(pool: PgPool) {
    let app = setup(&pool).await;
    setup_keg(&app).await;
    exec(
        &app,
        "INSERT INTO customers (id, workspace_id, code, name) VALUES ({24}, {ws}, 'C3', 'Inn');
         INSERT INTO container_event (id, workspace_id, container_id, container_serial_snapshot,
             event_type, customer_id)
         VALUES ({95}, {ws}, {90}, 'K1', 'note', {24});",
    )
    .await
    .unwrap();
    let owner = pool_as(&pool, Role::Owner).await;
    assert_code(
        exec(&owner, "UPDATE container_event SET customer_id = NULL").await,
        INTEGRITY,
    );
    exec(&owner, "DELETE FROM customers WHERE id = {24}")
        .await
        .unwrap();
    let unlinked: bool = scalar(
        &app,
        "SELECT customer_id IS NULL FROM container_event WHERE id = {95}",
    )
    .await;
    assert!(unlinked);
}

/// The purge of a workspace removes every trade row, the append-only ledgers included.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_workspace_with_trade_records_can_be_purged(pool: PgPool) {
    let app = setup(&pool).await;
    setup_shipments(&app).await;
    setup_keg(&app).await;
    let rows = [
        reserve(50, LINE, LOT, "4"),
        "INSERT INTO shipment_load_lines (id, workspace_id, shipment_id, stop_id,
             finished_product_id, quantity, sales_order_reservation_id)
         VALUES ({63}, {ws}, {60}, {61}, {11}, 4, {50});"
            .to_owned(),
        deliver(80, PRODUCT, 6, 0),
        "INSERT INTO delivery_photos (id, workspace_id, delivery_id, file_id)
         VALUES (gen_random_uuid(), {ws}, {80}, {81});
         INSERT INTO shipment_cash_records
             (id, workspace_id, shipment_id, stop_id, delivery_id, kind, amount)
         VALUES ({82}, {ws}, {60}, {61}, {80}, 'deposit', 5);
         INSERT INTO shipment_cash_records
             (id, workspace_id, shipment_id, kind, amount, corrects_id)
         VALUES ({83}, {ws}, {60}, 'deposit', 6, {82});
         INSERT INTO customer_deposit_ledger (id, workspace_id, customer_id, container_id,
             position_id, direction, source, amount, currency)
         VALUES ({93}, {ws}, {20}, {90}, {91}, 'debit', 'delivery', 30, 'USD');
         INSERT INTO container_loss_records
             (id, workspace_id, customer_id, container_id, position_id, reason)
         VALUES ({94}, {ws}, {20}, {90}, {91}, 'lost');
         INSERT INTO container_event (id, workspace_id, container_id, container_serial_snapshot,
             event_type, customer_id, customer_container_position_id, container_loss_record_id,
             customer_deposit_ledger_id)
         VALUES ({95}, {ws}, {90}, 'K1', 'note', {20}, {91}, {94}, {93});"
            .to_owned(),
        batch(100, "delivery"),
        batch(101, "delivery"),
        mark(110, 100, "delivery", 1),
        correction(101, 80, "-5"),
    ]
    .concat();
    exec(&app, &rows).await.unwrap();

    exec(&app, "UPDATE workspaces SET deleted_at = now()")
        .await
        .unwrap();
    let worker = pool_as(&pool, Role::Worker).await;
    sqlx::query("SELECT purge_workspace($1, $2, 'test')")
        .bind(ws())
        .bind(id(2))
        .execute(&worker)
        .await
        .unwrap();
    let left: i64 = sqlx::query_scalar(
        "SELECT (SELECT count(*) FROM finished_goods_movements)
              + (SELECT count(*) FROM shipment_cash_records)
              + (SELECT count(*) FROM customer_deposit_ledger)
              + (SELECT count(*) FROM container_event)
              + (SELECT count(*) FROM accounting_export_correction_rows)",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(left, 0);
}
