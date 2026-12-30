//! Integrity of the packaging, complaint and return, planning and customer equipment tables
//! (0305 to 0308): traceability, reversal instead of delete, state flows, races, isolation.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::{
    Role, create_recipe, create_user, create_workspace, id, pool_as, run, set_context, sqlstate,
};
use sqlx::{PgPool, types::Uuid};
use std::{fmt::Write as _, time::Duration};

const CHECK_VIOLATION: &str = "23514";
const FOREIGN_KEY_VIOLATION: &str = "23503";
const UNIQUE_VIOLATION: &str = "23505";
const INTEGRITY: &str = "23000";
const PERMISSION_DENIED: &str = "42501";

/// Workspace `id(1)`, user `id(2)`, batch 20, products 30 and 31, lots 40 and 42 (product 30),
/// lot 41 (product 31), kegs 50 and 51, customers 60 and 61 with delivery points 62 and 63.
struct Fixture {
    app: PgPool,
    ws: Uuid,
}

impl Fixture {
    async fn new(pool: &PgPool) -> Self {
        let app = pool_as(pool, Role::Api).await;
        let (ws, user) = (id(1), id(2));
        create_workspace(&app, ws, "A").await.unwrap();
        create_user(&app, user).await.unwrap();
        create_recipe(&app, ws, 10, "approved", Some(user))
            .await
            .unwrap();
        let fixture = Self { app, ws };
        fixture
            .ok(
                "INSERT INTO batches (id, workspace_id, code, recipe_version_id)
                     VALUES ({20}, {ws}, 'B-001', {11});
                 INSERT INTO package_types (id, workspace_id, name, kind, volume_l)
                     VALUES ({12}, {ws}, 'Keg 30', 'keg', 30);
                 INSERT INTO finished_products (id, workspace_id, code, name, package_type_id)
                     VALUES ({30}, {ws}, 'P-30', 'Pale keg', {12}), ({31}, {ws}, 'P-31', 'IPA keg', {12});
                 INSERT INTO packaging_runs (id, workspace_id) VALUES ({32}, {ws});
                 INSERT INTO packaging_run_lines
                     (id, workspace_id, run_id, batch_id, package_type_id, quantity, volume_l, lot_code)
                     VALUES ({35}, {ws}, {32}, {20}, {12}, 10, 300, 'L-1'),
                            ({36}, {ws}, {32}, {20}, {12}, 10, 300, 'L-2'),
                            ({37}, {ws}, {32}, {20}, {12}, 10, 300, 'L-3');
                 INSERT INTO finished_goods_lots
                     (id, workspace_id, packaging_run_line_id, finished_product_id, lot_code)
                     VALUES ({40}, {ws}, {35}, {30}, 'L-1'), ({41}, {ws}, {36}, {31}, 'L-2'),
                            ({42}, {ws}, {37}, {30}, 'L-3');
                 INSERT INTO container (id, workspace_id, serial_number, package_type_id)
                     VALUES ({50}, {ws}, 'K-50', {12}), ({51}, {ws}, 'K-51', {12});
                 INSERT INTO customers (id, workspace_id, code, name)
                     VALUES ({60}, {ws}, 'C-60', 'Bar A'), ({61}, {ws}, 'C-61', 'Bar B');
                 INSERT INTO customer_delivery_points (id, workspace_id, customer_id, code, name)
                     VALUES ({62}, {ws}, {60}, 'D', 'Door A'), ({63}, {ws}, {61}, 'D', 'Door B')",
            )
            .await;
        fixture
    }

    /// `{ws}` becomes the workspace and `{n}` the quoted id `n`.
    fn sql(&self, template: &str) -> String {
        let mut out = String::new();
        let mut rest = template;
        while let Some(start) = rest.find('{') {
            let end = start + rest[start..].find('}').unwrap();
            let key = &rest[start + 1..end];
            let value = if key == "ws" {
                self.ws
            } else {
                id(key.parse().unwrap())
            };
            out.push_str(&rest[..start]);
            let _ = write!(out, "'{value}'");
            rest = &rest[end + 1..];
        }
        out.push_str(rest);
        out
    }

    async fn exec(&self, template: &str) -> sqlx::Result<()> {
        run(&self.app, self.ws, Some(id(2)), &self.sql(template)).await
    }

