//! Integration tests against a real PostgreSQL (`DATABASE_URL`). `#[sqlx::test]` creates a
//! throwaway database per test and applies `sunucu/migrations/` to it.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use sqlx::{PgPool, types::Uuid};

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn migrations_are_applied(pool: PgPool) -> sqlx::Result<()> {
    let applied: i64 = sqlx::query_scalar("SELECT count(*) FROM _sqlx_migrations WHERE success")
        .fetch_one(&pool)
        .await?;
    assert_eq!(
        applied,
        i64::try_from(db::MIGRATOR.migrations.len()).unwrap()
    );
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn migrate_is_idempotent(pool: PgPool) {
    db::migrate(&pool).await.unwrap();
    db::migrate(&pool).await.unwrap();
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn workspace_id_is_scoped_to_the_transaction(pool: PgPool) -> sqlx::Result<()> {
    let id = Uuid::from_u128(0x0192_f1c0_7a3b_7c00_8000_0000_0000_0001);
    let mut tx = pool.begin().await?;
    db::set_workspace_id(&mut tx, id).await.unwrap();
    let inside: Option<String> =
        sqlx::query_scalar("SELECT current_setting('app.workspace_id', true)")
            .fetch_one(&mut *tx)
            .await?;
    assert_eq!(inside.as_deref(), Some(id.to_string().as_str()));
    tx.commit().await?;

    // After commit the setting is gone: empty string or NULL, never the old value.
    let after: Option<String> =
        sqlx::query_scalar("SELECT current_setting('app.workspace_id', true)")
            .fetch_one(&pool)
            .await?;
    assert!(after.is_none_or(|v| v.is_empty()));
    Ok(())
}

/// Migration 0280 (#1925): the default is the exact constant of formuller/05 §1.2; only rows
/// with the old default change, and the table keeps its forced row level security.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn grain_absorption_default_moves_only_the_old_default(pool: PgPool) {
    let app = common::pool_as(&pool, common::Role::Api).await;
    let ws = common::id(1);
    common::create_workspace(&app, ws, "Absorption")
        .await
        .unwrap();
    for (n, value) in [(10, "DEFAULT"), (11, "1.04"), (12, "1.1"), (13, "0")] {
        let sql = format!(
            "INSERT INTO equipment (id, workspace_id, name, batch_volume_l, efficiency_pct, \
                 grain_absorption_l_per_kg) VALUES ('{}', '{ws}', 'E{n}', 20, 72, {value})",
            common::id(n)
        );
        common::run(&app, ws, None, &sql).await.unwrap();
    }
    // The test database has the migration already: run its text again on the old value.
    sqlx::raw_sql(sqlx::AssertSqlSafe(format!(
        "BEGIN; {} COMMIT;",
        include_str!("../../../migrations/0280_tahil_emilimi_varsayilani.sql")
    )))
    .execute(&pool)
    .await
    .unwrap();
    let rows: Vec<(f64, i64)> =
        sqlx::query_as("SELECT grain_absorption_l_per_kg, version FROM equipment ORDER BY id")
            .fetch_all(&pool)
            .await
            .unwrap();
    // `engine::mash::ABS_STD`: 0.96 fl oz/oz in L/kg.
    let constant: f64 = 0.96 * (29.573_529_562_5 / 1000.0) / (0.453_592_37 / 16.0);
    let expected = [(constant, 1), (constant, 2), (1.1, 1), (0.0, 1)];
    let bits = |rows: &[(f64, i64)]| -> Vec<(u64, i64)> {
        rows.iter().map(|(v, n)| (v.to_bits(), *n)).collect()
    };
    assert_eq!(bits(&rows), bits(&expected));
    let forced: bool = sqlx::query_scalar(
        "SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'equipment'::regclass",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert!(forced);
}
