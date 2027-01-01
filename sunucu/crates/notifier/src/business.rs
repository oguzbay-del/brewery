//! Alerts of a business workspace (scope v2, section 2.9): documents that wait for an approval,
//! late deliveries, documents and lots near their last day, orders without stock, kegs that stay
//! too long, late line cleanings, new complaints and late checklists.
//!
//! [`run`] looks at each business workspace every [`INTERVAL`]. A record gives one notification
//! for a person and a state: the dedupe key holds the record and the value that made it due (the
//! date, the version). Only a person who can open the record gets it, and field sales only for
//! the own customers.

use std::{collections::HashSet, time::Duration};

use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{FromRow, PgConnection, PgPool};
use tokio::sync::watch;
use uuid::Uuid;

use crate::{
    Result,
    create::{self, NewNotification},
    enter_workspace,
};

/// How often the worker looks for new alerts.
pub const INTERVAL: Duration = Duration::from_secs(300);
/// A supplier document or a lot is near its last day from this number of days.
pub const EXPIRY_DAYS: i32 = 30;
/// Days at a customer when the workspace has no keg settings (the last step of the aging).
pub const KEG_DAYS: i32 = 90;
/// An event (refused delivery, new complaint) older than this raises no alert.
const EVENT_DAYS: i32 = 7;
/// Most records of one rule in one run. The next run takes the rest.
const LIMIT: i64 = 500;

/// One alert rule.
struct Rule {
    /// `notifications.kind`; the text key is `notification.` and this.
    kind: &'static str,
    /// The recipient has all of these permissions.
    all: &'static [&'static str],
    /// And one of these.
    any: &'static [&'static str],
    /// Rows of [`Hit`]. `$1` is the time, `$2` a number of days and `$3` the limit.
    sql: &'static str,
    days: i32,
}

/// A record that needs an alert.
#[derive(FromRow)]
struct Hit {
    /// The record and the value that made it due.
    key: String,
    /// Parameters of the text, with `entity_id` for the link.
    params: Value,
    /// The sales person of the customer.
    rep: Option<Uuid>,
    /// The person who made the record: somebody else decides, when there is somebody else.
    author: Option<Uuid>,
    /// A person who gets the alert without the permissions of `any`.
    assignee: Option<Uuid>,
}