    async fn ok(&self, template: &str) {
        if let Err(error) = self.exec(template).await {
            panic!("{error}\n{template}");
        }
    }

    async fn refused(&self, code: &str, template: &str) {
        let error = self
            .exec(template)
            .await
            .expect_err(&format!("must be refused: {template}"));
        assert_eq!(
            sqlstate(&error).as_deref(),
            Some(code),
            "{error}\n{template}"
        );
    }

    async fn text(&self, template: &str) -> Option<String> {
        let mut tx = self.app.begin().await.unwrap();
        set_context(&mut tx, Some(self.ws), None).await.unwrap();
        sqlx::query_scalar(sqlx::AssertSqlSafe(self.sql(template)))
            .fetch_one(&mut *tx)
            .await
            .unwrap()
    }

    /// Runs `first` without a commit, starts `second` on another connection, checks that it
    /// waits, commits `first` and returns the result of `second`.
    async fn race(&self, first: &str, second: &str) -> sqlx::Result<()> {
        let mut tx = self.app.begin().await.unwrap();
        set_context(&mut tx, Some(self.ws), None).await.unwrap();
        sqlx::raw_sql(sqlx::AssertSqlSafe(self.sql(first)))
            .execute(&mut *tx)
            .await
            .unwrap();
        let (app, ws, sql) = (self.app.clone(), self.ws, self.sql(second));
        let other = tokio::spawn(async move { run(&app, ws, None, &sql).await });
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert!(!other.is_finished(), "the second writer must wait");
        tx.commit().await.unwrap();
        other.await.unwrap()
    }
}

/// Deleting a parent would cascade into its append-only ledger, so the applications hold no
/// DELETE right on the parents either.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn records_with_a_history_cannot_be_deleted(pool: PgPool) -> sqlx::Result<()> {
    for table in [
        "packaging_work_orders",
        "packaging_work_order_materials",
        "complaints",
        "customer_returns",
        "customer_return_lines",
        "return_holdings",
        "plan_product_minimums",
        "plan_standing_orders",
        "plan_brew_suggestions",
        "customer_equipment",
        "customer_equipment_assignments",
        "customer_equipment_handovers",
        "line_cleaning_plans",
        "line_cleaning_records",
        "service_tickets",
        "service_ticket_events",
        "service_visits",
        "service_visit_parts",
    ] {
        for role in ["app_api", "app_worker"] {
            let delete: bool = sqlx::query_scalar("SELECT has_table_privilege($1, $2, 'DELETE')")
                .bind(role)
                .bind(table)
                .fetch_one(&pool)
                .await?;
            assert!(!delete, "{role} may delete from {table}");
        }
    }
    let f = Fixture::new(&pool).await;
    f.refused(
        PERMISSION_DENIED,
        "UPDATE line_cleaning_records SET notes = 'x'",
    )
    .await;
    Ok(())
}

// --- 0305 ---------------------------------------------------------------------------------

const SCAN: &str = "INSERT INTO container_lot_links
    (id, workspace_id, finished_goods_lot_id, container_id, scan_code) VALUES ";
