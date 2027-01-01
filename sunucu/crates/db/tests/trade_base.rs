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

#[sqlx::test(migrations = false)]
async fn existing_full_administrators_get_the_new_permissions(pool: PgPool) -> sqlx::Result<()> {
    let apply = async |from: i64, to: i64| -> sqlx::Result<()> {
        for m in db::MIGRATOR
            .iter()
            .filter(|m| (from..to).contains(&m.version))
        {
            let mut tx = pool.begin().await?;
            sqlx::raw_sql(m.sql.clone()).execute(&mut *tx).await?;
            tx.commit().await?;
        }
        Ok(())
    };
    apply(0, 295).await?;
    let app = workspace(&pool).await;
    let ws = id(WS);
    let old = "'recipe.view', 'recipe.edit', 'recipe.approve', 'batch.plan', 'batch.record',
        'batch.correct_closed', 'quality.record', 'release.approve', 'stock.move', 'cost.view',
        'reports.export', 'settings.equipment', 'users.manage', 'workspace.manage',
        'billing.manage', 'support.grant', 'devices.manage', 'field.view', 'container.status',
        'container.manage'";
    api(
        &app,
        &format!(
            "INSERT INTO roles (id, workspace_id, name, template_key)
             VALUES ('{0}', '{ws}', 'Administrator', 'admin'), ('{1}', '{ws}', 'Reduced', 'admin'),
                    ('{2}', '{ws}', 'Older home', 'admin');
             INSERT INTO role_permissions (workspace_id, role_id, permission)
             SELECT '{ws}', '{0}', p FROM unnest(ARRAY[{old}]) p;
             INSERT INTO role_permissions (workspace_id, role_id, permission)
             SELECT '{ws}', '{1}', p FROM unnest(ARRAY[{old}]) p WHERE p <> 'users.manage';
             INSERT INTO role_permissions (workspace_id, role_id, permission)
             SELECT '{ws}', '{2}', p FROM unnest(ARRAY[{old}]) p
             WHERE p NOT IN ('field.view', 'container.status', 'container.manage');
             INSERT INTO roles (id, workspace_id, name, template_key)
             VALUES ('{3}', '{ws}', 'Accounting', 'accounting'),
                    ('{4}', '{ws}', 'Reduced accounting', 'accounting');",
            id(10),
            id(11),
            id(12),
            id(13),
            id(14)
        ),
    )
    .await?;
    apply(295, 311).await?;
    api(
        &app,
        &format!(
            "INSERT INTO role_permissions (workspace_id, role_id, permission)
             SELECT '{ws}', '{}', p FROM unnest(ARRAY['purchasing.view', 'sales.view', 'cost.view',
                 'reports.export']) p;
             INSERT INTO role_permissions (workspace_id, role_id, permission)
             SELECT '{ws}', '{}', p FROM unnest(ARRAY['sales.view', 'reports.export']) p;",
            id(13),
            id(14)
        ),
    )
    .await?;
    apply(311, 321).await?;

    for (role, expected) in [(10, 42_i64), (11, 19), (12, 39), (13, 5), (14, 2)] {
        let n: i64 = sqlx::query_scalar("SELECT count(*) FROM role_permissions WHERE role_id = $1")
            .bind(id(role))
            .fetch_one(&pool)
            .await?;
        assert_eq!(n, expected, "role {role}");
    }
    let forced: bool = sqlx::query_scalar(
        "SELECT bool_and(relforcerowsecurity) FROM pg_class
         WHERE oid IN ('roles'::regclass, 'role_permissions'::regclass)",
    )
    .fetch_one(&pool)
    .await?;
    assert!(forced, "the backfill must turn FORCE on again");
    Ok(())
}