const RULES: &[Rule] = &[
    Rule {
        kind: "approval.purchase_order",
        all: &["purchasing.view", "cost.view"],
        any: &["purchasing.approve"],
        sql: "SELECT o.id || ':' || o.version AS key, jsonb_build_object('entity_id', o.id, \
                 'number', o.order_number, 'name', s.legal_name) AS params, NULL::uuid AS rep, \
                 o.created_by AS author, NULL::uuid AS assignee \
              FROM purchase_orders o JOIN suppliers s ON s.id = o.supplier_id \
              WHERE o.status = 'pending_approval' AND o.deleted_at IS NULL \
                AND $1::timestamptz IS NOT NULL AND $2::int IS NOT NULL \
              ORDER BY o.updated_at DESC LIMIT $3",
        days: 0,
    },
    Rule {
        kind: "approval.sales_order",
        all: &["sales.view"],
        any: &["sales.approve"],
        sql: "SELECT o.id || ':' || o.version AS key, jsonb_build_object('entity_id', o.id, \
                 'number', o.order_number, 'name', c.legal_name) AS params, c.sales_rep_id AS rep, \
                 o.created_by AS author, NULL::uuid AS assignee \
              FROM sales_orders o JOIN customers c ON c.id = o.customer_id \
              WHERE o.status = 'pending_approval' AND o.deleted_at IS NULL \
                AND $1::timestamptz IS NOT NULL AND $2::int IS NOT NULL \
              ORDER BY o.updated_at DESC LIMIT $3",
        days: 0,
    },
    Rule {
        kind: "approval.keg_loss",
        all: &["field.view"],
        any: &["workspace.manage"],
        sql: "SELECT l.id::text AS key, jsonb_build_object('entity_id', l.id, \
                 'number', k.serial_number) AS params, NULL::uuid AS rep, \
                 l.created_by AS author, NULL::uuid AS assignee \
              FROM container_loss_records l JOIN container k ON k.id = l.container_id \
              WHERE l.status = 'pending' AND l.deleted_at IS NULL \
                AND $1::timestamptz IS NOT NULL AND $2::int IS NOT NULL \
              ORDER BY l.created_at DESC LIMIT $3",
        days: 0,
    },
    Rule {
        kind: "approval.customer_return",
        all: &["complaints.view", "complaints.return"],
        any: &["complaints.manage"],
        sql: "SELECT r.id::text AS key, jsonb_build_object('entity_id', r.id, \
                 'number', r.number) AS params, c.sales_rep_id AS rep, \
                 NULL::uuid AS author, NULL::uuid AS assignee \
              FROM customer_returns r JOIN customers c ON c.id = r.customer_id \
              WHERE r.status = 'received' AND r.deleted_at IS NULL \
                AND $1::timestamptz IS NOT NULL AND $2::int IS NOT NULL \
              ORDER BY r.received_at DESC LIMIT $3",
        days: 0,
    },
    Rule {
        kind: "supplier.delivery_late",
        all: &["purchasing.view"],
        any: &["purchasing.manage"],
        sql: "SELECT o.id || ':' || d.due AS key, jsonb_build_object('entity_id', o.id, \
                 'number', o.order_number, 'name', s.legal_name, 'date', d.due) AS params, \
                 NULL::uuid AS rep, NULL::uuid AS author, NULL::uuid AS assignee \
              FROM purchase_orders o JOIN suppliers s ON s.id = o.supplier_id \
              CROSS JOIN LATERAL (SELECT coalesce(o.confirmed_date, o.expected_date) AS due) d \
              WHERE o.status IN ('sent', 'confirmed', 'partially_received') \
                AND o.deleted_at IS NULL AND d.due < ($1 AT TIME ZONE 'UTC')::date \
                AND $2::int IS NOT NULL \
              ORDER BY d.due DESC LIMIT $3",
        days: 0,
    },
    Rule {
        kind: "supplier.document_expiring",
        all: &["purchasing.view"],
        any: &["purchasing.manage", "release.approve"],
        sql: "SELECT d.id || ':' || d.expires_on AS key, jsonb_build_object('entity_id', s.id, \
                 'number', d.title, 'name', s.legal_name, 'date', d.expires_on) AS params, \
                 NULL::uuid AS rep, NULL::uuid AS author, NULL::uuid AS assignee \
              FROM supplier_documents d JOIN suppliers s ON s.id = d.supplier_id \
              WHERE d.deleted_at IS NULL AND s.deleted_at IS NULL AND s.status <> 'passive' \
                AND d.expires_on BETWEEN ($1 AT TIME ZONE 'UTC')::date \
                    AND ($1 AT TIME ZONE 'UTC')::date + $2 \
              ORDER BY d.expires_on LIMIT $3",
        days: EXPIRY_DAYS,
    },
    Rule {
        // An approved order without a reservation for each open package, and an order that waits
        // for more packages than the sellable lots have free.
        kind: "sales.stock_short",
        all: &["sales.view"],
        any: &["sales.approve", "planning.manage"],
        sql: "SELECT o.id || ':' || o.revision AS key, jsonb_build_object('entity_id', o.id, \
                 'number', o.order_number, 'name', c.legal_name) AS params, c.sales_rep_id AS rep, \
                 NULL::uuid AS author, NULL::uuid AS assignee \
              FROM sales_orders o JOIN customers c ON c.id = o.customer_id \
              WHERE o.status IN ('pending_approval', 'approved', 'picking') \
                AND o.deleted_at IS NULL AND $2::int IS NOT NULL AND EXISTS ( \
                  SELECT 1 FROM sales_order_lines l WHERE l.order_id = o.id AND l.deleted_at IS NULL \
                  GROUP BY l.product_id \
                  HAVING sum(l.quantity - l.delivered_quantity) > CASE o.status \
                    WHEN 'pending_approval' THEN coalesce((SELECT sum(g.quantity - coalesce(( \
                          SELECT sum(r.quantity) FROM sales_order_reservations r \
                          WHERE r.lot_id = g.id AND r.status = 'active'), 0)) \
                        FROM finished_goods_lots g \
                        WHERE g.finished_product_id = l.product_id AND g.deleted_at IS NULL \
                          AND g.status = 'sellable' AND (g.expires_on IS NULL OR g.expires_on >= \
                              coalesce(o.requested_date, ($1 AT TIME ZONE 'UTC')::date))), 0) \
                    ELSE coalesce((SELECT sum(r.quantity) FROM sales_order_reservations r \
                        JOIN sales_order_lines x ON x.id = r.order_line_id \
                        WHERE x.order_id = o.id AND x.product_id = l.product_id \
                          AND r.status = 'active'), 0) END) \
              ORDER BY o.requested_date, o.id LIMIT $3",
        days: 0,
    },
    Rule {
        kind: "sales.delivery_problem",
        all: &["sales.view"],
        any: &["sales.approve"],
        sql: "SELECT d.id::text AS key, jsonb_build_object('entity_id', o.id, \
                 'number', o.order_number, 'name', c.legal_name) AS params, c.sales_rep_id AS rep, \
                 NULL::uuid AS author, NULL::uuid AS assignee \
              FROM deliveries d JOIN shipment_stops t ON t.id = d.stop_id \
              JOIN sales_orders o ON o.id = t.order_id JOIN customers c ON c.id = o.customer_id \
              WHERE d.outcome IN ('partial', 'refused') AND d.deleted_at IS NULL \
                AND d.created_at > $1 - make_interval(days => $2) \
              ORDER BY d.created_at DESC LIMIT $3",
        days: EVENT_DAYS,
    },
    Rule {
        kind: "finished_lot.expiring",
        all: &["packaging.view"],
        any: &["warehouse.manage", "sales.approve"],
        sql: "SELECT g.id || ':' || g.expires_on AS key, jsonb_build_object('entity_id', g.id, \
                 'number', g.lot_code, 'name', coalesce(p.name, ''), 'date', g.expires_on) \
                 AS params, NULL::uuid AS rep, NULL::uuid AS author, NULL::uuid AS assignee \
              FROM finished_goods_lots g \
              LEFT JOIN finished_products p ON p.id = g.finished_product_id \
              WHERE g.deleted_at IS NULL AND g.quantity > 0 \
                AND g.status IN ('quarantine', 'sellable') \
                AND g.expires_on BETWEEN ($1 AT TIME ZONE 'UTC')::date \
                    AND ($1 AT TIME ZONE 'UTC')::date + $2 \
              ORDER BY g.expires_on LIMIT $3",
        days: EXPIRY_DAYS,
    },
    Rule {
        // One alert for a customer. The next keg that passes the limit makes a new one.
        kind: "keg.overdue",
        all: &["sales.view", "field.view"],
        any: &["sales.manage"],
        sql: "SELECT c.id || ':' || extract(epoch FROM max(p.delivered_at))::bigint AS key, \
                 jsonb_build_object('entity_id', c.id, 'name', c.legal_name, 'count', count(*), \
                     'days', max(l.days)) AS params, c.sales_rep_id AS rep, NULL::uuid AS author, \
                 NULL::uuid AS assignee \
              FROM customer_container_positions p JOIN customers c ON c.id = p.customer_id \
              CROSS JOIN LATERAL (SELECT coalesce((SELECT max(a) FROM keg_settings k, \
                      unnest(k.aging_days) a WHERE k.deleted_at IS NULL), $2) AS days) l \
              WHERE p.status = 'with_customer' AND p.deleted_at IS NULL \
                AND p.delivered_at < $1 - make_interval(days => l.days) \
              GROUP BY c.id, c.legal_name, c.sales_rep_id ORDER BY c.id LIMIT $3",
        days: KEG_DAYS,
    },
    Rule {
        kind: "service.cleaning_late",
        all: &["service.view"],
        any: &["service.manage"],
        sql: "SELECT p.id || ':' || p.next_due_on AS key, jsonb_build_object('entity_id', p.id, \
                 'number', p.name, 'name', c.legal_name, 'date', p.next_due_on) AS params, \
                 c.sales_rep_id AS rep, NULL::uuid AS author, NULL::uuid AS assignee \
              FROM line_cleaning_plans p JOIN customers c ON c.id = p.customer_id \
              WHERE p.active AND p.deleted_at IS NULL AND c.deleted_at IS NULL \
                AND p.next_due_on < ($1 AT TIME ZONE 'UTC')::date AND $2::int IS NOT NULL \
              ORDER BY p.next_due_on DESC LIMIT $3",
        days: 0,
    },
    Rule {
        kind: "complaint.new",
        all: &["complaints.view"],
        any: &["complaints.manage"],
        sql: "SELECT k.id::text AS key, jsonb_build_object('entity_id', k.id, \
                 'number', k.number) AS params, c.sales_rep_id AS rep, \
                 k.created_by AS author, NULL::uuid AS assignee \
              FROM complaints k JOIN customers c ON c.id = k.customer_id \
              WHERE k.status = 'new' AND k.deleted_at IS NULL \
                AND k.created_at > $1 - make_interval(days => $2) \
              ORDER BY k.created_at DESC LIMIT $3",
        days: EVENT_DAYS,
    },
    Rule {
        kind: "checklist.late",
        all: &["checklists.view"],
        any: &["workspace.manage"],
        sql: "SELECT t.id::text AS key, jsonb_build_object('entity_id', t.id, \
                 'name', e.name) AS params, NULL::uuid AS rep, \
                 NULL::uuid AS author, t.assigned_to AS assignee \
              FROM checklist_tasks t JOIN checklist_templates e ON e.id = t.template_id \
              WHERE t.status = 'open' AND t.deleted_at IS NULL AND t.due_at < $1 \
                AND $2::int IS NOT NULL \
              ORDER BY t.due_at DESC LIMIT $3",
        days: 0,
    },
];