const REVERSE: &str = "INSERT INTO container_lot_links
    (id, workspace_id, finished_goods_lot_id, container_id, scan_code, kind, reverses_id) VALUES ";

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_wrong_scan_is_reversed_one_time_and_can_be_scanned_again(pool: PgPool) {
    let f = Fixture::new(&pool).await;
    f.ok(&format!("{SCAN} ({{100}}, {{ws}}, {{40}}, {{50}}, 'K-50')"))
        .await;
    // The same keg by code or by record.
    for code in ["K-50", "K-50-new-label"] {
        f.refused(
            UNIQUE_VIOLATION,
            &format!("{SCAN} ({{101}}, {{ws}}, {{40}}, {{50}}, '{code}')"),
        )
        .await;
    }
    // A reverse row repeats the row that it reverses.
    for row in [
        "({102}, {ws}, {41}, {50}, 'K-50', 'reverse', {100})",
        "({102}, {ws}, {40}, {51}, 'K-50', 'reverse', {100})",
        "({102}, {ws}, {40}, {50}, 'K-51', 'reverse', {100})",
    ] {
        f.refused(INTEGRITY, &format!("{REVERSE} {row}")).await;
    }
    f.ok(&format!(
        "{REVERSE} ({{102}}, {{ws}}, {{40}}, {{50}}, 'K-50', 'reverse', {{100}})"
    ))
    .await;
    f.refused(
        UNIQUE_VIOLATION,
        &format!("{REVERSE} ({{103}}, {{ws}}, {{40}}, {{50}}, 'K-50', 'reverse', {{100}})"),
    )
    .await;
    f.refused(
        INTEGRITY,
        &format!("{REVERSE} ({{103}}, {{ws}}, {{40}}, {{50}}, 'K-50', 'reverse', {{102}})"),
    )
    .await;
    f.ok(&format!("{SCAN} ({{104}}, {{ws}}, {{40}}, {{50}}, 'K-50')"))
        .await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn two_scans_of_one_keg_at_the_same_time_make_one_link(pool: PgPool) {
    let f = Fixture::new(&pool).await;
    let error = f
        .race(
            &format!("{SCAN} ({{100}}, {{ws}}, {{40}}, {{50}}, 'K-50')"),
            &format!("{SCAN} ({{101}}, {{ws}}, {{40}}, {{50}}, 'K-50')"),
        )
        .await
        .unwrap_err();
    assert_eq!(sqlstate(&error).as_deref(), Some(UNIQUE_VIOLATION));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_scan_needs_a_usable_keg_and_lot_of_the_workspace(pool: PgPool) {
    let f = Fixture::new(&pool).await;
    f.refused(
        FOREIGN_KEY_VIOLATION,
        &format!("{SCAN} ({{100}}, {{ws}}, {{40}}, {{999}}, 'K-999')"),
    )
    .await;
    f.ok("UPDATE container SET status = 'maintenance' WHERE id = {50}")
        .await;
    f.ok("UPDATE container SET status = 'lost' WHERE id = {51}")
        .await;
    for keg in [50, 51] {
        f.refused(
            INTEGRITY,
            &format!("{SCAN} ({{100}}, {{ws}}, {{40}}, {{{keg}}}, 'K-{keg}')"),
        )
        .await;
    }
    f.ok("UPDATE container SET status = 'clean' WHERE id = {50};
          UPDATE finished_goods_lots SET status = 'destroyed' WHERE id = {41}")
        .await;
    f.refused(
        INTEGRITY,
        &format!("{SCAN} ({{100}}, {{ws}}, {{41}}, {{50}}, 'K-50')"),
    )
    .await;

    // Another workspace cannot point at the keg and the lot.
    let other = Fixture {
        app: f.app.clone(),
        ws: id(3),
    };
    create_workspace(&other.app, other.ws, "B").await.unwrap();
    other
        .refused(
            FOREIGN_KEY_VIOLATION,
            &format!("{SCAN} ({{100}}, {{ws}}, {{40}}, {{50}}, 'K-50')"),
        )
        .await;
}

/// The permanent deletion of an old batch (0191) keeps the batch when a keg is linked to its lot.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_batch_with_a_linked_keg_is_not_purged(pool: PgPool) -> sqlx::Result<()> {
    let f = Fixture::new(&pool).await;
    f.ok(&format!(
        "{SCAN} ({{100}}, {{ws}}, {{40}}, {{50}}, 'K-50');
         UPDATE batches SET deleted_at = now() - interval '90 days' WHERE id = {{20}}"
    ))
    .await;
    let worker = pool_as(&pool, Role::Worker).await;
    let mut tx = worker.begin().await?;
    set_context(&mut tx, Some(f.ws), None).await?;
    let (purged, kept): (i64, i64) = sqlx::query_as(
        "SELECT purged, kept FROM purge_expired_soft_deletes(now() - interval '30 days')
         WHERE kind = 'batch'",
    )
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    assert_eq!((purged, kept), (0, 1));
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_closed_work_order_keeps_its_source_and_results(pool: PgPool) {
    let f = Fixture::new(&pool).await;
    f.ok(
        "INSERT INTO packaging_work_orders
             (id, workspace_id, code, batch_id, finished_product_id, planned_quantity)
             VALUES ({70}, {ws}, 'WO-1', {20}, {30}, 10);
         UPDATE packaging_work_orders SET status = 'in_progress', started_at = now() WHERE id = {70};
         UPDATE packaging_run_lines SET finished_product_id = {30}, work_order_id = {70} WHERE id = {35};
         UPDATE finished_goods_lots SET work_order_id = {70} WHERE id = {40}",
    )
    .await;
    // The line and the lot of another product do not belong to the work order.
    f.refused(
        FOREIGN_KEY_VIOLATION,
        "UPDATE packaging_run_lines SET finished_product_id = {31}, work_order_id = {70} WHERE id = {36}",
    )
    .await;
    f.refused(
        FOREIGN_KEY_VIOLATION,
        "UPDATE finished_goods_lots SET work_order_id = {70} WHERE id = {41}",
    )
    .await;
    f.refused(
        CHECK_VIOLATION,
        "UPDATE packaging_work_orders SET status = 'done', actual_quantity = 9,
                completed_at = started_at - interval '1 hour' WHERE id = {70}",
    )
    .await;
    f.ok(
        "UPDATE packaging_work_orders SET status = 'done', actual_quantity = 9, completed_at = now()
         WHERE id = {70}",
    )
    .await;
    for change in ["actual_quantity = 10", "batch_id = NULL", "status = 'open'"] {
        f.refused(
            INTEGRITY,
            &format!("UPDATE packaging_work_orders SET {change} WHERE id = {{70}}"),
        )
        .await;
    }
    f.ok("UPDATE packaging_work_orders SET notes = 'checked' WHERE id = {70}")
        .await;
}

// --- 0306 ---------------------------------------------------------------------------------

/// Return 80 (customer 60) with line 81 (lot 40) and an empty holding 82.
async fn with_return(f: &Fixture) {
    f.ok(
        "INSERT INTO customer_returns (id, workspace_id, number, customer_id)
             VALUES ({80}, {ws}, 'IA-2026-00001', {60});
         INSERT INTO customer_return_lines
             (id, workspace_id, return_id, product_id, lot_id, quantity_expected)
             VALUES ({81}, {ws}, {80}, {30}, {40}, 5);
         INSERT INTO return_holdings (id, workspace_id, return_line_id, product_id, lot_id)
             VALUES ({82}, {ws}, {81}, {30}, {40})",
    )
    .await;
}

const MOVE: &str = "INSERT INTO return_holding_movements
    (id, workspace_id, holding_id, kind, quantity) VALUES ";

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn returned_goods_leave_the_holding_only_after_a_decision(pool: PgPool) {
    let f = Fixture::new(&pool).await;
    // A return cannot start as decided: with no decision it would open the way out.
    f.refused(
        INTEGRITY,
        "INSERT INTO customer_returns (id, workspace_id, number, customer_id, state)
         VALUES ({80}, {ws}, 'IA-2026-00001', {60}, 'decided')",
    )
    .await;
    with_return(&f).await;
    // The holding starts empty and changes only through its ledger.
    f.refused(
        INTEGRITY,
        "INSERT INTO return_holdings (id, workspace_id, return_line_id, quantity)
         VALUES ({83}, {ws}, {81}, 5)",
    )
    .await;
    for change in ["quantity = 5", "status = 'released'"] {
        f.refused(
            INTEGRITY,
            &format!("UPDATE return_holdings SET {change} WHERE id = {{82}}"),
        )
        .await;
    }
    f.refused(
        INTEGRITY,
        &format!("{MOVE} ({{90}}, {{ws}}, {{82}}, 'adjust', 5)"),
    )
    .await;
    f.ok("UPDATE customer_returns SET state = 'received' WHERE id = {80}")
        .await;
    f.ok(&format!("{MOVE} ({{90}}, {{ws}}, {{82}}, 'receive', 5)"))
        .await;
    f.refused(
        INTEGRITY,
        &format!("{MOVE} ({{91}}, {{ws}}, {{82}}, 'release_sellable', -5)"),
    )
    .await;
    // Goods in the holding stock block the cancellation, the deletion and a change of the lot.
    f.refused(
        INTEGRITY,
        "UPDATE customer_returns SET state = 'cancelled' WHERE id = {80}",
    )
    .await;
    f.refused(
        INTEGRITY,
        "UPDATE return_holdings SET deleted_at = now() WHERE id = {82}",
    )
    .await;
    f.refused(
        INTEGRITY,
        "UPDATE return_holdings SET lot_id = {42} WHERE id = {82}",
    )
    .await;

    f.ok(
        "UPDATE customer_returns SET state = 'decided', decision = 'resellable',
                 decided_at = now(), decided_by = {2} WHERE id = {80}",
    )
    .await;
    f.refused(
        INTEGRITY,
        "UPDATE customer_returns SET decided_at = now() + interval '1 day' WHERE id = {80}",
    )
    .await;
    f.refused(
        INTEGRITY,
        &format!("{MOVE} ({{91}}, {{ws}}, {{82}}, 'destroy', -5)"),
    )
    .await;
    // A part of the goods stays held until all of it left.
    let status = "SELECT status || ' ' || quantity FROM return_holdings WHERE id = {82}";
    f.ok(&format!(
        "{MOVE} ({{91}}, {{ws}}, {{82}}, 'release_sellable', -2)"
    ))
    .await;
    assert_eq!(f.text(status).await.as_deref(), Some("held 3"));
    f.refused(
        CHECK_VIOLATION,
        &format!("{MOVE} ({{92}}, {{ws}}, {{82}}, 'release_sellable', -4)"),
    )
    .await;
    f.ok(&format!(
        "{MOVE} ({{92}}, {{ws}}, {{82}}, 'release_sellable', -3)"
    ))
    .await;
    assert_eq!(f.text(status).await.as_deref(), Some("released 0"));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_receipt_waits_for_a_cancellation_of_the_return(pool: PgPool) {
    let f = Fixture::new(&pool).await;
    with_return(&f).await;
    f.ok("UPDATE customer_returns SET state = 'received' WHERE id = {80}")
        .await;
    let error = f
        .race(
            "UPDATE customer_returns SET state = 'cancelled' WHERE id = {80}",
            &format!("{MOVE} ({{90}}, {{ws}}, {{82}}, 'receive', 5)"),
        )
        .await
        .unwrap_err();
    assert_eq!(sqlstate(&error).as_deref(), Some(INTEGRITY));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_cancellation_waits_for_a_receipt_of_goods(pool: PgPool) {
    let f = Fixture::new(&pool).await;
    with_return(&f).await;
    f.ok("UPDATE customer_returns SET state = 'received' WHERE id = {80}")
        .await;
    let error = f
        .race(
            &format!("{MOVE} ({{90}}, {{ws}}, {{82}}, 'receive', 5)"),
            "UPDATE customer_returns SET state = 'cancelled' WHERE id = {80}",
        )
        .await
        .unwrap_err();
    assert_eq!(sqlstate(&error).as_deref(), Some(INTEGRITY));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn complaints_and_returns_keep_consistent_references(pool: PgPool) {
    let f = Fixture::new(&pool).await;
    let complaint = "INSERT INTO complaints
        (id, workspace_id, number, customer_id, delivery_point_id, product_id, lot_id, kind, state) VALUES ";
    f.refused(
        INTEGRITY,
        &format!("{complaint} ({{85}}, {{ws}}, 'SK-2026-00001', {{60}}, NULL, {{30}}, {{40}}, 'taste', 'decision')"),
    )
    .await;
    // The lot of another product, the delivery point of another customer.
    f.refused(
        INTEGRITY,
        &format!("{complaint} ({{85}}, {{ws}}, 'SK-2026-00001', {{60}}, NULL, {{30}}, {{41}}, 'taste', 'new')"),
    )
    .await;
    f.refused(
        FOREIGN_KEY_VIOLATION,
        &format!("{complaint} ({{85}}, {{ws}}, 'SK-2026-00001', {{60}}, {{63}}, {{30}}, {{40}}, 'taste', 'new')"),
    )
    .await;
    f.ok(&format!(
        "{complaint} ({{85}}, {{ws}}, 'SK-2026-00001', {{60}}, {{62}}, {{30}}, {{40}}, 'taste', 'new');
         INSERT INTO deviations (id, workspace_id, batch_id, kind) VALUES ({{86}}, {{ws}}, {{20}}, 'taste');
         UPDATE complaints SET deviation_id = {{86}} WHERE id = {{85}}"
    ))
    .await;
    // The deviation can go away, the lot of a complaint cannot.
    f.ok("DELETE FROM deviations WHERE id = {86}").await;
    assert_eq!(
        f.text("SELECT deviation_id::text FROM complaints WHERE id = {85}")
            .await,
        None
    );
    let owner = pool_as(&pool, Role::Owner).await;
    let error = run(
        &owner,
        f.ws,
        None,
        &f.sql("DELETE FROM finished_goods_lots WHERE id = {40}"),
    )
    .await
    .unwrap_err();
    assert_eq!(sqlstate(&error).as_deref(), Some(FOREIGN_KEY_VIOLATION));

    // The return of a customer does not use the complaint of another customer.
    f.refused(
        FOREIGN_KEY_VIOLATION,
        "INSERT INTO customer_returns (id, workspace_id, number, customer_id, complaint_id)
         VALUES ({80}, {ws}, 'IA-2026-00001', {61}, {85})",
    )
    .await;
    with_return(&f).await;
    // A line with an unknown lot is also unique in the return.
    let line = "INSERT INTO customer_return_lines (id, workspace_id, return_id, product_id, quantity_expected) VALUES ";
    f.ok(&format!("{line} ({{87}}, {{ws}}, {{80}}, {{30}}, 1)"))
        .await;
    f.refused(
        UNIQUE_VIOLATION,
        &format!("{line} ({{88}}, {{ws}}, {{80}}, {{30}}, 1)"),
    )
    .await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_closed_complaint_keeps_its_subject_and_resolution(pool: PgPool) {
    let f = Fixture::new(&pool).await;
    f.ok(
        "INSERT INTO complaints (id, workspace_id, number, customer_id, lot_id, kind)
             VALUES ({85}, {ws}, 'SK-2026-00001', {60}, {40}, 'leak');
         UPDATE complaints SET state = 'reviewing' WHERE id = {85};
         UPDATE complaints SET state = 'decision' WHERE id = {85};
         UPDATE complaints SET state = 'applying' WHERE id = {85};
         UPDATE complaints SET state = 'closed', resolved_at = now(), resolution = 'replaced'
             WHERE id = {85}",
    )
    .await;
    for change in ["resolved_at = NULL, resolution = NULL", "lot_id = {42}"] {
        f.refused(
            INTEGRITY,
            &format!("UPDATE complaints SET {change} WHERE id = {{85}}"),
        )
        .await;
    }
}

// --- 0307 ---------------------------------------------------------------------------------

const ACCEPT: &str = "UPDATE plan_brew_suggestions SET status = 'accepted',
    accepted_by = {2}, accepted_at = clock_timestamp(), accepted_batch_id = ";

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_brew_suggestion_is_accepted_one_time(pool: PgPool) -> sqlx::Result<()> {
    let f = Fixture::new(&pool).await;
    f.ok(
        "INSERT INTO batches (id, workspace_id, code, recipe_version_id)
             VALUES ({21}, {ws}, 'B-002', {11});
         INSERT INTO plan_brew_suggestions (id, workspace_id, finished_product_id, volume_l)
             VALUES ({71}, {ws}, {30}, 500), ({72}, {ws}, {30}, 500), ({73}, {ws}, {30}, 500);
         UPDATE plan_brew_suggestions SET status = 'expired' WHERE id = {73}",
    )
    .await;
    f.refused(
        INTEGRITY,
        "INSERT INTO plan_brew_suggestions
             (id, workspace_id, finished_product_id, volume_l, status, accepted_by, accepted_at)
         VALUES ({74}, {ws}, {30}, 500, 'accepted', {2}, now())",
    )
    .await;
    // Two users accept at the same moment: the second one cannot attach its own draft batch.
    let error = f
        .race(
            &format!("{ACCEPT} {{20}} WHERE id = {{71}}"),
            &format!("{ACCEPT} {{21}} WHERE id = {{71}}"),
        )
        .await
        .unwrap_err();
    assert_eq!(sqlstate(&error).as_deref(), Some(INTEGRITY));
    // One batch belongs to one suggestion; an expired suggestion stays expired.
    f.refused(
        UNIQUE_VIOLATION,
        &format!("{ACCEPT} {{20}} WHERE id = {{72}}"),
    )
    .await;
    f.refused(INTEGRITY, &format!("{ACCEPT} {{21}} WHERE id = {{73}}"))
        .await;

    // The permanent deletion of the batch empties the link and keeps the decision.
    let owner = pool_as(&pool, Role::Owner).await;
    f.ok(&format!("{ACCEPT} {{21}} WHERE id = {{72}}")).await;
    run(
        &owner,
        f.ws,
        None,
        &f.sql("DELETE FROM batches WHERE id = {21}"),
    )
    .await?;
    assert_eq!(
        f.text(
            "SELECT status || coalesce(accepted_batch_id::text, ' without batch')
             FROM plan_brew_suggestions WHERE id = {72}"
        )
        .await
        .as_deref(),
        Some("accepted without batch")
    );
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_demand_week_starts_on_monday(pool: PgPool) {
    let f = Fixture::new(&pool).await;
    f.ok(
        "INSERT INTO plan_product_minimums (id, workspace_id, finished_product_id, min_volume_l)
         VALUES ({75}, {ws}, {30}, 100)",
    )
    .await;
    let demand = "INSERT INTO plan_demand_items
        (id, workspace_id, finished_product_id, kind, planned_week, volume_l, source_minimum_id) VALUES ";
    f.refused(
        CHECK_VIOLATION,
        &format!("{demand} ({{76}}, {{ws}}, {{30}}, 'min_stock', '2027-01-05', 10, {{75}})"),
    )
    .await;
    f.ok(&format!(
        "{demand} ({{76}}, {{ws}}, {{30}}, 'min_stock', '2027-01-04', 10, {{75}})"
    ))
    .await;
}

// --- 0308 ---------------------------------------------------------------------------------

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_service_ticket_does_not_skip_a_state(pool: PgPool) {
    let f = Fixture::new(&pool).await;
    f.refused(
        INTEGRITY,
        "INSERT INTO service_tickets
             (id, workspace_id, customer_id, status, assigned_to, assigned_at, visited_at)
         VALUES ({110}, {ws}, {60}, 'visited', {2}, now(), now())",
    )
    .await;
    f.ok("INSERT INTO service_tickets (id, workspace_id, customer_id) VALUES ({110}, {ws}, {60})")
        .await;
    f.refused(
        INTEGRITY,
        "UPDATE service_tickets SET status = 'closed', assigned_to = {2}, assigned_at = now(),
                visited_at = now(), resolved_at = now(), closed_at = now() WHERE id = {110}",
    )
    .await;
    f.refused(
        CHECK_VIOLATION,
        "UPDATE service_tickets SET status = 'assigned', assigned_at = now() WHERE id = {110}",
    )
    .await;
    f.ok(
        "UPDATE service_tickets SET status = 'assigned', assigned_to = {2}, assigned_at = now()
             WHERE id = {110};
         UPDATE service_tickets SET status = 'visited', visited_at = now() WHERE id = {110};
         UPDATE service_tickets SET status = 'resolved', resolved_at = now() WHERE id = {110};
         UPDATE service_tickets SET status = 'closed', closed_at = now() WHERE id = {110}",
    )
    .await;
    // A visit belongs to the customer of its ticket.
    f.refused(
        FOREIGN_KEY_VIOLATION,
        "INSERT INTO service_visits (id, workspace_id, ticket_id, customer_id)
         VALUES ({111}, {ws}, {110}, {61})",
    )
    .await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_equipment_assignment_is_guarded(pool: PgPool) {
    let f = Fixture::new(&pool).await;
    f.ok(
        "INSERT INTO customer_equipment (id, workspace_id, kind, code, qr_code, status)
         VALUES ({120}, {ws}, 'faucet', 'E-1', 'Q-1', 'in_stock'),
                ({121}, {ws}, 'faucet', 'E-2', 'Q-2', 'retired')",
    )
    .await;
    let assign = "INSERT INTO customer_equipment_assignments
        (id, workspace_id, equipment_id, customer_id, delivery_point_id) VALUES ";
    f.refused(
        INTEGRITY,
        &format!("{assign} ({{122}}, {{ws}}, {{121}}, {{60}}, NULL)"),
    )
    .await;
    f.refused(
        FOREIGN_KEY_VIOLATION,
        &format!("{assign} ({{122}}, {{ws}}, {{120}}, {{60}}, {{63}})"),
    )
    .await;
    f.ok(&format!(
        "{assign} ({{122}}, {{ws}}, {{120}}, {{60}}, {{62}})"
    ))
    .await;
    f.refused(
        INTEGRITY,
        "UPDATE customer_equipment_assignments SET customer_id = {61}, delivery_point_id = NULL
         WHERE id = {122}",
    )
    .await;
    f.ok("UPDATE customer_equipment_assignments SET returned_at = now() WHERE id = {122}")
        .await;
    f.refused(
        INTEGRITY,
        "UPDATE customer_equipment_assignments SET returned_at = NULL WHERE id = {122}",
    )
    .await;
    // Retirement and assignment at the same moment.
    let error = f
        .race(
            "UPDATE customer_equipment SET status = 'retired' WHERE id = {120}",
            &format!("{assign} ({{123}}, {{ws}}, {{120}}, {{60}}, NULL)"),
        )
        .await
        .unwrap_err();
    assert_eq!(sqlstate(&error).as_deref(), Some(INTEGRITY));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_wrong_cleaning_is_reversed_and_the_due_date_goes_back(pool: PgPool) {
    let f = Fixture::new(&pool).await;
    f.ok(
        "INSERT INTO line_cleaning_plans (id, workspace_id, customer_id, code, interval_days)
             VALUES ({130}, {ws}, {60}, 'H-1', 14), ({131}, {ws}, {60}, 'H-2', 14);
         INSERT INTO line_cleaning_records (id, workspace_id, plan_id, performed_at)
             VALUES ({132}, {ws}, {130}, '2026-12-01T10:00:00Z'),
                    ({133}, {ws}, {130}, '2062-12-15T10:00:00Z')",
    )
    .await;
    let reverse =
        "INSERT INTO line_cleaning_records (id, workspace_id, plan_id, reverses_id) VALUES ";
    f.refused(
        INTEGRITY,
        &format!("{reverse} ({{134}}, {{ws}}, {{131}}, {{133}})"),
    )
    .await;
    f.ok(&format!("{reverse} ({{134}}, {{ws}}, {{130}}, {{133}})"))
        .await;
    f.refused(
        UNIQUE_VIOLATION,
        &format!("{reverse} ({{135}}, {{ws}}, {{130}}, {{133}})"),
    )
    .await;
    assert_eq!(
        f.text(
            "SELECT to_char(next_due_on AT TIME ZONE 'UTC', 'YYYY-MM-DD')
             FROM line_cleaning_plans WHERE id = {130}"
        )
        .await
        .as_deref(),
        Some("2026-12-15")
    );
}

/// The new NO ACTION references do not stop the purge of a whole workspace.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_workspace_with_the_new_records_is_purged(pool: PgPool) -> sqlx::Result<()> {
    let f = Fixture::new(&pool).await;
    with_return(&f).await;
    f.ok(&format!(
        "{SCAN} ({{100}}, {{ws}}, {{40}}, {{50}}, 'K-50');
         {REVERSE} ({{101}}, {{ws}}, {{40}}, {{50}}, 'K-50', 'reverse', {{100}});
         UPDATE customer_returns SET state = 'received' WHERE id = {{80}};
         {MOVE} ({{90}}, {{ws}}, {{82}}, 'receive', 5);
         INSERT INTO complaints (id, workspace_id, number, customer_id, lot_id, container_id, kind)
             VALUES ({{85}}, {{ws}}, 'SK-2026-00001', {{60}}, {{40}}, {{50}}, 'leak');
         INSERT INTO service_tickets (id, workspace_id, customer_id) VALUES ({{110}}, {{ws}}, {{60}});
         INSERT INTO service_visits (id, workspace_id, ticket_id, customer_id)
             VALUES ({{111}}, {{ws}}, {{110}}, {{60}});
         INSERT INTO line_cleaning_plans (id, workspace_id, customer_id, code)
             VALUES ({{130}}, {{ws}}, {{60}}, 'H-1');
         INSERT INTO line_cleaning_records (id, workspace_id, plan_id) VALUES ({{132}}, {{ws}}, {{130}});
         INSERT INTO line_cleaning_records (id, workspace_id, plan_id, reverses_id)
             VALUES ({{133}}, {{ws}}, {{130}}, {{132}});
         UPDATE workspaces SET deleted_at = now() WHERE id = {{ws}}"
    ))
    .await;
    let worker = pool_as(&pool, Role::Worker).await;
    sqlx::query("SELECT purge_workspace($1, $2, 'test')")
        .bind(f.ws)
        .bind(id(2))
        .execute(&worker)
        .await?;
    let left: i64 = sqlx::query_scalar(
        "SELECT (SELECT count(*) FROM container_lot_links) + (SELECT count(*) FROM complaints)
              + (SELECT count(*) FROM return_holding_movements)
              + (SELECT count(*) FROM line_cleaning_records)",
    )
    .fetch_one(&pool)
    .await?;
    assert_eq!(left, 0);
    Ok(())
}
