//! Export jobs (T2.26): the worker builds the files from real rows, marks the job done with an
//! expiry time and later deletes the expired files. Needs PostgreSQL (`DATABASE_URL`). The
//! object store is an in-memory implementation of `ObjectStore`.

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::too_many_lines,
    clippy::float_cmp
)]

use std::{collections::HashMap, sync::Mutex, time::Duration};

use sqlx::{PgPool, postgres::PgPoolOptions, types::Uuid};
use storage::{
    BoxFuture, Digest, ObjectMeta, ObjectStore, PresignedRequest, StorageError, StorageResult,
    UploadLimits,
};

#[derive(Default)]
struct MemoryStore {
    objects: Mutex<HashMap<String, Vec<u8>>>,
    fail_writes: Mutex<bool>,
}

impl MemoryStore {
    fn get_bytes(&self, key: &str) -> Option<Vec<u8>> {
        self.objects.lock().unwrap().get(key).cloned()
    }

    fn insert_bytes(&self, key: &str, bytes: &[u8]) {
        self.objects
            .lock()
            .unwrap()
            .insert(key.to_owned(), bytes.to_vec());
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
            if *self.fail_writes.lock().unwrap() {
                return Err(StorageError::Config("injected export write failure".into()));
            }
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
            self.objects.lock().unwrap().remove(key);
            Ok(())
        })
    }
    fn ensure_bucket(&self) -> BoxFuture<'_, StorageResult<()>> {
        Box::pin(async { Ok(()) })
    }
}

async fn worker_pool(base: &PgPool) -> PgPool {
    PgPoolOptions::new()
        .max_connections(4)
        .after_connect(|conn, _| {
            Box::pin(async move {
                sqlx::query("SET ROLE app_worker").execute(conn).await?;
                Ok(())
            })
        })
        .connect_with((*base.connect_options()).clone())
        .await
        .unwrap()
}

struct Seed {
    ws: Uuid,
    user: Uuid,
    recipe: Uuid,
    batch: Uuid,
}

async fn exec(base: &PgPool, sql: &'static str, binds: &[Uuid]) {
    let mut q = sqlx::query(sql);
    for b in binds {
        q = q.bind(*b);
    }
    q.execute(base).await.unwrap();
}

/// A workspace with one published recipe, one batch and measurements in two years. The batch
/// name tries a formula injection.
async fn seed(base: &PgPool) -> Seed {
    let ws = Uuid::now_v7();
    let user = Uuid::now_v7();
    let (recipe, version, batch) = (Uuid::now_v7(), Uuid::now_v7(), Uuid::now_v7());
    exec(
        base,
        "INSERT INTO workspaces (id, name, mode, region, country, time_zone, support_pseudonym)
         VALUES ($1, 'W', 'home', 'us', 'US', 'America/New_York', 'pseudonym-' || $1::text)",
        &[ws],
    )
    .await;
    exec(
        base,
        "INSERT INTO users (id, display_name) VALUES ($1, 'T')",
        &[user],
    )
    .await;
    exec(
        base,
        "INSERT INTO recipes (id, workspace_id, name, notes) VALUES ($1, $2, 'Export Pale', 'a, b')",
        &[recipe, ws],
    )
    .await;
    exec(
        base,
        "INSERT INTO recipe_versions (id, workspace_id, recipe_id, number, status, batch_volume_l,
            efficiency_pct, target_og_sg)
         VALUES ($1, $2, $3, 1, 'draft', 20, 72, 1.050)",
        &[version, ws, recipe],
    )
    .await;
    exec(
        base,
        "INSERT INTO recipe_fermentables (id, workspace_id, recipe_version_id, position, name,
            amount_kg, grain_type, yield_pct) VALUES (gen_random_uuid(), $2, $1, 0, 'Pale malt',
            4.5, 'grain', 80)",
        &[version, ws],
    )
    .await;
    exec(
        base,
        "INSERT INTO recipe_hops (id, workspace_id, recipe_version_id, position, name, amount_kg,
            alpha_pct, form, usage, time_min) VALUES (gen_random_uuid(), $2, $1, 0, 'Cascade',
            0.03, 5.5, 'pellet', 'boil', 60)",
        &[version, ws],
    )
    .await;
    // Publish after the lines exist (a published version is immutable).
    exec(
        base,
        "UPDATE recipe_versions SET status = 'approved', approved_by = $2, approved_at = now() WHERE id = $1",
        &[version, user],
    )
    .await;
    exec(
        base,
        "UPDATE recipes SET approved_version_id = $2 WHERE id = $1",
        &[recipe, version],
    )
    .await;
    exec(
        base,
        "INSERT INTO batches (id, workspace_id, code, name, recipe_version_id)
         VALUES ($1, $2, 'B-0001', '=HYPERLINK(\"http://x\")', $3)",
        &[batch, ws, version],
    )
    .await;
    sqlx::query("SELECT create_measurement_partition('2027-12-01'), create_measurement_partition('2028-01-01')")
        .execute(base)
        .await
        .unwrap();
    for (at, v) in [
        ("2027-12-20T10:00:00Z", 1.050),
        ("2027-12-25T10:00:00Z", 1.030),
        ("2028-01-05T10:00:00Z", 1.012),
    ] {
        sqlx::query(
            "INSERT INTO measurements (id, workspace_id, batch_id, kind, value, measured_at, source)
             VALUES (gen_random_uuid(), $1, $2, 'sg', $3, $4::timestamptz, 'manual')",
        )
        .bind(ws)
        .bind(batch)
        .bind(v)
        .bind(at)
        .execute(base)
        .await
        .unwrap();
    }
    Seed {
        ws,
        user,
        recipe,
        batch,
    }
}

