//! Built-in recipe templates (T3.11, owner decision 2026-12-22): the `BrewDog` DIY Dog recipes as
//! read-only templates that a user copies into a workspace.
//!
//! The rows come from `data/sablonlar.json`. The converter `api/examples/sablon_donustur.rs`
//! writes that file from `stuartraetaylor/diydog-beerxml` with the reader and the mapping of
//! `interchange::diydog` and the reviewed alias list `data/sablon_eslestirme.json`. Sources,
//! commit and licence note: `data/KAYNAKLAR.md`.
//!
//! A template line that maps to the library holds `ingredient_ref` (the library reference).
//! [`seed_templates`] turns it into the `ingredient_id` of the shared library row, so it runs
//! after [`crate::library::seed_library`]. The id of a template comes from its stable reference,
//! so a second run adds nothing and a data update changes the same rows. A template that a later
//! data file does not have stays (no recipe refers to it, but nothing needs it gone).

use std::collections::{BTreeSet, HashMap};

use serde::Deserialize;
use serde_json::{Map, Value};
use sqlx::PgPool;
use uuid::Uuid;

use crate::{Error, Result};

/// The template data file, embedded at compile time.
pub const TEMPLATES_JSON: &str = include_str!("../data/sablonlar.json");

/// Version of the data file format that this code reads.
pub const TEMPLATES_FORMAT: u32 = 1;

/// Line sections of a template version.
const SECTIONS: [&str; 4] = ["fermentables", "hops", "yeasts", "miscs"];

/// The parsed template data file.
#[derive(Debug, Deserialize)]
pub struct TemplateData {
    /// Format version ([`TEMPLATES_FORMAT`]).
    pub format: u32,
    /// The data source.
    pub source: TemplateSource,
    /// The templates.
    pub templates: Vec<TemplateRow>,
}

/// The data source of the templates.
#[derive(Debug, Deserialize)]
pub struct TemplateSource {
    /// Key used as the prefix of `ref`.
    pub key: String,
    /// Repository URL.
    pub url: String,
    /// Commit of the source that the file was made from.
    pub commit: String,
    /// SPDX licence name (`NOASSERTION`: the source has no licence file; see `KAYNAKLAR.md`).
    pub license: String,
}

/// What the source states about a recipe.
#[derive(Debug, Default, Deserialize)]
pub struct SourceFigures {
    /// Original gravity, SG.
    pub og_sg: Option<f64>,
    /// Final gravity, SG.
    pub fg_sg: Option<f64>,
    /// Bitterness, IBU.
    pub ibu: Option<f64>,
    /// Color, SRM.
    pub srm: Option<f64>,
}

/// One template of the file.
#[derive(Debug, Deserialize)]
pub struct TemplateRow {
    /// Stable reference (`diydog:5am_saint`). Gives the id.
    #[serde(rename = "ref")]
    pub reference: String,
    /// Name.
    pub name: String,
    /// The tagline.
    pub summary: Option<String>,
    /// Notes.
    pub notes: Option<String>,
    /// Recipe kind.
    pub kind: String,
    /// Batch volume, L.
    pub batch_volume_l: f64,
    /// What the source states.
    #[serde(default)]
    pub source: SourceFigures,
    /// All source lines are in the template.
    pub complete: bool,
    /// The lines that are not in the template.
    pub unmapped: Value,
    /// `VersionInput` of the recipe API with `ingredient_ref` in mapped lines.
    pub version: Value,
}

fn invalid(message: &str) -> Error {
    Error::InvalidLibraryData(format!("templates: {message}"))
}

/// The library references of all lines.
fn references(data: &TemplateData) -> BTreeSet<String> {
    let mut refs = BTreeSet::new();
    for t in &data.templates {
        for section in SECTIONS {
            for line in t.version[section].as_array().into_iter().flatten() {
                if let Some(r) = line.get("ingredient_ref").and_then(Value::as_str) {
                    refs.insert(r.to_owned());
                }
            }
        }
    }
    refs
}

/// Parses and checks the embedded template file.
///
/// # Errors
/// Returns [`Error::InvalidLibraryData`] when the file does not parse or a row breaks a rule.
pub fn template_data() -> Result<TemplateData> {
    let data: TemplateData =
        serde_json::from_str(TEMPLATES_JSON).map_err(|e| invalid(&format!("parse: {e}")))?;
    validate(&data)?;
    Ok(data)
}

