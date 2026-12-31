//! Endpoint tests of the instructions and checklists (PS15, #2279). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::{DateTime, Duration, Utc};
use domain::{World, call_as, get, patch, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::Reply;
use uuid::Uuid;

const MANAGER: &[&str] = &[
    "checklists.view",
    "checklists.manage",
    "recipe.view",
    "container.status",
    "container.manage",
    "field.view",
];
const DRIVER: &[&str] = &["checklists.view", "delivery.perform"];
const VIEWER: &[&str] = &["checklists.view", "recipe.view", "reports.export"];

async fn checklist_world(pool: &PgPool) -> World {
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
    w.auth.add(w.admin, w.ws, MANAGER);
    w.auth.add(w.other, w.ws, DRIVER);
    w
}

async fn created(w: &World, path: &str, body: Value) -> Value {
    let r = post(w, path, body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{path} {}", r.body);
    r.body
}

fn id(v: &Value) -> &str {
    v["id"].as_str().unwrap()
}

async fn post_as(w: &World, user: Uuid, path: &str, body: Value) -> Reply {
    let key = Uuid::now_v7().to_string();
    call_as(
        w,
        user,
        "POST",
        path,
        Some(body),
        &[("idempotency-key", &key)],
    )
    .await
}

/// `POST {path}/{tail}` on the current version of the record.
async fn step(w: &World, user: Uuid, path: &str, tail: &str, body: Value) -> Reply {
    let etag = get(w, path).await.header("etag").to_owned();
    let path = format!("{path}/{tail}");
    call_as(w, user, "POST", &path, Some(body), &[("if-match", &etag)]).await
}

async fn change(w: &World, path: &str, body: Value) -> Reply {
    let etag = get(w, path).await.header("etag").to_owned();
    patch(w, path, body, &etag).await
}

/// An instruction with an approved version 1.
async fn approved(w: &World, code: &str) -> (String, String) {
    let i = created(
        w,
        "/trade/work-instructions",
        json!({"code": code, "title": "Keg washing", "body": "Rinse.\nWash."}),
    )
    .await;
    assert_eq!(i["approved_version_id"], Value::Null);
    let versions = format!("/trade/work-instructions/{}/versions", id(&i));
    let list = get(w, &versions).await.body;
    let v = id(&list["items"][0]).to_owned();
    let r = step(
        w,
        w.admin,
        &format!("{versions}/{v}"),
        "status",
        json!({"action": "approve"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "approved");
    assert_eq!(r.body["approved_by"], w.admin.to_string());
    (id(&i).to_owned(), v)
}

fn all_kinds() -> Value {
    json!([
        {"kind": "checkbox", "prompt": "Valve is open"},
        {"kind": "number", "prompt": "Temperature", "min_value": 70.0, "max_value": 85.0},
        {"kind": "choice", "prompt": "Result", "options": ["good", "bad"]},
        {"kind": "photo", "prompt": "Photo of the rack"},
        {"kind": "signature", "prompt": "Washed by"},
        {"kind": "number", "prompt": "Pressure", "required": false}
    ])
}

async fn template(w: &World, code: &str, steps: Value, instruction: Option<&str>) -> String {
    let t = created(
        w,
        "/trade/checklist-templates",
        json!({"code": code, "name": code, "steps": steps, "instruction_id": instruction}),
    )
    .await;
    id(&t).to_owned()
}

fn one_step() -> Value {
    json!([{"kind": "checkbox", "prompt": "Done"}])
}

async fn photo(w: &World, run: &str, uploaded: bool) -> String {
    file(w, "checklist_run", run, uploaded).await
}

async fn file(w: &World, kind: &str, record: &str, uploaded: bool) -> String {
    let photo = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO attachments (id, workspace_id, kind, record_kind, record_id, object_key, \
             content_type, size_bytes, sha256, uploaded_at) \
         VALUES ($1, $2, 'photo', $5, $3::uuid, $1::text, 'image/jpeg', 1, \
             decode(repeat('00', 32), 'hex'), CASE WHEN $4 THEN now() END)",
    )
    .bind(photo)
    .bind(w.ws)
    .bind(record)
    .bind(uploaded)
    .bind(kind)
    .execute(&w.pool)
    .await
    .unwrap();
    photo.to_string()
}

#[sqlx::test(migrations = "../../migrations")]
async fn instruction_versions_go_from_draft_to_approved_to_archive(pool: PgPool) {
    let w = checklist_world(&pool).await;
    let (i, v1) = approved(&w, "CLN-01").await;
    let path = format!("/trade/work-instructions/{i}");
    let versions = format!("{path}/versions");

    // The approved text does not change; a correction is a new draft, one at a time.
    let r = change(&w, &format!("{versions}/{v1}"), json!({"body": "x"})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    let v2 = created(&w, &versions, json!({"body": "Rinse twice."})).await;
    assert_eq!(v2["version_no"], 2);
    let r = post(&w, &versions, json!({"body": "Again"})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    let v2_path = format!("{versions}/{}", id(&v2));
    let r = change(&w, &v2_path, json!({"body": "Rinse three times."})).await;
    assert_eq!(r.body["body"], "Rinse three times.", "{}", r.body);

    // A role without the manage right sees no draft.
    let r = call_as(&w, w.other, "GET", &versions, None, &[]).await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 1);
    let r = call_as(&w, w.other, "GET", &v2_path, None, &[]).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);

    let r = step(
        &w,
        w.other,
        &v2_path,
        "status",
        json!({"action": "approve"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = step(
        &w,
        w.admin,
        &v2_path,
        "status",
        json!({"action": "approve"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let list = get(&w, &versions).await.body;
    assert_eq!(list["items"][0]["status"], "approved");
    assert_eq!(list["items"][1]["status"], "archived");
    let r = get(&w, &path).await;
    assert_eq!(r.body["approved_version_no"], 2);

    let r = change(&w, &path, json!({"title": "Washing kegs", "active": false})).await;
    assert_eq!(r.body["title"], "Washing kegs", "{}", r.body);
    let r = post(
        &w,
        "/trade/work-instructions",
        json!({"code": "cln-01", "title": "Twice", "body": "x"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    let r = post(
        &w,
        "/trade/work-instructions",
        json!({"code": "B", "title": "Empty", "body": " "}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_required_step_blocks_and_a_finished_checklist_never_changes(pool: PgPool) {
    let w = checklist_world(&pool).await;
    let (i, v1) = approved(&w, "CLN-01").await;
    let t = template(&w, "KW", all_kinds(), Some(&i)).await;
    let run = created(
        &w,
        "/trade/checklist-runs",
        json!({"template_id": t, "subject": "Rack 4"}),
    )
    .await;
    assert_eq!(run["instruction_version_id"], v1);
    assert_eq!(run["instruction_version_no"], 1);
    assert_eq!(run["instruction_title"], "Keg washing");
    let path = format!("/trade/checklist-runs/{}", id(&run));
    let step_id = |n: usize| run["steps"][n]["id"].clone();

    // An unticked required box is empty too; the optional step may stay empty.
    let r = step(
        &w,
        w.admin,
        &path,
        "answers",
        json!({"answers": [{"step_id": step_id(0), "checked": false},
                           {"step_id": step_id(1), "number": 65.0}]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["steps"][1]["deviation_suggested"], true);
    assert_eq!(r.body["deviation_suggested"], true);
    let r = step(&w, w.admin, &path, "status", json!({"action": "complete"})).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let fields: Vec<&str> = r.body["errors"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["field"].as_str().unwrap())
        .collect();
    assert_eq!(fields, ["/steps/0", "/steps/2", "/steps/3", "/steps/4"]);
    // The table refuses it too.
    let direct = sqlx::query("UPDATE checklist_runs SET status = 'completed' WHERE id = $1::uuid")
        .bind(id(&run))
        .execute(&pool)
        .await;
    assert!(direct.is_err());

    // Wrong answers.
    let pending = photo(&w, id(&run), false).await;
    for (n, bad) in [
        (0, json!({"number": 1.0})),
        (1, json!({"number": 1e13})),
        (2, json!({"text": "maybe"})),
        (3, json!({"attachment_id": Uuid::now_v7()})),
        (3, json!({"attachment_id": pending})),
        (4, json!({"text": "  "})),
    ] {
        let mut answer = bad;
        answer["step_id"] = step_id(n);
        let r = step(&w, w.admin, &path, "answers", json!({"answers": [answer]})).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{n} {}", r.body);
    }

    // Whoever fills the list may delete a photo that is no answer; `batch.record` is not needed.
    let r = domain::delete(&w, &format!("/attachments/{pending}")).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.body);
    let picture = photo(&w, id(&run), true).await;
    let r = step(
        &w,
        w.admin,
        &path,
        "answers",
        json!({"answers": [{"step_id": step_id(0), "checked": true},
                           {"step_id": step_id(2), "text": "good"},
                           {"step_id": step_id(3), "attachment_id": picture},
                           {"step_id": step_id(4), "text": "Ada Brewer"}]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["steps"][4]["answered_by"], w.admin.to_string());
    let file = format!("/attachments/{picture}");
    let r = domain::delete(&w, &file).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);

    // Later changes of the template and the instruction do not reach the checklist.
    let r = change(
        &w,
        &format!("/trade/checklist-templates/{t}"),
        json!({"name": "New name", "steps": one_step()}),
    )
    .await;
    assert_eq!(r.body["steps"].as_array().unwrap().len(), 1, "{}", r.body);
    let versions = format!("/trade/work-instructions/{i}/versions");
    let v2 = created(&w, &versions, json!({"body": "Second"})).await;
    step(
        &w,
        w.admin,
        &format!("{versions}/{}", id(&v2)),
        "status",
        json!({"action": "approve"}),
    )
    .await;

    let key = Uuid::now_v7().to_string();
    let r = call_as(
        &w,
        w.admin,
        "POST",
        &format!("{path}/status"),
        Some(json!({"action": "complete"})),
        &[("idempotency-key", &key)],
    )
    .await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED, "{}", r.body);
    let r = step(&w, w.admin, &path, "status", json!({"action": "complete"})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "completed");
    assert_eq!(r.body["completed_by"], w.admin.to_string());
    assert_eq!(r.body["instruction_version_no"], 1);
    assert_eq!(r.body["template_name"], "KW");
    assert_eq!(r.body["steps"].as_array().unwrap().len(), 6);

    // Nothing changes it any more: not the API, not SQL.
    let r = step(
        &w,
        w.admin,
        &path,
        "answers",
        json!({"answers": [{"step_id": step_id(1), "number": 75.0}]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    let r = step(&w, w.admin, &path, "status", json!({"action": "abandon"})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    let r = domain::delete(&w, &file).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    for sql in [
        "UPDATE checklist_runs SET subject = 'x' WHERE id = $1::uuid",
        "UPDATE checklist_runs SET status = 'in_progress' WHERE id = $1::uuid",
        "DELETE FROM checklist_runs WHERE id = $1::uuid",
        "UPDATE checklist_run_steps SET answer_number = 75 WHERE run_id = $1::uuid AND kind = 'number'",
        "DELETE FROM checklist_run_steps WHERE run_id = $1::uuid",
        "UPDATE work_instruction_versions SET body = 'x' \
         WHERE id = (SELECT instruction_version_id FROM checklist_runs WHERE id = $1::uuid)",
    ] {
        let r = sqlx::query(sql).bind(id(&run)).execute(&pool).await;
        assert!(r.is_err(), "{sql}");
    }

    let r = get(&w, "/trade/checklist-runs?status=completed&deviation=true").await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 1, "{}", r.body);
    let r = get(&w, "/trade/checklist-runs?deviation=false").await;
    assert_eq!(r.body["items"], json!([]));

    // The new checklist uses the new version, and the workspace can still be purged.
    let next = created(&w, "/trade/checklist-runs", json!({"template_id": t})).await;
    assert_eq!(next["instruction_version_no"], 2);
    sqlx::query("DELETE FROM workspaces WHERE id = $1")
        .bind(w.ws)
        .execute(&pool)
        .await
        .unwrap();
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_instruction_without_approval_and_bad_templates_are_refused(pool: PgPool) {
    let w = checklist_world(&pool).await;
    let i = created(
        &w,
        "/trade/work-instructions",
        json!({"code": "A", "title": "Draft only", "body": "x"}),
    )
    .await;
    let t = template(&w, "T", one_step(), Some(id(&i))).await;
    let r = post(&w, "/trade/checklist-runs", json!({"template_id": t})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "instruction_not_approved");

    for steps in [
        json!([]),
        json!([{"kind": "poem", "prompt": "x"}]),
        json!([{"kind": "checkbox", "prompt": " "}]),
        json!([{"kind": "choice", "prompt": "x"}]),
        json!([{"kind": "choice", "prompt": "x", "options": ["a", "a"]}]),
        json!([{"kind": "checkbox", "prompt": "x", "options": ["a"]}]),
        json!([{"kind": "checkbox", "prompt": "x", "min_value": 1.0}]),
        json!([{"kind": "number", "prompt": "x", "min_value": 2.0, "max_value": 1.0}]),
    ] {
        let r = post(
            &w,
            "/trade/checklist-templates",
            json!({"code": "X", "name": "X", "steps": steps}),
        )
        .await;
        assert_eq!(
            r.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{steps} {}",
            r.body
        );
    }
    for body in [
        json!({"trigger_kind": "schedule"}),
        json!({"trigger_kind": "event"}),
        json!({"trigger_kind": "event", "event_type": "party"}),
        json!({"trigger_kind": "event", "event_type": "keg_wash", "starts_at": Utc::now()}),
        json!({"trigger_kind": "schedule", "starts_at": Utc::now(), "recurrence_unit": "day"}),
        json!({"trigger_kind": "schedule", "starts_at": Utc::now(), "recurrence_interval": 1}),
        json!({"trigger_kind": "schedule", "starts_at": "9999-01-01T00:00:00Z"}),
        json!({"trigger_kind": "event", "event_type": "keg_wash", "assigned_to": Uuid::now_v7()}),
    ] {
        let mut body = body;
        body["template_id"] = json!(t);
        body["name"] = json!("Trigger");
        let r = post(&w, "/trade/checklist-triggers", body.clone()).await;
        assert_eq!(
            r.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{body} {}",
            r.body
        );
    }
}

async fn open_tasks(w: &World) -> Vec<Value> {
    let r = get(w, "/trade/checklist-tasks?status=open").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    r.body["items"].as_array().unwrap().clone()
}

fn due(task: &Value) -> DateTime<Utc> {
    task["due_at"].as_str().unwrap().parse().unwrap()
}

/// Starts and completes the checklist of a task with one checkbox.
async fn fill(w: &World, user: Uuid, task: &str) -> Value {
    let r = post_as(w, user, "/trade/checklist-runs", json!({"task_id": task})).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let path = format!("/trade/checklist-runs/{}", id(&r.body));
    let answers = json!({"answers": [{"step_id": r.body["steps"][0]["id"], "checked": true}]});
    let r = step(w, user, &path, "answers", answers).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let r = step(w, user, &path, "status", json!({"action": "complete"})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    r.body
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_schedule_has_one_open_task_and_repeats_in_local_time(pool: PgPool) {
    let w = checklist_world(&pool).await;
    let t = template(&w, "T", one_step(), None).await;
    let start = Utc::now() - Duration::days(400) + Duration::hours(1);
    let g = created(
        &w,
        "/trade/checklist-triggers",
        json!({"template_id": t, "name": "Daily", "trigger_kind": "schedule",
               "starts_at": start, "recurrence_unit": "day", "recurrence_interval": 1}),
    )
    .await;
    let tasks = open_tasks(&w).await;
    assert_eq!(tasks.len(), 1);
    let first = due(&tasks[0]);
    assert!(first > Utc::now() && first <= Utc::now() + Duration::hours(26));
    let local: bool = sqlx::query_scalar(
        "SELECT ($2::timestamptz AT TIME ZONE time_zone)::time \
              = ($3::timestamptz AT TIME ZONE time_zone)::time FROM workspaces WHERE id = $1",
    )
    .bind(w.ws)
    .bind(first)
    .bind(due(&json!({"due_at": g["starts_at"]})))
    .fetch_one(&pool)
    .await
    .unwrap();
    assert!(local, "the local time stays the same");

    // Done before its time: the next one is a later day, not the same time again.
    let run = fill(&w, w.other, id(&tasks[0])).await;
    let tasks = open_tasks(&w).await;
    assert_eq!(tasks.len(), 1);
    assert!(due(&tasks[0]) >= first + Duration::hours(22));
    let r = get(&w, "/trade/checklist-tasks?status=done").await;
    assert_eq!(r.body["items"][0]["run_id"], run["id"]);
    assert_eq!(r.body["items"][0]["completed_by"], w.other.to_string());

    // Skipped: the one after it. A second skip of the same task is refused.
    let second = due(&tasks[0]);
    let path = format!("/trade/checklist-tasks/{}", id(&tasks[0]));
    let r = step(&w, w.other, &path, "status", json!({"action": "cancel"})).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = step(&w, w.admin, &path, "status", json!({"action": "cancel"})).await;
    assert_eq!(r.body["status"], "cancelled", "{}", r.body);
    let r = step(&w, w.admin, &path, "status", json!({"action": "cancel"})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    let tasks = open_tasks(&w).await;
    assert!(due(&tasks[0]) >= second + Duration::hours(22));

    // A new name keeps a late task, a new time replaces it.
    sqlx::query(
        "UPDATE checklist_tasks SET due_at = now() - interval '3 days' WHERE id = $1::uuid",
    )
    .bind(id(&tasks[0]))
    .execute(&pool)
    .await
    .unwrap();
    let trigger = format!("/trade/checklist-triggers/{}", id(&g));
    let r = change(
        &w,
        &trigger,
        json!({"name": "Morning", "assigned_to": w.other}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let late = open_tasks(&w).await;
    assert_eq!(late[0]["id"], tasks[0]["id"]);
    assert_eq!(late[0]["overdue"], true);
    assert_eq!(late[0]["assigned_to"], w.other.to_string());
    let r = change(
        &w,
        &trigger,
        json!({"recurrence_unit": "month", "recurrence_interval": 2}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let tasks = open_tasks(&w).await;
    assert_eq!(tasks.len(), 1);
    assert_ne!(tasks[0]["id"], late[0]["id"]);
    assert!(due(&tasks[0]) > Utc::now());

    // Switched off: nothing is open. Back on: one task again.
    let off = format!("/trade/checklist-templates/{t}");
    change(&w, &off, json!({"active": false})).await;
    assert_eq!(open_tasks(&w).await, Vec::<Value>::new());
    change(&w, &off, json!({"active": true})).await;
    assert_eq!(open_tasks(&w).await.len(), 1);
    change(&w, &trigger, json!({"active": false})).await;
    assert_eq!(open_tasks(&w).await, Vec::<Value>::new());
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_monthly_list_of_the_31st_comes_back_and_a_single_one_does_not(pool: PgPool) {
    let w = checklist_world(&pool).await;
    let t = template(&w, "T", one_step(), None).await;
    created(
        &w,
        "/trade/checklist-triggers",
        json!({"template_id": t, "name": "Monthly", "trigger_kind": "schedule",
               "starts_at": "2026-01-31T12:00:00Z", "recurrence_unit": "month",
               "recurrence_interval": 1}),
    )
    .await;
    let mut days = Vec::new();
    for _ in 0..12 {
        let task = open_tasks(&w).await.remove(0);
        days.push(
            sqlx::query_scalar::<_, i32>(
                "SELECT extract(day FROM $2::timestamptz AT TIME ZONE time_zone)::int \
                 FROM workspaces WHERE id = $1",
            )
            .bind(w.ws)
            .bind(due(&task))
            .fetch_one(&pool)
            .await
            .unwrap(),
        );
        fill(&w, w.admin, id(&task)).await;
    }
    assert_eq!(days.iter().filter(|d| **d == 31).count(), 7, "{days:?}");
    assert_eq!(days.iter().filter(|d| **d == 30).count(), 4, "{days:?}");

    let once = template(&w, "ONCE", one_step(), None).await;
    let g = created(
        &w,
        "/trade/checklist-triggers",
        json!({"template_id": once, "name": "Once", "trigger_kind": "schedule",
               "starts_at": Utc::now() - Duration::hours(1)}),
    )
    .await;
    let mine = async || -> Vec<Value> {
        let mut tasks = open_tasks(&w).await;
        tasks.retain(|x| x["trigger_id"] == g["id"]);
        tasks
    };
    let tasks = mine().await;
    assert_eq!(tasks.len(), 1);
    fill(&w, w.admin, id(&tasks[0])).await;
    assert_eq!(mine().await.len(), 0);
}

#[sqlx::test(migrations = "../../migrations")]
async fn events_open_tasks_once_and_a_keg_wash_reports_itself(pool: PgPool) {
    let w = checklist_world(&pool).await;
    let t = template(&w, "T", one_step(), None).await;
    for event in ["vehicle_departure", "keg_wash"] {
        created(
            &w,
            "/trade/checklist-triggers",
            json!({"template_id": t, "name": event, "trigger_kind": "event",
                   "event_type": event}),
        )
        .await;
    }
    assert_eq!(open_tasks(&w).await.len(), 0);

    let event = |plate: &str| json!({"event_type": "vehicle_departure", "subject": plate});
    let r = post_as(&w, w.other, "/trade/checklist-events", event("34 AB 1")).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let task = r.body["items"][0].clone();
    assert_eq!(task["subject"], "34 AB 1");
    let r = post_as(&w, w.other, "/trade/checklist-events", event("34 AB 1")).await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 1);
    assert_eq!(r.body["items"][0]["id"], task["id"]);
    post_as(&w, w.other, "/trade/checklist-events", event("34 AB 2")).await;
    assert_eq!(open_tasks(&w).await.len(), 2);
    let r = post(&w, "/trade/checklist-events", json!({"event_type": "x"})).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);

    // An abandoned checklist frees its task; two people cannot start the same one.
    let body = json!({"task_id": task["id"]});
    let r = post_as(&w, w.other, "/trade/checklist-runs", body.clone()).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.body["subject"], "34 AB 1");
    let run = format!("/trade/checklist-runs/{}", id(&r.body));
    let r = post(&w, "/trade/checklist-runs", body.clone()).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    let r = step(&w, w.other, &run, "status", json!({"action": "abandon"})).await;
    assert_eq!(r.body["status"], "abandoned", "{}", r.body);
    fill(&w, w.other, id(&task)).await;
    assert_eq!(open_tasks(&w).await.len(), 1);

    let kind = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO package_types (id, workspace_id, kind, name, volume_l) \
         VALUES ($1, $2, 'keg', 'Keg 30', 30)",
    )
    .bind(kind)
    .bind(w.ws)
    .execute(&pool)
    .await
    .unwrap();
    let kegs = created(
        &w,
        "/containers",
        json!({"package_type_id": kind, "serial_numbers": ["K-1"]}),
    )
    .await;
    let keg = id(&kegs["items"][0]["container"]);
    for _ in 0..2 {
        created(
            &w,
            "/cip-runs",
            json!({"target_kind": "container", "target_ids": [keg], "program": "wash",
                   "started_at": "2026-12-03T08:00:00Z", "ended_at": "2026-12-03T08:30:00Z",
                   "result": "pass"}),
        )
        .await;
    }
    let tasks = open_tasks(&w).await;
    assert_eq!(tasks.len(), 2, "one task for two washes: {tasks:?}");
}

#[sqlx::test(migrations = "../../migrations")]
async fn today_shows_due_tasks_and_roles_see_what_is_theirs(pool: PgPool) {
    let w = checklist_world(&pool).await;
    let t = template(&w, "T", one_step(), None).await;
    for (name, days, who) in [
        ("late", -1, None),
        ("manager", -1, Some(w.admin)),
        ("later", 3, None),
    ] {
        created(
            &w,
            "/trade/checklist-triggers",
            json!({"template_id": t, "name": name, "trigger_kind": "schedule",
                   "starts_at": Utc::now() + Duration::days(days), "assigned_to": who}),
        )
        .await;
    }
    let r = get(&w, "/today").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["checklist_tasks"].as_array().unwrap().len(), 2);
    assert_eq!(r.body["checklist_tasks"][0]["overdue"], true);

    // A driver sees the free task, not the one of the manager.
    let list = "/trade/checklist-tasks?today=true";
    let r = call_as(&w, w.other, "GET", list, None, &[]).await;
    let items = r.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 1, "{}", r.body);
    let free = id(&items[0]).to_owned();
    let theirs = get(&w, list).await.body["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|x| x["assigned_to"] == w.admin.to_string())
        .map(|x| id(x).to_owned())
        .unwrap();
    let r = post_as(
        &w,
        w.other,
        "/trade/checklist-runs",
        json!({"task_id": theirs}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let page = get(&w, "/trade/checklist-tasks?limit=2").await.body;
    let cursor = page["next_cursor"].as_str().unwrap();
    let rest = get(
        &w,
        &format!("/trade/checklist-tasks?limit=2&cursor={cursor}"),
    )
    .await;
    assert_eq!(
        rest.body["items"].as_array().unwrap().len(),
        1,
        "{}",
        rest.body
    );

    // Own checklists only, and no change to the setup.
    let own = fill(&w, w.admin, &theirs).await;
    let own = format!("/trade/checklist-runs/{}", id(&own));
    let r = call_as(&w, w.other, "GET", &own, None, &[]).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = call_as(&w, w.other, "GET", "/trade/checklist-runs", None, &[]).await;
    assert_eq!(r.body["items"], json!([]));
    for (path, body) in [
        (
            "/trade/checklist-templates",
            json!({"code": "Z", "name": "Z", "steps": one_step()}),
        ),
        (
            "/trade/work-instructions",
            json!({"code": "Z", "title": "Z", "body": "Z"}),
        ),
        (
            "/trade/checklist-triggers",
            json!({"template_id": t, "name": "Z", "trigger_kind": "event",
                   "event_type": "keg_wash"}),
        ),
    ] {
        let r = post_as(&w, w.other, path, body).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{path}");
    }

    // A viewer reads everything and fills nothing.
    w.auth.add(w.other, w.ws, VIEWER);
    let r = call_as(&w, w.other, "GET", &own, None, &[]).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let r = post_as(
        &w,
        w.other,
        "/trade/checklist-runs",
        json!({"task_id": free}),
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    w.auth.add(w.other, w.ws, &["recipe.view", "batch.record"]);
    let r = call_as(&w, w.other, "GET", list, None, &[]).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = call_as(&w, w.other, "GET", "/today", None, &[]).await;
    assert!(r.body.get("checklist_tasks").is_none(), "{}", r.body);

    // Another workspace sees none of it.
    let second = checklist_world(&pool).await;
    let r = get(&second, &own).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = get(&second, &format!("/trade/checklist-templates/{t}")).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
}

async fn batch(w: &World) -> String {
    let (recipe, version, batch) = (Uuid::now_v7(), Uuid::now_v7(), Uuid::now_v7());
    for (sql, ids) in [
        (
            "INSERT INTO recipes (id, workspace_id, name) VALUES ($1, $2, 'Pale')",
            vec![recipe, w.ws],
        ),
        (
            "INSERT INTO recipe_versions (id, workspace_id, recipe_id, number, status, \
                 approved_at, approved_by, batch_volume_l, efficiency_pct) \
             VALUES ($1, $2, $3, 1, 'approved', now(), $4, 20, 72)",
            vec![version, w.ws, recipe, w.admin],
        ),
        (
            "INSERT INTO batches (id, workspace_id, code, recipe_version_id) \
             VALUES ($1, $2, 'B-1', $3)",
            vec![batch, w.ws, version],
        ),
    ] {
        let mut q = sqlx::query(sql);
        for id in ids {
            q = q.bind(id);
        }
        q.execute(&w.pool).await.unwrap();
    }
    batch.to_string()
}

#[sqlx::test(migrations = "../../migrations")]
async fn checklist_photos_follow_the_rule_of_their_record(pool: PgPool) {
    let w = checklist_world(&pool).await;
    let (instruction, version) = approved(&w, "CLN-01").await;
    let versions = format!("/trade/work-instructions/{instruction}/versions");
    let draft = created(&w, &versions, json!({"body": "Rinse twice."})).await;
    let t = template(&w, "T", one_step(), None).await;
    let body = json!({"template_id": t});
    let theirs = created(&w, "/trade/checklist-runs", body.clone()).await;
    let own = post_as(&w, w.other, "/trade/checklist-runs", body).await;
    assert_eq!(own.status, StatusCode::CREATED, "{}", own.body);
    let batch = batch(&w).await;
    let theirs = photo(&w, id(&theirs), true).await;
    let own = photo(&w, id(&own.body), true).await;
    let guide = file(&w, "work_instruction_version", &version, true).await;
    let draft = file(&w, "work_instruction_version", id(&draft), true).await;
    let plain = file(&w, "batch", &batch, true).await;

    let (ok, no, gone) = (StatusCode::OK, StatusCode::FORBIDDEN, StatusCode::NOT_FOUND);
    for (rights, expected) in [
        (MANAGER, [ok, ok, ok, ok, ok]),
        // The photos of a draft are hidden like its text.
        (VIEWER, [ok, ok, ok, gone, ok]),
        (DRIVER, [gone, ok, ok, gone, ok]),
        (&["recipe.view", "batch.record"], [no, no, no, no, ok]),
    ] {
        w.auth.add(w.other, w.ws, rights);
        let mut readable = Vec::new();
        for (file, status) in [&theirs, &own, &guide, &draft, &plain]
            .into_iter()
            .zip(expected)
        {
            let path = format!("/attachments/{file}");
            let r = call_as(&w, w.other, "GET", &path, None, &[]).await;
            assert_eq!(r.status, status, "{rights:?} {}", r.body);
            if status == ok {
                readable.push(file.clone());
            }
        }
        readable.sort();
        let r = call_as(&w, w.other, "GET", "/attachments", None, &[]).await;
        assert_eq!(r.status, ok, "{}", r.body);
        let items = r.body["items"].as_array().unwrap();
        let mut listed: Vec<String> = items.iter().map(|x| id(x).to_owned()).collect();
        listed.sort();
        assert_eq!(listed, readable, "{rights:?}");
        let path = "/attachments?record_kind=checklist_run";
        let r = call_as(&w, w.other, "GET", path, None, &[]).await;
        let runs = expected.iter().take(2).filter(|s| **s == ok).count();
        assert_eq!(r.body["items"].as_array().unwrap().len(), runs);
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_event_during_a_started_checklist_opens_its_own_task(pool: PgPool) {
    let w = checklist_world(&pool).await;
    let t = template(&w, "T", one_step(), None).await;
    created(
        &w,
        "/trade/checklist-triggers",
        json!({"template_id": t, "name": "Wash", "trigger_kind": "event",
               "event_type": "keg_wash"}),
    )
    .await;
    let wash = json!({"event_type": "keg_wash"});
    let start = async || -> (String, String) {
        let r = post(&w, "/trade/checklist-events", wash.clone()).await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.body);
        let free = r.body["items"].as_array().unwrap().iter();
        let task = free.filter(|x| x["run_id"].is_null()).map(id).next();
        let task = task.unwrap().to_owned();
        let run = created(&w, "/trade/checklist-runs", json!({"task_id": task})).await;
        (task, format!("/trade/checklist-runs/{}", id(&run)))
    };
    let (first, first_run) = start().await;
    let r = post(&w, "/trade/checklist-events", wash.clone()).await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 2, "{}", r.body);
    // One waiting task is enough: the abandoned one does not come back beside it.
    let abandon = json!({"action": "abandon"});
    let r = step(&w, w.admin, &first_run, "status", abandon.clone()).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let open = open_tasks(&w).await;
    assert_eq!(open.len(), 1, "{open:?}");
    assert_ne!(id(&open[0]), first);
    // Without another one it is free again.
    let (second, second_run) = start().await;
    let r = step(&w, w.admin, &second_run, "status", abandon).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let open = open_tasks(&w).await;
    assert_eq!(open.len(), 1, "{open:?}");
    assert_eq!(id(&open[0]), second);
    assert_eq!(open[0]["run_id"], Value::Null);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_single_task_that_was_moved_while_started_opens_again(pool: PgPool) {
    let w = checklist_world(&pool).await;
    let t = template(&w, "T", one_step(), None).await;
    let g = created(
        &w,
        "/trade/checklist-triggers",
        json!({"template_id": t, "name": "Once", "trigger_kind": "schedule",
               "starts_at": Utc::now() - Duration::hours(1)}),
    )
    .await;
    let task = open_tasks(&w).await.remove(0);
    let run = created(&w, "/trade/checklist-runs", json!({"task_id": task["id"]})).await;
    let moved = Utc::now() + Duration::days(2);
    let rule = format!("/trade/checklist-triggers/{}", id(&g));
    let r = change(&w, &rule, json!({"starts_at": moved})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    // The started task is still the only one.
    let open = open_tasks(&w).await;
    assert_eq!(open.len(), 1, "{open:?}");
    assert_eq!(open[0]["id"], task["id"]);

    let path = format!("/trade/checklist-runs/{}", id(&run));
    let answers = json!({"answers": [{"step_id": run["steps"][0]["id"], "checked": true}]});
    let r = step(&w, w.admin, &path, "answers", answers).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let r = step(&w, w.admin, &path, "status", json!({"action": "complete"})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let open = open_tasks(&w).await;
    assert_eq!(open.len(), 1, "{open:?}");
    assert_eq!(due(&open[0]).timestamp_micros(), moved.timestamp_micros());
    fill(&w, w.admin, id(&open[0])).await;
    assert_eq!(open_tasks(&w).await.len(), 0);
}