async fn queue(
    base: &PgPool,
    s: &Seed,
    scope: &str,
    scope_id: Option<Uuid>,
    format: &str,
    params: serde_json::Value,
) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO export_jobs (id, workspace_id, scope, scope_id, format, params)
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(id)
    .bind(s.ws)
    .bind(scope)
    .bind(scope_id)
    .bind(format)
    .bind(params)
    .execute(base)
    .await
    .unwrap();
    id
}

async fn status(base: &PgPool, id: Uuid) -> (String, Option<String>) {
    sqlx::query_as("SELECT status, result_object_key FROM export_jobs WHERE id = $1")
        .bind(id)
        .fetch_one(base)
        .await
        .unwrap()
}

fn contains(haystack: &[u8], needle: &str) -> bool {
    haystack
        .windows(needle.len())
        .any(|w| w == needle.as_bytes())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn recipe_export_round_trips_through_beerjson(base: PgPool) {
    let s = seed(&base).await;
    let pool = worker_pool(&base).await;
    let store = MemoryStore::default();
    let job = queue(
        &base,
        &s,
        "recipe",
        Some(s.recipe),
        "beerjson",
        serde_json::json!({}),
    )
    .await;
    let xml = queue(
        &base,
        &s,
        "recipe",
        Some(s.recipe),
        "beerxml",
        serde_json::json!({}),
    )
    .await;
    assert_eq!(worker::export::run_pending(&pool, &store).await.unwrap(), 2);
    let (st, key) = status(&base, job).await;
    assert_eq!(st, "done");
    let bytes = store.get_bytes(&key.unwrap()).unwrap();
    let doc = interchange::beerjson::parse(&bytes).unwrap();
    assert_eq!(doc.recipes[0].name, "Export Pale");
    assert_eq!(doc.recipes[0].fermentables[0].amount_kg, 4.5);
    assert_eq!(doc.recipes[0].hops[0].name, "Cascade");
    assert_eq!(doc.recipes[0].source.og_sg, Some(1.05));
    let (_, key) = status(&base, xml).await;
    let doc = interchange::beerxml::parse(&store.get_bytes(&key.unwrap()).unwrap()).unwrap();
    assert_eq!(doc.recipes[0].hops[0].alpha_pct, Some(5.5));
    let expires: Option<chrono::DateTime<chrono::Utc>> =
        sqlx::query_scalar("SELECT expires_at FROM export_jobs WHERE id = $1")
            .bind(job)
            .fetch_one(&base)
            .await
            .unwrap();
    assert!(expires.unwrap() > chrono::Utc::now() + chrono::Duration::days(6));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn full_export_has_one_measurement_file_for_each_batch_and_year(base: PgPool) {
    let s = seed(&base).await;
    let pool = worker_pool(&base).await;
    let store = MemoryStore::default();
    let job = queue(&base, &s, "workspace", None, "zip", serde_json::json!({})).await;
    worker::export::run_pending(&pool, &store).await.unwrap();
    let (st, key) = status(&base, job).await;
    assert_eq!(
        st,
        "done",
        "{:?}",
        sqlx::query_scalar::<_, Option<String>>("SELECT error FROM export_jobs WHERE id = $1")
            .bind(job)
            .fetch_one(&base)
            .await
    );
    let zip = store.get_bytes(&key.unwrap()).unwrap();
    assert_eq!(&zip[..4], b"PK\x03\x04");
    for name in [
        "recipes.beerjson",
        "recipes.beerxml",
        "batches.csv",
        "stock_lots.csv",
        "equipment.json",
        "ingredients.json",
        "manifest.json",
        "measurements/B-0001-2027.csv",
        "measurements/B-0001-2028.csv",
    ] {
        assert!(contains(&zip, name), "{name} is missing");
    }
    // Stored without compression: the cells are readable. The formula is escaped.
    assert!(contains(&zip, "'=HYPERLINK"));
    assert!(!contains(&zip, ",=HYPERLINK"));
    assert!(contains(&zip, "2027-12-25T10:00:00+00:00,sg,1.03,manual,"));
    assert!(contains(&zip, "\"measurements\":3") || contains(&zip, "\"measurements\": 3"));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn full_export_includes_customer_data_and_document_photo_bytes_without_secrets(base: PgPool) {
    let s = seed(&base).await;
    let pool = worker_pool(&base).await;
    let store = MemoryStore::default();

    let water = Uuid::now_v7();
    let device = Uuid::now_v7();
    let request = Uuid::now_v7();
    let document = Uuid::now_v7();
    let file_attachment = Uuid::now_v7();
    let photo = Uuid::now_v7();
    let note_attachment = Uuid::now_v7();
    let retracted_message = Uuid::now_v7();
    let retracted_attachment = Uuid::now_v7();
    let document_bytes = b"SCANNED_DOCUMENT_BYTES";
    let file_bytes = b"ATTACHED_DOCUMENT_BYTES";
    let note_bytes = b"ATTACHED_NOTE_BYTES";
    let photo_bytes = b"PHOTO_BYTES";
    let retracted_bytes = b"RETRACTED_SUPPORT_ATTACHMENT_BYTES";
    store.insert_bytes("private/scanned-document", document_bytes);
    store.insert_bytes("private/file-attachment", file_bytes);
    store.insert_bytes("private/note-attachment", note_bytes);
    store.insert_bytes("private/photo-attachment", photo_bytes);
    store.insert_bytes("private/retracted-support-attachment", retracted_bytes);

    sqlx::query(
        "INSERT INTO water_profiles (id, workspace_id, name, kind)
         VALUES ($1, $2, 'Source water', 'source')",
    )
    .bind(water)
    .bind(s.ws)
    .execute(&base)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO devices (id, workspace_id, kind, name, ingest_key_hash)
         VALUES ($1, $2, 'ispindel', 'Fermenter sensor', decode(repeat('cd', 32), 'hex'))",
    )
    .bind(device)
    .bind(s.ws)
    .execute(&base)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO support_requests (id, workspace_id, topic, title)
         VALUES ($1, $2, 'export_help', 'Export question')",
    )
    .bind(request)
    .bind(s.ws)
    .execute(&base)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO support_messages (id, workspace_id, request_id, author_kind,
            author_user_id, body, visibility)
         VALUES (gen_random_uuid(), $1, $2, 'customer', $3, 'Customer-visible message', 'customer'),
                (gen_random_uuid(), $1, $2, 'system', NULL, 'INTERNAL_STAFF_NOTE', 'internal')",
    )
    .bind(s.ws)
    .bind(request)
    .bind(s.user)
    .execute(&base)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO support_messages (id, workspace_id, request_id, author_kind,
            author_user_id, body, visibility, retracted_at)
         VALUES ($1, $2, $3, 'customer', $4, 'RETRACTED_SECRET_BODY', 'customer', now())",
    )
    .bind(retracted_message)
    .bind(s.ws)
    .bind(request)
    .bind(s.user)
    .execute(&base)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO attachments (id, workspace_id, kind, record_kind, record_id,
            object_key, content_type, size_bytes, sha256, caption)
         VALUES ($1, $2, 'file', 'support_message', $3,
            'private/retracted-support-attachment', 'text/plain', $4,
            decode(repeat('56', 32), 'hex'), 'retracted support attachment')",
    )
    .bind(retracted_attachment)
    .bind(s.ws)
    .bind(retracted_message)
    .bind(i64::try_from(retracted_bytes.len()).unwrap())
    .execute(&base)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO scanned_documents (id, workspace_id, batch_id, form_type, object_key,
            content_type, size_bytes, sha256)
         VALUES ($1, $2, $3, 'water_analysis', 'private/scanned-document',
            'application/pdf', $4, decode(repeat('ab', 32), 'hex'))",
    )
    .bind(document)
    .bind(s.ws)
    .bind(s.batch)
    .bind(i64::try_from(document_bytes.len()).unwrap())
    .execute(&base)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO attachments (id, workspace_id, kind, record_kind, record_id,
            object_key, content_type, size_bytes, sha256, caption)
         VALUES ($1, $2, 'file', 'batch', $3, 'private/file-attachment',
                 'application/pdf', $4, decode(repeat('ef', 32), 'hex'), 'Recipe notes'),
                ($5, $2, 'photo', 'batch', $3, 'private/photo-attachment',
                 'image/jpeg', $6, decode(repeat('12', 32), 'hex'), 'Fermentation photo'),
                ($7, $2, 'note', 'batch', $3, 'private/note-attachment',
                 'text/plain', $8, decode(repeat('34', 32), 'hex'), 'Brew log note')",
    )
    .bind(file_attachment)
    .bind(s.ws)
    .bind(s.batch)
    .bind(i64::try_from(file_bytes.len()).unwrap())
    .bind(photo)
    .bind(i64::try_from(photo_bytes.len()).unwrap())
    .bind(note_attachment)
    .bind(i64::try_from(note_bytes.len()).unwrap())
    .execute(&base)
    .await
    .unwrap();

    let job = queue(&base, &s, "workspace", None, "zip", serde_json::json!({})).await;
    worker::export::run_pending(&pool, &store).await.unwrap();
    let (st, key) = status(&base, job).await;
    assert_eq!(
        st,
        "done",
        "{:?}",
        sqlx::query_scalar::<_, Option<String>>("SELECT error FROM export_jobs WHERE id = $1")
            .bind(job)
            .fetch_one(&base)
            .await
            .unwrap()
    );
    let zip = store.get_bytes(&key.unwrap()).unwrap();

    for name in [
        "water_profiles.json",
        "devices.json",
        "support_requests.json",
        "documents.json",
        "photos.json",
    ] {
        assert!(contains(&zip, name), "{name} is missing");
    }
    let file_paths = [
        format!("files/documents/scanned-{document}"),
        format!("files/documents/attachment-{file_attachment}"),
        format!("files/documents/attachment-{note_attachment}"),
        format!("files/photos/{photo}"),
    ];
    for name in &file_paths {
        assert!(contains(&zip, name), "{name} is missing");
    }
    assert!(contains(&zip, "Customer-visible message"));
    assert!(!contains(&zip, "INTERNAL_STAFF_NOTE"));
    assert!(contains(&zip, &retracted_message.to_string()));
    assert!(!contains(&zip, "RETRACTED_SECRET_BODY"));
    assert!(!contains(&zip, "RETRACTED_SUPPORT_ATTACHMENT_BYTES"));
    assert!(!contains(
        &zip,
        &format!("attachment-{retracted_attachment}")
    ));
    assert!(contains(&zip, document_bytes_as_str(document_bytes)));
    assert!(contains(&zip, document_bytes_as_str(file_bytes)));
    assert!(contains(&zip, document_bytes_as_str(note_bytes)));
    assert!(contains(&zip, document_bytes_as_str(photo_bytes)));
    assert!(!contains(&zip, "private/scanned-document"));
    assert!(!contains(&zip, "private/file-attachment"));
    assert!(!contains(&zip, "private/note-attachment"));
    assert!(!contains(&zip, "private/photo-attachment"));
    assert!(!contains(&zip, &"cd".repeat(32)));
    for secret_field in [
        "ingest_key_hash",
        "provider_refresh_token_enc",
        "token_hash",
        "password",
    ] {
        assert!(!contains(&zip, secret_field), "{secret_field} leaked");
    }
    assert!(contains(&zip, "\"file_path\""));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn full_export_excludes_data_and_files_from_other_workspaces(base: PgPool) {
    let s = seed(&base).await;
    let pool = worker_pool(&base).await;
    let store = MemoryStore::default();
    let other_ws = Uuid::now_v7();
    let other_water = Uuid::now_v7();
    let other_device = Uuid::now_v7();
    let other_request = Uuid::now_v7();
    let other_document = Uuid::now_v7();
    let other_bytes = b"OTHER_WORKSPACE_FILE_BYTES";
    store.insert_bytes("private/other-workspace-file", other_bytes);

    sqlx::query(
        "INSERT INTO workspaces (id, name, mode, region, country, time_zone, support_pseudonym)
         VALUES ($1, 'Other workspace', 'home', 'us', 'US', 'America/New_York', 'other-' || $1::text)",
    )
    .bind(other_ws)
    .execute(&base)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO water_profiles (id, workspace_id, name, kind)
         VALUES ($1, $2, 'OTHER_WORKSPACE_WATER', 'source')",
    )
    .bind(other_water)
    .bind(other_ws)
    .execute(&base)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO devices (id, workspace_id, kind, name, ingest_key_hash)
         VALUES ($1, $2, 'ispindel', 'OTHER_WORKSPACE_DEVICE', decode(repeat('de', 32), 'hex'))",
    )
    .bind(other_device)
    .bind(other_ws)
    .execute(&base)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO support_requests (id, workspace_id, topic, title)
         VALUES ($1, $2, 'export_help', 'OTHER_WORKSPACE_SUPPORT_REQUEST')",
    )
    .bind(other_request)
    .bind(other_ws)
    .execute(&base)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO scanned_documents (id, workspace_id, form_type, object_key,
            content_type, size_bytes, sha256)
         VALUES ($1, $2, 'water_analysis', 'private/other-workspace-file',
            'application/pdf', $3, decode(repeat('ad', 32), 'hex'))",
    )
    .bind(other_document)
    .bind(other_ws)
    .bind(i64::try_from(other_bytes.len()).unwrap())
    .execute(&base)
    .await
    .unwrap();

    let job = queue(&base, &s, "workspace", None, "zip", serde_json::json!({})).await;
    worker::export::run_pending(&pool, &store).await.unwrap();
    let (st, key) = status(&base, job).await;
    assert_eq!(st, "done");
    let zip = store.get_bytes(&key.unwrap()).unwrap();

    for marker in [
        "OTHER_WORKSPACE_WATER",
        "OTHER_WORKSPACE_DEVICE",
        "OTHER_WORKSPACE_SUPPORT_REQUEST",
        "OTHER_WORKSPACE_FILE_BYTES",
    ] {
        assert!(!contains(&zip, marker), "{marker} leaked into the export");
    }
    assert!(!contains(&zip, &format!("scanned-{other_document}")));
    assert!(!contains(&zip, "private/other-workspace-file"));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn full_export_reports_too_large_through_workspace_builder(base: PgPool) {
    let s = seed(&base).await;
    let pool = worker_pool(&base).await;
    let store = MemoryStore::default();
    let mut tx = db::begin(
        &pool,
        &db::DbContext {
            user_id: None,
            workspace_id: Some(s.ws),
            actor_kind: db::ActorKind::System,
        },
    )
    .await
    .unwrap();

    let error = worker::export::build_workspace_with_limit(&mut tx, s.ws, &store, 16)
        .await
        .unwrap_err();
    assert!(error.to_string().contains("EXPORT_TOO_LARGE"));
}

