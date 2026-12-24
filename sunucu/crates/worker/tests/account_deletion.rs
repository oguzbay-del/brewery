//! Scheduled account deletion contract (T2.31c): guarded DB functions and post-commit file retry.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod common;

use std::{
    collections::{HashMap, HashSet},
    sync::Mutex,
    time::Duration,
};

use common::{api_pool, seed, worker_pool};
use serde_json::Value;
use sqlx::PgPool;
use storage::{
    BoxFuture, Digest, ObjectMeta, ObjectStore, PresignedRequest, StorageError, StorageResult,
    UploadLimits,
};
use uuid::Uuid;

#[derive(Default)]
struct MemoryStore {
    objects: Mutex<HashMap<String, Vec<u8>>>,
    fail_once: Mutex<HashSet<String>>,
}

impl MemoryStore {
    fn insert(&self, key: &str, bytes: &[u8]) {
        self.objects
            .lock()
            .unwrap()
            .insert(key.to_owned(), bytes.to_vec());
    }

    fn fail_once(&self, key: &str) {
        self.fail_once.lock().unwrap().insert(key.to_owned());
    }

    fn contains(&self, key: &str) -> bool {
        self.objects.lock().unwrap().contains_key(key)
    }
}

impl ObjectStore for MemoryStore {
    fn presign_put(
        &self,
        _: &str,
        _: &UploadLimits,
        _: Duration,
    ) -> StorageResult<PresignedRequest> {
        Err(StorageError::Config("not supported".into()))
    }

    fn presign_get(&self, _: &str, _: Duration) -> StorageResult<PresignedRequest> {
        Err(StorageError::Config("not supported".into()))
    }

    fn head<'a>(&'a self, _: &'a str) -> BoxFuture<'a, StorageResult<Option<ObjectMeta>>> {
        Box::pin(async { Ok(None) })
    }

    fn digest<'a>(&'a self, _: &'a str, _: u64) -> BoxFuture<'a, StorageResult<Option<Digest>>> {
        Box::pin(async { Ok(None) })
    }

    fn put<'a>(
        &'a self,
        key: &'a str,
        _: &'a str,
        body: Vec<u8>,
    ) -> BoxFuture<'a, StorageResult<()>> {
        Box::pin(async move {
            self.objects.lock().unwrap().insert(key.to_owned(), body);
            Ok(())
        })
    }

    fn get<'a>(&'a self, key: &'a str, _: u64) -> BoxFuture<'a, StorageResult<Option<Vec<u8>>>> {
        Box::pin(async move { Ok(self.objects.lock().unwrap().get(key).cloned()) })
    }

    fn put_locked<'a>(
        &'a self,
        key: &'a str,
        _: &'a str,
        body: Vec<u8>,
        _: chrono::DateTime<chrono::Utc>,
    ) -> BoxFuture<'a, StorageResult<()>> {
        Box::pin(async move {
            self.objects.lock().unwrap().insert(key.to_owned(), body);
            Ok(())
        })
    }

    fn delete<'a>(&'a self, key: &'a str) -> BoxFuture<'a, StorageResult<()>> {
        Box::pin(async move {
            if self.fail_once.lock().unwrap().remove(key) {
                return Err(StorageError::Config(
                    "simulated object deletion failure".into(),
                ));
            }
            self.objects.lock().unwrap().remove(key);
            Ok(())
        })
    }

    fn ensure_bucket(&self) -> BoxFuture<'_, StorageResult<()>> {
        Box::pin(async { Ok(()) })
    }
}

async fn create_due_request(base: &PgPool, user_id: Uuid) -> Uuid {
    let api = api_pool(base).await;
    let mut tx = db::begin(
        &api,
        &db::DbContext {
            user_id: Some(user_id),
            workspace_id: None,
            actor_kind: db::ActorKind::User,
        },
    )
    .await
    .unwrap();
    let request = db::request_account_deletion(&mut tx, 30).await.unwrap();
    tx.commit().await.unwrap();
    sqlx::query(
        "UPDATE account_deletion_requests
         SET requested_at = now() - interval '2 seconds',
             purge_at = now() - interval '1 second'
         WHERE id = $1",
    )
    .bind(request.id)
    .execute(base)
    .await
    .unwrap();
    request.id
}

