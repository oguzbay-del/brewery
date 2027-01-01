//! Endpoint tests of the customer equipment and the tap service (PS14, #2278). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::{Days, NaiveDate, Utc};
use domain::{World, call_as, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::Reply;
use uuid::Uuid;

const ADMIN: &[&str] = &[
    "sales.view",
    "sales.manage",
    "sales.approve",
    "service.view",
    "service.manage",
];
const TECHNICIAN: &[&str] = &["service.view", "service.manage"];
const FIELD: &[&str] = &[
    "sales.view",
    "sales.manage",
    "service.view",
    "service.manage",
];
const VIEWER: &[&str] = &["sales.view", "service.view"];
const CONFLICT: StatusCode = StatusCode::CONFLICT;
const INVALID: StatusCode = StatusCode::UNPROCESSABLE_ENTITY;
const SERVICE: &str = "/trade/service";

struct Shop {
    w: World,
    pool: PgPool,
    today: NaiveDate,
    bar: String,
}

async fn shop(pool: &PgPool) -> Shop {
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
    for user in [w.admin, w.other] {
        sqlx::query(
            "INSERT INTO workspace_members (id, workspace_id, user_id) VALUES ($1, $2, $3)",
        )
        .bind(Uuid::now_v7())
        .bind(w.ws)
        .bind(user)
        .execute(pool)
        .await
        .unwrap();
    }
    w.auth.add(w.admin, w.ws, ADMIN);
    w.auth.add(w.other, w.ws, TECHNICIAN);
    let today = sqlx::query_scalar(
        "SELECT (now() AT TIME ZONE time_zone)::date FROM workspaces WHERE id = $1",
    )
    .bind(w.ws)
    .fetch_one(pool)
    .await
    .unwrap();
    let mut s = Shop {
        w,
        pool: pool.clone(),
        today,
        bar: String::new(),
    };
    s.bar = s.customer("C-1", None).await;
    s
}

fn id(v: &Value) -> &str {
    v["id"].as_str().unwrap()
}

fn problem(r: &Reply, status: StatusCode, field: &str, code: &str) {
    assert_eq!(r.status, status, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], field, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], code, "{}", r.body);
}

impl Shop {
    /// Calls with the version that the administrator reads now, when the call needs one.
    async fn call(&self, user: Uuid, method: &str, path: &str, body: Option<Value>) -> Reply {
        let key = Uuid::now_v7().to_string();
        let mut etag = String::new();
        let record = ["/status", "/assign", "/return", "/signature"]
            .iter()
            .find_map(|tail| path.strip_suffix(tail));
        if let Some(record) = record {
            let r = call_as(&self.w, self.w.admin, "GET", record, None, &[]).await;
            r.header("etag").clone_into(&mut etag);
        }
        let mut headers = vec![("idempotency-key", key.as_str())];
        if !etag.is_empty() {
            headers.push(("if-match", etag.as_str()));
        }
        call_as(&self.w, user, method, path, body, &headers).await
    }

    async fn ok(&self, method: &str, path: &str, body: Value) -> Value {
        let r = self.call(self.w.admin, method, path, Some(body)).await;
        assert!(r.status.is_success(), "{method} {path} {}", r.body);
        r.body
    }

    async fn no(&self, method: &str, path: &str, body: Value) -> Reply {
        self.call(self.w.admin, method, path, Some(body)).await
    }

    async fn read(&self, path: &str) -> Value {
        let r = self.call(self.w.admin, "GET", path, None).await;
        assert_eq!(r.status, StatusCode::OK, "{path} {}", r.body);
        r.body
    }

    async fn customer(&self, code: &str, rep: Option<Uuid>) -> String {
        let body = json!({"code": code, "kind": "bar", "legal_name": format!("Bar {code}"),
                          "status": "active", "sales_rep_id": rep});
        id(&self.ok("POST", "/trade/customers", body).await).to_owned()
    }

    async fn cooler(&self, code: &str) -> String {
        let body = json!({"kind": "cooler", "code": code, "name": "Cooler"});
        let row = self.ok("POST", &format!("{SERVICE}/equipment"), body).await;
        assert!(row["qr_code"].as_str().unwrap().starts_with("EQ-"), "{row}");
        format!("{SERVICE}/equipment/{}", id(&row))
    }