/// Checks the rules of the file.
///
/// # Errors
/// Returns [`Error::InvalidLibraryData`] with the first broken rule.
pub fn validate(data: &TemplateData) -> Result<()> {
    if data.format != TEMPLATES_FORMAT {
        return Err(invalid(&format!("unknown format {}", data.format)));
    }
    if data.source.license.trim().is_empty() || data.source.commit.trim().is_empty() {
        return Err(invalid("source licence or commit missing"));
    }
    let prefix = format!("{}:", data.source.key);
    let mut seen = BTreeSet::new();
    for t in &data.templates {
        let at = &t.reference;
        if !t.reference.starts_with(&prefix) || !seen.insert(t.reference.as_str()) {
            return Err(invalid(&format!("{at}: bad or duplicate ref")));
        }
        if t.name.trim().is_empty() || t.name.chars().count() > 200 {
            return Err(invalid(&format!("{at}: name length")));
        }
        if !t.batch_volume_l.is_finite() || t.batch_volume_l <= 0.0 {
            return Err(invalid(&format!("{at}: batch volume")));
        }
        if !t.version.is_object() || !t.unmapped.is_array() {
            return Err(invalid(&format!("{at}: version or unmapped")));
        }
        if t.complete != t.unmapped.as_array().is_some_and(Vec::is_empty) {
            return Err(invalid(&format!("{at}: complete does not match unmapped")));
        }
        for section in SECTIONS {
            let Some(lines) = t.version[section].as_array() else {
                return Err(invalid(&format!("{at}: {section} missing")));
            };
            for line in lines {
                if line.get("ingredient_id").is_some() {
                    return Err(invalid(&format!("{at}: ingredient_id in the file")));
                }
            }
        }
    }
    Ok(())
}

/// Number of templates in the embedded file.
///
/// # Errors
/// Returns [`Error::InvalidLibraryData`] for a bad file.
pub fn template_count() -> Result<usize> {
    Ok(template_data()?.templates.len())
}

/// The version JSON with `ingredient_ref` replaced by `ingredient_id`.
fn resolve(version: &Value, ids: &HashMap<String, Uuid>, at: &str) -> Result<Value> {
    let mut v = version.clone();
    for section in SECTIONS {
        for line in v[section].as_array_mut().into_iter().flatten() {
            let Some(o) = line.as_object_mut() else {
                continue;
            };
            if let Some(Value::String(r)) = o.remove("ingredient_ref") {
                let id = ids
                    .get(&r)
                    .ok_or_else(|| invalid(&format!("{at}: library row {r} not found")))?;
                o.insert("ingredient_id".into(), Value::String(id.to_string()));
            }
        }
    }
    Ok(v)
}

