//! Endpoint tests of the demand and production planning (PS13, #2277). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::{Days, NaiveDate};
use domain::{World, call_as, get, ipa, patch, post, published_recipe, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

const ADMIN: &[&str] = &[
    "sales.view",
    "sales.manage",
    "sales.approve",
    "planning.view",
    "planning.manage",
    "purchasing.view",
    "purchasing.manage",
    "purchasing.request",
    "recipe.view",
    "recipe.edit",
    "recipe.approve",
    "batch.plan",
    "batch.record",
];
const FIELD: &[&str] = &["sales.view", "sales.manage"];
const BUYER: &[&str] = &["planning.view", "purchasing.view", "purchasing.request"];

struct Brewery {
    w: World,
    pool: PgPool,
    today: NaiveDate,
    customer: String,
    recipe: String,
    version: String,
    /// 30 l keg of the recipe.
    keg: Uuid,
}

/// A brewery with a beer of 10 days (7 fermentation, 3 conditioning) in 30 l kegs.
async fn brewery(pool: &PgPool) -> Brewery {
    let w = world(pool).await;
    sqlx::query("UPDATE workspaces SET mode = 'business' WHERE id = $1")
        .bind(w.ws)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO entitlements (id, workspace_id, feature, source, valid_from, valid_until)
         VALUES ($1, $2, $3, 'promo', now() - interval '1 day', now() + interval '1 day')",
    )
    .bind(Uuid::now_v7())
    .bind(w.ws)
    .bind(billing::PAID_FEATURE)
    .execute(pool)
    .await
    .unwrap();
    w.auth.add(w.admin, w.ws, ADMIN);
    let today = sqlx::query_scalar(
        "SELECT (now() AT TIME ZONE time_zone)::date FROM workspaces WHERE id = $1",
    )
    .bind(w.ws)
    .fetch_one(pool)
    .await
    .unwrap();
    let mut body = ipa();
    body["version"]["fermentation_snapshot"] =
        json!({"steps": [{"days": 7.0, "temp_c": 19.0}], "conditioning_days": 3.0});
    let (recipe, version) = published_recipe(&w, body).await;
    let mut b = Brewery {
        w,
        pool: pool.clone(),
        today,
        customer: String::new(),
        recipe,
        version,
        keg: Uuid::nil(),
    };
    b.keg = b.product("KEG", true).await;
    let bar = json!({"code": "C-1", "kind": "bar", "legal_name": "Secret Bar", "status": "active",
                     "alcohol_licence_no": "L-1"});
    id(&b.ok("/trade/customers", bar).await).clone_into(&mut b.customer);
    b
}

impl Brewery {
    fn day(&self, n: u64) -> NaiveDate {
        self.today + Days::new(n)
    }

    async fn ok(&self, path: &str, body: Value) -> Value {
        let r = post(&self.w, path, body).await;
        assert!(r.status.is_success(), "{path} {}", r.body);
        r.body
    }

    async fn read(&self, path: &str) -> Value {
        let r = get(&self.w, path).await;
        assert_eq!(r.status, StatusCode::OK, "{path} {}", r.body);
        r.body
    }

    async fn run(&self, sql: &'static str, id: Uuid) {
        sqlx::query(sql).bind(id).execute(&self.pool).await.unwrap();
    }

