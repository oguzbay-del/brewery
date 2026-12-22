//! Shared ingredient library from open data (owner decision 2026-12-22).
//!
//! The rows come from `data/kutuphane.json`. The converter `araclar/kutuphane_donustur.py`
//! writes that file from `j-loewen/open-brewing-data` (`ODbL-1.0`) and `kasperg3/HopDatabase` (MIT).
//! Sources, commits and licences: `data/KAYNAKLAR.md`. Every row keeps its source
//! (`ingredients.data_source`) and licence (`ingredients.data_license`).
//!
//! [`seed_library`] writes the rows as shared library rows (no workspace). The id comes from the
//! stable source reference, so a second run adds nothing and a data update changes the same rows.
//! Rows that a later data file does not have stay in the table: recipes can refer to them.

use std::collections::HashSet;

use serde::Deserialize;
use serde_json::{Map, Value};
use sqlx::PgPool;

use crate::{Error, Result};

/// The library data file, embedded at compile time.
pub const LIBRARY_JSON: &str = include_str!("../data/kutuphane.json");

/// Version of the data file format that this code reads.
pub const LIBRARY_FORMAT: u32 = 1;

/// The parsed library data file.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LibraryData {
    /// Format version ([`LIBRARY_FORMAT`]).
    pub format: u32,
    /// The data sources.
    pub sources: Vec<LibrarySource>,
    /// The ingredients.
    pub ingredients: Vec<LibraryIngredient>,
}

/// One data source of the library.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LibrarySource {
    /// Key used as the prefix of `ref` and `data_source`.
    pub key: String,
    /// Repository URL.
    pub url: String,
    /// Commit of the source that the file was made from.
    pub commit: String,
    /// SPDX licence name.
    pub license: String,
}

/// One ingredient of the library file.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LibraryIngredient {
    /// Stable reference in the main source (`<source key>:<id in the source>`). Gives the id.
    #[serde(rename = "ref")]
    pub reference: String,
    /// Full source when it is not `ref` alone (a hop that takes a value from a second source).
    pub data_source: Option<String>,
    /// SPDX licence name(s), `"; "` between two.
    pub data_license: String,
    /// `fermentable`, `hop`, `yeast` or `misc`.
    pub kind: String,
    /// Name.
    pub name: String,
    /// Manufacturer.
    pub manufacturer: Option<String>,
    /// Product code of the manufacturer.
    pub product_code: Option<String>,
    /// Origin (ISO 3166 country code).
    pub origin: Option<String>,
    /// Notes.
    pub notes: Option<String>,
    /// Columns of the kind table (`ingredient_fermentables`, ...), in their units.
    pub detail: Map<String, Value>,
}

impl LibraryIngredient {
    /// The source that is written to `ingredients.data_source`.
    #[must_use]
    pub fn source(&self) -> &str {
        self.data_source.as_deref().unwrap_or(&self.reference)
    }
}

/// Number of rows of each kind.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct LibraryCounts {
    /// Fermentables.
    pub fermentables: usize,
    /// Hops.
    pub hops: usize,
    /// Yeasts.
    pub yeasts: usize,
    /// Miscellaneous ingredients.
    pub miscs: usize,
}

impl LibraryCounts {
    /// All rows.
    #[must_use]
    pub fn total(&self) -> usize {
        self.fermentables + self.hops + self.yeasts + self.miscs
    }
}

/// Columns of each kind table that the file may set, with the required ones.
const DETAIL_COLUMNS: [(&str, &[&str], &[&str]); 4] = [
    (
        "fermentable",
        &[
            "grain_type",
            "yield_pct",
            "color_srm",
            "moisture_pct",
            "diastatic_power_lintner",
            "protein_pct",
            "max_in_batch_pct",
            "not_fermentable",
        ],
        &["grain_type", "yield_pct", "color_srm"],
    ),
    ("hop", &["form", "alpha_pct", "beta_pct"], &["alpha_pct"]),
    (
        "yeast",
        &[
            "form",
            "min_attenuation_pct",
            "max_attenuation_pct",
            "tolerance_abv_pct",
            "flocculation",
            "min_temp_c",
            "max_temp_c",
            "dry_pitch_rate_g_per_hl",
        ],
        &["form", "min_attenuation_pct", "max_attenuation_pct"],
    ),
    (
        "misc",
        &["misc_kind", "default_usage", "is_liquid"],
        &["misc_kind"],
    ),
];