async fn create_business_workspace(
    base: &PgPool,
    user_id: Uuid,
    owner: bool,
) -> (Uuid, Uuid, Uuid) {
    let workspace_id = Uuid::now_v7();
    let member_id = Uuid::now_v7();
    let recipe_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO workspaces (id, name, mode, region, country, time_zone, support_pseudonym,
                                 created_by, updated_by)
         VALUES ($1, 'Business', 'business', 'us', 'US', 'America/New_York', $2, $3, $3)",
    )
    .bind(workspace_id)
    .bind(format!("pseudonym-{workspace_id}"))
    .bind(user_id)
    .execute(base)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO workspace_members (id, workspace_id, user_id, created_by, updated_by)
         VALUES ($1, $2, $3, $3, $3)",
    )
    .bind(member_id)
    .bind(workspace_id)
    .bind(user_id)
    .execute(base)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO recipes (id, workspace_id, name, created_by, updated_by)
         VALUES ($1, $2, 'Business recipe', $3, $3)",
    )
    .bind(recipe_id)
    .bind(workspace_id)
    .bind(user_id)
    .execute(base)
    .await
    .unwrap();

    if owner {
        let role_id = Uuid::now_v7();
        sqlx::query("INSERT INTO roles (id, workspace_id, name) VALUES ($1, $2, 'owner')")
            .bind(role_id)
            .bind(workspace_id)
            .execute(base)
            .await
            .unwrap();
        sqlx::query(
            "INSERT INTO role_permissions (workspace_id, role_id, permission, created_by)
             VALUES ($1, $2, 'users.manage', $3)",
        )
        .bind(workspace_id)
        .bind(role_id)
        .bind(user_id)
        .execute(base)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO role_assignments (id, workspace_id, member_id, role_id, created_by, updated_by)
             VALUES ($1, $2, $3, $4, $5, $5)",
        )
        .bind(Uuid::now_v7())
        .bind(workspace_id)
        .bind(member_id)
        .bind(role_id)
        .bind(user_id)
        .execute(base)
        .await
        .unwrap();
    }
    (workspace_id, member_id, recipe_id)
}

async fn create_export_object(base: &PgPool, workspace_id: Uuid) -> String {
    let key = format!("{workspace_id}/exports/private.zip");
    sqlx::query(
        "INSERT INTO export_jobs (id, workspace_id, scope, format, params, status, result_object_key)
         VALUES ($1, $2, 'workspace', 'zip', '{}'::jsonb, 'done', $3)",
    )
    .bind(Uuid::now_v7())
    .bind(workspace_id)
    .bind(&key)
    .execute(base)
    .await
    .unwrap();
    key
}

async fn run_worker(base: &PgPool, store: Option<&dyn ObjectStore>) {
    let worker = worker_pool(base).await;
    worker::maintenance::tick_with_files(&worker, None, store).await;
}

