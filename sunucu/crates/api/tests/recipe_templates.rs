//! Endpoint tests of T3.11: the built-in recipe templates (`BrewDog` DIY Dog) with the list,
//! the read and the copy into a workspace. Needs PostgreSQL (`#[sqlx::test]`); the engine runs
//! in process.

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::too_many_lines,
    clippy::float_cmp
)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;

async fn seeded(pool: &PgPool) -> World {
    db::library::seed_library(pool).await.unwrap();
    db::templates::seed_templates(pool).await.unwrap();
    world(pool).await
}

async fn template_id(w: &World, reference: &str) -> String {
    sqlx::query_scalar::<_, String>("SELECT id::text FROM recipe_templates WHERE ref = $1")
        .bind(reference)
        .fetch_one(&w.pool)
        .await
        .unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_list_pages_and_searches_by_name(pool: PgPool) {
    let w = seeded(&pool).await;
    let first = get(&w, "/recipe-templates?limit=200").await;
    assert_eq!(first.status, StatusCode::OK, "{}", first.body);
    assert_eq!(first.body["items"].as_array().unwrap().len(), 200);
    let cursor = first.body["next_cursor"].as_str().unwrap().to_owned();
    let second = get(&w, &format!("/recipe-templates?limit=200&cursor={cursor}")).await;
    assert_eq!(second.body["items"].as_array().unwrap().len(), 125);
    assert!(second.body["next_cursor"].is_null());

    let found = get(&w, "/recipe-templates?q=SAINT").await;
    assert_eq!(found.status, StatusCode::OK, "{}", found.body);
    let items = found.body["items"].as_array().unwrap();
    let saint = items.iter().find(|t| t["name"] == "5am Saint").unwrap();
    assert_eq!(saint["data_source"], "diydog:5am_saint");
    assert_eq!(saint["data_license"], "NOASSERTION");
    assert_eq!(saint["source_og_sg"], 1.05);
    assert_eq!(saint["complete"], true);
    assert_eq!(saint["batch_volume_l"], 20.0);
    assert!(saint.get("version").is_none(), "the list has no content");

    let none = get(&w, "/recipe-templates?q=no-such-beer").await;
    assert_eq!(none.body["items"], json!([]));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_read_gives_the_content_and_the_left_out_lines(pool: PgPool) {
    let w = seeded(&pool).await;
    let id = template_id(&w, "diydog:5am_saint").await;
    let t = get(&w, &format!("/recipe-templates/{id}")).await;
    assert_eq!(t.status, StatusCode::OK, "{}", t.body);
    assert_eq!(t.body["name"], "5am Saint");
    assert_eq!(t.body["unmapped"], json!([]));
    assert_eq!(
        t.body["version"]["fermentables"].as_array().unwrap().len(),
        5
    );
    assert!(t.body["version"]["fermentables"][0]["ingredient_id"].is_string());

    // A template with a line that has no library values names it.
    let incomplete: String = sqlx::query_scalar(
        "SELECT id::text FROM recipe_templates WHERE NOT complete ORDER BY ref LIMIT 1",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    let t = get(&w, &format!("/recipe-templates/{incomplete}")).await;
    assert_eq!(t.body["complete"], false);
    let unmapped = t.body["unmapped"].as_array().unwrap();
    assert!(!unmapped.is_empty());
    let first = unmapped[0]["name"].as_str().unwrap();
    assert!(t.body["notes"].as_str().unwrap().contains(first));

    let missing = get(&w, "/recipe-templates/00000000-0000-0000-0000-000000000000").await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND, "{}", missing.body);
}

fn amount(v: &Value, section: &str, i: usize) -> f64 {
    v[section][i]["amount_kg"].as_f64().unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_copy_is_a_draft_recipe_that_the_server_calculates(pool: PgPool) {
    let w = seeded(&pool).await;
    let id = template_id(&w, "diydog:5am_saint").await;
    let c = post(&w, &format!("/recipe-templates/{id}/copy"), json!({})).await;
    assert_eq!(c.status, StatusCode::CREATED, "{}", c.body);
    assert_eq!(c.body["name"], "5am Saint");
    assert!(c.body["approved_version_id"].is_null());
    assert!(
        c.header("location")
            .ends_with(c.body["id"].as_str().unwrap())
    );
    let draft = c.body["draft_version_id"].as_str().unwrap().to_owned();

    // The draft holds the lines with the library values (the source has no yield and colour).
    let v = get(&w, &format!("/recipe-versions/{draft}")).await;
    assert_eq!(v.status, StatusCode::OK, "{}", v.body);
    assert_eq!(v.body["status"], "draft");
    assert_eq!(v.body["batch_volume_l"], 20.0);
    assert_eq!(v.body["boil_time_min"], 60.0);
    assert_eq!(v.body["target_og_sg"], 1.05);
    assert_eq!(v.body["change_note"], "Copied from the template 5am Saint");
    let f = &v.body["fermentables"][0];
    assert_eq!(f["name"], "Extra Pale");
    assert_eq!(f["amount_kg"], 2.56);
    assert_eq!(f["yield_pct"], 80.5);
    assert_eq!(f["color_srm"], 2.0);
    assert_eq!(v.body["hops"].as_array().unwrap().len(), 11);
    assert_eq!(v.body["hops"][0]["alpha_pct"], 5.8);
    assert_eq!(v.body["hops"][5]["usage"], "dry_hop");
    assert_eq!(v.body["yeasts"][0]["form"], "liquid");
    let rec = get(&w, &format!("/recipes/{}", c.body["id"].as_str().unwrap())).await;
    assert!(
        rec.body["notes"]
            .as_str()
            .unwrap()
            .contains("Bittersweet Chaos")
    );

    let calc = post(
        &w,
        &format!("/recipe-versions/{draft}/calculate"),
        json!({}),
    )
    .await;
    assert_eq!(calc.status, StatusCode::OK, "{}", calc.body);
    let og = calc.body["og_sg"].as_f64().unwrap();
    assert!((1.04..1.065).contains(&og), "og {og} (source 1.050)");
    // The source states 30 IBU, but its hop amounts give less with the server formula; the
    // template keeps the amounts of the source and shows its value only as the target.
    let ibu = calc.body["ibu"].as_f64().unwrap();
    assert!(ibu > 1.0, "ibu {ibu}");

    // A second copy with a new name and volume: the amounts follow the volume.
    let c2 = post(
        &w,
        &format!("/recipe-templates/{id}/copy"),
        json!({"name": "My Saint", "batch_volume_l": 40.0}),
    )
    .await;
    assert_eq!(c2.status, StatusCode::CREATED, "{}", c2.body);
    assert_eq!(c2.body["name"], "My Saint");
    let v2 = get(
        &w,
        &format!(
            "/recipe-versions/{}",
            c2.body["draft_version_id"].as_str().unwrap()
        ),
    )
    .await;
    assert_eq!(v2.body["batch_volume_l"], 40.0);
    assert_eq!(v2.body["boil_volume_l"], 50.0);
    assert!((amount(&v2.body, "fermentables", 0) - 5.12).abs() < 1e-9);
    assert!((amount(&v2.body, "hops", 0) - 0.005).abs() < 1e-9);

    // The template does not change.
    let t = get(&w, &format!("/recipe-templates/{id}")).await;
    assert_eq!(t.body["version"]["fermentables"][0]["amount_kg"], 2.56);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_copy_checks_its_body(pool: PgPool) {
    let w = seeded(&pool).await;
    let id = template_id(&w, "diydog:5am_saint").await;
    for body in [
        json!({"batch_volume_l": 0.0}),
        json!({"batch_volume_l": -5.0}),
        json!({"name": "   "}),
    ] {
        let r = post(&w, &format!("/recipe-templates/{id}/copy"), body).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    }
    let r = post(&w, &format!("/recipe-templates/{id}/copy"), json!({"x": 1})).await;
    assert!(r.status.is_client_error(), "{}", r.body);
    let r = post(
        &w,
        "/recipe-templates/00000000-0000-0000-0000-000000000000/copy",
        json!({}),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM recipes")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(n, 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn reading_needs_recipe_view_and_copying_needs_recipe_edit(pool: PgPool) {
    let w = seeded(&pool).await;
    let id = template_id(&w, "diydog:5am_saint").await;
    let key = [("idempotency-key", "a1b2c3d4-0000-4000-8000-000000000001")];

    // A viewer reads but does not copy.
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    let r = call_as(&w, w.other, "GET", "/recipe-templates", None, &[]).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let r = call_as(
        &w,
        w.other,
        "GET",
        &format!("/recipe-templates/{id}"),
        None,
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let r = call_as(
        &w,
        w.other,
        "POST",
        &format!("/recipe-templates/{id}/copy"),
        Some(json!({})),
        &key,
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);

    // A member without recipe rights does not read.
    w.auth.add(w.other, w.ws, &["batch.record"]);
    let r = call_as(&w, w.other, "GET", "/recipe-templates", None, &[]).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);

    // The copy lands in the caller's workspace only.
    let c = post(&w, &format!("/recipe-templates/{id}/copy"), json!({})).await;
    assert_eq!(c.status, StatusCode::CREATED, "{}", c.body);
    let ws: uuid::Uuid = sqlx::query_scalar("SELECT workspace_id FROM recipes WHERE id = $1::uuid")
        .bind(c.body["id"].as_str().unwrap())
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(ws, w.ws);
}