    /// An uploaded file of a card or a visit.
    async fn file(&self, kind: &str, path: &str) -> Uuid {
        let file = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO attachments (id, workspace_id, kind, record_kind, record_id, object_key, \
                 content_type, size_bytes, sha256, uploaded_at) \
             VALUES ($1, $2, 'photo', $3, $4::uuid, $1::text, 'image/png', 1, \
                 decode(repeat('00', 32), 'hex'), now())",
        )
        .bind(file)
        .bind(self.w.ws)
        .bind(kind)
        .bind(path.rsplit('/').next().unwrap())
        .execute(&self.pool)
        .await
        .unwrap();
        file
    }

    /// Gives the equipment to a customer without a signature.
    async fn place(&self, card: &str, customer: &str) {
        let body = json!({"customer_id": customer, "unsigned_reason": "First inventory"});
        self.ok("POST", &format!("{card}/assign"), body).await;
    }
}

fn uuid_of(path: &str) -> &str {
    path.rsplit('/').next().unwrap()
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_handover_needs_a_signature_or_a_reason_and_keeps_its_files(pool: PgPool) {
    let s = shop(&pool).await;
    let card = s.cooler("CL-1").await;
    let assign = format!("{card}/assign");
    let r = s.no("POST", &assign, json!({"customer_id": s.bar})).await;
    problem(&r, INVALID, "/signature_file_id", "required");
    let other = s.cooler("CL-2").await;
    let foreign = s.file("customer_equipment", &other).await;
    let mut body = json!({"customer_id": s.bar, "signature_file_id": foreign, "condition": "New"});
    let r = s.no("POST", &assign, body.clone()).await;
    problem(&r, INVALID, "/signer_name", "required");
    body["signer_name"] = json!("Ann Bar");
    let r = s.no("POST", &assign, body.clone()).await;
    problem(&r, INVALID, "/signature_file_id", "reference_not_found");
    let (signature, photo) = (
        s.file("customer_equipment", &card).await,
        s.file("customer_equipment", &card).await,
    );
    body["signature_file_id"] = json!(signature);
    body["photo_file_id"] = json!(photo);
    let r = call_as(&s.w, s.w.admin, "POST", &assign, Some(body.clone()), &[]).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED, "{}", r.body);
    let row = s.ok("POST", &assign, body.clone()).await;
    assert_eq!(row["status"], "assigned", "{row}");
    assert_eq!(row["place"]["customer_name"], "Bar C-1");
    assert_eq!(row["handovers"][0]["signer_name"], "Ann Bar");
    assert!(
        row["handovers"][0]["record_number"]
            .as_str()
            .unwrap()
            .starts_with("ZT-"),
        "{row}"
    );
    let r = s.no("POST", &assign, body.clone()).await;
    problem(&r, CONFLICT, "/status", "not_in_stock");
    let r = s.no("PATCH", &card, json!({"status": "retired"})).await;
    problem(&r, CONFLICT, "/status", "equipment_assigned");
    // The proof of the handover stays; another photo of the card can go.
    for (file, status) in [
        (signature, CONFLICT),
        (photo, CONFLICT),
        (
            s.file("customer_equipment", &card).await,
            StatusCode::NO_CONTENT,
        ),
    ] {
        let path = format!("/attachments/{file}");
        let r = s.call(s.w.admin, "DELETE", &path, None).await;
        assert_eq!(r.status, status, "{}", r.body);
    }

    // The return stops the cleaning plan of the cooler.
    let plan = json!({"name": "Bar lines", "customer_id": s.bar, "equipment_id": uuid_of(&card),
                      "interval_days": 14, "starts_on": s.today});
    let plan = s
        .ok("POST", &format!("{SERVICE}/cleaning-plans"), plan)
        .await;
    assert_eq!(plan["active"], true);
    let give_back = format!("{card}/return");
    let r = s
        .no(
            "POST",
            &give_back,
            json!({"handed_over_at": "2020-01-01T00:00:00Z", "unsigned_reason": "Bar is closed"}),
        )
        .await;
    problem(&r, INVALID, "/handed_over_at", "before_start");
    let r = s
        .no(
            "POST",
            &give_back,
            json!({"signature_file_id": signature, "signer_name": "Ann Bar"}),
        )
        .await;
    problem(&r, CONFLICT, "/signature_file_id", "already_used");
    let row = s
        .ok(
            "POST",
            &give_back,
            json!({"status": "maintenance", "unsigned_reason": "Bar is closed"}),
        )
        .await;
    assert_eq!(row["status"], "maintenance", "{row}");
    assert_eq!(row["place"], Value::Null);
    assert_eq!(row["handovers"].as_array().unwrap().len(), 2);
    let plans = s.read(&format!("{SERVICE}/cleaning-plans")).await;
    assert_eq!(plans["items"][0]["active"], false, "{plans}");

    // A damaged label gets a new code; the scan of the new one finds the card.
    let row = s.ok("PATCH", &card, json!({"qr_code": null})).await;
    let qr = row["qr_code"].as_str().unwrap();
    let found = s.read(&format!("{SERVICE}/equipment?qr_code={qr}")).await;
    assert_eq!(id(&found["items"][0]), uuid_of(&card));
    let r = s.no("PATCH", &other, json!({"qr_code": qr})).await;
    problem(&r, CONFLICT, "/qr_code", "duplicate");
    let audit: Vec<String> = sqlx::query_scalar(
        "SELECT concat(previous_value, new_value) FROM audit_log \
         WHERE record_kind = 'customer_equipment'",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert!(audit.len() >= 5);
    for name in ["Ann Bar", "Bar C-1", "Bar is closed"] {
        assert!(audit.iter().all(|a| !a.contains(name)), "{name} {audit:?}");
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_ticket_goes_from_open_to_closed_through_a_signed_visit(pool: PgPool) {
    let s = shop(&pool).await;
    let card = s.cooler("CL-1").await;
    let tickets = format!("{SERVICE}/tickets");
    let mut body = json!({"customer_id": s.bar, "equipment_id": uuid_of(&card),
                          "subject": "The beer is warm", "planned_on": s.today});
    let r = s.no("POST", &tickets, body.clone()).await;
    problem(&r, INVALID, "/equipment_id", "not_at_customer");
    s.place(&card, &s.bar).await;
    let row = s.ok("POST", &tickets, body.clone()).await;
    assert_eq!(row["status"], "open", "{row}");
    let ticket = format!("{tickets}/{}", id(&row));
    let step = format!("{ticket}/status");
    let visits = format!("{SERVICE}/visits");
    let mut work = json!({"ticket_id": row["id"], "work_done": "Changed the thermostat",
        "parts": [{"name": "Thermostat", "quantity": 1.0, "unit": "piece"}]});

    // No step is left out.
    for status in ["resolved", "closed"] {
        let r = s
            .no("POST", &step, json!({"status": status, "note": "x"}))
            .await;
        problem(&r, CONFLICT, "/status", "not_allowed_in_status");
    }
    let r = s.no("POST", &visits, work.clone()).await;
    problem(&r, CONFLICT, "/ticket_id", "not_allowed_in_status");
    let r = s.no("POST", &step, json!({"status": "assigned"})).await;
    problem(&r, INVALID, "/assigned_to", "required");
    let body_step = json!({"status": "assigned", "assigned_to": Uuid::now_v7()});
    let r = s.no("POST", &step, body_step).await;
    problem(&r, INVALID, "/assigned_to", "reference_not_found");
    let body_step = json!({"status": "assigned", "assigned_to": s.w.other});
    assert_eq!(s.ok("POST", &step, body_step).await["status"], "assigned");

    // The technician sees the place, visits and collects the signature.
    let me = s.w.other;
    let r = s
        .call(me, "GET", &format!("{tickets}?assigned_to={me}"), None)
        .await;
    assert_eq!(r.body["items"][0]["customer_name"], "Bar C-1", "{}", r.body);
    work["parts"][0]["quantity"] = json!(0.0);
    let r = s.call(me, "POST", &visits, Some(work.clone())).await;
    problem(&r, INVALID, "/parts/0/quantity", "out_of_range");
    work["parts"][0]["quantity"] = json!(1.0);
    let r = s.call(me, "POST", &visits, Some(work)).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.body["equipment_id"], uuid_of(&card), "of the ticket");
    let visit = format!("{visits}/{}", id(&r.body));
    assert_eq!(s.read(&ticket).await["status"], "visited");
    let r = s
        .call(
            me,
            "PATCH",
            &visit,
            Some(json!({"work_done": "Changed the thermostat and the fan"})),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["parts"][0]["name"], "Thermostat", "the parts stay");
    let photo = s.file("service_visit", &visit).await;
    let signature = s.file("service_visit", &visit).await;
    let sign = format!("{visit}/signature");
    let mut body_sign = json!({"signer_name": "Ann Bar", "signature_file_id": Uuid::now_v7()});
    let r = s.call(me, "POST", &sign, Some(body_sign.clone())).await;
    problem(&r, INVALID, "/signature_file_id", "reference_not_found");
    body_sign["signature_file_id"] = json!(signature);
    let r = s.call(me, "POST", &sign, Some(body_sign.clone())).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_ne!(r.body["signed_at"], Value::Null);
    // The signature closes the visit and its files.
    let r = s.call(me, "POST", &sign, Some(body_sign)).await;
    problem(&r, CONFLICT, "/signed_at", "visit_signed");
    let r = s
        .call(me, "PATCH", &visit, Some(json!({"work_done": "x"})))
        .await;
    problem(&r, CONFLICT, "/signed_at", "visit_signed");
    let r = s
        .call(me, "DELETE", &format!("/attachments/{photo}"), None)
        .await;
    problem(&r, CONFLICT, "/record_id", "record_closed");

    let r = s.no("POST", &step, json!({"status": "resolved"})).await;
    problem(&r, INVALID, "/note", "required");
    s.ok(
        "POST",
        &step,
        json!({"status": "resolved", "note": "New thermostat"}),
    )
    .await;
    s.ok("POST", &step, json!({"status": "closed"})).await;
    let row = s.read(&ticket).await;
    let steps: Vec<&str> = row["events"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["status"].as_str().unwrap())
        .collect();
    assert_eq!(
        steps,
        ["open", "assigned", "visited", "resolved", "closed"],
        "{row}"
    );
    assert_eq!(row["visits"][0]["signer_name"], "Ann Bar");
    let r = s.no("PATCH", &ticket, json!({"subject": "x"})).await;
    problem(&r, CONFLICT, "/status", "ticket_closed");

    let path = format!("{SERVICE}/customers/{}/history", s.bar);
    let history = s.read(&format!("{path}?sort=id")).await;
    let kinds: Vec<&str> = history["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["kind"].as_str().unwrap())
        .collect();
    assert_eq!(kinds, ["assign", "ticket", "visit"], "{history}");
    body["customer_id"] = json!(Uuid::now_v7());
    let r = s.no("POST", &tickets, body).await;
    problem(&r, INVALID, "/customer_id", "reference_not_found");
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_late_cleaning_is_in_the_list_until_a_visit_does_it(pool: PgPool) {
    let s = shop(&pool).await;
    let plans = format!("{SERVICE}/cleaning-plans");
    let first = s.today - Days::new(3);
    let mut body = json!({"name": "Bar lines", "customer_id": s.bar, "interval_days": 0,
                          "starts_on": first});
    let r = s.no("POST", &plans, body.clone()).await;
    problem(&r, INVALID, "/interval_days", "out_of_range");
    body["interval_days"] = json!(7);
    let plan = s.ok("POST", &plans, body.clone()).await;
    assert_eq!(plan["overdue"], true, "{plan}");
    body["name"] = json!("Later");
    body["starts_on"] = json!(s.today);
    let later = s.ok("POST", &plans, body).await;
    assert_eq!(later["overdue"], false, "today is not late");
    let late = s.read(&format!("{plans}?overdue=true")).await;
    assert_eq!(late["items"].as_array().unwrap().len(), 1, "{late}");
    assert_eq!(late["items"][0]["id"], plan["id"]);
    let days = format!(
        "{SERVICE}/calendar?from={first}&until={}",
        s.today + Days::new(7)
    );
    let calendar = s.read(&days).await;
    assert_eq!(calendar[0]["kind"], "cleaning", "{calendar}");
    assert_eq!(calendar[0]["overdue"], true);
    assert_eq!(calendar.as_array().unwrap().len(), 2);

    let visit = json!({"customer_id": s.bar, "work_done": "Cleaned all lines",
                       "visited_at": Utc::now(), "cleaned_plan_ids": [plan["id"]]});
    let row = s.ok("POST", &format!("{SERVICE}/visits"), visit).await;
    assert_eq!(row["cleaned_plan_ids"], json!([plan["id"]]), "{row}");
    let late = s.read(&format!("{plans}?overdue=true")).await;
    assert_eq!(late["items"], json!([]));
    // Another interval moves the next day; an older cleaning does not.
    let path = format!("{plans}/{}", id(&plan));
    let row = s.ok("PATCH", &path, json!({"interval_days": 10})).await;
    assert_eq!(row["next_due_on"], json!(s.today + Days::new(10)), "{row}");
    let row = s
        .ok(
            "POST",
            &format!("{path}/cleanings"),
            json!({"cleaned_on": first}),
        )
        .await;
    assert_eq!(row["last_cleaned_on"], json!(s.today), "{row}");
    let tomorrow = json!({"cleaned_on": s.today + Days::new(1)});
    let r = s.no("POST", &format!("{path}/cleanings"), tomorrow).await;
    problem(&r, INVALID, "/cleaned_on", "out_of_range");
    s.ok("PATCH", &path, json!({"active": false})).await;
    let r = s.no("POST", &format!("{path}/cleanings"), json!({})).await;
    problem(&r, CONFLICT, "/active", "plan_not_active");
}

#[sqlx::test(migrations = "../../migrations")]
async fn field_sales_works_with_the_own_customers_only(pool: PgPool) {
    let s = shop(&pool).await;
    let me = s.w.other;
    let mine = s.customer("C-2", Some(me)).await;
    let (card, own_card) = (s.cooler("CL-1").await, s.cooler("CL-2").await);
    let signature = s.file("customer_equipment", &card).await;
    let body = json!({"customer_id": s.bar, "signer_name": "Ann", "signature_file_id": signature});
    s.ok("POST", &format!("{card}/assign"), body).await;
    s.place(&own_card, &mine).await;
    let mut visits = Vec::new();
    let mut files = vec![signature];
    for customer in [&s.bar, &mine] {
        s.ok(
            "POST",
            &format!("{SERVICE}/cleaning-plans"),
            json!({"name": "Lines", "customer_id": customer, "interval_days": 7,
                   "starts_on": s.today}),
        )
        .await;
        s.ok(
            "POST",
            &format!("{SERVICE}/tickets"),
            json!({"customer_id": customer, "subject": "Leak", "planned_on": s.today}),
        )
        .await;
        let body = json!({"customer_id": customer, "work_done": "Looked"});
        let row = s.ok("POST", &format!("{SERVICE}/visits"), body).await;
        let path = format!("{SERVICE}/visits/{}", id(&row));
        files.push(s.file("service_visit", &path).await);
        visits.push(path);
    }
    let calendar = format!("calendar?from={0}&until={0}", s.today);
    for (rights, count) in [(TECHNICIAN, 2), (VIEWER, 2), (FIELD, 1)] {
        s.w.auth.add(me, s.w.ws, rights);
        for path in ["cleaning-plans", "tickets", "visits", calendar.as_str()] {
            let r = s.call(me, "GET", &format!("{SERVICE}/{path}"), None).await;
            assert_eq!(r.status, StatusCode::OK, "{path} {}", r.body);
            let rows = r.body.get("items").unwrap_or(&r.body);
            let n = rows.as_array().unwrap().len();
            // The calendar holds a ticket and a cleaning of each customer.
            let factor = if path == calendar { 2 } else { 1 };
            assert_eq!(n, count * factor, "{rights:?} {path} {}", r.body);
        }
        // The signature of a foreign handover and the files of a foreign visit.
        // A reader gets no file.
        let all = rights == TECHNICIAN;
        for (file, seen) in files.iter().zip([all, all, rights != VIEWER]) {
            let r = s
                .call(me, "GET", &format!("/attachments/{file}"), None)
                .await;
            assert_eq!(r.status == StatusCode::OK, seen, "{rights:?} {}", r.body);
        }
        let mut listed = 0;
        for kind in ["customer_equipment", "service_visit"] {
            let path = format!("/attachments?record_kind={kind}");
            let r = s.call(me, "GET", &path, None).await;
            listed += r.body["items"].as_array().unwrap().len();
        }
        let expected = [(TECHNICIAN, 3), (VIEWER, 0), (FIELD, 1)];
        let expected = expected.iter().find(|e| e.0 == rights).unwrap().1;
        assert_eq!(listed, expected, "{rights:?}");
    }

    // Every card is there, but not at which foreign customer it is.
    let r = s
        .call(me, "GET", &format!("{SERVICE}/equipment"), None)
        .await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 2, "{}", r.body);
    assert!(!r.body.to_string().contains("Bar C-1"), "{}", r.body);
    assert!(r.body.to_string().contains("Bar C-2"), "{}", r.body);
    let r = s.call(me, "GET", &card, None).await;
    assert_eq!(r.body["assignments"], json!([]), "{}", r.body);
    assert_eq!(r.body["handovers"], json!([]));
    let reason = json!({"unsigned_reason": "x"});
    let r = s
        .call(me, "POST", &format!("{card}/return"), Some(reason.clone()))
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    let r = s.call(me, "GET", &visits[0], None).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let path = format!("{SERVICE}/customers/{}/history", s.bar);
    let r = s.call(me, "GET", &path, None).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
    let body = json!({"customer_id": s.bar, "subject": "Leak"});
    let r = s
        .call(me, "POST", &format!("{SERVICE}/tickets"), Some(body))
        .await;
    problem(&r, INVALID, "/customer_id", "reference_not_found");
    let r = s
        .call(me, "POST", &format!("{own_card}/return"), Some(reason))
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);

    // A viewer changes nothing, and a role without the service sees nothing.
    s.w.auth.add(me, s.w.ws, VIEWER);
    let body = json!({"kind": "tap", "code": "T", "name": "T"});
    let r = s
        .call(me, "POST", &format!("{SERVICE}/equipment"), Some(body))
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let path = format!("/attachments/{}", files[1]);
    let r = s.call(me, "DELETE", &path, None).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    s.w.auth.add(me, s.w.ws, &["sales.view"]);
    for path in [card.as_str(), path.as_str()] {
        let r = s.call(me, "GET", path, None).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{path} {}", r.body);
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_reader_sees_the_service_without_personal_data(pool: PgPool) {
    let s = shop(&pool).await;
    let path = format!("/trade/customers/{}", s.bar);
    s.ok("PATCH", &path, json!({"address": "1 Private Street"}))
        .await;
    let card = s.cooler("CL-1").await;
    let signature = s.file("customer_equipment", &card).await;
    let body = json!({"customer_id": s.bar, "signer_name": "Ann Private",
                      "signature_file_id": signature});
    s.ok("POST", &format!("{card}/assign"), body).await;
    let body = json!({"name": "Lines", "customer_id": s.bar, "interval_days": 7,
                      "starts_on": s.today, "notes": "Private: the key is at the door"});
    s.ok("POST", &format!("{SERVICE}/cleaning-plans"), body)
        .await;
    let body = json!({"customer_id": s.bar, "subject": "Leak", "description": "Private: ask Ann"});
    let row = s.ok("POST", &format!("{SERVICE}/tickets"), body).await;
    let ticket = format!("{SERVICE}/tickets/{}", id(&row));
    let body = json!({"status": "assigned", "assigned_to": s.w.other, "note": "Private: call"});
    s.ok("POST", &format!("{ticket}/status"), body).await;
    let body = json!({"ticket_id": id(&row), "work_done": "Fixed"});
    let row = s.ok("POST", &format!("{SERVICE}/visits"), body).await;
    let visit = format!("{SERVICE}/visits/{}", id(&row));
    let file = s.file("service_visit", &visit).await;
    let body = json!({"signer_name": "Ann Private", "signature_file_id": file});
    s.ok("POST", &format!("{visit}/signature"), body).await;

    let paths = [
        card,
        ticket,
        visit,
        format!("{SERVICE}/tickets"),
        format!("{SERVICE}/visits"),
        format!("{SERVICE}/cleaning-plans"),
    ];
    for (rights, personal) in [(TECHNICIAN, true), (VIEWER, false)] {
        s.w.auth.add(s.w.other, s.w.ws, rights);
        for path in &paths {
            let r = s.call(s.w.other, "GET", path, None).await;
            assert_eq!(r.status, StatusCode::OK, "{path} {}", r.body);
            let text = r.body.to_string();
            assert!(text.contains("Bar C-1"), "{path} {text}");
            assert_eq!(text.contains("Private"), personal, "{path} {text}");
            let named = [signature.to_string(), file.to_string()];
            assert!(
                personal || !named.iter().any(|f| text.contains(f)),
                "{text}"
            );
        }
    }
}