/// An active member with the permissions for the whole workspace.
#[derive(FromRow)]
struct Person {
    id: Uuid,
    user_id: Uuid,
    permissions: Vec<String>,
}

impl Person {
    fn has(&self, code: &str) -> bool {
        self.permissions.iter().any(|p| p == code)
    }

    /// Whether the rule goes to this person for `hit`.
    fn gets(&self, rule: &Rule, hit: &Hit) -> bool {
        if !rule.all.iter().all(|p| self.has(p)) {
            return false;
        }
        if hit.assignee == Some(self.user_id) {
            return true;
        }
        // Field sales: it edits sales records and does not approve them (`customers::own_only`).
        // A rule about a customer then needs the own customer.
        let own_only = self.has("sales.manage") && !self.has("sales.approve");
        rule.any.iter().any(|p| self.has(p))
            && (!own_only || hit.rep.is_none() || hit.rep == Some(self.user_id))
    }
}

/// Creates the alerts of one workspace (call [`enter_workspace`] first). Returns their number.
///
/// # Errors
/// Database errors.
pub async fn evaluate(conn: &mut PgConnection, ws: Uuid, now: DateTime<Utc>) -> Result<usize> {
    let people: Vec<Person> = sqlx::query_as(
        "SELECT m.id, m.user_id, array_agg(DISTINCT rp.permission) AS permissions \
         FROM workspace_members m \
         JOIN role_assignments ra ON ra.workspace_id = m.workspace_id AND ra.member_id = m.id \
              AND ra.deleted_at IS NULL AND ra.scope_kind IS NULL \
         JOIN roles r ON r.workspace_id = ra.workspace_id AND r.id = ra.role_id \
              AND r.deleted_at IS NULL \
         JOIN role_permissions rp ON rp.workspace_id = ra.workspace_id AND rp.role_id = ra.role_id \
         WHERE m.workspace_id = $1 AND m.status = 'active' AND m.deleted_at IS NULL \
         GROUP BY m.id, m.user_id ORDER BY m.id",
    )
    .bind(ws)
    .fetch_all(&mut *conn)
    .await?;
    let mut created = 0;
    for rule in RULES {
        let hits: Vec<Hit> = sqlx::query_as(rule.sql)
            .bind(now)
            .bind(rule.days)
            .bind(LIMIT)
            .fetch_all(&mut *conn)
            .await?;
        let mut wanted = Vec::new();
        for hit in &hits {
            let all: Vec<&Person> = people.iter().filter(|p| p.gets(rule, hit)).collect();
            let others = all.iter().any(|p| Some(p.user_id) != hit.author);
            for person in all {
                if others && Some(person.user_id) == hit.author {
                    continue;
                }
                let key = format!("{}:{}:{}", rule.kind, hit.key, person.id);
                wanted.push((key, person.id, hit));
            }
        }
        // The insert checks the key again; this read saves the writes of the known alerts.
        let keys: Vec<&str> = wanted.iter().map(|(key, ..)| key.as_str()).collect();
        let known: HashSet<String> = sqlx::query_scalar(
            "SELECT dedupe_key FROM notifications WHERE workspace_id = $1 AND dedupe_key = ANY($2)",
        )
        .bind(ws)
        .bind(&keys)
        .fetch_all(&mut *conn)
        .await?
        .into_iter()
        .collect();
        for (key, member, hit) in wanted {
            if known.contains(&key) {
                continue;
            }
            let n = NewNotification {
                workspace_id: ws,
                recipient_member_id: member,
                priority: 2,
                kind: rule.kind.to_owned(),
                text_key: format!("notification.{}", rule.kind),
                params: hit.params.clone(),
                batch_id: None,
                batch_step_id: None,
                dedupe_key: Some(key),
            };
            if create::create(conn, &n).await?.is_some() {
                created += 1;
            }
        }
    }
    Ok(created)
}

