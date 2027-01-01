//! Alerts of a business workspace (#2280, scope v2 section 2.9). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod common;

use chrono::Utc;
use common::{seed, worker_pool};
use notifier::business::run_once;
use sqlx::PgPool;
use uuid::Uuid;

async fn run(pool: &PgPool, sql: &'static str, ids: &[Uuid]) {
    let mut q = sqlx::query(sql);
    for id in ids {
        q = q.bind(*id);
    }
    q.execute(pool).await.expect(sql);
}

/// A member whose role holds `permissions`. Returns the user.
async fn person(pool: &PgPool, ws: Uuid, name: &str, permissions: &[&str]) -> Uuid {
    let (user, member, role) = (Uuid::now_v7(), Uuid::now_v7(), Uuid::now_v7());
    sqlx::query("INSERT INTO users (id, display_name) VALUES ($1, $2)")
        .bind(user)
        .bind(name)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO roles (id, workspace_id, name) VALUES ($1, $2, $3)")
        .bind(role)
        .bind(ws)
        .bind(name)
        .execute(pool)
        .await
        .unwrap();
    for (sql, ids) in [
        (
            "INSERT INTO workspace_members (id, workspace_id, user_id) VALUES ($1, $2, $3)",
            [member, ws, user],
        ),
        (
            "INSERT INTO role_assignments (id, workspace_id, member_id, role_id) \
             VALUES (gen_random_uuid(), $2, $1, $3)",
            [member, ws, role],
        ),
    ] {
        run(pool, sql, &ids).await;
    }
    for p in permissions {
        sqlx::query(
            "INSERT INTO role_permissions (workspace_id, role_id, permission) VALUES ($1, $2, $3)",
        )
        .bind(ws)
        .bind(role)
        .bind(p)
        .execute(pool)
        .await
        .unwrap();
    }
    user
}