fn document_bytes_as_str(bytes: &[u8]) -> &str {
    std::str::from_utf8(bytes).unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn batch_export_filters_by_time_range_and_failures_are_recorded(base: PgPool) {
    let s = seed(&base).await;
    let pool = worker_pool(&base).await;
    let store = MemoryStore::default();
    let job = queue(
        &base,
        &s,
        "batch",
        Some(s.batch),
        "csv",
        serde_json::json!({"from": "2027-12-21T00:00:00Z", "to": "2027-12-31T00:00:00Z"}),
    )
    .await;
    let missing = queue(
        &base,
        &s,
        "recipe",
        Some(Uuid::now_v7()),
        "beerjson",
        serde_json::json!({}),
    )
    .await;
    worker::export::run_pending(&pool, &store).await.unwrap();
    let (_, key) = status(&base, job).await;
    let text = String::from_utf8(store.get_bytes(&key.unwrap()).unwrap()).unwrap();
    assert_eq!(text.lines().count(), 2, "{text}");
    assert!(text.contains("1.03"));
    let (st, key) = status(&base, missing).await;
    assert_eq!(st, "failed");
    assert!(key.is_none());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn expired_files_are_deleted(base: PgPool) {
    let s = seed(&base).await;
    let pool = worker_pool(&base).await;
    let store = MemoryStore::default();
    let job = queue(
        &base,
        &s,
        "batch",
        Some(s.batch),
        "json",
        serde_json::json!({}),
    )
    .await;
    worker::export::run_pending(&pool, &store).await.unwrap();
    let (_, key) = status(&base, job).await;
    let key = key.unwrap();
    assert!(store.get_bytes(&key).is_some());
    assert_eq!(worker::export::expire(&pool, &store).await.unwrap(), 0);
    sqlx::query("UPDATE export_jobs SET expires_at = now() - interval '1 minute' WHERE id = $1")
        .bind(job)
        .execute(&base)
        .await
        .unwrap();
    assert_eq!(worker::export::expire(&pool, &store).await.unwrap(), 1);
    assert!(store.get_bytes(&key).is_none());
    assert_eq!(status(&base, job).await, ("expired".to_owned(), None));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn object_write_failure_marks_export_failed_and_new_request_succeeds(base: PgPool) {
    let s = seed(&base).await;
    let pool = worker_pool(&base).await;
    let store = MemoryStore::default();
    let foreign_key = format!("{}/exports/keep", Uuid::now_v7());
    store.insert_bytes(&foreign_key, b"another workspace's bytes");
    *store.fail_writes.lock().unwrap() = true;
    let failed = queue(
        &base,
        &s,
        "recipe",
        Some(s.recipe),
        "beerjson",
        serde_json::json!({}),
    )
    .await;
    worker::export::run_pending(&pool, &store).await.unwrap();
    assert_eq!(status(&base, failed).await, ("failed".to_owned(), None));
    let error: Option<String> = sqlx::query_scalar("SELECT error FROM export_jobs WHERE id = $1")
        .bind(failed)
        .fetch_one(&base)
        .await
        .unwrap();
    assert!(error.unwrap().contains("injected export write failure"));
    assert_eq!(store.objects.lock().unwrap().len(), 1);

    *store.fail_writes.lock().unwrap() = false;
    let retry = queue(
        &base,
        &s,
        "recipe",
        Some(s.recipe),
        "beerjson",
        serde_json::json!({}),
    )
    .await;
    assert_ne!(retry, failed);
    worker::export::run_pending(&pool, &store).await.unwrap();
    let (state, key) = status(&base, retry).await;
    assert_eq!(state, "done");
    let key = key.unwrap();
    assert!(key.starts_with(&format!("{}/", s.ws)));
    assert!(store.get_bytes(&key).is_some_and(|bytes| !bytes.is_empty()));
    assert_eq!(status(&base, failed).await, ("failed".to_owned(), None));
    assert_eq!(
        store.get_bytes(&foreign_key).unwrap(),
        b"another workspace's bytes"
    );
    assert_eq!(worker::export::run_pending(&pool, &store).await.unwrap(), 0);
}

/// Report run (#1602): the production summary counts the batches of the range by stage, adds
/// the volume (actual, else target; not cancelled) and writes the widgets and the file.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn report_run_builds_the_production_summary(base: PgPool) {
    let s = seed(&base).await;
    let pool = worker_pool(&base).await;
    let store = MemoryStore::default();
    let version: Uuid = sqlx::query_scalar("SELECT approved_version_id FROM recipes WHERE id = $1")
        .bind(s.recipe)
        .fetch_one(&base)
        .await
        .unwrap();
    // The seed batch has no dates: its day is its creation day (today), outside the range.
    for (code, stage, planned, started, target, actual) in [
        (
            "R-1",
            "completed",
            Some("2026-03-02"),
            Some("2026-03-05T12:00:00Z"),
            20.0,
            Some(18.5),
        ),
        ("R-2", "fermenting", Some("2026-03-10"), None, 25.0, None),
        ("R-3", "cancelled", Some("2026-03-12"), None, 30.0, None),
        // Started in the range in New York (01:00 UTC on 1 April is 31 March local).
        (
            "R-4",
            "brewing",
            None,
            Some("2026-04-01T01:00:00Z"),
            10.0,
            None,
        ),
        ("R-5", "planned", Some("2026-04-02"), None, 40.0, None),
    ] {
        sqlx::query(
            "INSERT INTO batches (id, workspace_id, code, recipe_version_id, stage, planned_date,
                started_at, target_volume_l, actual_volume_l)
             VALUES (gen_random_uuid(), $1, $2, $3, $4, $5::date, $6::timestamptz, $7, $8)",
        )
        .bind(s.ws)
        .bind(code)
        .bind(version)
        .bind(stage)
        .bind(planned)
        .bind(started)
        .bind(target)
        .bind(actual)
        .execute(&base)
        .await
        .unwrap();
    }
    let params = serde_json::json!({"definition_id": "production-summary",
        "parameters": {"from": "2026-03-01", "to": "2026-03-31"}});
    let json_job = queue(&base, &s, "report", None, "json", params.clone()).await;
    let csv_job = queue(&base, &s, "report", None, "csv", params).await;
    let bad = queue(
        &base,
        &s,
        "report",
        None,
        "json",
        serde_json::json!({"definition_id": "regulatory", "parameters": {}}),
    )
    .await;
    assert_eq!(worker::export::run_pending(&pool, &store).await.unwrap(), 3);

    let (st, key) = status(&base, json_job).await;
    assert_eq!(st, "done");
    let widgets: serde_json::Value =
        sqlx::query_scalar("SELECT result FROM export_jobs WHERE id = $1")
            .bind(json_job)
            .fetch_one(&base)
            .await
            .unwrap();
    assert_eq!(widgets[0]["id"], "batch_count");
    assert_eq!(widgets[0]["value"], 4);
    assert_eq!(widgets[1]["id"], "total_volume_l");
    assert_eq!(widgets[1]["value"], 18.5 + 25.0 + 10.0);
    let counts: Vec<(String, i64)> = widgets[2]["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| {
            (
                i["status"].as_str().unwrap().to_owned(),
                i["count"].as_i64().unwrap(),
            )
        })
        .collect();
    assert_eq!(
        counts,
        [
            ("planned", 0),
            ("brewing", 1),
            ("fermenting", 1),
            ("conditioning", 0),
            ("packaging", 0),
            ("completed", 1),
            ("cancelled", 1)
        ]
        .map(|(a, b)| (a.to_owned(), b))
    );
    let file: serde_json::Value =
        serde_json::from_slice(&store.get_bytes(&key.unwrap()).unwrap()).unwrap();
    assert_eq!(file["widgets"], widgets);

    let (st, key) = status(&base, csv_job).await;
    assert_eq!(st, "done");
    let csv = String::from_utf8(store.get_bytes(&key.unwrap()).unwrap()).unwrap();
    assert!(csv.starts_with("section,key,value"), "{csv}");
    assert!(csv.contains("summary,batch_count,4"), "{csv}");
    assert!(csv.contains("summary,total_volume_l,53.5"), "{csv}");
    assert!(csv.contains("status,cancelled,1"), "{csv}");

    let (st, _) = status(&base, bad).await;
    assert_eq!(st, "failed");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_ingredient_file_holds_no_search_columns(base: PgPool) {
    let s = seed(&base).await;
    sqlx::query(
        "INSERT INTO ingredients (id, workspace_id, kind, name, source)
         VALUES ($1, $2, 'misc', 'Own Coriander', 'user')",
    )
    .bind(Uuid::now_v7())
    .bind(s.ws)
    .execute(&base)
    .await
    .unwrap();
    let pool = worker_pool(&base).await;
    let store = MemoryStore::default();
    let job = queue(&base, &s, "workspace", None, "zip", serde_json::json!({})).await;
    worker::export::run_pending(&pool, &store).await.unwrap();
    let (_, key) = status(&base, job).await;
    let zip = store.get_bytes(&key.unwrap()).unwrap();
    assert!(contains(&zip, "Own Coriander"));
    for column in ["name_lower", "\"search\""] {
        assert!(!contains(&zip, column), "{column} is in the export");
    }
}