/// Runs [`evaluate`] for each business workspace, each in its own transaction. A failing
/// workspace is logged and the others go on.
///
/// # Errors
/// Database errors of the listing.
pub async fn run_once(pool: &PgPool, now: DateTime<Utc>) -> Result<usize> {
    let workspaces: Vec<Uuid> = sqlx::query_scalar("SELECT * FROM business_alert_workspaces()")
        .fetch_all(pool)
        .await?;
    let mut created = 0;
    for ws in workspaces {
        match run_workspace(pool, ws, now).await {
            Ok(n) => created += n,
            Err(e) => tracing::warn!(%ws, error = %e, "business alerts failed"),
        }
    }
    Ok(created)
}

async fn run_workspace(pool: &PgPool, ws: Uuid, now: DateTime<Utc>) -> Result<usize> {
    let mut tx = pool.begin().await?;
    enter_workspace(&mut tx, ws).await?;
    let created = evaluate(&mut tx, ws, now).await?;
    tx.commit().await?;
    Ok(created)
}

/// Runs [`run_once`] every [`INTERVAL`] until `stop` turns `true`.
pub async fn run(pool: PgPool, mut stop: watch::Receiver<bool>) {
    loop {
        if let Err(e) = run_once(&pool, Utc::now()).await {
            tracing::warn!(error = %e, "business alert run failed");
        }
        tokio::select! {
            r = stop.changed() => if r.is_err() || *stop.borrow() { return; },
            () = tokio::time::sleep(INTERVAL) => {}
        }
    }
}
