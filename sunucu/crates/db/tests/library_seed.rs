//! The shared ingredient library from open data (`db::library`, owner decision 2026-12-22).

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::{Role, create_workspace, id, pool_as, set_context};
use sqlx::PgPool;

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_seed_writes_every_row_once_and_a_second_run_changes_nothing(
    pool: PgPool,
) -> sqlx::Result<()> {
    let written = db::library::seed_library(&pool).await.unwrap();
    assert_eq!(written.total(), 1203);

    let rows: Vec<(String, i64)> = sqlx::query_as(
        "SELECT kind, count(*) FROM ingredients \
         WHERE workspace_id IS NULL AND source = 'library' AND data_source IS NOT NULL \
           AND data_license IS NOT NULL \
         GROUP BY kind ORDER BY kind",
    )
    .fetch_all(&pool)
    .await?;
    assert_eq!(
        rows,
        [
            ("fermentable".to_owned(), 527),
            ("hop".to_owned(), 235),
            ("misc".to_owned(), 14),
            ("yeast".to_owned(), 427)
        ]
    );
    for table in [
        "ingredient_fermentables",
        "ingredient_hops",
        "ingredient_yeasts",
        "ingredient_miscs",
    ] {
        let n: i64 = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
            "SELECT count(*) FROM {table} WHERE workspace_id IS NULL"
        )))
        .fetch_one(&pool)
        .await?;
        assert!(n > 0, "{table} is empty");
    }

    // A second run neither adds rows nor touches the existing ones (version stays 1).
    db::library::seed_library(&pool).await.unwrap();
    let (count, touched): (i64, i64) = sqlx::query_as(
        "SELECT count(*), count(*) FILTER (WHERE version <> 1) FROM ingredients \
         WHERE workspace_id IS NULL",
    )
    .fetch_one(&pool)
    .await?;
    assert_eq!((count, touched), (1203, 0));
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_changed_value_is_restored_by_the_next_run(pool: PgPool) -> sqlx::Result<()> {
    db::library::seed_library(&pool).await.unwrap();
    let owner = pool_as(&pool, Role::Owner).await;
    let hop = "md5('library:open-brewing-data:hops/varieties/admiral')::uuid";
    sqlx::query(sqlx::AssertSqlSafe(format!(
        "UPDATE ingredient_hops SET alpha_pct = 1 WHERE id = {hop}"
    )))
    .execute(&owner)
    .await?;
    db::library::seed_library(&pool).await.unwrap();
    let alpha: f64 = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
        "SELECT alpha_pct FROM ingredient_hops WHERE id = {hop}"
    )))
    .fetch_one(&pool)
    .await?;
    assert!((alpha - 14.5).abs() < 1e-9);
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn every_workspace_reads_the_library_rows_with_their_source(
    pool: PgPool,
) -> sqlx::Result<()> {
    db::library::seed_library(&pool).await.unwrap();
    let app = pool_as(&pool, Role::Api).await;
    let ws = id(1);
    create_workspace(&app, ws, "A").await?;
    let mut tx = app.begin().await?;
    set_context(&mut tx, Some(ws), None).await?;
    let (name, source, license): (String, String, String) = sqlx::query_as(
        "SELECT name, data_source, data_license FROM ingredients \
         WHERE data_source LIKE 'HopDatabase:%' ORDER BY name LIMIT 1",
    )
    .fetch_one(&mut *tx)
    .await?;
    assert!(!name.is_empty());
    assert!(source.starts_with("HopDatabase:"));
    assert_eq!(license, "MIT");
    tx.rollback().await?;
    Ok(())
}
