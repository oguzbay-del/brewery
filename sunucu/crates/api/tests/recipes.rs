//! Endpoint tests of T2.21: recipe, calculation, publish, immutable versions, the `412` body,
//! scaling, comparison, folders, tags, favorites, the edit session, mead. Needs PostgreSQL
//! (`#[sqlx::test]`); the engine runs in process.

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::too_many_lines,
    clippy::float_cmp
)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{call_as, delete, get, ipa, patch, post, post_with, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn style_fit_compares_stored_metrics_and_checks_recipe_access(pool: PgPool) {
    let w = world(&pool).await;
    let recipe = post(&w, "/recipes", ipa()).await;
    assert_eq!(recipe.status, StatusCode::CREATED, "{}", recipe.body);
    let recipe_id = recipe.body["id"].as_str().unwrap();
    let draft = recipe.body["draft_version_id"].as_str().unwrap();
    let guide = Uuid::now_v7();
    let style = Uuid::now_v7();
    sqlx::query("INSERT INTO style_guides (id, name) VALUES ($1, 'Test guide')")
        .bind(guide)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO styles (id, guide_id, name, og_min_sg, og_max_sg,
                            fg_min_sg, fg_max_sg, abv_min_pct, abv_max_pct,
                            ibu_min, ibu_max, srm_min)
         VALUES ($1, $2, 'Test style', 1.050, 1.070, 1.010, 1.018, 4, 6, 25, 40, 5)",
    )
    .bind(style)
    .bind(guide)
    .execute(&pool)
    .await
    .unwrap();

    let path = format!("/recipes/{recipe_id}/style-fit?style_id={style}");
    assert_eq!(get(&w, &path).await.status, StatusCode::NOT_FOUND);
    let stored = json!({
        "schema_version": 1, "og_sg": 1.050, "fg_sg": 1.008,
        "abv_pct": 6.4, "ibu": 40, "color_srm": 7
    });
    let draft_id = Uuid::parse_str(draft).unwrap();
    sqlx::query("UPDATE recipe_versions SET style_id = $1 WHERE id = $2")
        .bind(style)
        .bind(draft_id)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE recipe_versions SET calc_summary = $2 WHERE id = $1")
        .bind(draft_id)
        .bind(stored)
        .execute(&pool)
        .await
        .unwrap();

    let fit = get(&w, &path).await;
    assert_eq!(fit.status, StatusCode::OK, "{}", fit.body);
    assert_eq!(
        fit.body,
        json!({
            "style_id": style, "recipe_version_id": draft_id, "overall_within_count": 2,
            "metrics": [
                {"key": "og", "value": 1.050, "min": 1.050, "max": 1.070, "status": "within"},
                {"key": "fg", "value": 1.008, "min": 1.010, "max": 1.018, "status": "below"},
                {"key": "abv", "value": 6.4, "min": 4.0, "max": 6.0, "status": "above"},
                {"key": "ibu", "value": 40.0, "min": 25.0, "max": 40.0, "status": "within"},
            ]
        })
    );
    let etag = get(&w, &format!("/recipe-versions/{draft}")).await;
    let published = post_with(
        &w,
        &format!("/recipe-versions/{draft}/publish"),
        json!({}),
        &[("if-match", etag.header("etag"))],
    )
    .await;
    assert_eq!(published.status, StatusCode::OK, "{}", published.body);
    let next_draft = post(&w, &format!("/recipes/{recipe_id}/versions"), json!({})).await;
    assert_eq!(
        next_draft.status,
        StatusCode::CREATED,
        "{}",
        next_draft.body
    );
    let published_fit = get(&w, &path).await;
    assert_eq!(
        published_fit.status,
        StatusCode::OK,
        "{}",
        published_fit.body
    );
    assert_eq!(published_fit.body["recipe_version_id"], json!(draft_id));
    assert_eq!(
        published_fit.body["metrics"][0]["value"],
        published.body["calc_summary"]["og_sg"]
    );

    let other_style = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO styles (id, guide_id, name, og_min_sg, og_max_sg,
                            fg_min_sg, fg_max_sg, abv_min_pct, abv_max_pct,
                            ibu_min, ibu_max, srm_min)
         VALUES ($1, $2, 'Other style', 1.050, 1.070, 1.010, 1.018, 4, 6, 25, 40, 5)",
    )
    .bind(other_style)
    .bind(guide)
    .execute(&pool)
    .await
    .unwrap();
    let undeclared_style = format!("/recipes/{recipe_id}/style-fit?style_id={other_style}");
    assert_eq!(
        get(&w, &undeclared_style).await.status,
        StatusCode::NOT_FOUND
    );
    let missing_style = format!("/recipes/{recipe_id}/style-fit?style_id={}", Uuid::now_v7());
    assert_eq!(get(&w, &missing_style).await.status, StatusCode::NOT_FOUND);
    w.auth.add(w.other, w.ws, &[]);
    assert_eq!(
        call_as(&w, w.other, "GET", &path, None, &[]).await.status,
        StatusCode::FORBIDDEN
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn recipe_to_calculation_to_publish_keeps_old_version(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(&w, "/recipes", ipa()).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let recipe = r.body["id"].as_str().unwrap().to_owned();
    let v1 = r.body["draft_version_id"].as_str().unwrap().to_owned();
    assert!(r.body["approved_version_id"].is_null());

    // Calculation of the draft.
    let c = post(&w, &format!("/recipe-versions/{v1}/calculate"), json!({})).await;
    assert_eq!(c.status, StatusCode::OK, "{}", c.body);
    let og = c.body["og_sg"].as_f64().unwrap();
    assert!(og > 1.040 && og < 1.080, "og {og}");
    assert!(c.body["ibu"].as_f64().unwrap() > 10.0);
    // 200 billion cells of a new dry yeast (viability 98 %, spec 04 §1.4) in 20 L = 9.8
    // million viable cells per mL, the value of the yeast plan (#1886).
    assert!((c.body["est_cells_ml"].as_f64().unwrap() - 9.8).abs() < 1e-9);
    assert_eq!(c.body["est_cells_ml"], c.body["yeast"]["pitched_m_per_ml"]);

    // Publish.
    let draft = get(&w, &format!("/recipe-versions/{v1}")).await;
    assert_eq!(draft.body["status"], "draft");
    assert_eq!(draft.body["fermentables"].as_array().unwrap().len(), 2);
    let etag = draft.header("etag").to_owned();
    let p = post_with(
        &w,
        &format!("/recipe-versions/{v1}/publish"),
        json!({}),
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(p.status, StatusCode::OK, "{}", p.body);
    assert_eq!(p.body["status"], "approved");
    assert_eq!(p.body["calc_summary"]["og_sg"].as_f64().unwrap(), og);
    let published_v1 = get(&w, &format!("/recipe-versions/{v1}")).await.body;
    let rec = get(&w, &format!("/recipes/{recipe}")).await;
    assert_eq!(rec.body["approved_version_id"], json!(v1));
    assert!(rec.body["draft_version_id"].is_null());

    // A published version does not change.
    let etag1 = get(&w, &format!("/recipe-versions/{v1}"))
        .await
        .header("etag")
        .to_owned();
    let denied = patch(
        &w,
        &format!("/recipe-versions/{v1}"),
        json!({"efficiency_pct": 60.0}),
        &etag1,
    )
    .await;
    assert_eq!(denied.status, StatusCode::CONFLICT, "{}", denied.body);
    // The calculation of a published version is the stored summary.
    let stored = post(&w, &format!("/recipe-versions/{v1}/calculate"), json!({})).await;
    assert_eq!(stored.body["source"], "stored");

    // New draft, change, stale save gives 412 with the difference.
    let d = post(
        &w,
        &format!("/recipes/{recipe}/versions"),
        json!({"change_note": "more malt"}),
    )
    .await;
    assert_eq!(d.status, StatusCode::CREATED, "{}", d.body);
    assert_eq!(d.body["number"], 2);
    let v2 = d.body["id"].as_str().unwrap().to_owned();
    let again = post(&w, &format!("/recipes/{recipe}/versions"), json!({})).await;
    assert_eq!(again.status, StatusCode::CONFLICT);
    let stale = d.header("etag").to_owned();
    let mut fermentables = d.body["fermentables"].clone();
    fermentables[0]["amount_kg"] = json!(5.5);
    let ok = patch(
        &w,
        &format!("/recipe-versions/{v2}"),
        json!({"fermentables": fermentables}),
        &stale,
    )
    .await;
    assert_eq!(ok.status, StatusCode::OK, "{}", ok.body);
    assert_eq!(ok.body["fermentables"][0]["amount_kg"], 5.5);
    let fresh = ok.header("etag").to_owned();
    assert_ne!(fresh, stale);
    let conflict = patch(
        &w,
        &format!("/recipe-versions/{v2}"),
        json!({"efficiency_pct": 65.0}),
        &stale,
    )
    .await;
    assert_eq!(
        conflict.status,
        StatusCode::PRECONDITION_FAILED,
        "{}",
        conflict.body
    );
    assert_eq!(conflict.body["code"], "version_mismatch");
    assert_eq!(conflict.body["current"]["version"], ok.body["version"]);
    assert_eq!(
        conflict.body["current"]["conflicting_fields"],
        json!(["efficiency_pct"])
    );
    let missing = call_as(
        &w,
        w.admin,
        "PATCH",
        &format!("/recipe-versions/{v2}"),
        Some(json!({"efficiency_pct": 65.0})),
        &[],
    )
    .await;
    assert_eq!(missing.status, StatusCode::PRECONDITION_REQUIRED);

    // Compare the two versions.
    let cmp = get(&w, &format!("/recipe-versions/{v1}/compare/{v2}")).await;
    assert_eq!(cmp.status, StatusCode::OK, "{}", cmp.body);
    let changed = &cmp.body["lines"]["fermentables"]["changed"];
    assert_eq!(changed.as_array().unwrap().len(), 1);
    assert_eq!(changed[0]["fields"][0]["field"], "amount_kg");

    // Publish v2; v1 is still the same.
    let p2 = post_with(
        &w,
        &format!("/recipe-versions/{v2}/publish"),
        json!({}),
        &[("if-match", &fresh)],
    )
    .await;
    assert_eq!(p2.status, StatusCode::OK, "{}", p2.body);
    assert!(p2.body["calc_summary"]["og_sg"].as_f64().unwrap() > og);
    let after = get(&w, &format!("/recipe-versions/{v1}")).await.body;
    assert_eq!(after, published_v1);
    let list = get(&w, &format!("/recipes/{recipe}/versions")).await;
    assert_eq!(list.body["items"].as_array().unwrap().len(), 2);
    assert_eq!(list.body["items"][0]["number"], 2);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn draft_save_stores_the_current_summary(pool: PgPool) {
    // B8: a draft shows its current figures in lists, before any publish.
    let w = world(&pool).await;
    let r = post(&w, "/recipes", ipa()).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let draft = r.body["draft_version_id"].as_str().unwrap().to_owned();
    let og = r.body["calc_summary"]["og_sg"].as_f64().unwrap();
    assert!(og > 1.040 && og < 1.080, "og {og}");
    assert!(r.body["calc_summary"]["ibu"].as_f64().unwrap() > 10.0);
    let list = get(&w, "/recipes").await;
    assert_eq!(list.body["items"][0]["calc_summary"]["og_sg"], json!(og));
    let v = get(&w, &format!("/recipe-versions/{draft}")).await;
    assert_eq!(v.body["status"], "draft");
    assert_eq!(v.body["calc_summary"]["og_sg"], json!(og));
    // The draft calculation still runs the engine, and it agrees with the stored summary.
    let c = post(
        &w,
        &format!("/recipe-versions/{draft}/calculate"),
        json!({}),
    )
    .await;
    assert_ne!(c.body["source"], "stored");
    assert_eq!(c.body["og_sg"], json!(og));

    // A save stores the summary of the new content; the row version goes up by one.
    let row_version = v.body["version"].as_i64().unwrap();
    let mut fermentables = v.body["fermentables"].clone();
    fermentables[0]["amount_kg"] = json!(5.5);
    let saved = patch(
        &w,
        &format!("/recipe-versions/{draft}"),
        json!({"fermentables": fermentables, "efficiency_pct": 75.0}),
        v.header("etag"),
    )
    .await;
    assert_eq!(saved.status, StatusCode::OK, "{}", saved.body);
    assert_eq!(saved.body["version"].as_i64().unwrap(), row_version + 1);
    let og2 = saved.body["calc_summary"]["og_sg"].as_f64().unwrap();
    assert!(og2 > og, "{og2} > {og}");
    let c2 = post(
        &w,
        &format!("/recipe-versions/{draft}/calculate"),
        json!({}),
    )
    .await;
    assert_eq!(c2.body["og_sg"], json!(og2));
    let list = get(&w, "/recipes").await;
    assert_eq!(list.body["items"][0]["calc_summary"]["og_sg"], json!(og2));

    // No fermentables: no summary.
    let saved = patch(
        &w,
        &format!("/recipe-versions/{draft}"),
        json!({"fermentables": []}),
        saved.header("etag"),
    )
    .await;
    assert_eq!(saved.status, StatusCode::OK, "{}", saved.body);
    assert!(saved.body["calc_summary"].is_null(), "{}", saved.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn calculation_gives_the_water_plan_from_the_equipment(pool: PgPool) {
    // B9: volumes, strike and infusion temperatures, sparge and total water. The numbers are
    // the formuller/05 vectors: equip_boil_vol (23 L, trub 1, 4 %, 4 L boil-off: 29 L),
    // recalc_mash #1 (5 kg at 20 C, 66/72/76 C) and grain_absorb (5 kg).
    let w = world(&pool).await;
    let eq = post(
        &w,
        "/equipment",
        json!({"name": "Kettle", "batch_volume_l": 23.0, "efficiency_pct": 72.0,
            "trub_loss_l": 1.0, "boil_off_l_per_h": 4.0, "cooling_shrinkage_pct": 4.0,
            "boil_time_min": 60.0}),
    )
    .await;
    assert_eq!(eq.status, StatusCode::CREATED, "{}", eq.body);
    let mut body = ipa();
    let version = body["version"].as_object_mut().unwrap();
    version.remove("boil_volume_l");
    version.insert("batch_volume_l".into(), json!(23.0));
    version.insert("equipment_id".into(), eq.body["id"].clone());
    version.insert(
        "fermentables".into(),
        json!([
            {"name": "Pale malt", "amount_kg": 4.5, "grain_type": "grain", "yield_pct": 80.0},
            {"name": "Crystal 60", "amount_kg": 0.5, "grain_type": "grain", "yield_pct": 74.0,
             "color_srm": 60.0}
        ]),
    );
    version.insert(
        "mash_snapshot".into(),
        json!({"schema_version": 1, "grain_temp_c": 20.0, "steps": [
            {"kind": "infusion", "temp_c": 66.0, "infusion_l": 15.0, "time_min": 60.0},
            {"kind": "infusion", "temp_c": 72.0, "infusion_l": 4.0, "time_min": 10.0},
            {"kind": "infusion", "temp_c": 76.0, "infusion_l": 3.0, "time_min": 10.0}]}),
    );
    let r = post(&w, "/recipes", body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let draft = r.body["draft_version_id"].as_str().unwrap().to_owned();
    let c = post(
        &w,
        &format!("/recipe-versions/{draft}/calculate"),
        json!({}),
    )
    .await;
    assert_eq!(c.status, StatusCode::OK, "{}", c.body);
    let water = &c.body["water"];
    let close = |key: &str, want: f64| {
        let got = water[key].as_f64().unwrap_or(f64::NAN);
        assert!((got - want).abs() < 1e-9, "{key}: {got} != {want}");
    };
    close("preboil_l", 29.0);
    close("boil_off_l", 4.0);
    close("postboil_l", 25.0);
    close("mash_grain_kg", 5.0);
    close("absorption_l", 5.007_242_671_211_598);
    close("mash_water_l", 22.0);
    close("strike_c", 71.826_666_666_666_67);
    close("sparge_l", 29.0 + 5.007_242_671_211_598 - 22.0);
    close("total_water_l", 29.0 + 5.007_242_671_211_598);
    assert_eq!(water["mash_steps"].as_array().unwrap().len(), 3);
    assert!((water["mash_steps"][1]["infusion_c"].as_f64().unwrap() - 97.35).abs() < 1e-9);
    // The pre-boil volume of the plan replaces the batch volume: the pre-boil gravity is lower
    // than the original gravity.
    assert!(c.body["pre_boil_sg"].as_f64().unwrap() < c.body["og_sg"].as_f64().unwrap());
    // The stored draft summary has the same plan.
    assert_eq!(
        r.body["calc_summary"]["water"]["preboil_l"],
        water["preboil_l"]
    );
}

/// The default grain absorption: the constant of formuller/05 §1.2, L/kg.
const ABS_STD: f64 = 1.001_448_534_242_319_6;

/// The water plan of a new draft: 5 kg mash grain, 23 L, the equipment `eq`.
async fn absorption_draft(w: &domain::World, eq: &Value, biab: bool) -> String {
    let mut body = ipa();
    let version = body["version"].as_object_mut().unwrap();
    version.insert("batch_volume_l".into(), json!(23.0));
    version.insert("equipment_id".into(), eq["id"].clone());
    version.insert(
        "fermentables".into(),
        json!([{"name": "Pale malt", "amount_kg": 5.0, "grain_type": "grain",
            "yield_pct": 80.0}]),
    );
    version.insert(
        "mash_snapshot".into(),
        json!({"schema_version": 1, "biab": biab, "grain_temp_c": 20.0, "steps": [
            {"kind": "infusion", "temp_c": 66.0, "infusion_l": 15.0, "time_min": 60.0}]}),
    );
    draft_of(w, body).await
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn equipment_grain_absorption_sets_the_water(pool: PgPool) {
    // #1925: the default gives the constant, another value changes the sparge and total water
    // by the grain mass times the difference, BIAB ignores it.
    let w = world(&pool).await;
    let mut kettle = json!({"name": "Default", "batch_volume_l": 23.0, "efficiency_pct": 72.0});
    let default = post(&w, "/equipment", kettle.clone()).await;
    assert_eq!(default.status, StatusCode::CREATED, "{}", default.body);
    assert_eq!(default.body["grain_absorption_l_per_kg"], json!(ABS_STD));
    kettle["name"] = json!("Custom");
    kettle["grain_absorption_l_per_kg"] = json!(1.2);
    let custom = post(&w, "/equipment", kettle).await;
    assert_eq!(custom.status, StatusCode::CREATED, "{}", custom.body);

    let draft = absorption_draft(&w, &default.body, false).await;
    let base = calculated(&w, &draft).await["water"].clone();
    assert_eq!(base["absorption_l"], json!(ABS_STD * 5.0));
    let other = absorption_draft(&w, &custom.body, false).await;
    let changed = calculated(&w, &other).await["water"].clone();
    for key in ["absorption_l", "sparge_l", "total_water_l"] {
        let delta = f(&changed[key]) - f(&base[key]);
        assert!(
            (delta - 5.0 * (1.2 - ABS_STD)).abs() < 1e-9,
            "{key}: {delta}"
        );
    }
    assert_eq!(changed["mash_water_l"], base["mash_water_l"]);
    let biab = absorption_draft(&w, &default.body, true).await;
    let biab_custom = absorption_draft(&w, &custom.body, true).await;
    assert_eq!(
        calculated(&w, &biab).await["water"],
        calculated(&w, &biab_custom).await["water"]
    );

    // A snapshot from before #1925: the old default 1.04 had no effect and stays without one;
    // a value that a user set takes effect.
    for (old, want) in [(1.04, ABS_STD), (1.2, 1.2)] {
        sqlx::query(
            "UPDATE recipe_versions SET equipment_snapshot = equipment_snapshot || \
                 jsonb_build_object('schema_version', 1, 'grain_absorption_l_per_kg', $2::float8) \
             WHERE id = $1::uuid",
        )
        .bind(&draft)
        .bind(old)
        .execute(&pool)
        .await
        .unwrap();
        let water = calculated(&w, &draft).await["water"].clone();
        assert_eq!(water["absorption_l"], json!(want * 5.0), "{old}");
    }
    // In a new snapshot 1.04 is a value that the user chose.
    sqlx::query(
        "UPDATE recipe_versions SET equipment_snapshot = equipment_snapshot || \
             jsonb_build_object('schema_version', 2, 'grain_absorption_l_per_kg', 1.04) \
         WHERE id = $1::uuid",
    )
    .bind(&draft)
    .execute(&pool)
    .await
    .unwrap();
    let water = calculated(&w, &draft).await["water"].clone();
    assert_eq!(water["absorption_l"], json!(1.04 * 5.0));
}

/// A recipe with the equipment and mash of the water plan test, two mash steps (66 C with
/// 15 L, 72 C with 4 L: formuller/05 `main_mash_thickness` #1) and a source water of
/// formuller/03 T2 and T3 (Ca 50, Mg 10, Na 15, SO4 40, Cl 30, HCO3 150, pH 7.5).
async fn water_recipe(w: &domain::World, additions: Value) -> String {
    let eq = post(
        w,
        "/equipment",
        json!({"name": "Kettle", "batch_volume_l": 23.0, "efficiency_pct": 72.0,
            "trub_loss_l": 1.0, "boil_off_l_per_h": 4.0, "cooling_shrinkage_pct": 4.0,
            "boil_time_min": 60.0}),
    )
    .await;
    assert_eq!(eq.status, StatusCode::CREATED, "{}", eq.body);
    let mut body = ipa();
    let version = body["version"].as_object_mut().unwrap();
    version.remove("boil_volume_l");
    version.insert("batch_volume_l".into(), json!(23.0));
    version.insert("equipment_id".into(), eq.body["id"].clone());
    version.insert(
        "fermentables".into(),
        json!([
            {"name": "Pale malt", "amount_kg": 4.5, "grain_type": "grain", "yield_pct": 80.0,
             "color_srm": 2.0},
            {"name": "Crystal 60", "amount_kg": 0.5, "grain_type": "grain", "yield_pct": 74.0,
             "color_srm": 60.0}
        ]),
    );
    version.insert(
        "mash_snapshot".into(),
        json!({"schema_version": 1, "grain_temp_c": 20.0, "steps": [
            {"kind": "infusion", "temp_c": 66.0, "infusion_l": 15.0, "time_min": 60.0},
            {"kind": "infusion", "temp_c": 72.0, "infusion_l": 4.0, "time_min": 10.0}]}),
    );
    version.insert(
        "water_snapshot".into(),
        json!({"source": {"name": "Tap", "calcium_mg_l": 50.0, "magnesium_mg_l": 10.0,
            "sodium_mg_l": 15.0, "sulfate_mg_l": 40.0, "chloride_mg_l": 30.0,
            "bicarbonate_mg_l": 150.0, "ph": 7.5}, "target_ph": 5.4}),
    );
    version.insert("water_additions".into(), additions);
    let r = post(w, "/recipes", body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body["draft_version_id"].as_str().unwrap().to_owned()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn calculation_gives_the_water_profile_and_mash_ph(pool: PgPool) {
    // B9: the water profile and the mash pH of the recipe come from the engine.
    let w = world(&pool).await;

    // Without salts the mash water is the source water: RA of formuller/03
    // `residual_alkalinity` #1 (Ca 50, Mg 10, HCO3 150). The thickness is
    // formuller/05 `main_mash_thickness` #1.
    let draft = water_recipe(&w, json!([])).await;
    let c = post(
        &w,
        &format!("/recipe-versions/{draft}/calculate"),
        json!({}),
    )
    .await;
    assert_eq!(c.status, StatusCode::OK, "{}", c.body);
    let wp = &c.body["water_profile"];
    let ra = wp["mash_stats"]["residual_alkalinity_ppm"]
        .as_f64()
        .unwrap();
    assert!((ra - 81.354_181_016_668_96).abs() < 1e-9, "{ra}");
    let t = wp["inputs"]["mash_thickness_l_per_kg"].as_f64().unwrap();
    assert!((t - 3.000_049_611_315_866).abs() < 1e-12, "{t}");
    assert_eq!(wp["inputs"]["ph_model"], "mph3");
    assert_eq!(wp["inputs"]["target_ph"], 5.4);
    assert_eq!(wp["mash"], wp["base"]);
    assert!(
        (wp["water_ph"].as_f64().unwrap() - 7.5).abs() < 1e-12,
        "{wp}"
    );
    assert_eq!(wp["mash_ph"]["estimated_ph"], wp["mash_ph"]["adjusted_ph"]);

    // Salts and a mash acid: the same engine result as the water tool with the recipe inputs.
    // The tool takes the acid volume; the recipe stores the mass of the solution, so the test
    // writes the volume with the density of formuller/03 §5.4a (lactic 1 + 0.237 p).
    let draft = water_recipe(
        &w,
        json!([
            {"agent": "gypsum", "stage": "mash", "amount_kg": 0.005},
            {"agent": "calcium_chloride", "stage": "sparge", "amount_kg": 0.002},
            {"agent": "lactic_acid", "stage": "mash", "amount_kg": 0.004,
             "concentration_pct": 88.0},
            {"agent": "lactic_acid", "stage": "sparge", "amount_kg": 0.001,
             "concentration_pct": 88.0},
            {"agent": "acid_malt", "stage": "mash", "amount_kg": 0.1}
        ]),
    )
    .await;
    let c = post(
        &w,
        &format!("/recipe-versions/{draft}/calculate"),
        json!({}),
    )
    .await;
    assert_eq!(c.status, StatusCode::OK, "{}", c.body);
    let wp = &c.body["water_profile"];
    let inputs = &wp["inputs"];
    assert_eq!(inputs["salts"].as_array().unwrap().len(), 2, "{inputs}");
    assert_eq!(inputs["acids"][0]["in_mash_ph"], true);
    assert_eq!(inputs["acids"][1]["in_mash_ph"], false);
    assert_eq!(inputs["ignored"][0]["agent"], "acid_malt");
    let water = &c.body["water"];
    let volume_ml = 4.0 / (1.0 + 0.237 * 0.88);
    let tool = post(
        &w,
        "/tools/water-calculate",
        json!({
            "kind": "all_grain",
            "waters": [{"amount_l": inputs["source"]["amount_l"], "ph": 7.5,
                "ions": {"calcium_ppm": 50.0, "magnesium_ppm": 10.0, "sodium_ppm": 15.0,
                    "sulfate_ppm": 40.0, "chloride_ppm": 30.0, "bicarbonate_ppm": 150.0}}],
            "salts": [{"salt": "gypsum", "amount_g": 5.0, "usage": "mash"},
                {"salt": "calcium_chloride", "amount_g": 2.0, "usage": "sparge"}],
            "volumes": {"mash_water_l": water["mash_water_l"], "sparge_l": water["sparge_l"],
                "boil_l": water["preboil_l"], "post_boil_l": water["postboil_l"],
                "cool_loss_l": water["cool_loss_l"], "trub_loss_l": 1.0, "batch_l": 23.0,
                "has_boil_ingredients": true},
            "mash_ph": {"grains": [
                    {"amount_kg": 4.5, "color_srm": 2.0, "kind": "grain"},
                    {"amount_kg": 0.5, "color_srm": 60.0, "kind": "grain"}],
                "mash_thickness_l_per_kg": t,
                "acids": [{"acid": "lactic", "volume_ml": volume_ml, "concentration_pct": 88.0}],
                "target_ph": 5.4}
        }),
    )
    .await;
    assert_eq!(tool.status, StatusCode::OK, "{}", tool.body);
    for key in [
        "base",
        "mash",
        "sparge",
        "mash_and_sparge",
        "boil",
        "beer",
        "mash_stats",
        "warnings",
    ] {
        assert_eq!(wp[key], tool.body[key], "{key}");
    }
    for key in [
        "grist_ph",
        "estimated_ph",
        "adjusted_ph",
        "ra_slope",
        "grain_kg",
    ] {
        let a = wp["mash_ph"][key].as_f64().unwrap();
        let b = tool.body["mash_ph"][key].as_f64().unwrap();
        assert!((a - b).abs() < 1e-12, "{key}: {a} != {b}");
    }
    let est = wp["mash_ph"]["estimated_ph"].as_f64().unwrap();
    assert!(wp["mash_ph"]["adjusted_ph"].as_f64().unwrap() < est);

    // No source water: no water profile.
    let plain = post(&w, "/recipes", ipa()).await;
    let plain_draft = plain.body["draft_version_id"].as_str().unwrap().to_owned();
    let c = post(
        &w,
        &format!("/recipe-versions/{plain_draft}/calculate"),
        json!({}),
    )
    .await;
    assert!(c.body["water_profile"].is_null(), "{}", c.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn calculation_gives_the_yeast_and_priming_plans(pool: PgPool) {
    // B9: cells and packs for the recipe yeast; priming sugar for the target CO2.
    let w = world(&pool).await;
    let mut body = ipa();
    let version = body["version"].as_object_mut().unwrap();
    version.insert("target_co2_vols".into(), json!(2.4));
    version.insert(
        "fermentation_snapshot".into(),
        json!({"schema_version": 1, "steps": [
            {"name": "Primary", "days": 10, "temp_c": 18.0},
            {"name": "Rest", "days": 2, "temp_c": 20.0}]}),
    );
    let r = post(&w, "/recipes", body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let draft = r.body["draft_version_id"].as_str().unwrap().to_owned();
    let c = post(
        &w,
        &format!("/recipe-versions/{draft}/calculate"),
        json!({}),
    )
    .await;
    assert_eq!(c.status, StatusCode::OK, "{}", c.body);

    // Priming: the same engine result as the carbonation tool with the recipe inputs (highest
    // fermentation temperature, bottling volume = batch volume without equipment losses).
    let carb = &c.body["carbonation"];
    assert_eq!(carb["temp_c"], 20.0);
    assert_eq!(carb["volume_l"], 20.0);
    assert_eq!(carb["agent"], "corn_sugar");
    let tool = post(
        &w,
        "/tools/carbonation",
        json!({"type": "bottle", "co2_volumes": 2.4, "temp_c": 20.0, "volume_l": 20.0,
            "agent": "corn_sugar"}),
    )
    .await;
    assert_eq!(tool.status, StatusCode::OK, "{}", tool.body);
    for key in [
        "priming_g",
        "residual_co2_volumes",
        "corn_sugar_g",
        "dme_g",
        "table_sugar_g",
        "keg_pressure_bar",
    ] {
        assert_eq!(carb[key], tool.body[key], "{key}");
    }
    assert!(carb["priming_g"].as_f64().unwrap() > 0.0);

    // Yeast: one dry pack of 200 billion cells for 20 L.
    let yeast = &c.body["yeast"];
    let needed = yeast["cells_needed_billion"].as_f64().unwrap();
    assert!(needed > 0.0, "{yeast}");
    assert!(
        yeast["cells_available_billion"].as_f64().unwrap() > 0.0,
        "{yeast}"
    );
    assert!(yeast["packs_needed"].as_i64().unwrap() >= 1, "{yeast}");
    let rate = yeast["pitch_rate_m_ml_p"].as_f64().unwrap();
    assert!(rate >= yeast["pitch_min_m_ml_p"].as_f64().unwrap());
    assert!(rate <= yeast["pitch_max_m_ml_p"].as_f64().unwrap());

    // No target CO2: no priming plan.
    let plain = post(&w, "/recipes", ipa()).await;
    let plain_draft = plain.body["draft_version_id"].as_str().unwrap().to_owned();
    let c = post(
        &w,
        &format!("/recipe-versions/{plain_draft}/calculate"),
        json!({}),
    )
    .await;
    assert!(c.body["carbonation"].is_null(), "{}", c.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn calculation_explanation_phase_one_totals(pool: PgPool) {
    // #1338, owner decision K6: totals from the engine, existing fields, each time.
    let w = world(&pool).await;
    let r = post(&w, "/recipes", ipa()).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let draft = r.body["draft_version_id"].as_str().unwrap().to_owned();
    let path = format!("/recipe-versions/{draft}/calculation-explanation");

    // A draft is calculated by the engine; five metrics in a fixed order.
    let e = get(&w, &path).await;
    assert_eq!(e.status, StatusCode::OK, "{}", e.body);
    assert_eq!(e.body["source"], "engine");
    assert_eq!(e.body["schema_version"], 1);
    assert!(!e.body["engine_version"].as_str().unwrap().is_empty());
    let metrics = e.body["metrics"].as_array().unwrap();
    let names: Vec<&str> = metrics
        .iter()
        .map(|m| m["metric"].as_str().unwrap())
        .collect();
    assert_eq!(names, ["og", "fg", "abv", "ibu", "color"]);
    let units: Vec<&str> = metrics
        .iter()
        .map(|m| m["unit"].as_str().unwrap())
        .collect();
    assert_eq!(units, ["SG", "SG", "%", "IBU", "SRM"]);
    let precision: Vec<i64> = metrics
        .iter()
        .map(|m| m["precision"].as_i64().unwrap())
        .collect();
    assert_eq!(precision, [3, 3, 1, 1, 1]);
    let calc = post(
        &w,
        &format!("/recipe-versions/{draft}/calculate"),
        json!({}),
    )
    .await;
    assert_eq!(calc.status, StatusCode::OK, "{}", calc.body);
    assert_eq!(metrics[0]["value"], calc.body["og_sg"]);
    assert_eq!(metrics[3]["value"], calc.body["ibu"]);
    assert!(metrics[0]["value"].as_f64().unwrap() > 1.0);

    // `metric=ibu` gives one entry.
    let ibu = get(&w, &format!("{path}?metric=ibu")).await;
    assert_eq!(ibu.status, StatusCode::OK, "{}", ibu.body);
    assert_eq!(ibu.body["metrics"].as_array().unwrap().len(), 1);
    assert_eq!(ibu.body["metrics"][0]["metric"], "ibu");
    let bad = get(&w, &format!("{path}?metric=sugar")).await;
    assert_eq!(bad.status, StatusCode::BAD_REQUEST, "{}", bad.body);

    // A published version uses its stored summary.
    let etag = get(&w, &format!("/recipe-versions/{draft}"))
        .await
        .header("etag")
        .to_owned();
    let published = post_with(
        &w,
        &format!("/recipe-versions/{draft}/publish"),
        json!({}),
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(published.status, StatusCode::OK, "{}", published.body);
    let stored = get(&w, &path).await;
    assert_eq!(stored.status, StatusCode::OK, "{}", stored.body);
    assert_eq!(stored.body["source"], "stored");
    assert_eq!(
        stored.body["metrics"][0]["value"],
        published.body["calc_summary"]["og_sg"]
    );
    assert_eq!(
        stored.body["metrics"][4]["value"],
        published.body["calc_summary"]["color_srm"]
    );

    // Read access is required; an unknown version is `404`.
    let none = Uuid::now_v7();
    sqlx::query("INSERT INTO users (id, display_name) VALUES ($1, 'N')")
        .bind(none)
        .execute(&pool)
        .await
        .unwrap();
    w.auth.add(none, w.ws, &[]);
    let denied = call_as(&w, none, "GET", &path, None, &[]).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    let missing = get(
        &w,
        &format!(
            "/recipe-versions/{}/calculation-explanation",
            Uuid::now_v7()
        ),
    )
    .await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn calculation_explanation_phase_two_formulas(pool: PgPool) {
    // #1334, owner decision K39: each metric names its formula in formuller/ and carries the
    // input values; no intermediate values, steps or warnings.
    let w = world(&pool).await;
    let r = post(&w, "/recipes", ipa()).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let draft = r.body["draft_version_id"].as_str().unwrap().to_owned();
    let path = format!("/recipe-versions/{draft}/calculation-explanation");
    let check = |body: &Value| {
        let metrics = body["metrics"].as_array().unwrap();
        let ids: Vec<(&str, &str)> = metrics
            .iter()
            .map(|m| {
                (
                    m["formula_id"].as_str().unwrap(),
                    m["formula_name"].as_str().unwrap(),
                )
            })
            .collect();
        assert_eq!(
            ids,
            [
                ("01 §3.3", "RecipeOGFunc"),
                ("01 §5.1", "RecipeFGFunc"),
                ("01 §6.3", "CalcABV"),
                ("02 §5.4", "RecipeIBUTinseth"),
                ("01 §8.1", "RecipeColorFunc"),
            ]
        );
        for m in metrics {
            let mut keys: Vec<&str> = m.as_object().unwrap().keys().map(String::as_str).collect();
            keys.sort_unstable();
            assert_eq!(
                keys,
                [
                    "formula_id",
                    "formula_name",
                    "inputs",
                    "metric",
                    "precision",
                    "unit",
                    "value"
                ],
                "{m}"
            );
        }
        let input = |m: &Value, name: &str| -> Value {
            m["inputs"]
                .as_array()
                .unwrap()
                .iter()
                .find(|i| i["name"] == name)
                .unwrap_or_else(|| panic!("no {name} in {m}"))
                .clone()
        };
        // Inputs echo the version (ipa: 20 L batch, 72 % efficiency, 60 min boil).
        assert_eq!(input(&metrics[0], "batch_volume_l")["value"], 20.0);
        assert_eq!(input(&metrics[0], "batch_volume_l")["unit"], "L");
        assert_eq!(input(&metrics[0], "efficiency_pct")["value"], 72.0);
        assert_eq!(input(&metrics[3], "boil_time_min")["value"], 60.0);
        // ABV reads the OG and FG results.
        assert_eq!(input(&metrics[2], "og_sg")["value"], metrics[0]["value"]);
        assert_eq!(input(&metrics[2], "fg_sg")["value"], metrics[1]["value"]);
    };

    let e = get(&w, &path).await;
    assert_eq!(e.status, StatusCode::OK, "{}", e.body);
    assert_eq!(e.body["source"], "engine");
    check(&e.body);

    // A published version keeps the record in its stored summary.
    let etag = get(&w, &format!("/recipe-versions/{draft}"))
        .await
        .header("etag")
        .to_owned();
    let published = post_with(
        &w,
        &format!("/recipe-versions/{draft}/publish"),
        json!({}),
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(published.status, StatusCode::OK, "{}", published.body);
    let stored = get(&w, &path).await;
    assert_eq!(stored.status, StatusCode::OK, "{}", stored.body);
    assert_eq!(stored.body["source"], "stored");
    check(&stored.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn scale_to_equipment_keeps_og_and_ibu(pool: PgPool) {
    // #1333, formuller/07 §4.1 target mode; volume and efficiency change of the §7 vector 4.1
    // (efficiency 72 % -> 78 %), the volume of the target equipment.
    let w = world(&pool).await;
    let r = post(&w, "/recipes", ipa()).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let v = r.body["draft_version_id"].as_str().unwrap().to_owned();
    let eq = post(
        &w,
        "/equipment",
        json!({"name": "Big kettle", "batch_volume_l": 40.0, "efficiency_pct": 78.0,
            "trub_loss_l": 1.0, "boil_time_min": 60.0}),
    )
    .await;
    assert_eq!(eq.status, StatusCode::CREATED, "{}", eq.body);
    let eq_id = eq.body["id"].as_str().unwrap().to_owned();
    let source = post(&w, &format!("/recipe-versions/{v}/calculate"), json!({})).await;
    assert_eq!(source.status, StatusCode::OK, "{}", source.body);

    let s = post(
        &w,
        &format!("/recipe-versions/{v}/scale"),
        json!({"equipment_id": eq_id}),
    )
    .await;
    assert_eq!(s.status, StatusCode::OK, "{}", s.body);
    assert_eq!(s.body["mode"], "target");
    assert_eq!(s.body["batch_volume_l"], 40.0);
    assert_eq!(s.body["efficiency_pct"], 78.0);
    assert_eq!(s.body["factor"], 2.0);
    assert_eq!(s.body["og_reached"], true);
    assert_eq!(s.body["ibu_reached"], true);
    let og = |b: &Value| b["og_sg"].as_f64().unwrap();
    let ibu = |b: &Value| b["ibu"].as_f64().unwrap();
    assert!((og(&s.body["summary"]) - og(&source.body)).abs() < 1e-6);
    assert!(
        (ibu(&s.body["summary"]) - ibu(&source.body)).abs() < 1e-4,
        "{} vs {}",
        s.body["summary"]["ibu"],
        source.body["ibu"]
    );
    // Higher efficiency: less malt than the plain volume ratio.
    let malt = s.body["fermentables"][0]["amount_kg"].as_f64().unwrap();
    assert!(malt < 4.5 * 2.0, "{malt}");

    // The same equipment in ratio mode multiplies every line.
    let ratio = post(
        &w,
        &format!("/recipe-versions/{v}/scale"),
        json!({"equipment_id": eq_id, "mode": "ratio", "calculate": false}),
    )
    .await;
    assert_eq!(ratio.status, StatusCode::OK, "{}", ratio.body);
    assert!(ratio.body["og_reached"].is_null());
    let malt = ratio.body["fermentables"][0]["amount_kg"].as_f64().unwrap();
    assert!((malt - 9.0).abs() < 1e-9, "{malt}");

    // An unknown equipment is `422`.
    let missing = post(
        &w,
        &format!("/recipe-versions/{v}/scale"),
        json!({"equipment_id": Uuid::now_v7()}),
    )
    .await;
    assert_eq!(
        missing.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        missing.body
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn library_snapshot_and_mead(pool: PgPool) {
    let w = world(&pool).await;
    let honey = post(
        &w,
        "/ingredients",
        json!({"kind": "fermentable", "name": "Wildflower honey",
               "detail": {"grain_type": "honey", "yield_pct": 75.0, "color_srm": 3.0}}),
    )
    .await;
    assert_eq!(honey.status, StatusCode::CREATED, "{}", honey.body);
    let honey_id = honey.body["id"].as_str().unwrap().to_owned();
    let r = post(
        &w,
        "/recipes",
        json!({"name": "Traditional mead", "version": {
            "kind": "mead", "batch_volume_l": 10.0, "boil_time_min": 0.0, "efficiency_pct": 100.0,
            "fermentables": [{"ingredient_id": honey_id, "amount_kg": 3.0, "usage": "primary"}],
            "yeasts": [{"name": "Mead yeast", "form": "dry", "min_attenuation_pct": 75.0,
                        "max_attenuation_pct": 90.0, "viable_cells_billion": 100.0, "packs": 2.0}]
        }}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.body["kind"], "mead");
    let v = r.body["draft_version_id"].as_str().unwrap();
    let line = &get(&w, &format!("/recipe-versions/{v}")).await.body["fermentables"][0];
    // The line holds copies of the library properties.
    assert_eq!(line["name"], "Wildflower honey");
    assert_eq!(line["yield_pct"], 75.0);
    assert_eq!(line["grain_type"], "honey");
    // The library changes later; the line does not.
    let etag = get(&w, &format!("/ingredients/{honey_id}"))
        .await
        .header("etag")
        .to_owned();
    let up = patch(
        &w,
        &format!("/ingredients/{honey_id}"),
        json!({"detail": {"yield_pct": 60.0}}),
        &etag,
    )
    .await;
    assert_eq!(up.status, StatusCode::OK, "{}", up.body);
    let line = &get(&w, &format!("/recipe-versions/{v}")).await.body["fermentables"][0];
    assert_eq!(line["yield_pct"], 75.0);

    let c = post(&w, &format!("/recipe-versions/{v}/calculate"), json!({})).await;
    assert_eq!(c.status, StatusCode::OK, "{}", c.body);
    assert_eq!(c.body["honey_pct"], 100.0);
    // 2 packs of 100 billion in 10 L = 20 million per mL.
    assert!((c.body["est_cells_ml"].as_f64().unwrap() - 20.0).abs() < 1e-9);
    assert!(c.body["og_sg"].as_f64().unwrap() > 1.05);

    let bad = post(&w, "/recipes", json!({"name": "X", "version": {"kind": "beer", "batch_volume_l": 5.0, "efficiency_pct": 70.0}})).await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY);
    let cider = post(&w, "/recipes", json!({"name": "Cider", "version": {"kind": "cider", "batch_volume_l": 5.0, "efficiency_pct": 100.0}})).await;
    assert_eq!(cider.status, StatusCode::CREATED);
    let seltzer = post(&w, "/recipes", json!({"name": "Seltzer", "version": {"kind": "seltzer", "batch_volume_l": 5.0, "efficiency_pct": 100.0}})).await;
    assert_eq!(seltzer.status, StatusCode::CREATED);
    let only_mead = get(&w, "/recipes?kind=mead").await;
    assert_eq!(only_mead.body["items"].as_array().unwrap().len(), 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn scaling_folders_tags_favorites(pool: PgPool) {
    let w = world(&pool).await;
    let folder = post(&w, "/folders", json!({"name": "IPA"})).await;
    assert_eq!(folder.status, StatusCode::CREATED);
    let folder_id = folder.body["id"].as_str().unwrap().to_owned();
    let tag = post(&w, "/tags", json!({"name": "Summer", "color": "#ffaa00"})).await;
    assert_eq!(tag.status, StatusCode::CREATED);
    let tag_id = tag.body["id"].as_str().unwrap().to_owned();
    let dup = post(&w, "/tags", json!({"name": "summer"})).await;
    assert_eq!(dup.status, StatusCode::CONFLICT);

    let mut body = ipa();
    body["folder_id"] = json!(folder_id);
    body["tag_ids"] = json!([tag_id]);
    let r = post(&w, "/recipes", body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let recipe = r.body["id"].as_str().unwrap().to_owned();
    let v = r.body["draft_version_id"].as_str().unwrap().to_owned();
    assert_eq!(r.body["tag_ids"], json!([tag_id]));

    let fav = call_as(
        &w,
        w.admin,
        "PUT",
        &format!("/recipes/{recipe}/favorite"),
        None,
        &[],
    )
    .await;
    assert_eq!(fav.status, StatusCode::NO_CONTENT);
    let fav2 = call_as(
        &w,
        w.admin,
        "PUT",
        &format!("/recipes/{recipe}/favorite"),
        None,
        &[],
    )
    .await;
    assert_eq!(fav2.status, StatusCode::NO_CONTENT);
    assert_eq!(
        get(&w, &format!("/recipes/{recipe}")).await.body["is_favorite"],
        true
    );
    // The favorite is private to the user.
    let other = call_as(&w, w.other, "GET", &format!("/recipes/{recipe}"), None, &[]).await;
    assert_eq!(other.body["is_favorite"], false);
    let favs = get(&w, "/recipes?favorite=true").await;
    assert_eq!(favs.body["items"].as_array().unwrap().len(), 1);
    let none = call_as(&w, w.other, "GET", "/recipes?favorite=true", None, &[]).await;
    assert_eq!(none.body["items"].as_array().unwrap().len(), 0);
    let by_tag = get(
        &w,
        &format!("/recipes?tag_id={tag_id}&folder_id={folder_id}&q=ipa"),
    )
    .await;
    assert_eq!(by_tag.body["items"].as_array().unwrap().len(), 1);

    // A folder with a recipe cannot be deleted.
    let busy = delete(&w, &format!("/folders/{folder_id}")).await;
    assert_eq!(busy.status, StatusCode::CONFLICT);
    let untag = delete(&w, &format!("/recipes/{recipe}/tags/{tag_id}")).await;
    assert_eq!(untag.status, StatusCode::NO_CONTENT);
    assert_eq!(
        get(&w, &format!("/recipes/{recipe}")).await.body["tag_ids"],
        json!([])
    );

    // Scaling preview.
    let s = post(
        &w,
        &format!("/recipe-versions/{v}/scale"),
        json!({"factor": 2.0}),
    )
    .await;
    assert_eq!(s.status, StatusCode::OK, "{}", s.body);
    assert_eq!(s.body["batch_volume_l"], 40.0);
    assert_eq!(s.body["mode"], "ratio");
    assert!((s.body["fermentables"][0]["amount_kg"].as_f64().unwrap() - 9.0).abs() < 1e-9);
    assert!((s.body["hops"][0]["amount_kg"].as_f64().unwrap() - 0.06).abs() < 1e-12);
    assert!(s.body["summary"]["og_sg"].as_f64().unwrap() > 1.04);
    let by_volume = post(
        &w,
        &format!("/recipe-versions/{v}/scale"),
        json!({"batch_volume_l": 10.0, "calculate": false}),
    )
    .await;
    assert_eq!(by_volume.body["factor"], 0.5);
    assert!(by_volume.body["summary"].is_null());
    let both = post(&w, &format!("/recipe-versions/{v}/scale"), json!({})).await;
    assert_eq!(both.status, StatusCode::UNPROCESSABLE_ENTITY);

    // Lock and delete.
    let rec = get(&w, &format!("/recipes/{recipe}")).await;
    let etag = rec.header("etag").to_owned();
    let locked = patch(
        &w,
        &format!("/recipes/{recipe}"),
        json!({"is_locked": true}),
        &etag,
    )
    .await;
    assert_eq!(locked.status, StatusCode::OK, "{}", locked.body);
    let vetag = get(&w, &format!("/recipe-versions/{v}"))
        .await
        .header("etag")
        .to_owned();
    let denied = patch(
        &w,
        &format!("/recipe-versions/{v}"),
        json!({"efficiency_pct": 70.0}),
        &vetag,
    )
    .await;
    assert_eq!(denied.status, StatusCode::CONFLICT);
    // The lock also stops a rename and a delete (#1949).
    let path = format!("/recipes/{recipe}");
    let etag = locked.header("etag").to_owned();
    let renamed = patch(&w, &path, json!({"name": "Renamed"}), &etag).await;
    assert_eq!(renamed.status, StatusCode::CONFLICT, "{}", renamed.body);
    assert_eq!(renamed.body["errors"][0]["code"], "recipe_locked");
    let kept = call_as(&w, w.admin, "DELETE", &path, None, &[("if-match", &etag)]).await;
    assert_eq!(kept.status, StatusCode::CONFLICT, "{}", kept.body);
    assert_eq!(kept.body["errors"][0]["code"], "recipe_locked");
    let unlocked = patch(&w, &path, json!({"is_locked": false}), &etag).await;
    assert_eq!(unlocked.status, StatusCode::OK, "{}", unlocked.body);
    let etag = unlocked.header("etag").to_owned();
    let renamed = patch(&w, &path, json!({"name": "Renamed"}), &etag).await;
    assert_eq!(renamed.status, StatusCode::OK, "{}", renamed.body);
    assert_eq!(renamed.body["name"], "Renamed");
    let etag = renamed.header("etag").to_owned();
    let del = call_as(
        &w,
        w.admin,
        "DELETE",
        &format!("/recipes/{recipe}"),
        None,
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(del.status, StatusCode::NO_CONTENT);
    assert_eq!(
        get(&w, &format!("/recipes/{recipe}")).await.status,
        StatusCode::NOT_FOUND
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn edit_session_is_a_soft_lock(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(&w, "/recipes", ipa()).await;
    let recipe = r.body["id"].as_str().unwrap().to_owned();
    let path = format!("/recipes/{recipe}/edit-session");
    let none = get(&w, &path).await;
    assert_eq!(none.status, StatusCode::OK);
    assert_eq!(none.body, Value::Null);

    let a = post(&w, &path, json!({})).await;
    assert_eq!(a.status, StatusCode::OK, "{}", a.body);
    assert_eq!(a.body["user_id"], json!(w.admin));
    // The other user sees the holder and cannot start.
    let b = call_as(&w, w.other, "POST", &path, Some(json!({})), &[]).await;
    assert_eq!(b.status, StatusCode::CONFLICT, "{}", b.body);
    assert_eq!(b.body["current"]["user_id"], json!(w.admin));
    // Heartbeat of the holder works, of the other user does not.
    let renew = call_as(&w, w.admin, "PUT", &path, None, &[]).await;
    assert_eq!(renew.status, StatusCode::OK);
    let bad = call_as(&w, w.other, "PUT", &path, None, &[]).await;
    assert_eq!(bad.status, StatusCode::CONFLICT);
    // Take over on purpose.
    let t = call_as(
        &w,
        w.other,
        "POST",
        &path,
        Some(json!({"take_over": true})),
        &[],
    )
    .await;
    assert_eq!(t.status, StatusCode::OK, "{}", t.body);
    assert_eq!(t.body["user_id"], json!(w.other));
    // An expired lock is free.
    sqlx::query("UPDATE edit_sessions SET expires_at = now() - interval '1 second'")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(get(&w, &path).await.body, Value::Null);
    let again = post(&w, &path, json!({})).await;
    assert_eq!(again.status, StatusCode::OK);
    let rel = delete(&w, &path).await;
    assert_eq!(rel.status, StatusCode::NO_CONTENT);
    assert_eq!(delete(&w, &path).await.status, StatusCode::NO_CONTENT);
    // Each change went to the outbox (SSE reads it).
    let topics: Vec<String> = sqlx::query_scalar(
        "SELECT topic FROM outbox WHERE topic LIKE 'recipe.edit_session_%' ORDER BY id",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        topics,
        vec![
            "recipe.edit_session_started",
            "recipe.edit_session_started",
            "recipe.edit_session_started",
            "recipe.edit_session_released"
        ]
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn permissions_and_isolation(pool: PgPool) {
    let w = world(&pool).await;
    let viewer = uuid::Uuid::now_v7();
    sqlx::query("INSERT INTO users (id, display_name) VALUES ($1, 'V')")
        .bind(viewer)
        .execute(&pool)
        .await
        .unwrap();
    w.auth.add(viewer, w.ws, &["recipe.view"]);
    let denied = call_as(
        &w,
        viewer,
        "POST",
        "/recipes",
        Some(ipa()),
        &[("idempotency-key", "k1")],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    let (recipe, version) = domain::published_recipe(&w, ipa()).await;
    let read = call_as(&w, viewer, "GET", &format!("/recipes/{recipe}"), None, &[]).await;
    assert_eq!(read.status, StatusCode::OK);
    let publish = call_as(
        &w,
        viewer,
        "POST",
        &format!("/recipe-versions/{version}/publish"),
        Some(json!({})),
        &[("idempotency-key", "k2"), ("if-match", "\"1\"")],
    )
    .await;
    assert_eq!(publish.status, StatusCode::FORBIDDEN);
    // A publish without a fermentable is refused.
    let empty = post(
        &w,
        "/recipes",
        json!({"name": "Empty", "version": {"batch_volume_l": 10.0, "efficiency_pct": 70.0}}),
    )
    .await;
    let v = empty.body["draft_version_id"].as_str().unwrap();
    let etag = get(&w, &format!("/recipe-versions/{v}"))
        .await
        .header("etag")
        .to_owned();
    let p = post_with(
        &w,
        &format!("/recipe-versions/{v}/publish"),
        json!({}),
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(p.status, StatusCode::UNPROCESSABLE_ENTITY);
}

// --- E20 review flow (#1605, #1606; owner decisions K19, K27, K35) ---------------------------

async fn set_mode(w: &domain::World, mode: &str) {
    sqlx::query("UPDATE workspaces SET mode = $2 WHERE id = $1")
        .bind(w.ws)
        .bind(mode)
        .execute(&w.pool)
        .await
        .unwrap();
}

async fn add_member(w: &domain::World, user: Uuid) {
    sqlx::query("INSERT INTO workspace_members (id, workspace_id, user_id) VALUES ($1, $2, $3)")
        .bind(Uuid::now_v7())
        .bind(w.ws)
        .bind(user)
        .execute(&w.pool)
        .await
        .unwrap();
}

async fn new_user(w: &domain::World, perms: &[&str]) -> Uuid {
    let user = Uuid::now_v7();
    sqlx::query("INSERT INTO users (id, display_name) VALUES ($1, 'R')")
        .bind(user)
        .execute(&w.pool)
        .await
        .unwrap();
    w.auth.add(user, w.ws, perms);
    user
}

/// A new recipe; returns (recipe id, draft version id).
async fn draft_recipe(w: &domain::World) -> (String, String) {
    let r = post(w, "/recipes", ipa()).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    (
        r.body["id"].as_str().unwrap().to_owned(),
        r.body["draft_version_id"].as_str().unwrap().to_owned(),
    )
}

async fn etag_of(w: &domain::World, version: &str) -> String {
    get(w, &format!("/recipe-versions/{version}"))
        .await
        .header("etag")
        .to_owned()
}

/// Runs one review step as `user` with the current `ETag`.
async fn step(
    w: &domain::World,
    user: Uuid,
    version: &str,
    op: &str,
    body: Value,
) -> support::Reply {
    let etag = etag_of(w, version).await;
    call_as(
        w,
        user,
        "POST",
        &format!("/recipe-versions/{version}/{op}"),
        Some(body),
        &[("if-match", &etag)],
    )
    .await
}

/// A valid body for each review step.
fn body_for(op: &str) -> Value {
    if op == "reject" {
        json!({"reason": "x"})
    } else {
        json!({})
    }
}

fn states(reply: &support::Reply) -> Vec<String> {
    reply.body["review_history"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["state"].as_str().unwrap().to_owned())
        .collect()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn business_review_submit_approve_release(pool: PgPool) {
    let w = world(&pool).await;
    set_mode(&w, "business").await;
    add_member(&w, w.other).await;
    let (recipe, v) = draft_recipe(&w).await;

    let submitted = step(
        &w,
        w.admin,
        &v,
        "submit-review",
        json!({"note": "Please check hops", "reviewer_ids": [w.other]}),
    )
    .await;
    assert_eq!(submitted.status, StatusCode::OK, "{}", submitted.body);
    assert_eq!(submitted.body["review_state"], "in_review");
    assert_eq!(submitted.body["version"]["status"], "in_review");
    assert!(submitted.body["version"]["calc_summary"].is_object());
    assert_eq!(states(&submitted), ["in_review"]);
    let first = &submitted.body["review_history"][0];
    assert_eq!(first["actor_id"], json!(w.admin));
    assert_eq!(first["note"], "Please check hops");
    assert_eq!(
        submitted.header("etag"),
        format!("\"{}\"", submitted.body["version"]["version"])
    );

    // The version in review is immutable.
    let edit = patch(
        &w,
        &format!("/recipe-versions/{v}"),
        json!({"boil_time_min": 90.0}),
        &etag_of(&w, &v).await,
    )
    .await;
    assert_eq!(edit.status, StatusCode::CONFLICT, "{}", edit.body);

    // A stale `If-Match` gives `412`.
    let stale = call_as(
        &w,
        w.admin,
        "POST",
        &format!("/recipe-versions/{v}/approve"),
        Some(json!({})),
        &[("if-match", "\"1\"")],
    )
    .await;
    assert_eq!(
        stale.status,
        StatusCode::PRECONDITION_FAILED,
        "{}",
        stale.body
    );

    // K35: the submitter approves their own version in Business mode.
    let approved = step(&w, w.admin, &v, "approve", json!({"note": "OK"})).await;
    assert_eq!(approved.status, StatusCode::OK, "{}", approved.body);
    assert_eq!(approved.body["review_state"], "approved");
    assert_eq!(states(&approved), ["in_review", "approved"]);
    let r = get(&w, &format!("/recipes/{recipe}")).await;
    assert_eq!(r.body["approved_version_id"].as_str(), Some(v.as_str()));
    assert!(r.body["draft_version_id"].is_null(), "{}", r.body);

    let again = step(&w, w.admin, &v, "approve", json!({})).await;
    assert_eq!(again.status, StatusCode::CONFLICT, "{}", again.body);
    assert_eq!(again.body["errors"][0]["code"], "invalid_transition");

    // K19: release is a separate step.
    let released = step(
        &w,
        w.admin,
        &v,
        "release",
        json!({"effective_from": "2026-12-20"}),
    )
    .await;
    assert_eq!(released.status, StatusCode::OK, "{}", released.body);
    assert_eq!(released.body["review_state"], "released");
    assert_eq!(released.body["version"]["status"], "released");
    assert_eq!(states(&released), ["in_review", "approved", "released"]);
    let vid = Uuid::parse_str(&v).unwrap();
    let effective: Option<chrono::NaiveDate> = sqlx::query_scalar(
        "SELECT effective_from FROM recipe_review_events \
         WHERE recipe_version_id = $1 AND state = 'released'",
    )
    .bind(vid)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(
        effective.map(|d| d.to_string()).as_deref(),
        Some("2026-12-20")
    );
    // Approve and release are in the audit trail with the actor.
    let audit: Vec<(String, Option<Uuid>)> =
        sqlx::query_as("SELECT action, actor_id FROM audit_log WHERE record_id = $1 ORDER BY seq")
            .bind(vid)
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(
        audit,
        vec![
            ("recipe.approve".to_owned(), Some(w.admin)),
            ("recipe.approve".to_owned(), Some(w.admin)),
        ]
    );
    let release_again = step(&w, w.admin, &v, "release", json!({})).await;
    assert_eq!(release_again.status, StatusCode::CONFLICT);
}

/// Approves `version` through the review steps (submit, approve) as the admin.
async fn approve_version(w: &domain::World, version: &str) {
    for op in ["submit-review", "approve"] {
        let r = step(w, w.admin, version, op, json!({})).await;
        assert_eq!(r.status, StatusCode::OK, "{op}: {}", r.body);
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn new_draft_copies_the_released_version_not_an_older_approved_one(pool: PgPool) {
    let w = world(&pool).await;
    set_mode(&w, "business").await;
    let (recipe, v1) = draft_recipe(&w).await;
    approve_version(&w, &v1).await;

    // v2 starts from v1, gets its own boil time, then is approved and released.
    let v2 = post(&w, &format!("/recipes/{recipe}/versions"), json!({})).await;
    assert_eq!(v2.status, StatusCode::CREATED, "{}", v2.body);
    let v2 = v2.body["id"].as_str().unwrap().to_owned();
    let edit = patch(
        &w,
        &format!("/recipe-versions/{v2}"),
        json!({"boil_time_min": 75.0}),
        &etag_of(&w, &v2).await,
    )
    .await;
    assert_eq!(edit.status, StatusCode::OK, "{}", edit.body);
    approve_version(&w, &v2).await;
    let released = step(&w, w.admin, &v2, "release", json!({})).await;
    assert_eq!(released.status, StatusCode::OK, "{}", released.body);

    // A new draft without `from_version_id` copies v2 (the released version), not v1.
    let v3 = post(&w, &format!("/recipes/{recipe}/versions"), json!({})).await;
    assert_eq!(v3.status, StatusCode::CREATED, "{}", v3.body);
    assert_eq!(v3.body["boil_time_min"], 75.0, "{}", v3.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn review_reject_needs_a_reason_and_allows_a_new_draft(pool: PgPool) {
    let w = world(&pool).await;
    set_mode(&w, "business").await;
    let (recipe, v) = draft_recipe(&w).await;
    let submitted = step(&w, w.admin, &v, "submit-review", json!({})).await;
    assert_eq!(submitted.status, StatusCode::OK, "{}", submitted.body);

    let blank = step(&w, w.admin, &v, "reject", json!({"reason": "   "})).await;
    assert_eq!(
        blank.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        blank.body
    );
    assert_eq!(blank.body["errors"][0]["field"], "/reason");
    // `reason` is a required field of the body.
    let missing = step(&w, w.admin, &v, "reject", json!({})).await;
    assert_eq!(missing.status, StatusCode::BAD_REQUEST, "{}", missing.body);

    let rejected = step(&w, w.admin, &v, "reject", json!({"reason": "Too bitter"})).await;
    assert_eq!(rejected.status, StatusCode::OK, "{}", rejected.body);
    assert_eq!(rejected.body["review_state"], "rejected");
    assert_eq!(states(&rejected), ["in_review", "rejected"]);
    assert_eq!(rejected.body["review_history"][1]["note"], "Too bitter");

    // A rejected version is final.
    for op in ["approve", "release", "submit-review", "reject"] {
        let r = step(&w, w.admin, &v, op, body_for(op)).await;
        assert_eq!(r.status, StatusCode::CONFLICT, "{op}: {}", r.body);
    }
    // The author starts a new draft; it copies the rejected version.
    let next = post(&w, &format!("/recipes/{recipe}/versions"), json!({})).await;
    assert_eq!(next.status, StatusCode::CREATED, "{}", next.body);
    assert_eq!(next.body["status"], "draft");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn review_rejects_wrong_transitions_and_bad_input(pool: PgPool) {
    let w = world(&pool).await;
    set_mode(&w, "business").await;
    let (_, v) = draft_recipe(&w).await;
    for op in ["approve", "reject", "release"] {
        let r = step(&w, w.admin, &v, op, body_for(op)).await;
        assert_eq!(r.status, StatusCode::CONFLICT, "{op}: {}", r.body);
    }
    // A reviewer must be an active member of the workspace.
    let stranger = step(
        &w,
        w.admin,
        &v,
        "submit-review",
        json!({"reviewer_ids": [Uuid::now_v7()]}),
    )
    .await;
    assert_eq!(
        stranger.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        stranger.body
    );
    assert_eq!(stranger.body["errors"][0]["field"], "/reviewer_ids/0");
    let unknown = step(&w, w.admin, &v, "submit-review", json!({"other": 1})).await;
    assert_ne!(unknown.status, StatusCode::OK, "{}", unknown.body);

    let submitted = step(&w, w.admin, &v, "submit-review", json!({})).await;
    assert_eq!(submitted.status, StatusCode::OK, "{}", submitted.body);
    let release = step(&w, w.admin, &v, "release", json!({})).await;
    assert_eq!(release.status, StatusCode::CONFLICT, "{}", release.body);
    let resubmit = step(&w, w.admin, &v, "submit-review", json!({})).await;
    assert_eq!(resubmit.status, StatusCode::CONFLICT, "{}", resubmit.body);

    // A draft without a fermentable cannot go to review.
    let empty = post(
        &w,
        "/recipes",
        json!({"name": "Empty", "version": {"batch_volume_l": 10.0, "efficiency_pct": 70.0}}),
    )
    .await;
    let e = empty.body["draft_version_id"].as_str().unwrap();
    let r = step(&w, w.admin, e, "submit-review", json!({})).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn review_permissions(pool: PgPool) {
    let w = world(&pool).await;
    set_mode(&w, "business").await;
    let viewer = new_user(&w, &["recipe.view"]).await;
    let editor = new_user(&w, &["recipe.view", "recipe.edit"]).await;
    let (_, v) = draft_recipe(&w).await;

    let denied = step(&w, viewer, &v, "submit-review", json!({})).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);
    let submitted = step(&w, editor, &v, "submit-review", json!({})).await;
    assert_eq!(submitted.status, StatusCode::OK, "{}", submitted.body);
    for op in ["approve", "reject", "release"] {
        let r = step(&w, editor, &v, op, body_for(op)).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{op}: {}", r.body);
    }
    // An authorized user approves; the history keeps both actors.
    let approved = step(&w, w.admin, &v, "approve", json!({})).await;
    assert_eq!(approved.status, StatusCode::OK, "{}", approved.body);
    assert_eq!(
        approved.body["review_history"][0]["actor_id"],
        json!(editor)
    );
    assert_eq!(
        approved.body["review_history"][1]["actor_id"],
        json!(w.admin)
    );
    // Another workspace cannot see the version.
    let outsider = Uuid::now_v7();
    sqlx::query("INSERT INTO users (id, display_name) VALUES ($1, 'O')")
        .bind(outsider)
        .execute(&pool)
        .await
        .unwrap();
    let r = call_as(
        &w,
        outsider,
        "POST",
        &format!("/recipe-versions/{v}/release"),
        Some(json!({})),
        &[("if-match", "\"1\"")],
    )
    .await;
    assert!(
        matches!(r.status, StatusCode::FORBIDDEN | StatusCode::NOT_FOUND),
        "{}",
        r.status
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn home_author_reviews_own_version(pool: PgPool) {
    // K35: the same flow works in Home mode; the author approves and releases.
    let w = world(&pool).await;
    let (_, v) = draft_recipe(&w).await;
    for (op, state) in [
        ("submit-review", "in_review"),
        ("approve", "approved"),
        ("release", "released"),
    ] {
        let r = step(&w, w.admin, &v, op, json!({})).await;
        assert_eq!(r.status, StatusCode::OK, "{op}: {}", r.body);
        assert_eq!(r.body["review_state"], state);
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn approval_box_lists_versions_that_wait_for_an_approver(pool: PgPool) {
    let w = world(&pool).await;
    set_mode(&w, "business").await;
    let editor = new_user(&w, &["recipe.view", "recipe.edit"]).await;
    let (recipe, v1) = draft_recipe(&w).await;
    let (_, v2) = draft_recipe(&w).await;

    let empty = call_as(&w, w.admin, "GET", "/recipe-reviews", None, &[]).await;
    assert_eq!(empty.status, StatusCode::OK, "{}", empty.body);
    assert_eq!(empty.body["items"], json!([]));

    let submitted = step(&w, editor, &v1, "submit-review", json!({})).await;
    assert_eq!(submitted.status, StatusCode::OK, "{}", submitted.body);
    approve_version(&w, &v2).await;

    let queue = call_as(&w, w.admin, "GET", "/recipe-reviews", None, &[]).await;
    assert_eq!(queue.status, StatusCode::OK, "{}", queue.body);
    let items = queue.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 2, "{}", queue.body);
    assert_eq!(items[0]["version_id"].as_str(), Some(v1.as_str()));
    assert_eq!(items[0]["recipe_id"].as_str(), Some(recipe.as_str()));
    assert_eq!(items[0]["review_state"], "in_review");
    assert_eq!(items[0]["requested_by"], json!(editor));
    assert_eq!(items[1]["version_id"].as_str(), Some(v2.as_str()));
    assert_eq!(items[1]["review_state"], "approved");
    // The listed row version is the `If-Match` of the next step.
    let etag = format!("\"{}\"", items[0]["version"]);
    assert_eq!(etag, etag_of(&w, &v1).await);

    // A released version leaves the box.
    let released = step(&w, w.admin, &v2, "release", json!({})).await;
    assert_eq!(released.status, StatusCode::OK, "{}", released.body);
    let after = call_as(&w, w.admin, "GET", "/recipe-reviews", None, &[]).await;
    let ids: Vec<&str> = after.body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["version_id"].as_str().unwrap())
        .collect();
    assert_eq!(ids, [v1.as_str()]);

    // Only an approver sees the box.
    let denied = call_as(&w, editor, "GET", "/recipe-reviews", None, &[]).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn adjust_previews_amounts_for_a_target_and_saves_nothing(pool: PgPool) {
    let w = world(&pool).await;
    let recipe = post(&w, "/recipes", ipa()).await;
    assert_eq!(recipe.status, StatusCode::CREATED, "{}", recipe.body);
    let v = recipe.body["draft_version_id"].as_str().unwrap().to_owned();
    let path = format!("/recipe-versions/{v}/adjust");
    let before = post(&w, &format!("/recipe-versions/{v}/calculate"), json!({})).await;
    assert_eq!(before.status, StatusCode::OK, "{}", before.body);
    let og0 = before.body["og_sg"].as_f64().unwrap();
    let ibu0 = before.body["ibu"].as_f64().unwrap();

    // OG: fermentables scale by the same ratio, the IBU stays.
    let og = post(&w, &path, json!({"target": "og", "value": og0 + 0.010})).await;
    assert_eq!(og.status, StatusCode::OK, "{}", og.body);
    assert_eq!(og.body["status"], "adjusted");
    assert_eq!(og.body["target"], "og");
    let og_new = og.body["summary"]["og_sg"].as_f64().unwrap();
    assert!((og_new - (og0 + 0.010)).abs() < 1e-9, "{og_new}");
    let ibu_new = og.body["summary"]["ibu"].as_f64().unwrap();
    assert!((ibu_new - ibu0).abs() < 1e-6, "{ibu_new} vs {ibu0}");
    let pale = og.body["fermentables"][0]["amount_kg"].as_f64().unwrap();
    let crystal = og.body["fermentables"][1]["amount_kg"].as_f64().unwrap();
    assert!(pale > 4.5);
    assert!((pale / crystal - 4.5 / 0.4).abs() < 1e-9);
    assert!(og.body["fermentables"][0].get("id").is_none());
    assert_eq!(og.body["fermentables"][0]["name"], "Pale malt");

    // IBU: hops scale, fermentables stay.
    let ibu = post(&w, &path, json!({"target": "ibu", "value": 30.0})).await;
    assert_eq!(ibu.status, StatusCode::OK, "{}", ibu.body);
    assert_eq!(ibu.body["status"], "adjusted");
    assert!((ibu.body["summary"]["ibu"].as_f64().unwrap() - 30.0).abs() < 1e-6);
    assert_eq!(ibu.body["fermentables"][0]["amount_kg"], 4.5);

    // Colour: a target outside the reachable range changes nothing.
    let color = post(&w, &path, json!({"target": "color", "value": 200.0})).await;
    assert_eq!(color.status, StatusCode::OK, "{}", color.body);
    assert_eq!(color.body["status"], "out_of_range");
    assert!(color.body["color_max_srm"].as_f64().unwrap() < 200.0);
    assert_eq!(color.body["fermentables"][0]["amount_kg"], 4.5);

    // Field limits and the body shape.
    let low = post(&w, &path, json!({"target": "og", "value": 0.9})).await;
    assert_eq!(low.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", low.body);
    assert_eq!(low.body["errors"][0]["field"], "/value");
    let bad = post(&w, &path, json!({"target": "abv", "value": 5.0})).await;
    assert_eq!(bad.status, StatusCode::BAD_REQUEST, "{}", bad.body);

    // Nothing is saved.
    let after = get(&w, &format!("/recipe-versions/{v}")).await;
    assert_eq!(after.body["fermentables"][0]["amount_kg"], 4.5);
}

async fn draft_of(w: &domain::World, body: Value) -> String {
    let r = post(w, "/recipes", body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body["draft_version_id"].as_str().unwrap().to_owned()
}

async fn calculated(w: &domain::World, version: &str) -> Value {
    let c = post(
        w,
        &format!("/recipe-versions/{version}/calculate"),
        json!({}),
    )
    .await;
    assert_eq!(c.status, StatusCode::OK, "{}", c.body);
    c.body
}

fn f(v: &Value) -> f64 {
    v.as_f64().unwrap_or_else(|| panic!("no number: {v}"))
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn scaled_summary_agrees_with_ibu_reached(pool: PgPool) {
    // #1890: the scaling and the summary use the same boil volume of the target equipment, also
    // when the source version sets no boil volume.
    let w = world(&pool).await;
    let mut body = ipa();
    body["version"]
        .as_object_mut()
        .unwrap()
        .remove("boil_volume_l");
    let v = draft_of(&w, body).await;
    let source = calculated(&w, &v).await;
    for (name, boil) in [("Planned boil", None), ("Set boil", Some(50.0))] {
        let mut eq = json!({"name": name, "batch_volume_l": 40.0, "efficiency_pct": 78.0,
            "trub_loss_l": 2.0, "boil_off_l_per_h": 6.0, "cooling_shrinkage_pct": 4.0,
            "boil_time_min": 60.0});
        if let Some(b) = boil {
            eq["boil_volume_l"] = json!(b);
        }
        let eq = post(&w, "/equipment", eq).await;
        assert_eq!(eq.status, StatusCode::CREATED, "{}", eq.body);
        let s = post(
            &w,
            &format!("/recipe-versions/{v}/scale"),
            json!({"equipment_id": eq.body["id"]}),
        )
        .await;
        assert_eq!(s.status, StatusCode::OK, "{}", s.body);
        assert_eq!(s.body["ibu_reached"], true);
        let (got, want) = (f(&s.body["summary"]["ibu"]), f(&source["ibu"]));
        assert!((got - want).abs() < 1e-4, "{name}: {got} != {want}");
        assert_eq!(s.body["boil_volume_l"], json!(boil), "{name}");
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn draft_without_equipment_and_efficiency_takes_the_default(pool: PgPool) {
    // #1890, K57: the wizard can skip the equipment step. The draft then takes 72 percent.
    let w = world(&pool).await;
    let v = draft_of(
        &w,
        json!({"name": "No kit", "version": {"batch_volume_l": 20.0}}),
    )
    .await;
    let got = get(&w, &format!("/recipe-versions/{v}")).await;
    assert_eq!(got.status, StatusCode::OK, "{}", got.body);
    assert_eq!(got.body["efficiency_pct"], 72.0);
    assert!(got.body["equipment_id"].is_null(), "{}", got.body);

    // A sent efficiency stays.
    let own = draft_of(
        &w,
        json!({"name": "Own", "version": {"batch_volume_l": 20.0, "efficiency_pct": 65.0}}),
    )
    .await;
    let got = get(&w, &format!("/recipe-versions/{own}")).await;
    assert_eq!(got.body["efficiency_pct"], 65.0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn calculation_gives_the_share_of_each_fermentable(pool: PgPool) {
    // #1878: the engine gives the weight share of each fermentable line (spec 07 §9); the client
    // only shows it.
    let w = world(&pool).await;
    let v = draft_of(&w, ipa()).await;
    let lines = get(&w, &format!("/recipe-versions/{v}")).await.body["fermentables"].clone();
    let body = calculated(&w, &v).await;
    let shares = body["fermentable_shares"].as_array().unwrap();
    assert_eq!(shares.len(), 2, "{body}");
    assert_eq!(shares[0]["line_id"], lines[0]["id"]);
    assert_eq!(shares[1]["line_id"], lines[1]["id"]);
    // Pale 4.5 kg and Crystal 0.4 kg of 4.9 kg.
    assert!((f(&shares[0]["share_pct"]) - 4.5 / 4.9 * 100.0).abs() < 1e-9);
    assert!((f(&shares[1]["share_pct"]) - 0.4 / 4.9 * 100.0).abs() < 1e-9);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn new_draft_summary_names_its_own_lines(pool: PgPool) {
    let w = world(&pool).await;
    let (recipe, _) = domain::published_recipe(&w, ipa()).await;
    let r = post(&w, &format!("/recipes/{recipe}/versions"), json!({})).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let lines = r.body["fermentables"].as_array().unwrap();
    let shares = r.body["calc_summary"]["fermentable_shares"]
        .as_array()
        .unwrap();
    assert_eq!(shares.len(), lines.len(), "{}", r.body);
    for (share, line) in shares.iter().zip(lines) {
        assert_eq!(share["line_id"], line["id"], "{}", r.body);
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn recipes_that_use_an_ingredient(pool: PgPool) {
    let w = world(&pool).await;
    let hop = post(
        &w,
        "/ingredients",
        json!({"kind": "hop", "name": "House hop", "detail": {"alpha_pct": 12.0, "form": "pellet"}}),
    )
    .await;
    assert_eq!(hop.status, StatusCode::CREATED, "{}", hop.body);
    let hop = hop.body["id"].as_str().unwrap().to_owned();
    let line = |usage: &str, amount: f64| json!({"ingredient_id": hop, "amount_kg": amount, "usage": usage, "time_min": 10.0});
    let mut ids = Vec::new();
    for name in ["Beta", "Alpha", "Gamma"] {
        let mut body = ipa();
        body["name"] = json!(name);
        // `Gamma` does not use the hop.
        if name != "Gamma" {
            body["version"]["hops"] = json!([line("whirlpool", 0.05), line("dry_hop", 0.06)]);
        }
        let r = post(&w, "/recipes", body).await;
        assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
        ids.push(r.body["id"].as_str().unwrap().to_owned());
    }
    let path = format!("/ingredients/{hop}/recipes");
    let first = get(&w, &format!("{path}?limit=1")).await;
    assert_eq!(first.status, StatusCode::OK, "{}", first.body);
    assert_eq!(first.body["items"][0]["name"], "Alpha");
    assert_eq!(first.body["items"][0]["status"], "draft");
    assert_eq!(
        first.body["items"][0]["lines"],
        json!([
            {"usage": "whirlpool", "amount": 0.05, "unit": "kg", "time_min": 10.0},
            {"usage": "dry_hop", "amount": 0.06, "unit": "kg", "time_min": 10.0}
        ])
    );
    let cursor = first.body["next_cursor"].as_str().unwrap();
    let second = get(&w, &format!("{path}?limit=1&cursor={cursor}")).await;
    assert_eq!(second.body["items"][0]["name"], "Beta");
    assert!(second.body["next_cursor"].is_null());

    // A deleted recipe is not listed.
    let one = format!("/recipes/{}", ids[1]);
    let etag = get(&w, &one).await.header("etag").to_owned();
    let gone = call_as(&w, w.admin, "DELETE", &one, None, &[("if-match", &etag)]).await;
    assert_eq!(gone.status, StatusCode::NO_CONTENT, "{}", gone.body);
    let rest = get(&w, &path).await;
    assert_eq!(rest.body["items"].as_array().unwrap().len(), 1);

    // Permission: `recipe.view`.
    w.auth.add(w.other, w.ws, &[]);
    let full = format!("/v1/workspaces/{}{path}", w.ws);
    let denied = call_as(&w, w.other, "GET", &path, None, &[]).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{full}");

    // Another workspace: the workspace ingredient does not exist there, and a shared library
    // ingredient shows only the recipes of the workspace of the request.
    let other = world(&pool).await;
    assert_eq!(get(&other, &path).await.status, StatusCode::NOT_FOUND);
    let shared = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO ingredients (id, kind, name, source) VALUES ($1, 'hop', 'Shared', 'library')",
    )
    .bind(shared)
    .execute(&pool)
    .await
    .unwrap();
    sqlx::query("UPDATE recipe_hops SET ingredient_id = $1")
        .bind(shared)
        .execute(&pool)
        .await
        .unwrap();
    let library = format!("/ingredients/{shared}/recipes");
    let mine = get(&w, &library).await;
    assert_eq!(mine.body["items"][0]["name"], "Beta", "{}", mine.body);
    assert_eq!(mine.body["items"].as_array().unwrap().len(), 2);
    let theirs = get(&other, &library).await;
    assert_eq!(theirs.status, StatusCode::OK, "{}", theirs.body);
    assert_eq!(theirs.body["items"], json!([]));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn every_field_of_a_line_comes_back_as_it_was_sent(pool: PgPool) {
    // The insert binds the columns by position, so two fields of the same type must not swap.
    // Every value of a line is different from the others.
    let w = world(&pool).await;
    let lines = [
        (
            "fermentables",
            json!({"name": "Acid malt", "amount_kg": 1.1, "usage": "mash", "grain_type": "grain",
                "yield_pct": 71.0, "color_srm": 3.5, "not_fermentable": true,
                "late_extract_min": 12.0, "max_in_batch_pct": 13.0, "ibu_l_per_kg": 14.0,
                "acid_pct": 2.5}),
        ),
        (
            "hops",
            json!({"name": "Hop", "amount_kg": 0.021, "alpha_pct": 11.0, "form": "leaf",
                "usage": "whirlpool", "time_min": 22.0, "whirlpool_temp_c": 82.0}),
        ),
        (
            "yeasts",
            json!({"name": "Yeast", "form": "dry", "min_attenuation_pct": 72.0,
                "max_attenuation_pct": 78.0, "tolerance_abv_pct": 9.0, "add_to_secondary": true,
                "total_cells_billion": 200.0, "viable_cells_billion": 180.0, "packs": 3.0,
                "viability_pct": 91.0, "use_packages": false, "amount_kg": 0.011,
                "cells_per_ml_billion": 1.5, "dry_pitch_rate_g_per_hl": 65.0}),
        ),
        (
            "miscs",
            json!({"name": "Fining", "amount": 0.005, "is_liquid": true, "usage": "boil",
                "time_min": 15.0}),
        ),
        (
            "water_additions",
            json!({"agent": "lactic_acid", "stage": "sparge", "amount_kg": 0.002,
                "concentration_pct": 88.0}),
        ),
    ];
    let mut body = ipa();
    for (section, line) in &lines {
        body["version"][*section] = json!([line]);
    }
    let version = draft_of(&w, body).await;
    let read = get(&w, &format!("/recipe-versions/{version}")).await;
    assert_eq!(read.status, StatusCode::OK, "{}", read.body);
    for (section, line) in &lines {
        for (field, sent) in line.as_object().unwrap() {
            let got = &read.body[*section][0][field];
            match sent.as_f64() {
                Some(number) => assert_eq!(got.as_f64(), Some(number), "{section}.{field}"),
                None => assert_eq!(got, sent, "{section}.{field}"),
            }
        }
    }
}