/// Writes the templates. Safe to repeat: a row that did not change is not touched (its
/// `version` stays). Needs the shared library ([`crate::library::seed_library`]) first.
///
/// # Errors
/// Returns [`Error::InvalidLibraryData`] for a bad file or a library row that is not there, and
/// the database error otherwise.
pub async fn seed_templates(pool: &PgPool) -> Result<usize> {
    let data = template_data()?;
    let refs: Vec<String> = references(&data).into_iter().collect();

    let mut tx = pool.begin().await?;
    sqlx::query("SET LOCAL ROLE app_owner")
        .execute(&mut *tx)
        .await?;
    let found: Vec<(String, Uuid)> = sqlx::query_as(
        "SELECT r, i.id FROM unnest($1::text[]) AS r \
         JOIN ingredients i ON i.id = md5('library:' || r)::uuid AND i.workspace_id IS NULL \
           AND i.deleted_at IS NULL",
    )
    .bind(&refs)
    .fetch_all(&mut *tx)
    .await?;
    let ids: HashMap<String, Uuid> = found.into_iter().collect();

    let mut rows = Vec::with_capacity(data.templates.len());
    for t in &data.templates {
        let mut row = Map::new();
        row.insert("ref".into(), t.reference.clone().into());
        row.insert("name".into(), t.name.clone().into());
        row.insert("summary".into(), t.summary.clone().into());
        row.insert("notes".into(), t.notes.clone().into());
        row.insert("kind".into(), t.kind.clone().into());
        row.insert("batch_volume_l".into(), t.batch_volume_l.into());
        row.insert("source_og_sg".into(), t.source.og_sg.into());
        row.insert("source_fg_sg".into(), t.source.fg_sg.into());
        row.insert("source_ibu".into(), t.source.ibu.into());
        row.insert("source_srm".into(), t.source.srm.into());
        row.insert("complete".into(), t.complete.into());
        row.insert("unmapped".into(), t.unmapped.clone());
        row.insert("content".into(), resolve(&t.version, &ids, &t.reference)?);
        row.insert("data_source".into(), t.reference.clone().into());
        row.insert("data_license".into(), data.source.license.clone().into());
        rows.push(Value::Object(row));
    }

    sqlx::query(
        "INSERT INTO recipe_templates (id, ref, name, summary, notes, kind, batch_volume_l, \
             source_og_sg, source_fg_sg, source_ibu, source_srm, complete, unmapped, content, \
             data_source, data_license) \
         SELECT md5('template:' || r.ref)::uuid, r.ref, r.name, r.summary, r.notes, r.kind, \
             r.batch_volume_l, r.source_og_sg, r.source_fg_sg, r.source_ibu, r.source_srm, \
             r.complete, r.unmapped, r.content, r.data_source, r.data_license \
         FROM jsonb_to_recordset($1) AS r(ref text, name text, summary text, notes text, \
             kind text, batch_volume_l float8, source_og_sg float8, source_fg_sg float8, \
             source_ibu float8, source_srm float8, complete boolean, unmapped jsonb, \
             content jsonb, data_source text, data_license text) \
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, summary = EXCLUDED.summary, \
             notes = EXCLUDED.notes, kind = EXCLUDED.kind, \
             batch_volume_l = EXCLUDED.batch_volume_l, source_og_sg = EXCLUDED.source_og_sg, \
             source_fg_sg = EXCLUDED.source_fg_sg, source_ibu = EXCLUDED.source_ibu, \
             source_srm = EXCLUDED.source_srm, complete = EXCLUDED.complete, \
             unmapped = EXCLUDED.unmapped, content = EXCLUDED.content, \
             data_source = EXCLUDED.data_source, data_license = EXCLUDED.data_license \
         WHERE (recipe_templates.name, recipe_templates.summary, recipe_templates.notes, \
                recipe_templates.kind, recipe_templates.batch_volume_l, \
                recipe_templates.source_og_sg, recipe_templates.source_fg_sg, \
                recipe_templates.source_ibu, recipe_templates.source_srm, \
                recipe_templates.complete, recipe_templates.unmapped, recipe_templates.content, \
                recipe_templates.data_source, recipe_templates.data_license) \
               IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.summary, EXCLUDED.notes, \
                EXCLUDED.kind, EXCLUDED.batch_volume_l, EXCLUDED.source_og_sg, \
                EXCLUDED.source_fg_sg, EXCLUDED.source_ibu, EXCLUDED.source_srm, \
                EXCLUDED.complete, EXCLUDED.unmapped, EXCLUDED.content, EXCLUDED.data_source, \
                EXCLUDED.data_license)",
    )
    .bind(Value::Array(rows))
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(data.templates.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_embedded_file_is_valid() {
        let data = template_data().expect("the embedded template file is valid");
        assert_eq!(data.templates.len(), 325);
        assert_eq!(data.source.key, "diydog");
        assert_eq!(data.source.license, "NOASSERTION");
        assert_eq!(data.source.commit.len(), 40);
    }

    #[test]
    fn every_reference_is_a_library_row() {
        let data = template_data().unwrap();
        let library = crate::library::library_data().unwrap();
        let known: BTreeSet<&str> = library
            .ingredients
            .iter()
            .map(|r| r.reference.as_str())
            .collect();
        for r in references(&data) {
            assert!(known.contains(r.as_str()), "{r} is not in the library file");
        }
    }

    #[test]
    fn five_am_saint_matches_the_source_file() {
        // Values of 5am_saint.xml (commit in the file): 20 L, 25 L boil, 60 min, 75 %,
        // mash 62 C 75 min, hops Cascade 2.5 g 60 min ... Simcoe 25 g dry hop.
        let data = template_data().unwrap();
        let t = data
            .templates
            .iter()
            .find(|t| t.reference == "diydog:5am_saint")
            .unwrap();
        assert_eq!(t.name, "5am Saint");
        assert!(t.complete);
        let v = &t.version;
        assert_eq!(v["batch_volume_l"], 20.0);
        assert_eq!(v["boil_volume_l"], 25.0);
        assert_eq!(v["boil_time_min"], 60.0);
        assert_eq!(v["efficiency_pct"], 75.0);
        assert_eq!(v["target_og_sg"], 1.05);
        assert_eq!(v["target_fg_sg"], 1.012);
        assert_eq!(v["target_ibu"], 30.0);
        assert_eq!(v["mash_snapshot"]["steps"][0]["temp_c"], 62.0);
        assert_eq!(v["mash_snapshot"]["steps"][0]["time_min"], 75.0);
        let f = v["fermentables"].as_array().unwrap();
        assert_eq!(f.len(), 5);
        assert_eq!(f[0]["name"], "Extra Pale");
        assert_eq!(f[0]["amount_kg"], 2.56);
        assert!(f.iter().all(|l| l.get("yield_pct").is_none()));
        let h = v["hops"].as_array().unwrap();
        assert_eq!(h.len(), 11);
        assert_eq!(h[0]["name"], "Cascade");
        assert_eq!(h[0]["time_min"], 60.0);
        assert_eq!(h[2]["name"], "Nelson Sauvin (NZ)");
        assert_eq!(h[2]["time_min"], 15.0);
        assert_eq!(h[5]["name"], "Simcoe");
        assert_eq!(h[5]["usage"], "dry_hop");
        assert_eq!(h[5]["amount_kg"], 0.025);
        assert_eq!(v["yeasts"][0]["name"], "American Ale");
    }

    #[test]
    fn a_four_step_mash_is_kept_in_order() {
        let data = template_data().unwrap();
        let multi = data
            .templates
            .iter()
            .filter(|t| {
                t.version["mash_snapshot"]["steps"]
                    .as_array()
                    .is_some_and(|s| s.len() == 4)
            })
            .count();
        assert_eq!(multi, 23);
    }
}