async fn maintenance_detail(base: &PgPool) -> String {
    sqlx::query_scalar::<_, String>(
        "SELECT last_detail FROM maintenance_runs WHERE job = 'account-deletion-purge'",
    )
    .fetch_optional(base)
    .await
    .unwrap_or_default()
    .unwrap_or_else(|| "<no maintenance detail>".to_owned())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn due_deletion_purges_home_and_disables_business_membership_without_erasing_attribution(
    base: PgPool,
) {
    let s = seed(&base).await;
    let (business_ws, member_id, recipe_id) = create_business_workspace(&base, s.user, false).await;
    let object_key = create_export_object(&base, s.ws).await;
    let request_id = create_due_request(&base, s.user).await;
    let store = MemoryStore::default();
    store.insert(&object_key, b"private-home-export");

    run_worker(&base, Some(&store)).await;

    let status: String =
        sqlx::query_scalar("SELECT status FROM account_deletion_requests WHERE id = $1")
            .bind(request_id)
            .fetch_one(&base)
            .await
            .unwrap();
    assert_eq!(status, "done");

    let home_exists: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM workspaces WHERE id = $1)")
            .bind(s.ws)
            .fetch_one(&base)
            .await
            .unwrap();
    assert!(
        !home_exists,
        "maintenance detail: {}",
        maintenance_detail(&base).await
    );
    let tombstones: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM workspace_tombstones WHERE former_workspace_id = $1",
    )
    .bind(s.ws)
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!(tombstones, 1);
    assert!(!store.contains(&object_key));

    let (member_status, member_deleted_at): (String, Option<chrono::DateTime<chrono::Utc>>) =
        sqlx::query_as("SELECT status, deleted_at FROM workspace_members WHERE id = $1")
            .bind(member_id)
            .fetch_one(&base)
            .await
            .unwrap();
    assert_eq!(member_status, "disabled");
    assert!(member_deleted_at.is_some());

    let (recipe_created_by, recipe_updated_by): (Option<Uuid>, Option<Uuid>) =
        sqlx::query_as("SELECT created_by, updated_by FROM recipes WHERE id = $1")
            .bind(recipe_id)
            .fetch_one(&base)
            .await
            .unwrap();
    assert_eq!(recipe_created_by, Some(s.user));
    assert_eq!(recipe_updated_by, Some(s.user));

    let (workspace_created_by, workspace_updated_by): (Option<Uuid>, Option<Uuid>) =
        sqlx::query_as("SELECT created_by, updated_by FROM workspaces WHERE id = $1")
            .bind(business_ws)
            .fetch_one(&base)
            .await
            .unwrap();
    assert_eq!(workspace_created_by, Some(s.user));
    assert_eq!(workspace_updated_by, Some(s.user));

    let deleted_at: Option<chrono::DateTime<chrono::Utc>> =
        sqlx::query_scalar("SELECT deleted_at FROM users WHERE id = $1")
            .bind(s.user)
            .fetch_one(&base)
            .await
            .unwrap();
    assert!(deleted_at.is_some());

    let mut conn = base.acquire().await.unwrap();
    let chain = db::verify_chain(&mut conn, business_ws).await.unwrap();
    assert!(chain.is_ok(), "{chain:?}");

    let runs: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM maintenance_runs WHERE job = 'account-deletion-purge'",
    )
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!(runs, 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn last_owner_stays_pending_and_worker_continues_with_the_next_due_user(base: PgPool) {
    let owner = seed(&base).await;
    let next_user = seed(&base).await;
    let (business_ws, owner_member, _) = create_business_workspace(&base, owner.user, true).await;
    let owner_request = create_due_request(&base, owner.user).await;
    let next_request = create_due_request(&base, next_user.user).await;

    run_worker(&base, None).await;

    let owner_status: String =
        sqlx::query_scalar("SELECT status FROM account_deletion_requests WHERE id = $1")
            .bind(owner_request)
            .fetch_one(&base)
            .await
            .unwrap();
    assert_eq!(
        owner_status,
        "pending",
        "maintenance detail: {}",
        maintenance_detail(&base).await
    );
    let (member_status, member_deleted_at): (String, Option<chrono::DateTime<chrono::Utc>>) =
        sqlx::query_as("SELECT status, deleted_at FROM workspace_members WHERE id = $1")
            .bind(owner_member)
            .fetch_one(&base)
            .await
            .unwrap();
    assert_eq!(member_status, "active");
    assert!(member_deleted_at.is_none());
    let owner_home_exists: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM workspaces WHERE id = $1)")
            .bind(owner.ws)
            .fetch_one(&base)
            .await
            .unwrap();
    assert!(owner_home_exists);

    let next_status: String =
        sqlx::query_scalar("SELECT status FROM account_deletion_requests WHERE id = $1")
            .bind(next_request)
            .fetch_one(&base)
            .await
            .unwrap();
    assert_eq!(next_status, "done");
    let next_home_exists: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM workspaces WHERE id = $1)")
            .bind(next_user.ws)
            .fetch_one(&base)
            .await
            .unwrap();
    assert!(!next_home_exists);

    let detail: String = sqlx::query_scalar(
        "SELECT last_detail FROM maintenance_runs WHERE job = 'account-deletion-purge'",
    )
    .fetch_one(&base)
    .await
    .unwrap();
    let value: Value = serde_json::from_str(&detail).unwrap();
    assert_eq!(
        value["failed_users"][0]["code"].as_str(),
        Some("last_owner")
    );
    let business_exists: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM workspaces WHERE id = $1)")
            .bind(business_ws)
            .fetch_one(&base)
            .await
            .unwrap();
    assert!(business_exists);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn failed_object_delete_is_recorded_and_retried_on_the_next_run(base: PgPool) {
    let s = seed(&base).await;
    let object_key = create_export_object(&base, s.ws).await;
    let request_id = create_due_request(&base, s.user).await;
    let store = MemoryStore::default();
    store.insert(&object_key, b"private-home-export");
    store.fail_once(&object_key);

    run_worker(&base, Some(&store)).await;

    let status: String =
        sqlx::query_scalar("SELECT status FROM account_deletion_requests WHERE id = $1")
            .bind(request_id)
            .fetch_one(&base)
            .await
            .unwrap();
    assert_eq!(status, "done");
    assert!(store.contains(&object_key));

    let detail: String = sqlx::query_scalar(
        "SELECT last_detail FROM maintenance_runs WHERE job = 'account-deletion-purge'",
    )
    .fetch_one(&base)
    .await
    .unwrap();
    let value: Value = serde_json::from_str(&detail).unwrap();
    assert!(
        value["pending_object_keys"]
            .as_array()
            .unwrap()
            .iter()
            .any(|key| key.as_str() == Some(&object_key)),
        "maintenance detail: {detail}"
    );

    sqlx::query(
        "UPDATE maintenance_runs SET last_started_at = to_timestamp(0)
         WHERE job = 'account-deletion-purge'",
    )
    .execute(&base)
    .await
    .unwrap();
    run_worker(&base, Some(&store)).await;
    assert!(!store.contains(&object_key));

    let detail: String = sqlx::query_scalar(
        "SELECT last_detail FROM maintenance_runs WHERE job = 'account-deletion-purge'",
    )
    .fetch_one(&base)
    .await
    .unwrap();
    let value: Value = serde_json::from_str(&detail).unwrap();
    assert_eq!(value["pending_object_keys"].as_array().unwrap().len(), 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn worker_functions_are_not_callable_by_api_and_require_a_due_request(base: PgPool) {
    let s = seed(&base).await;
    let api = api_pool(&base).await;
    let denied = sqlx::query("SELECT * FROM account_deletion_memberships($1)")
        .bind(s.user)
        .fetch_all(&api)
        .await;
    assert!(
        denied.is_err(),
        "app_api must not execute worker-only functions"
    );

    let worker = worker_pool(&base).await;
    let mut tx = worker.begin().await.unwrap();
    let not_due = db::account_deletion_memberships(&mut tx, s.user).await;
    assert!(
        not_due.is_err(),
        "a user without a due request must be refused"
    );
    tx.rollback().await.unwrap();
}

/// Adds `user` to `ws` without a role.
async fn add_member(base: &PgPool, ws: Uuid, user: Uuid, status: &str) -> Uuid {
    let member_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO workspace_members (id, workspace_id, user_id, status, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $3, $3)",
    )
    .bind(member_id)
    .bind(ws)
    .bind(user)
    .bind(status)
    .execute(base)
    .await
    .unwrap();
    member_id
}

/// The workspaces of `list` that still exist.
async fn existing(base: &PgPool, list: &[Uuid]) -> Vec<Uuid> {
    sqlx::query_scalar("SELECT id FROM workspaces WHERE id = ANY($1) ORDER BY id")
        .bind(list.to_vec())
        .fetch_all(base)
        .await
        .unwrap()
}

async fn request_status(base: &PgPool, id: Uuid) -> String {
    sqlx::query_scalar("SELECT status FROM account_deletion_requests WHERE id = $1")
        .bind(id)
        .fetch_one(base)
        .await
        .unwrap()
}

/// E58: a Business workspace with staff can become a Home workspace. The account deletion of one
/// member must not purge the records of the others.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn deletion_of_one_member_keeps_a_home_workspace_that_others_use(base: PgPool) {
    let owner = seed(&base).await;
    let leaver = seed(&base).await;
    let member_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO workspace_members (id, workspace_id, user_id, created_by, updated_by)
         VALUES ($1, $2, $3, $3, $3)",
    )
    .bind(member_id)
    .bind(owner.ws)
    .bind(leaver.user)
    .execute(&base)
    .await
    .unwrap();
    create_due_request(&base, leaver.user).await;

    run_worker(&base, None).await;

    let left: Vec<Uuid> = sqlx::query_scalar("SELECT id FROM workspaces WHERE id = ANY($1)")
        .bind(vec![owner.ws, leaver.ws])
        .fetch_all(&base)
        .await
        .unwrap();
    assert_eq!(
        left,
        vec![owner.ws],
        "maintenance detail: {}",
        maintenance_detail(&base).await
    );
    let status: String = sqlx::query_scalar("SELECT status FROM workspace_members WHERE id = $1")
        .bind(member_id)
        .fetch_one(&base)
        .await
        .unwrap();
    assert_eq!(status, "disabled");
}