fn invalid(message: String) -> Error {
    Error::InvalidLibraryData(message)
}

/// Parses and checks the embedded library file.
///
/// # Errors
/// Returns [`Error::InvalidLibraryData`] when the file does not parse or a row breaks a rule.
pub fn library_data() -> Result<LibraryData> {
    let data: LibraryData =
        serde_json::from_str(LIBRARY_JSON).map_err(|e| invalid(format!("parse: {e}")))?;
    validate(&data)?;
    Ok(data)
}

/// Checks the rules that the database does not check, and fails early on the ones it does.
///
/// # Errors
/// Returns [`Error::InvalidLibraryData`] with the first broken rule.
pub fn validate(data: &LibraryData) -> Result<()> {
    if data.format != LIBRARY_FORMAT {
        return Err(invalid(format!("unknown format {}", data.format)));
    }
    let keys: HashSet<&str> = data.sources.iter().map(|s| s.key.as_str()).collect();
    let mut refs = HashSet::new();
    let mut names = HashSet::new();
    for row in &data.ingredients {
        let at = &row.reference;
        let Some((_, allowed, required)) = DETAIL_COLUMNS.iter().find(|(k, ..)| *k == row.kind)
        else {
            return Err(invalid(format!("{at}: unknown kind {}", row.kind)));
        };
        let source_key = row.reference.split(':').next().unwrap_or_default();
        if !keys.contains(source_key) {
            return Err(invalid(format!("{at}: unknown source")));
        }
        if !refs.insert(row.reference.as_str()) {
            return Err(invalid(format!("{at}: duplicate ref")));
        }
        let name_key = (
            row.kind.as_str(),
            row.name.to_lowercase(),
            row.manufacturer.clone(),
        );
        if !names.insert(name_key) {
            return Err(invalid(format!("{at}: duplicate name {}", row.name)));
        }
        if row.name.trim().is_empty() || row.name.chars().count() > 200 {
            return Err(invalid(format!("{at}: name length")));
        }
        if row.data_license.trim().is_empty() || row.source().chars().count() > 300 {
            return Err(invalid(format!("{at}: source or licence")));
        }
        for key in row.detail.keys() {
            if !allowed.contains(&key.as_str()) {
                return Err(invalid(format!("{at}: unknown detail field {key}")));
            }
        }
        for key in *required {
            if row.detail.get(*key).is_none_or(Value::is_null) {
                return Err(invalid(format!("{at}: missing {key}")));
            }
        }
        for (key, value) in &row.detail {
            if let Some(n) = value.as_f64()
                && key.ends_with("_pct")
                && !(0.0..=100.0).contains(&n)
            {
                return Err(invalid(format!("{at}: {key} out of range")));
            }
        }
        // A missing value is left out of the file; a zero yield is real only for a row that
        // adds no extract (hulls).
        if row.kind == "fermentable"
            && row.detail.get("yield_pct").and_then(Value::as_f64) == Some(0.0)
            && row.detail.get("not_fermentable") != Some(&Value::Bool(true))
        {
            return Err(invalid(format!("{at}: zero yield")));
        }
        if row.kind == "hop" && row.detail.get("alpha_pct").and_then(Value::as_f64) == Some(0.0) {
            return Err(invalid(format!("{at}: zero alpha")));
        }
    }
    Ok(())
}

/// Counts the rows of each kind.
#[must_use]
pub fn counts(data: &LibraryData) -> LibraryCounts {
    let mut c = LibraryCounts::default();
    for row in &data.ingredients {
        match row.kind.as_str() {
            "fermentable" => c.fermentables += 1,
            "hop" => c.hops += 1,
            "yeast" => c.yeasts += 1,
            _ => c.miscs += 1,
        }
    }
    c
}