    async fn product(&self, code: &str, of_recipe: bool) -> Uuid {
        let (package, product) = (Uuid::now_v7(), Uuid::now_v7());
        sqlx::query(
            "INSERT INTO package_types (id, workspace_id, name, kind, volume_l) \
             VALUES ($1, $2, $3, 'keg', 30)",
        )
        .bind(package)
        .bind(self.w.ws)
        .bind(code)
        .execute(&self.pool)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO finished_products (id, workspace_id, code, name, package_type_id, \
                 recipe_id) VALUES ($1, $2, $3, $3, $4, $5::uuid)",
        )
        .bind(product)
        .bind(self.w.ws)
        .bind(code)
        .bind(package)
        .bind(of_recipe.then(|| Uuid::parse_str(&self.recipe).unwrap()))
        .execute(&self.pool)
        .await
        .unwrap();
        product
    }

    /// A lot of the keg from a completed batch.
    async fn lot(&self, quantity: i32, status: &str) {
        let [batch, run, line, lot] = [(); 4].map(|()| Uuid::now_v7());
        let mut tx = self.pool.begin().await.unwrap();
        for sql in [
            "INSERT INTO batches (id, workspace_id, code, recipe_version_id, stage) \
             VALUES ($1, $5, $1::text, $6, 'completed')",
            "INSERT INTO packaging_runs (id, workspace_id) VALUES ($2, $5)",
            "INSERT INTO packaging_run_lines (id, workspace_id, run_id, batch_id, \
                 package_type_id, quantity, volume_l, lot_code) \
             SELECT $3, $5, $2, $1, package_type_id, 1, 30, 'L' FROM finished_products \
             WHERE id = $7",
            "INSERT INTO finished_goods_lots (id, workspace_id, packaging_run_line_id, \
                 finished_product_id, lot_code, status) VALUES ($4, $5, $3, $7, 'L', $8)",
            "INSERT INTO finished_goods_movements (id, workspace_id, lot_id, kind, quantity) \
             VALUES ($1, $5, $4, 'produce', $9)",
        ] {
            // Every statement gets all the values; `_all` types those that it does not use.
            let sql = format!(
                "WITH _all AS (SELECT $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, \
                     $6::uuid, $7::uuid, $8::text, $9::int) {sql}"
            );
            sqlx::query(sqlx::AssertSqlSafe(sql))
                .bind(batch)
                .bind(run)
                .bind(line)
                .bind(lot)
                .bind(self.w.ws)
                .bind(Uuid::parse_str(&self.version).unwrap())
                .bind(self.keg)
                .bind(status)
                .bind(quantity)
                .execute(&mut *tx)
                .await
                .unwrap();
        }
        tx.commit().await.unwrap();
    }

    /// An approved order for a day.
    async fn order(&self, quantity: i32, day: u64) -> String {
        let body = json!({"customer_id": self.customer, "currency": "GBP",
            "requested_date": self.day(day), "on_shortage": "backorder",
            "lines": [{"product_id": self.keg, "quantity": quantity, "unit_price": 100.0}]});
        let row = self.ok("/trade/sales-orders", body).await;
        // The approval needs a second person; the plan reads only the status.
        self.run(
            "UPDATE sales_orders SET status = 'approved' WHERE id = $1",
            Uuid::parse_str(id(&row)).unwrap(),
        )
        .await;
        id(&row).to_owned()
    }

    async fn fermenter(&self, code: &str, capacity: f64) -> Uuid {
        let vessel = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO vessels (id, workspace_id, code, kind, capacity_l) \
             VALUES ($1, $2, $3, 'fermenter', $4)",
        )
        .bind(vessel)
        .bind(self.w.ws)
        .bind(code)
        .bind(capacity)
        .execute(&self.pool)
        .await
        .unwrap();
        vessel
    }

    async fn earliest(&self, quantity: i32) -> Value {
        self.read(&format!(
            "/trade/planning/earliest-delivery?product_id={}&quantity={quantity}",
            self.keg
        ))
        .await
    }

    async fn suggestions(&self) -> Value {
        self.read("/trade/planning/brew-suggestions").await
    }
}

fn id(v: &Value) -> &str {
    v["id"].as_str().unwrap()
}

const ACCEPT: &str = "/trade/planning/brew-suggestions/accept";