/// E58: the only administrator of a Business workspace changes it to Home and deletes the
/// account. The staff must not stay without an administrator.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_only_administrator_of_a_home_workspace_with_members_stays(base: PgPool) {
    let owner = seed(&base).await;
    let staff = seed(&base).await;
    let (ws, owner_member, _) = create_business_workspace(&base, owner.user, true).await;
    let staff_member = add_member(&base, ws, staff.user, "active").await;
    sqlx::query("UPDATE workspaces SET mode = 'home' WHERE id = $1")
        .bind(ws)
        .execute(&base)
        .await
        .unwrap();
    let request = create_due_request(&base, owner.user).await;

    run_worker(&base, None).await;

    let detail: Value = serde_json::from_str(&maintenance_detail(&base).await).unwrap();
    assert_eq!(
        detail["failed_users"][0]["code"].as_str(),
        Some("last_owner"),
        "{detail}"
    );
    assert_eq!(request_status(&base, request).await, "pending");
    // Nothing of the transaction stays: the own Home workspace is there too.
    assert_eq!(existing(&base, &[ws, owner.ws]).await.len(), 2);

    // A second administrator takes over; the next run finishes the deletion.
    sqlx::query(
        "INSERT INTO role_assignments (id, workspace_id, member_id, role_id)
         SELECT $1, workspace_id, $2, role_id FROM role_assignments WHERE member_id = $3",
    )
    .bind(Uuid::now_v7())
    .bind(staff_member)
    .bind(owner_member)
    .execute(&base)
    .await
    .unwrap();
    sqlx::query(
        "UPDATE maintenance_runs SET last_started_at = to_timestamp(0)
         WHERE job = 'account-deletion-purge'",
    )
    .execute(&base)
    .await
    .unwrap();
    run_worker(&base, None).await;
    assert_eq!(
        request_status(&base, request).await,
        "done",
        "maintenance detail: {}",
        maintenance_detail(&base).await
    );
    assert_eq!(existing(&base, &[ws, owner.ws]).await, vec![ws]);
}