/// The kinds of the notifications of a user, in alphabetical order.
async fn kinds(pool: &PgPool, user: Uuid) -> Vec<String> {
    sqlx::query_scalar(
        "SELECT n.kind FROM notifications n JOIN workspace_members m ON m.id = n.recipient_member_id \
         WHERE m.user_id = $1 ORDER BY n.kind",
    )
    .bind(user)
    .fetch_all(pool)
    .await
    .unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn each_alert_goes_once_to_its_role(pool: PgPool) {
    let s = seed(&pool).await;
    let ws = s.ws;
    let buyer = person(
        &pool,
        ws,
        "Buyer",
        &[
            "purchasing.view",
            "purchasing.manage",
            "purchasing.approve",
            "cost.view",
        ],
    )
    .await;
    let quality = person(
        &pool,
        ws,
        "Quality",
        &[
            "purchasing.view",
            "release.approve",
            "complaints.view",
            "complaints.manage",
            "complaints.return",
            "sales.view",
        ],
    )
    .await;
    let office = person(
        &pool,
        ws,
        "Office",
        &[
            "sales.view",
            "sales.manage",
            "sales.approve",
            "field.view",
            "packaging.view",
        ],
    )
    .await;
    let field_rights = [
        "sales.view",
        "sales.manage",
        "field.view",
        "service.view",
        "service.manage",
        "complaints.view",
        "complaints.manage",
    ];
    let field = person(&pool, ws, "Field", &field_rights).await;
    let other_field = person(&pool, ws, "Other field", &field_rights).await;
    let technician = person(
        &pool,
        ws,
        "Technician",
        &["service.view", "service.manage", "checklists.view"],
    )
    .await;
    let warehouse = person(
        &pool,
        ws,
        "Warehouse",
        &["packaging.view", "warehouse.manage", "checklists.view"],
    )
    .await;
    let manager = person(
        &pool,
        ws,
        "Manager",
        &["workspace.manage", "field.view", "checklists.view"],
    )
    .await;

    let id = Uuid::now_v7;
    let (supplier, customer, package, run_id, line, product, keg) =
        (id(), id(), id(), id(), id(), id(), id());
    let (order, sale, pending_sale, shipment, stop, vehicle) = (id(), id(), id(), id(), id(), id());
    let (template, trigger, lot) = (id(), id(), id());
    for (sql, ids) in [
        (
            "INSERT INTO suppliers (id, workspace_id, code, legal_name, status) \
             VALUES ($1, $2, 'S-1', 'Malt Ltd', 'approved')",
            vec![supplier, ws],
        ),
        (
            "INSERT INTO purchase_orders (id, workspace_id, order_number, supplier_id, status, \
                 created_by) VALUES ($1, $2, 'SA-1', $3, 'pending_approval', $4)",
            vec![id(), ws, supplier, s.user],
        ),
        (
            "INSERT INTO purchase_orders (id, workspace_id, order_number, supplier_id, status, \
                 order_date, expected_date) \
             VALUES ($1, $2, 'SA-2', $3, 'sent', current_date - 9, current_date - 2)",
            vec![order, ws, supplier],
        ),
        (
            "INSERT INTO supplier_documents (id, workspace_id, supplier_id, kind, title, \
                 expires_on) VALUES ($1, $2, $3, 'insurance', 'Policy', current_date + 10)",
            vec![id(), ws, supplier],
        ),
        (
            "INSERT INTO customers (id, workspace_id, code, kind, legal_name, sales_rep_id) \
             VALUES ($1, $2, 'C-1', 'bar', 'Field Bar', $3)",
            vec![customer, ws, field],
        ),
        (
            "INSERT INTO package_types (id, workspace_id, name, kind, volume_l) \
             VALUES ($1, $2, 'Keg 30', 'keg', 30)",
            vec![package, ws],
        ),
        (
            "INSERT INTO packaging_runs (id, workspace_id, batch_id, package_type_id) \
             VALUES ($1, $2, $3, $4)",
            vec![run_id, ws, s.batch, package],
        ),
        (
            "INSERT INTO packaging_run_lines (id, workspace_id, run_id, batch_id, \
                 package_type_id, quantity, volume_l, lot_code) \
             VALUES ($1, $2, $3, $4, $5, 4, 120, 'B-1')",
            vec![line, ws, run_id, s.batch, package],
        ),
        (
            "INSERT INTO finished_products (id, workspace_id, code, name, package_type_id) \
             VALUES ($1, $2, 'PA', 'Pale keg', $3)",
            vec![product, ws, package],
        ),
        (
            "INSERT INTO finished_goods_lots (id, workspace_id, packaging_run_line_id, \
                 finished_product_id, lot_code, status, expires_on) \
             VALUES ($1, $2, $3, $4, 'B-1', 'sellable', current_date + 5)",
            vec![lot, ws, line, product],
        ),
        (
            "INSERT INTO finished_goods_movements (id, workspace_id, lot_id, kind, quantity) \
             VALUES ($1, $2, $3, 'produce', 4)",
            vec![id(), ws, lot],
        ),
        (
            "INSERT INTO container (id, workspace_id, serial_number, package_type_id) \
             VALUES ($1, $2, 'K-1', $3)",
            vec![keg, ws, package],
        ),
        (
            "INSERT INTO container_loss_records (id, workspace_id, container_id, kind, \
                 keg_status, reason, created_by) \
             VALUES ($1, $2, $3, 'lost', 'clean', 'Not found', $4)",
            vec![id(), ws, keg, s.user],
        ),
        (
            "INSERT INTO customer_container_positions (id, workspace_id, customer_id, \
                 container_id, delivered_at) VALUES ($1, $2, $3, $4, now() - interval '100 days')",
            vec![id(), ws, customer, keg],
        ),
        // Four packages are free. This order wants five.
        (
            "INSERT INTO sales_orders (id, workspace_id, order_number, customer_id, order_date, \
                 currency, status, approval_reasons, created_by) \
             VALUES ($1, $2, 'SS-1', $3, current_date, 'GBP', 'pending_approval', \
                 '{discount_over_limit}', $4)",
            vec![pending_sale, ws, customer, field],
        ),
        (
            "INSERT INTO sales_order_lines (id, workspace_id, order_id, line_no, product_id, \
                 quantity, unit_price, line_subtotal, line_tax, line_total) \
             VALUES ($1, $2, $3, 1, $4, 5, 0, 0, 0, 0)",
            vec![id(), ws, pending_sale, product],
        ),
        (
            "INSERT INTO sales_orders (id, workspace_id, order_number, customer_id, order_date, \
                 currency, status) VALUES ($1, $2, 'SS-2', $3, current_date, 'GBP', 'draft')",
            vec![sale, ws, customer],
        ),
        (
            "INSERT INTO vehicles (id, workspace_id, plate) VALUES ($1, $2, 'AB 1')",
            vec![vehicle, ws],
        ),
        (
            "INSERT INTO shipments (id, workspace_id, number, planned_on, vehicle_id) \
             VALUES ($1, $2, 'SE-1', current_date, $3)",
            vec![shipment, ws, vehicle],
        ),
        (
            "INSERT INTO shipment_stops (id, workspace_id, shipment_id, order_id, seq) \
             VALUES ($1, $2, $3, $4, 1)",
            vec![stop, ws, shipment, sale],
        ),
        (
            "INSERT INTO deliveries (id, workspace_id, stop_id, client_delivery_id, outcome, \
                 reason_code, delivered_at) VALUES ($1, $2, $3, $4, 'refused', 'refused', now())",
            vec![id(), ws, stop, id()],
        ),
        (
            "INSERT INTO line_cleaning_plans (id, workspace_id, customer_id, name, interval_days, \
                 starts_on) VALUES ($1, $2, $3, 'Tap 1', 14, current_date - 1)",
            vec![id(), ws, customer],
        ),
        (
            "INSERT INTO complaints (id, workspace_id, number, customer_id, kind, created_by) \
             VALUES ($1, $2, 'SK-2027-00001', $3, 'delivery', $4)",
            vec![id(), ws, customer, field],
        ),
        (
            "INSERT INTO checklist_templates (id, workspace_id, code, name) \
             VALUES ($1, $2, 'CL', 'Daily')",
            vec![template, ws],
        ),
        (
            "INSERT INTO checklist_triggers (id, workspace_id, template_id, name, trigger_kind, \
                 starts_at) VALUES ($1, $2, $3, 'Daily', 'schedule', now())",
            vec![trigger, ws, template],
        ),
        (
            "INSERT INTO checklist_tasks (id, workspace_id, template_id, trigger_id, due_at, \
                 assigned_to) VALUES ($1, $2, $3, $4, now() - interval '1 hour', $5)",
            vec![id(), ws, template, trigger, technician],
        ),
    ] {
        run(&pool, sql, &ids).await;
    }
    let store = id();
    run(
        &pool,
        "INSERT INTO warehouses (id, workspace_id, code, name) VALUES ($1, $2, 'M', 'Main')",
        &[store, ws],
    )
    .await;
    run(
        &pool,
        "INSERT INTO customer_returns (id, workspace_id, number, customer_id, warehouse_id, \
             status) VALUES ($1, $2, 'IA-2027-00001', $3, $4, 'expected')",
        &[id(), ws, customer, store],
    )
    .await;
    run(&pool,"UPDATE customer_returns SET status = 'received', received_at = now() WHERE workspace_id = $1", &[ws]).await;

    // A Home workspace has no business alerts.
    let worker = worker_pool(&pool).await;
    assert_eq!(run_once(&worker, Utc::now()).await.unwrap(), 0);
    run(
        &pool,
        "UPDATE workspaces SET mode = 'business' WHERE id = $1",
        &[ws],
    )
    .await;
    assert!(run_once(&worker, Utc::now()).await.unwrap() > 0);

    assert_eq!(
        kinds(&pool, buyer).await,
        [
            "approval.purchase_order",
            "supplier.delivery_late",
            "supplier.document_expiring"
        ]
    );
    assert_eq!(
        kinds(&pool, quality).await,
        [
            "approval.customer_return",
            "complaint.new",
            "supplier.document_expiring"
        ]
    );
    assert_eq!(
        kinds(&pool, office).await,
        [
            "approval.sales_order",
            "finished_lot.expiring",
            "keg.overdue",
            "sales.delivery_problem",
            "sales.stock_short"
        ]
    );
    // The author of the complaint gets no alert about it while somebody else handles it.
    assert_eq!(
        kinds(&pool, field).await,
        ["keg.overdue", "service.cleaning_late"]
    );
    assert!(kinds(&pool, other_field).await.is_empty());
    assert_eq!(
        kinds(&pool, technician).await,
        ["checklist.late", "service.cleaning_late"]
    );
    assert_eq!(kinds(&pool, warehouse).await, ["finished_lot.expiring"]);
    assert_eq!(
        kinds(&pool, manager).await,
        ["approval.keg_loss", "checklist.late"]
    );
    assert!(kinds(&pool, s.user).await.is_empty());

    // The second run finds the same records and writes nothing.
    assert_eq!(run_once(&worker, Utc::now()).await.unwrap(), 0);
    // A new delivery date makes a new alert.
    run(
        &pool,
        "UPDATE purchase_orders SET confirmed_date = current_date - 1 WHERE id = $1",
        &[order],
    )
    .await;
    assert_eq!(run_once(&worker, Utc::now()).await.unwrap(), 1);
}
