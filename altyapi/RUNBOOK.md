# Operations runbook: backup, restore, DR and capacity

Status: draft for owner review. Work item: WP-06 (issue #916).

Rules for this document:

- Each value has a source. The source is a file path and a variable name, or a line.
- A value without a source is marked `to be verified`.
- This document holds no secrets, project IDs, real hostnames or prices.
- Production actions need owner approval. Do not start one from this document alone.

## 1. Scope and owners

This runbook covers the production (`canli`) and test (`test`) data services:

- Cloud SQL for PostgreSQL. Module: [`terraform/modules/gcp-sql`](terraform/modules/gcp-sql/main.tf).
- Memorystore for Redis. Module: `terraform/modules/gcp-redis`.
- NATS JetStream. Manifest: [`k8s/base/nats.yaml`](k8s/base/nats.yaml).
- Cloud Storage buckets. Module: [`terraform/modules/gcp-storage`](terraform/modules/gcp-storage/main.tf).

Owners:

- Claude decides the design, the RPO and RTO, and the approval of each production action. Source: `CLAUDE.md` (root), `gelistirme/ISLER.md`.
- The product owner approves every production action. Source: `belgeler/GRISTORA-PROJE-TALIMATLARI.md`, section "Kullanıcıya sorma" (to be verified).
- Copilot writes and maintains this document. It does not run production actions.

Environment layout:

- Environments are `dev`, `test` and `canli`. Source: `terraform/envs/` (directory names).
- `canli` runs in two regions: `us-east4` and `europe-west2`. Source: `terraform/envs/canli/variables.tf`, validation of `region_code` in `terraform/envs/canli/main.tf`.
- Each region has its own Terraform state prefix (`terraform/<env>/<region>`). Source: partial `backend "gcs"` block in `terraform/envs/canli/main.tf` and `.github/workflows/gcp-plan.yml` (state bucket not yet created).
- Deploy order, IAM roles and management scripts: [`GCP-HAZIRLIK.md`](GCP-HAZIRLIK.md), `scripts/`.

## 2. Cloud SQL: point-in-time restore

### 2.1 Settings in code

The `canli` environment calls the module with the default backup values. It does not set these variables. Source: `terraform/envs/canli/main.tf`, module `sql`.

| Setting | Variable | Default | Source |
|---|---|---|---|
| Daily backup start (UTC) | `backup_start_time` | `03:00` | `terraform/modules/gcp-sql/variables.tf` |
| Number of retained automatic backups | `backup_retention_count` | `14` | `terraform/modules/gcp-sql/variables.tf` |
| Point-in-time recovery (PITR) | `point_in_time_recovery_enabled` (fixed `true`) | `true` | `terraform/modules/gcp-sql/main.tf`, `backup_configuration` |
| Transaction log retention (days, 1 to 35) | `pitr_retention_days` | `7` | `terraform/modules/gcp-sql/variables.tf` |
| Deletion protection | `deletion_protection` | `true` | `terraform/modules/gcp-sql/variables.tf`; `terraform/envs/canli/variables.tf` |
| Availability | `availability_type` | `REGIONAL` | `terraform/envs/canli/variables.tf` (`sql_availability_type`) |
| PostgreSQL version | `database_version` | `POSTGRES_16` | `terraform/modules/gcp-sql/variables.tf` |
| Read replicas | `read_replica_count` | `1` in `canli` (`sql_read_replica_count`) | `terraform/envs/canli/variables.tf` |
| Customer-managed key | `kms_key_name` | `null` (Google-managed key) | `terraform/modules/gcp-sql/variables.tf` |

Rule for the restore window: the restore point must lie within `pitr_retention_days` (7 days by default). Source: `pitr_retention_days` description, "1-35 gün". Use a longer window only after an owner decision. Source: `to be verified` (owner decision).

### 2.2 Restore steps

A PITR restore creates a new instance. It does not change the existing instance. Source: `to be verified` (Google Cloud SQL documentation, "point-in-time recovery").

1. Stop the change. Record the time of the bad change in UTC. Source: `to be verified`.
2. Check that the restore point lies within the PITR window. Use the window in section 2.1.
3. Create a new instance from the primary instance at the restore time. The primary instance name is `<name_prefix>-canli-<region_code>-pg`. Source: `name = "${local.name}-pg"` in `terraform/envs/canli/main.tf`, where `local.name = "${var.name_prefix}-${local.environment}-${local.region_code}"`. Command form: `to be verified` (`gcloud sql instances clone` with `--point-in-time`).
4. Check the new instance. Run row counts and the latest-version checks on key tables. Source of table names: `sunucu/migrations/`. Checks: `to be verified` (owner defines the checks).
5. Point the application at the new instance only after owner approval. The application reads `DATABASE_URL` and `WORKER_DATABASE_URL` from the `demleme-dis-servisler` secret. Source: `altyapi/k8s/README.md`, section "Gizli bilgi".
6. Reconcile Terraform state after the cutover. The module names the primary instance `google_sql_database_instance.primary`. A new instance needs a state change. Source: `terraform/modules/gcp-sql/main.tf`. Method: `to be verified` (owner decides between `terraform state` and a new module call).
7. Rebuild or repoint the read replica. The replica depends on the primary. Source: `master_instance_name` in `terraform/modules/gcp-sql/main.tf`. Method: `to be verified`.
8. Keep the old instance until the owner approves its removal. The module sets `deletion_protection` to `true`. Source: `terraform/modules/gcp-sql/variables.tf`.

Database users: Cloud SQL IAM users come from `iam_service_accounts`. They are created on the new instance by Terraform. Source: `google_sql_user.iam` in `terraform/modules/gcp-sql/main.tf`. Check that the IAM grants exist on the new instance. Method: `to be verified`.

## 3. Memorystore (Redis) and NATS

### 3.1 Redis

What Redis holds. Source: `terraform/modules/gcp-redis/main.tf`, header comment ("yalnız önbellek, oturum ve hız sınırı sayaçları tutar; kaybolursa veri kaybı olmaz"). The header comment says data loss does not occur when Redis fails. The code is checked below.

| Data in Redis | Code | Behavior when Redis is missing |
|---|---|---|
| Session cache (5 minutes) | ADR-0009, section "Saklama"; code path: `to be verified` | Session is read from PostgreSQL (`sessions`). Source: `adr/0009-kimlik-oturum-yetki.md`, line 57. |
| Permission cache (`authz:{ws}:{member}:{authz_version}`, 300 s) | `adr/0009-kimlik-oturum-yetki.md`, line 260 | The query runs without cache. Source: same line. |
| Rate limit windows (one minute, per IP, user and workspace) | `sunucu/crates/api/src/ratelimit.rs`, lines 1 to 6 | Limit is not applied (fail open). Source: `ratelimit.rs` header. |
| Device PIN attempts (20 per minute per device) | `adr/0009-kimlik-oturum-yetki.md`, line 276 | Limit is off. Member PIN lock stays in PostgreSQL. Source: same line. |
| Calculation result cache | `sunucu/crates/api/src/engine.rs`, lines 1 to 11 | Result is read from `calc_results` or the engine is called. Source: `engine.rs` header. |
| Ingest device rate limit | `sunucu/crates/ingest/src/lib.rs`, line 153 | Limit is off (fail open). Source: same line. |

Impact summary:

- Login still works. Source: `adr/0009-kimlik-oturum-yetki.md`, line 28 ("Redis düşse de giriş çalışır").
- Rate limits and device PIN throttling stop. Abuse protection is weaker during the outage. Owner impact decision: `to be verified`.
- Login and permission checks read PostgreSQL more often. Load effect: `to be verified` (load test not found in repository).

Recovery: Redis holds no source-of-truth data. Recovery needs no restore. Source: `terraform/modules/gcp-redis/main.tf` header; code checks above. Redis persistence settings are not set in the module. Source: `terraform/modules/gcp-redis/main.tf` has no `persistence_config` block. Persistence behavior on failure: `to be verified`.

Redis settings in `canli`. Source: `terraform/envs/canli/main.tf`, module `redis`.

| Setting | Variable | Default | Source |
|---|---|---|---|
| Tier | `redis_tier` | `STANDARD_HA` | `terraform/envs/canli/variables.tf` |
| Memory (GB) | `redis_memory_size_gb` | `5` | `terraform/envs/canli/variables.tf` |
| Version | `redis_version` | `REDIS_7_2` | `terraform/modules/gcp-redis/variables.tf` |
| Auth | `auth_enabled` (fixed `true`) | `true` | `terraform/modules/gcp-redis/main.tf` |
| Transit encryption | `transit_encryption_mode` (fixed) | `SERVER_AUTHENTICATION` | `terraform/modules/gcp-redis/main.tf` |

The AUTH string goes to Secret Manager. It is not printed as output. Source: `output "auth_string"` in `terraform/modules/gcp-redis/outputs.tf`.

### 3.2 NATS JetStream

What NATS holds:

- The `EVENTS` stream holds outbox events. The stream is file storage with one replica. Source: `sunucu/crates/events/src/lib.rs`, `ensure_streams` (lines 68 to 76) and the worker call `events::ensure_streams(&js, 1)` in `sunucu/crates/worker/src/background.rs`, line 79.
- The `EVENTS` stream keeps events for one hour. Source: `RETENTION` in `sunucu/crates/events/src/lib.rs`, line 34.
- The `EVENTS_DLQ` stream keeps failed events for 30 days. Source: `DLQ_RETENTION` in `sunucu/crates/events/src/lib.rs`, line 36.
- The system of record is PostgreSQL table `outbox`. Source: `sunucu/migrations/0006_denetim_ve_altyapi.sql`, lines 115 to 122.
- Published outbox rows are deleted after 24 hours. Source: `keep_published` in `sunucu/crates/events/src/relay.rs`, `RelayConfig::default`.
- Consumers record handled events in `processed_events`. Source: `sunucu/migrations/0050_islenmis_olaylar.sql`.

NATS in Kubernetes:

- One replica. Source: `replicas: 1` in `altyapi/k8s/base/nats.yaml`.
- The data volume is 1 GiB per pod. Source: `volumeClaimTemplates` in `altyapi/k8s/base/nats.yaml`.
- The store directory is `/data` with `-sd /data` and `-js`. Source: `args` in `altyapi/k8s/base/nats.yaml`.
- Clustering (three nodes) is a separate task. Source: `altyapi/k8s/base/nats.yaml`, first comment line, and `altyapi/k8s/README.md`, section "Bilinen sınırlar" (to be verified).

Impact of NATS failure:

- The relay cannot publish. Rows stay in `outbox` with `published_at` set to NULL. Source: `sunucu/crates/events/src/relay.rs`, `published_at IS NULL` query and retry with back-off (`backoff`, `max_backoff`). Writes to the database still commit. Source: `sunucu/crates/db/src/outbox.rs`, module header.
- After NATS returns, the relay publishes the backlog in order. Source: `relay.rs` module header.
- Lost NATS data (PVC loss) loses events that were already published and not yet consumed. The relay does not send marked rows again. Recovery: clients re-read records. Source: `sunucu/crates/events/src/relay.rs` header ("events are notifications carrying record versions, so clients re-read"). Owner decision on re-publishing published rows: `to be verified`.
- A single NATS pod has no failover. Recovery time after pod loss: `to be verified`.

## 4. Object storage

Module: `terraform/modules/gcp-storage/main.tf`. Bucket names come from `name_prefix` with suffixes `-objects`, `-audit` and `-digest`. Source: `terraform/modules/gcp-storage/main.tf`. The `canli` name prefix is built from the project ID and region code. Source: `name_prefix` in `terraform/envs/canli/main.tf`. The project ID does not appear in this document.

| Bucket | Purpose | Settings | Source |
|---|---|---|---|
| Objects (`-objects`) | Scanned papers, photos, PDFs, exports; access by short-lived signed URL | Standard class; uniform access; public access prevention `enforced`; versioning on; `force_destroy` from `storage_force_destroy` (`false` in `canli`) | `terraform/modules/gcp-storage/main.tf`; `terraform/envs/canli/variables.tf` |
| Audit (`-audit`) | Business-mode audit archive | Versioning on; retention policy `audit_retention_days`; lock only if `audit_retention_locked` is `true`; `force_destroy` `false` | `terraform/modules/gcp-storage/main.tf`, `variables.tf` |
| Digest (`-digest`) | Audit chain digests (`S3_DIGEST_BUCKET`) | Versioning on; 400-day retention (fixed in code); lock only if `digest_retention_locked` is `true` | `terraform/modules/gcp-storage/main.tf`; `outputs.tf` |

Key points:

- The objects bucket deletes old versions after `noncurrent_version_retention_days` (default `30`). Source: `lifecycle_rule` in `terraform/modules/gcp-storage/main.tf`; `variables.tf`.
- A locked retention policy cannot be removed or shortened. Source: `retention_policy` block and `is_locked` in `terraform/modules/gcp-storage/main.tf`. Owner decision before any lock: `to be verified`.
- Audit retention in `canli` is `audit_retention_days` = `2555` by default. Source: `terraform/envs/canli/variables.tf`. The legal basis for this value: `to be verified` (owner).
- Customer-managed key: `kms_key_name` (default `null`). Source: `terraform/modules/gcp-storage/variables.tf`.
- Browser uploads need `storage_cors_origins`. Source: `terraform/envs/canli/variables.tf`; `cors` block in `terraform/modules/gcp-storage/main.tf`.
- The application reads the S3 endpoint from `S3_ENDPOINT` and `S3_PUBLIC_ENDPOINT`. Source: `altyapi/k8s/README.md`, section "Servis ayarları". How the endpoint maps to Cloud Storage: `to be verified`.

Restore for objects: versioning keeps old versions for `noncurrent_version_retention_days`. Restore a deleted or changed object from an earlier version. Command form: `to be verified`. Owner approves each restore.

## 5. Disaster recovery

| Target | Value | Status |
|---|---|---|
| Recovery point objective (RPO) | to be verified by owner | placeholder |
| Recovery time objective (RTO) | to be verified by owner | placeholder |

Known facts used for the DR design:

- Cloud SQL availability is set by `availability_type` (`REGIONAL` in `canli`). Source: `terraform/modules/gcp-sql/main.tf`. Cross-region backup copy: `to be verified`.
- The second `canli` region has its own module set. Source: `terraform/envs/canli/variables.tf`, `region`. Failover between regions is not defined in code. Source: `to be verified` (no failover module found).
- DNS is in the separate `dns` environment. Source: `terraform/envs/dns/` (directory). Failover method: `to be verified`.
- The API for the browser sits behind a Gateway. Source: `altyapi/k8s/README.md`, section "Kenar ve /internal". Cross-region routing: `to be verified`.

Owner decisions needed:

1. RPO for each data store: PostgreSQL, objects, audit, NATS (no durable store), Redis (no durable data). Owner value: to be verified by owner.
2. RTO for each service. Owner value: to be verified by owner.
3. Whether the second region is a hot, warm or cold standby. Owner value: to be verified by owner.

## 6. Restore drill

Production actions need owner approval. Each step below marked "production" stops until the owner approves it.

Drill in `dev` or `test` first. Source of environment names: `terraform/envs/`.

1. Record the drill date, the environment and the restore point. Owner approval: not needed (non-production).
2. Run a PITR restore into a new instance in `test`. Use section 2.2. Owner approval: not needed (non-production).
3. Start the application in `test` against the restored instance. Check the health endpoints. Source of health endpoints: `altyapi/k8s/README.md`, section "Komutlar" (`make kind-test` checks `/healthz`). Method for `test`: `to be verified`.
4. Compare row counts and key records with the source. Owner approves the check list.
5. Measure the time from step 1 to step 4. Record it. This value is evidence for the RTO. Owner approval: not needed (non-production).
6. Delete the drill instance after the owner approves the deletion. Owner approval: required.
7. Record the results in `gelistirme/DURUM.md` through Claude. Source: `CLAUDE.md` (root).

Production steps (owner approval required for each):

8. Approve the production restore window and the reason.
9. Approve the restore instance name and the cutover time.
10. Approve the application cutover (change of `DATABASE_URL` in the secret).
11. Approve the Terraform state change in section 2.2, step 6.
12. Approve the removal of the old instance.

Do not change `deletion_protection` during a drill. Source: `terraform/modules/gcp-sql/variables.tf`.

## 7. Capacity and cost drivers

No prices appear here. Cost values come from the billing console. Source: `to be verified`.

| Driver | Variable or setting | Source |
|---|---|---|
| Cloud SQL machine size | `sql_tier` (default `db-custom-4-15360` in `canli`) | `terraform/envs/canli/variables.tf` |
| Cloud SQL disk size (grows automatically) | `sql_disk_size_gb` (default `100`); `disk_autoresize` fixed `true` | `terraform/envs/canli/variables.tf`; `terraform/modules/gcp-sql/main.tf` |
| Cloud SQL availability | `sql_availability_type` (default `REGIONAL`) | `terraform/envs/canli/variables.tf` |
| Cloud SQL read replicas | `sql_read_replica_count` (default `1`) | `terraform/envs/canli/variables.tf` |
| Backups and log retention | `backup_retention_count` (`14`), `pitr_retention_days` (`7`) | `terraform/modules/gcp-sql/variables.tf` |
| Query insights | `insights_config` fixed on | `terraform/modules/gcp-sql/main.tf` |
| Redis tier | `redis_tier` (default `STANDARD_HA`) | `terraform/envs/canli/variables.tf` |
| Redis memory | `redis_memory_size_gb` (default `5`) | `terraform/envs/canli/variables.tf` |
| Object storage growth | Uploads; versions kept for `noncurrent_version_retention_days` (`30`) | `terraform/modules/gcp-storage/variables.tf` |
| Audit storage growth | `audit_retention_days` (`2555`), `audit_retention_locked` | `terraform/envs/canli/variables.tf` |
| Storage class | Fixed `STANDARD` in all buckets | `terraform/modules/gcp-storage/main.tf` |
| GKE node pool and cluster | Module `gcp-gke`; release channel `gke_release_channel` (default `STABLE`) | `terraform/envs/canli/variables.tf`; `terraform/modules/gcp-gke/main.tf` (`cluster_autoscaling`) |
| NATS memory | `resources.limits.memory` 256 Mi, request 64 Mi | `altyapi/k8s/base/nats.yaml` |
| NATS disk | `volumeClaimTemplates` storage 1 Gi | `altyapi/k8s/base/nats.yaml` |
| Event stream retention | `RETENTION` one hour; DLQ 30 days | `sunucu/crates/events/src/lib.rs` |
| Outbox rows | `keep_published` 24 hours; `cleanup_every` 5 minutes | `sunucu/crates/events/src/relay.rs` (`RelayConfig::default`) |
| Redis cache entries | Session 5 minutes; permission 300 seconds; engine cache `cache_ttl` | `adr/0009-kimlik-oturum-yetki.md`; `sunucu/crates/api/src/engine.rs` |

Sizing values for `canli` are defaults. Owner sizing decision: `to be verified`. Load tests: `to be verified` (none found in repository).

Cost review: check each driver in this table each quarter. Owner decides budget limits. Source: `to be verified`.
