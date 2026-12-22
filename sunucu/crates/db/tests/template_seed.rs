//! Built-in recipe templates (`db::templates`, T3.11, owner decision 2026-12-22).

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::{Role, pool_as, sqlstate};
use sqlx::PgPool;

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_seed_writes_every_template_once_and_a_second_run_changes_nothing(
    pool: PgPool,
) -> sqlx::Result<()> {
    db::library::seed_library(&pool).await.unwrap();
    let written = db::templates::seed_templates(&pool).await.unwrap();
    assert_eq!(written, 325);

    let (count, complete, licensed): (i64, i64, i64) = sqlx::query_as(
        "SELECT count(*), count(*) FILTER (WHERE complete), \
                count(*) FILTER (WHERE data_license = 'NOASSERTION' AND data_source LIKE 'diydog:%') \
         FROM recipe_templates",
    )
    .fetch_one(&pool)
    .await?;
    assert_eq!((count, complete, licensed), (325, 302, 325));

    // Every library reference became the id of a shared library row.
    let left: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM recipe_templates t, \
             jsonb_array_elements(t.content->'fermentables' || t.content->'hops' \
                 || t.content->'yeasts' || t.content->'miscs') AS l \
         WHERE l ? 'ingredient_ref' \
            OR (l ? 'ingredient_id' AND NOT EXISTS (SELECT 1 FROM ingredients i \
                 WHERE i.id = (l->>'ingredient_id')::uuid AND i.workspace_id IS NULL))",
    )
    .fetch_one(&pool)
    .await?;
    assert_eq!(left, 0);
    let id: String = sqlx::query_scalar(
        "SELECT content->'fermentables'->0->>'ingredient_id' FROM recipe_templates \
         WHERE ref = 'diydog:5am_saint'",
    )
    .fetch_one(&pool)
    .await?;
    let expected: String = sqlx::query_scalar(
        "SELECT md5('library:open-brewing-data:fermentables/simpsons-malt/extra-pale-ale-malt')::uuid::text",
    )
    .fetch_one(&pool)
    .await?;
    assert_eq!(id, expected);

    // A second run neither adds rows nor touches the existing ones (version stays 1).
    db::templates::seed_templates(&pool).await.unwrap();
    let (count, touched): (i64, i64) = sqlx::query_as(
        "SELECT count(*), count(*) FILTER (WHERE version <> 1) FROM recipe_templates",
    )
    .fetch_one(&pool)
    .await?;
    assert_eq!((count, touched), (325, 0));
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_seed_needs_the_library_first(pool: PgPool) -> sqlx::Result<()> {
    let err = db::templates::seed_templates(&pool).await.unwrap_err();
    assert!(err.to_string().contains("not found"), "{err}");
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM recipe_templates")
        .fetch_one(&pool)
        .await?;
    assert_eq!(n, 0);
    Ok(())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_application_roles_read_but_do_not_write_templates(pool: PgPool) -> sqlx::Result<()> {
    db::library::seed_library(&pool).await.unwrap();
    db::templates::seed_templates(&pool).await.unwrap();
    for role in [Role::Api, Role::Worker] {
        let app = pool_as(&pool, role).await;
        // No workspace context is needed to read a template.
        let n: i64 = sqlx::query_scalar("SELECT count(*) FROM recipe_templates")
            .fetch_one(&app)
            .await?;
        assert_eq!(n, 325);
        let err = sqlx::query("UPDATE recipe_templates SET name = 'x'")
            .execute(&app)
            .await
            .unwrap_err();
        assert_eq!(sqlstate(&err).as_deref(), Some("42501"));
        let err = sqlx::query("DELETE FROM recipe_templates")
            .execute(&app)
            .await
            .unwrap_err();
        assert_eq!(sqlstate(&err).as_deref(), Some("42501"));
    }
    Ok(())
}