/// Only active members count: a disabled one does not keep the workspace of the owner, and the
/// deletion of a disabled one does not purge the workspace.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_disabled_member_neither_keeps_nor_purges_a_home_workspace(base: PgPool) {
    let owner = seed(&base).await;
    let former = seed(&base).await;
    let member_id = add_member(&base, owner.ws, former.user, "disabled").await;
    let second = add_member(&base, former.ws, owner.user, "disabled").await;

    // The former member leaves first: the workspace of the owner stays, the membership closes.
    let first = create_due_request(&base, former.user).await;
    run_worker(&base, None).await;
    assert_eq!(request_status(&base, first).await, "done");
    assert_eq!(
        existing(&base, &[owner.ws, former.ws]).await,
        vec![owner.ws],
        "maintenance detail: {}",
        maintenance_detail(&base).await
    );
    let closed: bool =
        sqlx::query_scalar("SELECT deleted_at IS NOT NULL FROM workspace_members WHERE id = $1")
            .bind(member_id)
            .fetch_one(&base)
            .await
            .unwrap();
    assert!(closed);
    let gone: i64 = sqlx::query_scalar("SELECT count(*) FROM workspace_members WHERE id = $1")
        .bind(second)
        .fetch_one(&base)
        .await
        .unwrap();
    assert_eq!(gone, 0);

    // A disabled member who is not deleted does not keep the workspace of the owner.
    let other = seed(&base).await;
    add_member(&base, owner.ws, other.user, "disabled").await;
    let last = create_due_request(&base, owner.user).await;
    sqlx::query(
        "UPDATE maintenance_runs SET last_started_at = to_timestamp(0)
         WHERE job = 'account-deletion-purge'",
    )
    .execute(&base)
    .await
    .unwrap();
    run_worker(&base, None).await;
    assert_eq!(request_status(&base, last).await, "done");
    assert_eq!(existing(&base, &[owner.ws]).await, Vec::<Uuid>::new());
}
