//! Data rules of the trade base migration (0295).

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::{Role, create_recipe, create_user, create_workspace, id, pool_as, run};
use sqlx::PgPool;

const WS: u128 = 1;
const BUYER: u128 = 2;

/// Runs `sql` as the API in the test workspace.
async fn api(app: &PgPool, sql: &str) -> sqlx::Result<()> {
    run(app, id(WS), None, sql).await
}

async fn workspace(pool: &PgPool) -> PgPool {
    let app = pool_as(pool, Role::Api).await;
    create_workspace(&app, id(WS), "A").await.unwrap();
    create_user(&app, id(BUYER)).await.unwrap();
    app
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_finished_product_does_not_block_the_deletion_of_a_recipe(
    pool: PgPool,
) -> sqlx::Result<()> {
    let app = workspace(&pool).await;
    let owner = pool_as(&pool, Role::Owner).await;
    sqlx::query(
        "INSERT INTO package_types (id, workspace_id, kind, name, volume_l, single_use)
         VALUES ($1, NULL, 'can', 'Test can', 0.33, false)",
    )
    .bind(id(40))
    .execute(&owner)
    .await?;
    create_recipe(&app, id(WS), 50, "draft", None).await?;
    api(
        &app,
        &format!(
            "INSERT INTO finished_products (id, workspace_id, code, name, recipe_id, package_type_id)
             VALUES ('{}', '{}', 'P1', 'Pale can', '{}', '{}');",
            id(41),
            id(WS),
            id(50),
            id(40)
        ),
    )
    .await?;
    api(
        &app,
        &format!("DELETE FROM recipes WHERE id = '{}'", id(50)),
    )
    .await?;
    let kept: i64 =
        sqlx::query_scalar("SELECT count(*) FROM finished_products WHERE recipe_id IS NULL")
            .fetch_one(&pool)
            .await?;
    assert_eq!(kept, 1);
    Ok(())
}