/// The detail rows of one kind as a JSON array for `jsonb_to_recordset`, with the `ref`.
fn detail_rows(data: &LibraryData, kind: &str) -> Value {
    Value::Array(
        data.ingredients
            .iter()
            .filter(|r| r.kind == kind)
            .map(|r| {
                let mut row = r.detail.clone();
                row.insert("ref".into(), Value::String(r.reference.clone()));
                Value::Object(row)
            })
            .collect(),
    )
}

const ID: &str = "md5('library:' || r.ref)::uuid";

/// Writes the library rows as shared rows. Safe to repeat: a row that did not change is not
/// touched (its `version` stays).
///
/// # Errors
/// Returns [`Error::InvalidLibraryData`] for a bad file and the database error otherwise.
#[allow(clippy::too_many_lines)] // one statement for each table
pub async fn seed_library(pool: &PgPool) -> Result<LibraryCounts> {
    let data = library_data()?;
    let common: Value = data
        .ingredients
        .iter()
        .map(|r| {
            serde_json::json!({
                "ref": r.reference, "kind": r.kind, "name": r.name,
                "manufacturer": r.manufacturer, "product_code": r.product_code,
                "origin": r.origin, "notes": r.notes,
                "data_source": r.source(), "data_license": r.data_license,
            })
        })
        .collect();

    let mut tx = pool.begin().await?;
    sqlx::query("SET LOCAL ROLE app_owner")
        .execute(&mut *tx)
        .await?;

    sqlx::query(sqlx::AssertSqlSafe(format!(
        "INSERT INTO ingredients (id, workspace_id, kind, name, manufacturer, product_code, \
             origin, notes, source, data_source, data_license) \
         SELECT {ID}, NULL, r.kind, r.name, r.manufacturer, r.product_code, r.origin, r.notes, \
             'library', r.data_source, r.data_license \
         FROM jsonb_to_recordset($1) AS r(ref text, kind text, name text, manufacturer text, \
             product_code text, origin text, notes text, data_source text, data_license text) \
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, \
             manufacturer = EXCLUDED.manufacturer, product_code = EXCLUDED.product_code, \
             origin = EXCLUDED.origin, notes = EXCLUDED.notes, \
             data_source = EXCLUDED.data_source, data_license = EXCLUDED.data_license \
         WHERE ingredients.workspace_id IS NULL AND ingredients.kind = EXCLUDED.kind \
           AND (ingredients.name, ingredients.manufacturer, ingredients.product_code, \
                ingredients.origin, ingredients.notes, ingredients.data_source, \
                ingredients.data_license) \
               IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.manufacturer, EXCLUDED.product_code, \
                EXCLUDED.origin, EXCLUDED.notes, EXCLUDED.data_source, EXCLUDED.data_license)"
    )))
    .bind(&common)
    .execute(&mut *tx)
    .await?;

    sqlx::query(sqlx::AssertSqlSafe(format!(
        "INSERT INTO ingredient_fermentables (id, workspace_id, grain_type, yield_pct, color_srm, \
             moisture_pct, diastatic_power_lintner, protein_pct, max_in_batch_pct, not_fermentable) \
         SELECT {ID}, NULL, r.grain_type, r.yield_pct, r.color_srm, r.moisture_pct, \
             r.diastatic_power_lintner, r.protein_pct, COALESCE(r.max_in_batch_pct, 100), \
             COALESCE(r.not_fermentable, false) \
         FROM jsonb_to_recordset($1) AS r(ref text, grain_type text, yield_pct float8, \
             color_srm float8, moisture_pct float8, diastatic_power_lintner float8, \
             protein_pct float8, max_in_batch_pct float8, not_fermentable boolean) \
         ON CONFLICT (id) DO UPDATE SET grain_type = EXCLUDED.grain_type, \
             yield_pct = EXCLUDED.yield_pct, color_srm = EXCLUDED.color_srm, \
             moisture_pct = EXCLUDED.moisture_pct, \
             diastatic_power_lintner = EXCLUDED.diastatic_power_lintner, \
             protein_pct = EXCLUDED.protein_pct, max_in_batch_pct = EXCLUDED.max_in_batch_pct, \
             not_fermentable = EXCLUDED.not_fermentable \
         WHERE ingredient_fermentables.workspace_id IS NULL \
           AND (ingredient_fermentables.grain_type, ingredient_fermentables.yield_pct, \
                ingredient_fermentables.color_srm, ingredient_fermentables.moisture_pct, \
                ingredient_fermentables.diastatic_power_lintner, \
                ingredient_fermentables.protein_pct, ingredient_fermentables.max_in_batch_pct, \
                ingredient_fermentables.not_fermentable) \
               IS DISTINCT FROM (EXCLUDED.grain_type, EXCLUDED.yield_pct, EXCLUDED.color_srm, \
                EXCLUDED.moisture_pct, EXCLUDED.diastatic_power_lintner, EXCLUDED.protein_pct, \
                EXCLUDED.max_in_batch_pct, EXCLUDED.not_fermentable)"
    )))
    .bind(detail_rows(&data, "fermentable"))
    .execute(&mut *tx)
    .await?;

    sqlx::query(sqlx::AssertSqlSafe(format!(
        "INSERT INTO ingredient_hops (id, workspace_id, form, alpha_pct, beta_pct) \
         SELECT {ID}, NULL, COALESCE(r.form, 'pellet'), r.alpha_pct, r.beta_pct \
         FROM jsonb_to_recordset($1) AS r(ref text, form text, alpha_pct float8, beta_pct float8) \
         ON CONFLICT (id) DO UPDATE SET form = EXCLUDED.form, alpha_pct = EXCLUDED.alpha_pct, \
             beta_pct = EXCLUDED.beta_pct \
         WHERE ingredient_hops.workspace_id IS NULL \
           AND (ingredient_hops.form, ingredient_hops.alpha_pct, ingredient_hops.beta_pct) \
               IS DISTINCT FROM (EXCLUDED.form, EXCLUDED.alpha_pct, EXCLUDED.beta_pct)"
    )))
    .bind(detail_rows(&data, "hop"))
    .execute(&mut *tx)
    .await?;

    sqlx::query(sqlx::AssertSqlSafe(format!(
        "INSERT INTO ingredient_yeasts (id, workspace_id, form, min_attenuation_pct, \
             max_attenuation_pct, tolerance_abv_pct, flocculation, min_temp_c, max_temp_c, \
             dry_pitch_rate_g_per_hl) \
         SELECT {ID}, NULL, r.form, r.min_attenuation_pct, r.max_attenuation_pct, \
             r.tolerance_abv_pct, r.flocculation, r.min_temp_c, r.max_temp_c, \
             r.dry_pitch_rate_g_per_hl \
         FROM jsonb_to_recordset($1) AS r(ref text, form text, min_attenuation_pct float8, \
             max_attenuation_pct float8, tolerance_abv_pct float8, flocculation text, \
             min_temp_c float8, max_temp_c float8, dry_pitch_rate_g_per_hl float8) \
         ON CONFLICT (id) DO UPDATE SET form = EXCLUDED.form, \
             min_attenuation_pct = EXCLUDED.min_attenuation_pct, \
             max_attenuation_pct = EXCLUDED.max_attenuation_pct, \
             tolerance_abv_pct = EXCLUDED.tolerance_abv_pct, \
             flocculation = EXCLUDED.flocculation, min_temp_c = EXCLUDED.min_temp_c, \
             max_temp_c = EXCLUDED.max_temp_c, \
             dry_pitch_rate_g_per_hl = EXCLUDED.dry_pitch_rate_g_per_hl \
         WHERE ingredient_yeasts.workspace_id IS NULL \
           AND (ingredient_yeasts.form, ingredient_yeasts.min_attenuation_pct, \
                ingredient_yeasts.max_attenuation_pct, ingredient_yeasts.tolerance_abv_pct, \
                ingredient_yeasts.flocculation, ingredient_yeasts.min_temp_c, \
                ingredient_yeasts.max_temp_c, ingredient_yeasts.dry_pitch_rate_g_per_hl) \
               IS DISTINCT FROM (EXCLUDED.form, EXCLUDED.min_attenuation_pct, \
                EXCLUDED.max_attenuation_pct, EXCLUDED.tolerance_abv_pct, EXCLUDED.flocculation, \
                EXCLUDED.min_temp_c, EXCLUDED.max_temp_c, EXCLUDED.dry_pitch_rate_g_per_hl)"
    )))
    .bind(detail_rows(&data, "yeast"))
    .execute(&mut *tx)
    .await?;

    sqlx::query(sqlx::AssertSqlSafe(format!(
        "INSERT INTO ingredient_miscs (id, workspace_id, misc_kind, default_usage, is_liquid) \
         SELECT {ID}, NULL, r.misc_kind, r.default_usage, COALESCE(r.is_liquid, false) \
         FROM jsonb_to_recordset($1) AS r(ref text, misc_kind text, default_usage text, \
             is_liquid boolean) \
         ON CONFLICT (id) DO UPDATE SET misc_kind = EXCLUDED.misc_kind, \
             default_usage = EXCLUDED.default_usage, is_liquid = EXCLUDED.is_liquid \
         WHERE ingredient_miscs.workspace_id IS NULL \
           AND (ingredient_miscs.misc_kind, ingredient_miscs.default_usage, \
                ingredient_miscs.is_liquid) \
               IS DISTINCT FROM (EXCLUDED.misc_kind, EXCLUDED.default_usage, EXCLUDED.is_liquid)"
    )))
    .bind(detail_rows(&data, "misc"))
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(counts(&data))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn data() -> LibraryData {
        library_data().expect("the embedded library file is valid")
    }

    fn row<'a>(data: &'a LibraryData, reference: &str) -> &'a LibraryIngredient {
        data.ingredients
            .iter()
            .find(|r| r.reference == reference)
            .unwrap_or_else(|| panic!("no row {reference}"))
    }

    fn num(row: &LibraryIngredient, key: &str) -> f64 {
        row.detail[key].as_f64().unwrap()
    }

    #[test]
    fn row_counts_match_the_converter_output() {
        let c = counts(&data());
        assert_eq!(
            c,
            LibraryCounts {
                fermentables: 527,
                hops: 235,
                yeasts: 427,
                miscs: 14
            }
        );
        assert_eq!(c.total(), 1203);
    }

    #[test]
    fn sources_name_the_commit_and_licence() {
        let d = data();
        let keys: Vec<_> = d
            .sources
            .iter()
            .map(|s| (s.key.as_str(), s.license.as_str(), s.commit.len()))
            .collect();
        assert_eq!(
            keys,
            [
                ("open-brewing-data", "ODbL-1.0", 40),
                ("HopDatabase", "MIT", 40)
            ]
        );
        for r in &d.ingredients {
            assert!(
                ["ODbL-1.0", "MIT", "ODbL-1.0; MIT"].contains(&r.data_license.as_str()),
                "{}",
                r.reference
            );
        }
    }

    // Values checked by hand against the source files at the commits in `sources`.
    #[test]
    fn known_fermentables_have_the_source_values_in_library_units() {
        let d = data();
        // data/fermentables/weyermann/caramunich-type-3.yaml: colour 140-160 EBC, yield min 73 %.
        let c3 = row(
            &d,
            "open-brewing-data:fermentables/weyermann/caramunich-type-3",
        );
        assert_eq!(c3.manufacturer.as_deref(), Some("Weyermann"));
        assert!((num(c3, "color_srm") - 150.0 / 1.97).abs() < 0.06);
        assert!((num(c3, "yield_pct") - 73.0).abs() < 1e-9);
        assert!((num(c3, "max_in_batch_pct") - 10.0).abs() < 1e-9);
        // Product without a yield takes the yield of its generic entry and says so.
        let mo = row(
            &d,
            "open-brewing-data:fermentables/thomas-fawcett/maris-otter-pale-ale-malt",
        );
        assert!(mo.notes.as_deref().unwrap().contains("generic entry"));
        // Hulls add no extract: a real zero, marked not fermentable.
        let hulls = row(&d, "open-brewing-data:fermentables/generic/rice-hulls");
        assert_eq!(hulls.detail["not_fermentable"], Value::Bool(true));
        let lactose = row(&d, "open-brewing-data:fermentables/generic/lactose");
        assert_eq!(lactose.detail["not_fermentable"], Value::Bool(true));
    }

    #[test]
    fn known_hops_and_yeasts_have_the_source_values() {
        let d = data();
        // data/hops/varieties/admiral.yaml: alpha 13-16 %, beta 4-6 %.
        let admiral = row(&d, "open-brewing-data:hops/varieties/admiral");
        assert!((num(admiral, "alpha_pct") - 14.5).abs() < 1e-9);
        assert!((num(admiral, "beta_pct") - 5.0).abs() < 1e-9);
        // HopDatabase hops.json "Pride of ringwood": alpha 7-10.5 %, beta 4-8 %.
        let por = row(&d, "HopDatabase:Pride of ringwood");
        assert_eq!(por.name, "Pride of Ringwood");
        assert_eq!(por.data_license, "MIT");
        assert!((num(por, "alpha_pct") - 8.8).abs() < 1e-9);
        // Beta from HopDatabase where open-brewing-data gives none; alpha stays from the base.
        let bg = row(&d, "open-brewing-data:hops/varieties/brewers-gold");
        assert!(bg.source().contains("HopDatabase:"));
        assert_eq!(bg.data_license, "ODbL-1.0; MIT");
        // data/cultures/fermentis/safale-us-05.yaml: attenuation 78-82 %, 18-26 C, 50-80 g/hl.
        let us05 = row(&d, "open-brewing-data:cultures/fermentis/safale-us-05");
        assert_eq!(us05.product_code.as_deref(), Some("US-05"));
        assert!((num(us05, "min_attenuation_pct") - 78.0).abs() < 1e-9);
        assert!((num(us05, "max_attenuation_pct") - 82.0).abs() < 1e-9);
        assert!((num(us05, "min_temp_c") - 18.0).abs() < 1e-9);
        assert!((num(us05, "max_temp_c") - 26.0).abs() < 1e-9);
        assert!((num(us05, "dry_pitch_rate_g_per_hl") - 65.0).abs() < 1e-9);
    }

    #[test]
    fn hop_names_from_two_sources_do_not_repeat() {
        let d = data();
        let mut seen = HashSet::new();
        for r in d.ingredients.iter().filter(|r| r.kind == "hop") {
            let key: String = r
                .name
                .to_lowercase()
                .chars()
                .filter(char::is_ascii_alphanumeric)
                .collect();
            assert!(seen.insert(key), "hop {} twice", r.name);
        }
    }

    #[test]
    fn values_are_in_the_units_of_the_library_tables() {
        for r in &data().ingredients {
            let d = &r.detail;
            let get = |k: &str| d.get(k).and_then(Value::as_f64);
            if let Some(srm) = get("color_srm") {
                // SRM, not EBC: the darkest colouring extract is about 4300 SRM.
                assert!((0.0..5000.0).contains(&srm), "{}", r.reference);
            }
            if let Some(dp) = get("diastatic_power_lintner") {
                assert!((0.0..300.0).contains(&dp), "{}", r.reference);
            }
            for k in ["min_temp_c", "max_temp_c"] {
                if let Some(t) = get(k) {
                    // Celsius, not Fahrenheit.
                    assert!((0.0..=45.0).contains(&t), "{} {k} {t}", r.reference);
                }
            }
            if let (Some(lo), Some(hi)) = (get("min_attenuation_pct"), get("max_attenuation_pct")) {
                assert!(lo <= hi, "{}", r.reference);
            }
        }
    }

    #[test]
    fn validation_refuses_a_zero_yield_and_a_duplicate() {
        let mut d = data();
        let i = d
            .ingredients
            .iter()
            .position(|r| r.kind == "fermentable" && r.detail.get("not_fermentable").is_none())
            .unwrap();
        d.ingredients[i]
            .detail
            .insert("yield_pct".into(), Value::from(0.0));
        assert!(validate(&d).is_err());

        let mut d = data();
        let copy = LibraryIngredient {
            reference: "open-brewing-data:copy".into(),
            data_source: None,
            data_license: d.ingredients[0].data_license.clone(),
            kind: d.ingredients[0].kind.clone(),
            name: d.ingredients[0].name.to_uppercase(),
            manufacturer: d.ingredients[0].manufacturer.clone(),
            product_code: None,
            origin: None,
            notes: None,
            detail: d.ingredients[0].detail.clone(),
        };
        d.ingredients.push(copy);
        assert!(validate(&d).is_err());
    }
}