#[sqlx::test(migrations = "../../migrations")]
async fn an_order_gives_a_suggestion_and_the_accepted_batch_does_not_start(pool: PgPool) {
    let b = brewery(&pool).await;
    b.lot(4, "sellable").await;
    assert_eq!(b.suggestions().await, json!([]));
    b.fermenter("SMALL", 100.0).await;
    let tank = b.fermenter("FV-1", 500.0).await;
    b.order(10, 20).await;

    // 6 kegs of 30 l are missing on day 20; the beer needs 10 days.
    let rows = b.suggestions().await;
    let s = &rows[0];
    assert_eq!(s["quantity"], 6, "{rows}");
    assert_eq!(s["volume_l"], 180.0);
    assert_eq!(s["needed_on"], json!(b.day(20)));
    assert_eq!(s["brew_on"], json!(b.day(10)));
    assert_eq!(s["ready_on"], json!(b.day(20)));
    assert_eq!(s["late"], false);
    assert_eq!(s["vessel_name"], "FV-1", "the small one does not hold it");
    assert_eq!(s["reasons"], json!([]));
    let batches = b.read("/batches?stage=planned").await;
    assert_eq!(batches["items"], json!([]), "a suggestion saves nothing");
    let r = b.earliest(6).await;
    assert_eq!(r["date"], Value::Null, "{r}");

    let body = json!({"product_id": b.keg, "quantity": 6, "brew_on": s["brew_on"],
                      "volume_l": 200.0, "vessel_id": tank});
    let row = b.ok(ACCEPT, body.clone()).await;
    assert_eq!(row["batch"]["stage"], "planned", "{row}");
    assert_eq!(row["batch"]["started_at"], Value::Null);
    assert_eq!(row["batch"]["target_volume_l"], 200.0);
    assert_eq!(row["batch"]["planned_date"], json!(b.day(10)));
    assert_eq!(row["ready_on"], json!(b.day(20)));
    let plan = b
        .read(&format!("/tank-plan?from={}&days=28", b.today))
        .await;
    assert_eq!(plan["entries"][0]["planned"], true, "{plan}");

    // The batch closes the gap. A second planner does not brew it again.
    assert_eq!(b.suggestions().await, json!([]));
    let r = post(&b.w, ACCEPT, body).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "no_suggestion");
    let detail = b.read(&format!("/trade/planning/products/{}", b.keg)).await;
    assert_eq!(detail["supply"][0]["quantity"], 6, "{detail}");
    assert_eq!(detail["supply"][0]["ready_on"], json!(b.day(20)));
    assert_eq!(detail["demand"][0]["short_quantity"], 0);
    assert_eq!(detail["forecast"]["weekly_quantity"], Value::Null);
    assert_eq!(detail["forecast"]["reason"], "not_enough_data");

    // A tank that is in use is not free for the next brew.
    b.order(20, 21).await;
    let rows = b.suggestions().await;
    assert_eq!(rows[0]["quantity"], 20, "{rows}");
    assert_eq!(rows[0]["vessel_id"], Value::Null);
    assert_eq!(rows[0]["reasons"], json!(["no_free_vessel"]));
    let body = json!({"product_id": b.keg, "quantity": 10, "brew_on": b.day(11),
                      "vessel_id": tank});
    let r = post(&b.w, ACCEPT, body).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "vessel_occupied");
    let batches = b.read("/batches?stage=planned").await;
    assert_eq!(batches["items"].as_array().unwrap().len(), 1);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_brew_that_comes_some_days_late_is_not_suggested_again(pool: PgPool) {
    let b = brewery(&pool).await;
    // Missing today; a brew of today is ready on day 10.
    b.order(6, 0).await;
    assert_eq!(b.suggestions().await[0]["quantity"], 6);
    // The planner takes the next day.
    let body = json!({"product_id": b.keg, "quantity": 6, "brew_on": b.day(1)});
    b.ok(ACCEPT, body.clone()).await;
    assert_eq!(b.suggestions().await, json!([]));
    let r = post(&b.w, ACCEPT, body).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "no_suggestion");
    // More demand is a new gap, without the packages that come.
    b.order(4, 3).await;
    assert_eq!(b.suggestions().await[0]["quantity"], 4);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_date_that_the_data_does_not_give_is_not_calculated(pool: PgPool) {
    let b = brewery(&pool).await;
    b.lot(5, "sellable").await;
    b.lot(3, "quarantine").await;
    let r = b.earliest(5).await;
    assert_eq!(
        (&r["date"], &r["basis"]),
        (&json!(b.today), &json!("stock"))
    );
    let r = b.earliest(6).await;
    assert_eq!(r["date"], Value::Null, "{r}");
    assert_eq!(r["basis"], "not_calculated");
    assert_eq!(
        r["undated_quantity"], 3,
        "a lot in quarantine is no promise"
    );

    // An order of a later day keeps its goods.
    b.order(4, 5).await;
    assert_eq!(b.earliest(1).await["basis"], "stock");
    assert_eq!(b.earliest(2).await["basis"], "not_calculated");

    // A planned batch gives a day, 7 + 3 days after its brew day.
    b.ok(
        "/batches",
        json!({"recipe_version_id": b.version, "planned_date": b.day(2),
               "target_volume_l": 100.0}),
    )
    .await;
    let r = b.earliest(4).await;
    assert_eq!(r["date"], json!(b.day(12)), "{r}");
    assert_eq!(r["basis"], "planned_supply");
    assert_eq!(b.earliest(5).await["date"], Value::Null, "3 kegs of 100 l");

    // Without the days of the fermentation nobody knows the day. (A published version does not
    // change; the test takes the days away.)
    sqlx::query("ALTER TABLE recipe_versions DISABLE TRIGGER USER")
        .execute(&pool)
        .await
        .unwrap();
    b.run(
        "UPDATE recipe_versions SET fermentation_snapshot = NULL WHERE workspace_id = $1",
        b.w.ws,
    )
    .await;
    assert_eq!(b.earliest(4).await["basis"], "not_calculated");
    b.order(50, 20).await;
    let rows = b.suggestions().await;
    assert_eq!(rows[0]["brew_on"], Value::Null, "{rows}");
    assert_eq!(rows[0]["ready_on"], Value::Null);
    assert_eq!(rows[0]["reasons"], json!(["fermentation_profile_missing"]));

    // Two products of one recipe: the plan does not guess which one gets the batch.
    b.product("KEG-2", true).await;
    let board = b.read("/trade/planning/board?q=keg").await;
    let rows = board["items"].as_array().unwrap();
    assert_eq!(rows.len(), 2, "{board}");
    assert_eq!(rows[0]["unassigned_volume_l"], 100.0);
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_board_counts_orders_standing_orders_and_the_minimum(pool: PgPool) {
    let b = brewery(&pool).await;
    b.lot(20, "sellable").await;
    let path = format!("/trade/planning/products/{}/minimum", b.keg);
    for (n, status) in [(-1, 422), (15, 200)] {
        let r = call_as(
            &b.w,
            b.w.admin,
            "PUT",
            &path,
            Some(json!({"min_quantity": n})),
            &[],
        )
        .await;
        assert_eq!(r.status, status, "{}", r.body);
    }
    // Every Sunday 5 kegs of the bar; the bar ordered 3 of them for the next week already.
    let standing = b
        .ok(
            "/trade/planning/standing-orders",
            json!({"name": "Secret Bar Sunday", "product_id": b.keg, "customer_id": b.customer,
                   "quantity": 5, "weekday": 7, "starts_on": b.today}),
        )
        .await;
    let monday = NaiveDate::parse_from_str(
        b.read("/trade/planning/board?weeks=1").await["items"][0]["weeks"][0]["week_start"]
            .as_str()
            .unwrap(),
        "%Y-%m-%d",
    )
    .unwrap();
    let next = (monday + Days::new(8) - b.today).num_days();
    b.order(3, next.try_into().unwrap()).await;
    let board = b.read("/trade/planning/board?weeks=3").await;
    let weeks = &board["items"][0]["weeks"];
    assert_eq!(weeks.as_array().unwrap().len(), 3);
    assert_eq!(weeks[0]["standing_quantity"], 5, "{board}");
    assert_eq!(weeks[0]["free_quantity"], 15);
    assert_eq!(weeks[0]["below_minimum"], false);
    assert_eq!(weeks[1]["order_quantity"], 3);
    assert_eq!(weeks[1]["standing_quantity"], 2);
    assert_eq!(weeks[1]["free_quantity"], 10);
    assert_eq!(weeks[1]["below_minimum"], true);
    assert_eq!(weeks[2]["free_quantity"], 5);
    // The later weeks need all kegs, so none is free for a promise.
    assert_eq!(weeks[0]["promisable_quantity"], 0);

    let min = b.read("/trade/planning/demand?kind=min_stock").await;
    assert_eq!(min[0]["quantity"], 15, "{min}");
    assert_eq!(min.as_array().unwrap().len(), 1);
    let orders = b.read("/trade/planning/demand?kind=open_order").await;
    assert_eq!(orders[0]["customer_name"], "Secret Bar", "{orders}");

    // A buyer reads the plan without the customer and changes nothing.
    b.w.auth.add(b.w.other, b.w.ws, BUYER);
    let as_other = |method: &'static str, path: String, body: Option<Value>| {
        let b = &b;
        async move {
            let key = Uuid::now_v7().to_string();
            let head = [("idempotency-key", key.as_str())];
            call_as(&b.w, b.w.other, method, &path, body, &head).await
        }
    };
    for path in [
        "demand",
        "standing-orders",
        "affected-orders",
        "brew-suggestions",
    ] {
        let r = as_other("GET", format!("/trade/planning/{path}"), None).await;
        assert_eq!(r.status, StatusCode::OK, "{path} {}", r.body);
        assert!(!r.body.to_string().contains("Secret"), "{path} {}", r.body);
        assert!(!r.body.to_string().contains("SS-"), "{path} {}", r.body);
    }
    for path in [
        "standing-orders",
        "purchase-request",
        "brew-suggestions/accept",
    ] {
        let body = json!({"name": "x", "product_id": b.keg, "quantity": 1, "weekday": 1,
                          "starts_on": b.today, "brew_on": b.today});
        let r = as_other("POST", format!("/trade/planning/{path}"), Some(body)).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{path} {}", r.body);
    }
    // Field sales asks for the first day only.
    b.w.auth.add(b.w.other, b.w.ws, FIELD);
    let question = format!("product_id={}&quantity=1", b.keg);
    let r = as_other(
        "GET",
        format!("/trade/planning/earliest-delivery?{question}"),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let r = as_other("GET", "/trade/planning/board".to_owned(), None).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    // A standing order that ends does not count.
    let path = format!("/trade/planning/standing-orders/{}", id(&standing));
    let r = patch(&b.w, &path, json!({"weekday": 8}), "\"1\"").await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let r = patch(&b.w, &path, json!({"active": false}), "\"1\"").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let board = b.read("/trade/planning/board?weeks=3").await;
    assert_eq!(board["items"][0]["weeks"][0]["standing_quantity"], 0);
    assert_eq!(board["items"][0]["weeks"][2]["free_quantity"], 17);
    let audit: Vec<String> = sqlx::query_scalar(
        "SELECT concat(previous_value, new_value) FROM audit_log WHERE record_kind = 'standing_order'",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(audit.len(), 2);
    assert!(audit.iter().all(|a| !a.contains("Secret")), "{audit:?}");
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_late_fermentation_lists_the_orders_that_wait_for_it(pool: PgPool) {
    let b = brewery(&pool).await;
    b.lot(2, "sellable").await;
    let batch = b
        .ok(
            "/batches",
            json!({"recipe_version_id": b.version, "planned_date": b.day(1),
                   "target_volume_l": 300.0}),
        )
        .await;
    let batch = Uuid::parse_str(id(&batch)).unwrap();
    let first = b.order(2, 5).await;
    let second = b.order(6, 11).await;
    let r = b.read("/trade/planning/affected-orders").await;
    assert_eq!(r, json!({"late": [], "orders": []}));

    // The brew started 20 days ago and should be ready now, but it still ferments.
    b.run(
        "UPDATE batches SET stage = 'fermenting', planned_date = planned_date - 21, \
             started_at = now() - interval '20 days' WHERE id = $1",
        batch,
    )
    .await;
    b.run(
        "UPDATE batch_steps SET planned_start_at = planned_start_at - interval '21 days', \
             planned_end_at = planned_end_at - interval '21 days' \
         WHERE batch_id = $1",
        batch,
    )
    .await;
    let r = b.read("/trade/planning/affected-orders").await;
    assert_eq!(r["late"][0]["batch_id"], json!(batch), "{r}");
    assert_eq!(r["late"][0]["ready_on"], Value::Null);
    let orders = r["orders"].as_array().unwrap();
    assert_eq!(orders.len(), 1, "{r}");
    assert_eq!(orders[0]["order_id"], json!(second));
    assert_ne!(orders[0]["order_id"], json!(first), "the stock covers it");
    assert_eq!(orders[0]["short_quantity"], 6);

    // The brewer writes the new end of the fermentation: ready 3 days later, on day 12.
    b.run(
        "UPDATE batch_steps SET planned_end_at = now() + interval '9 days' \
         WHERE batch_id = $1 AND kind = 'ferment'",
        batch,
    )
    .await;
    let r = b.read("/trade/planning/affected-orders").await;
    assert_eq!(r["late"][0]["ready_on"], json!(b.day(12)), "{r}");
    assert_eq!(r["orders"].as_array().unwrap().len(), 1);
    let q = b.earliest(1).await;
    assert_eq!(q["date"], json!(b.day(12)), "{q}");
}

#[sqlx::test(migrations = "../../migrations")]
async fn missing_material_of_the_plan_becomes_one_purchase_request(pool: PgPool) {
    let b = brewery(&pool).await;
    let detail = json!({"grain_type": "grain", "yield_pct": 80.0, "color_srm": 2.0});
    let malt = b
        .ok(
            "/ingredients",
            json!({"kind": "fermentable", "name": "Pale", "detail": detail}),
        )
        .await;
    let item = b
        .ok(
            "/trade/purchase-items",
            json!({"code": "PALE", "name": "Pale malt", "base_unit": "kg",
                   "ingredient_id": malt["id"]}),
        )
        .await;
    let mut body = ipa();
    body["version"]["fermentables"] = json!([{"name": "Pale", "ingredient_id": malt["id"],
        "amount_kg": 4.0, "grain_type": "grain", "yield_pct": 80.0, "color_srm": 2.0}]);
    let (_, version) = published_recipe(&b.w, body).await;
    let path = "/trade/planning/purchase-request";
    let r = post(&b.w, path, json!({})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "nothing_missing");
    b.ok(
        "/batches",
        json!({"recipe_version_id": version, "planned_date": b.day(9), "target_volume_l": 40.0}),
    )
    .await;
    let row = b.ok(path, json!({})).await;
    assert_eq!(row["status"], "draft", "{row}");
    assert_eq!(row["needed_by"], json!(b.day(9)));
    assert_eq!(row["lines"].as_array().unwrap().len(), 1);
    assert_eq!(row["lines"][0]["item_id"], item["id"]);
    assert_eq!(row["lines"][0]["quantity"], 8.0);
    let r = post(&b.w, path, json!({})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
}
