//! Reader and library mapping for the `BrewDog` DIY Dog recipes in `BeerXML`
//! (`stuartraetaylor/diydog-beerxml`, T3.11 recipe templates).
//!
//! The files are an automatic export and do not follow the `BeerXML` required fields (no
//! `BREWER`, no `WATERS`, no `MISCS`), so [`crate::beerxml::parse`] refuses them. This reader uses
//! the same safe XML layer ([`crate::xml`]) and the neutral [`crate::model`], and reads only the
//! fields that the export fills. Facts of the export (checked on all 325 files):
//! - Every fermentable has `YIELD` 0 and `COLOR` 0. These are empty fields, not values: the
//!   reader does not keep them. A fermentable gets its values from the library line it maps to.
//! - Many hop lines have `ALPHA` 0 (empty). A mapped hop then takes the library alpha.
//! - About 100 of the 166 hop names are not hops (spices, fruit, coffee, oak chips, sugars).
//! - `EST_OG` and `EST_FG` are gravity points (`1050`), `EST_COLOR` is EBC without a unit.
//! - All recipes have one placeholder style. The style is not kept.
//!
//! [`to_template`] maps the lines to the library with a [`Matcher`]: exact name, then normalised
//! name (and the yeast product code), then the reviewed alias list. A line without a match is
//! kept only when it has the values that the recipe API needs; otherwise it goes to
//! [`Template::unmapped`] and to the notes, and the template is not [`Template::complete`].

use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::{
    Error, Recipe, Result,
    model::{MashStep, SourceValues},
    xml::{self, Element, Limits},
};

/// One fermentable or hop line as the export states it.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct SourceLine {
    /// Name.
    pub name: String,
    /// Amount, kg.
    pub amount_kg: f64,
    /// Alpha acid, percent (`None` when the file has 0 or nothing).
    pub alpha_pct: Option<f64>,
    /// `USE` of a hop line, lower case (`boil`, `dry hop`, `whirlpool`, ...).
    pub usage: Option<String>,
    /// Time, minutes.
    pub time_min: Option<f64>,
    /// Hop form, lower case.
    pub form: Option<String>,
}

/// One yeast line as the export states it.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct SourceYeast {
    /// Name (one file has none).
    pub name: Option<String>,
    /// Laboratory.
    pub laboratory: Option<String>,
    /// Product code of the laboratory.
    pub product_id: Option<String>,
    /// `liquid`, `dry`, ...
    pub form: Option<String>,
    /// Attenuation, percent.
    pub attenuation_pct: Option<f64>,
}

/// One recipe of the export.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct SourceRecipe {
    /// Name.
    pub name: String,
    /// Notes (tagline, description, food pairing, tips).
    pub notes: Option<String>,
    /// Batch volume, L.
    pub batch_volume_l: f64,
    /// Pre-boil volume, L.
    pub boil_volume_l: Option<f64>,
    /// Boil time, minutes.
    pub boil_time_min: Option<f64>,
    /// Brewhouse efficiency, percent.
    pub efficiency_pct: Option<f64>,
    /// What the file states (OG, FG, IBU, colour in SRM).
    pub source: SourceValues,
    /// Primary fermentation temperature, degrees C.
    pub primary_temp_c: Option<f64>,
    /// Fermentables.
    pub fermentables: Vec<SourceLine>,
    /// Hops (and the spices, fruit and sugars of the hop list).
    pub hops: Vec<SourceLine>,
    /// Yeasts.
    pub yeasts: Vec<SourceYeast>,
    /// Mash steps.
    pub mash_steps: Vec<MashStep>,
}

fn positive(v: Option<f64>) -> Option<f64> {
    v.filter(|x| *x > 0.0)
}

/// A gravity in points (`1050`) or SG (`1.050`) as SG.
fn gravity(v: Option<f64>) -> Option<f64> {
    let v = positive(v)?;
    let sg = if v > 2.0 { v / 1000.0 } else { v };
    Some(sg).filter(|g| (0.99..=1.3).contains(g))
}

fn required<'a>(e: &'a Element, field: &str) -> Result<&'a str> {
    e.text_of(field)
        .ok_or_else(|| Error::Format(format!("RECIPE missing field {field}")))
}

fn line(e: &Element) -> Option<SourceLine> {
    let name = e.text_of("NAME")?.trim().to_owned();
    Some(SourceLine {
        name,
        amount_kg: e.number_of("AMOUNT").filter(|a| *a >= 0.0)?,
        alpha_pct: positive(e.number_of("ALPHA")).filter(|a| *a <= 100.0),
        usage: e.text_of("USE").map(str::to_ascii_lowercase),
        time_min: e.number_of("TIME").filter(|t| *t >= 0.0),
        form: e.text_of("FORM").map(str::to_ascii_lowercase),
    })
}

/// Parses one file of the export.
///
/// # Errors
/// The XML errors of [`crate::xml`], and [`Error::Format`] when the file has no recipe, no name
/// or no batch size.
pub fn parse(input: &[u8]) -> Result<SourceRecipe> {
    let root = xml::parse(input, Limits::default())?;
    let r = match root.name.as_str() {
        "RECIPES" => root
            .child("RECIPE")
            .ok_or_else(|| Error::Format("no recipe found".into()))?,
        "RECIPE" => &root,
        other => return Err(Error::Format(format!("unexpected root element {other}"))),
    };
    let name = required(r, "NAME")?.trim().to_owned();
    let batch_volume_l = positive(r.number_of("BATCH_SIZE"))
        .ok_or_else(|| Error::Format("RECIPE missing field BATCH_SIZE".into()))?;
    let lines_of = |list: &str, item: &str| -> Vec<SourceLine> {
        r.child(list)
            .map(|l| l.children_named(item).filter_map(line).collect())
            .unwrap_or_default()
    };
    let yeasts = r
        .child("YEASTS")
        .map(|l| {
            l.children_named("YEAST")
                .map(|y| SourceYeast {
                    name: y.text_of("NAME").map(|n| n.trim().to_owned()),
                    laboratory: y.text_of("LABORATORY").map(str::to_owned),
                    product_id: y.text_of("PRODUCT_ID").map(str::to_owned),
                    form: y.text_of("FORM").map(str::to_ascii_lowercase),
                    attenuation_pct: positive(y.number_of("ATTENUATION")).filter(|a| *a <= 100.0),
                })
                .collect()
        })
        .unwrap_or_default();
    let mash_steps = r
        .child("MASH")
        .and_then(|m| m.child("MASH_STEPS"))
        .map(|s| {
            s.children_named("MASH_STEP")
                .filter_map(|step| {
                    let temp_c = step
                        .number_of("STEP_TEMP")
                        .filter(|t| (20.0..=100.0).contains(t))?;
                    let kind = match step.text_of("TYPE").map(str::to_ascii_lowercase).as_deref() {
                        Some("decoction") => "decoction",
                        Some("temperature") => "temperature",
                        _ => "infusion",
                    };
                    Some(MashStep {
                        name: step.text_of("NAME").map(str::to_owned),
                        kind: kind.to_owned(),
                        temp_c,
                        time_min: step
                            .number_of("STEP_TIME")
                            .filter(|t| *t >= 0.0)
                            .unwrap_or(0.0),
                        infusion_l: positive(step.number_of("INFUSE_AMOUNT")),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    // EST_COLOR is EBC without a unit in this export (PunkAPI `ebc`).
    let srm = r
        .number_of("EST_COLOR")
        .filter(|c| *c > 0.0)
        .map(|ebc| ebc / 1.97);
    Ok(SourceRecipe {
        name,
        notes: r.text_of("NOTES").map(str::to_owned),
        batch_volume_l,
        boil_volume_l: positive(r.number_of("BOIL_SIZE")),
        boil_time_min: r.number_of("BOIL_TIME").filter(|t| *t >= 0.0),
        efficiency_pct: positive(r.number_of("EFFICIENCY")).filter(|e| *e <= 100.0),
        source: SourceValues {
            og_sg: gravity(r.number_of("EST_OG")).or_else(|| gravity(r.number_of("OG"))),
            fg_sg: gravity(r.number_of("EST_FG")).or_else(|| gravity(r.number_of("FG"))),
            ibu: r.number_of("IBU").filter(|i| *i >= 0.0),
            srm,
            abv_pct: None,
        },
        primary_temp_c: r
            .number_of("PRIMARY_TEMP")
            .filter(|t| *t > 0.0 && *t <= 40.0),
        fermentables: lines_of("FERMENTABLES", "FERMENTABLE"),
        hops: lines_of("HOPS", "HOP"),
        yeasts,
        mash_steps,
    })
}

// --- library mapping ------------------------------------------------------------------------

/// One library ingredient that a line can map to.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct LibraryEntry {
    /// Stable library reference (`open-brewing-data:hops/varieties/cascade`).
    pub reference: String,
    /// `fermentable`, `hop`, `yeast` or `misc`.
    pub kind: String,
    /// Name.
    pub name: String,
    /// Manufacturer (`None` for a generic row).
    pub manufacturer: Option<String>,
    /// Product code (yeasts).
    pub product_code: Option<String>,
    /// Grain type (fermentables).
    pub grain_type: Option<String>,
}

/// One reviewed alias: a source name and the library reference it maps to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Alias {
    /// The name in the source (compared case blind).
    pub name: String,
    /// The library reference.
    #[serde(rename = "ref")]
    pub reference: String,
    /// Why this match was chosen (review note).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
    /// Hop form to use instead of the source form (`co2_extract`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub form: Option<String>,
}

/// A reviewed correction of one source amount (a clear error of the source, such as grams
/// written as kilograms).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Correction {
    /// File name of the recipe without `.xml`.
    pub recipe: String,
    /// `fermentables` or `hops`.
    pub section: String,
    /// Line name in the source.
    pub name: String,
    /// The corrected amount, kg.
    pub amount_kg: f64,
    /// Why (review note).
    pub why: String,
}

/// The reviewed alias list (`sablon_eslestirme.json`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Aliases {
    /// Format version (1).
    pub format: u32,
    /// Fermentable names.
    #[serde(default)]
    pub fermentables: Vec<Alias>,
    /// Hop names.
    #[serde(default)]
    pub hops: Vec<Alias>,
    /// Yeast names.
    #[serde(default)]
    pub yeasts: Vec<Alias>,
    /// Names in the hop list that are fermentables (sugars, honey, lactose).
    #[serde(default)]
    pub hop_list_fermentables: Vec<Alias>,
    /// Names in the fermentable or hop list that are miscellaneous additions (spices, fruit,
    /// peel, coffee, oak, salt). They become misc lines without a library reference.
    #[serde(default)]
    pub misc: Vec<String>,
    /// Reviewed corrections of source amounts.
    #[serde(default)]
    pub corrections: Vec<Correction>,
}

/// How a line found its library row.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum How {
    /// Same name (case blind), or the yeast product code of the same laboratory.
    Exact,
    /// Same name after normalisation (only letters and digits; hop country suffix removed).
    Normalised,
    /// The reviewed alias list.
    Alias,
}

/// Normalised name: lower case letters and digits only.
#[must_use]
pub fn normalise(name: &str) -> String {
    name.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// The name without a trailing country suffix in brackets (`Cascade (UK)`).
fn without_suffix(name: &str) -> &str {
    let t = name.trim();
    if t.ends_with(')')
        && let Some(open) = t.rfind('(')
    {
        return t[..open].trim();
    }
    t
}

/// Maps source names to library rows.
#[derive(Debug)]
pub struct Matcher<'a> {
    library: &'a [LibraryEntry],
    aliases: &'a Aliases,
}

impl<'a> Matcher<'a> {
    /// A matcher over the library and the reviewed aliases.
    ///
    /// # Errors
    /// [`Error::Format`] when an alias names a reference that the library does not have, or a
    /// reference of the wrong kind.
    pub fn new(library: &'a [LibraryEntry], aliases: &'a Aliases) -> Result<Self> {
        let m = Self { library, aliases };
        for (kind, list) in [
            ("fermentable", &aliases.fermentables),
            ("hop", &aliases.hops),
            ("yeast", &aliases.yeasts),
            ("fermentable", &aliases.hop_list_fermentables),
        ] {
            for a in list {
                if m.by_ref(kind, &a.reference).is_none() {
                    return Err(Error::Format(format!(
                        "alias {}: no {kind} {} in the library",
                        a.name, a.reference
                    )));
                }
            }
        }
        Ok(m)
    }

    fn by_ref(&self, kind: &str, reference: &str) -> Option<&'a LibraryEntry> {
        self.library
            .iter()
            .find(|e| e.kind == kind && e.reference == reference)
    }

    /// The one row among `rows`, or the one generic row when there are more.
    fn single<'b>(rows: &[&'b LibraryEntry]) -> Option<&'b LibraryEntry> {
        match rows {
            [one] => Some(one),
            [] => None,
            many => {
                let generic: Vec<_> = many.iter().filter(|e| e.manufacturer.is_none()).collect();
                match generic.as_slice() {
                    [one] => Some(**one),
                    _ => None,
                }
            }
        }
    }

    fn alias(list: &'a [Alias], name: &str) -> Option<&'a Alias> {
        let key = name.trim().to_lowercase();
        list.iter().find(|a| a.name.trim().to_lowercase() == key)
    }

    /// Whether the name is a reviewed misc addition.
    #[must_use]
    pub fn is_misc(&self, name: &str) -> bool {
        let key = name.trim().to_lowercase();
        self.aliases
            .misc
            .iter()
            .any(|m| m.trim().to_lowercase() == key)
    }

    /// The library row for a fermentable or hop name.
    #[must_use]
    pub fn find(
        &self,
        kind: &str,
        name: &str,
    ) -> Option<(&'a LibraryEntry, How, Option<&'a Alias>)> {
        let rows: Vec<&LibraryEntry> = self.library.iter().filter(|e| e.kind == kind).collect();
        let lower = name.trim().to_lowercase();
        let exact: Vec<_> = rows
            .iter()
            .copied()
            .filter(|e| e.name.to_lowercase() == lower)
            .collect();
        if let Some(e) = Self::single(&exact) {
            return Some((e, How::Exact, None));
        }
        // The full name first, then (hops) the name without the country suffix.
        let mut keys = vec![normalise(name)];
        if kind == "hop" {
            keys.push(normalise(without_suffix(name)));
        }
        for key in &keys {
            let norm: Vec<_> = rows
                .iter()
                .copied()
                .filter(|e| normalise(&e.name) == *key)
                .collect();
            if let Some(e) = Self::single(&norm) {
                return Some((e, How::Normalised, None));
            }
        }
        let list = match kind {
            "fermentable" => &self.aliases.fermentables,
            "hop" => &self.aliases.hops,
            "yeast" => &self.aliases.yeasts,
            _ => return None,
        };
        let a = Self::alias(list, name)?;
        Some((self.by_ref(kind, &a.reference)?, How::Alias, Some(a)))
    }

    /// The library row for a yeast: name, then laboratory and product code, then alias.
    #[must_use]
    pub fn find_yeast(&self, y: &SourceYeast) -> Option<(&'a LibraryEntry, How)> {
        let name = y.name.as_deref().unwrap_or_default();
        if let Some((e, How::Exact, _)) = self.find("yeast", name) {
            return Some((e, How::Exact));
        }
        if let (Some(lab), Some(code)) = (&y.laboratory, &y.product_id) {
            let lab = normalise(lab);
            let code = normalise(code);
            let found: Vec<&LibraryEntry> = self
                .library
                .iter()
                .filter(|e| e.kind == "yeast")
                .filter(|e| {
                    let c = normalise(e.product_code.as_deref().unwrap_or_default());
                    let c = c.strip_suffix("pc").unwrap_or(&c).to_owned();
                    let m = normalise(e.manufacturer.as_deref().unwrap_or_default());
                    !code.is_empty() && c == code && m.starts_with(&lab)
                })
                .collect();
            if let [one] = found.as_slice() {
                return Some((one, How::Exact));
            }
        }
        if let Some((e, how, _)) = self.find("yeast", name) {
            return Some((e, how));
        }
        None
    }

    fn hop_list_fermentable(&self, name: &str) -> Option<&'a LibraryEntry> {
        let a = Self::alias(&self.aliases.hop_list_fermentables, name)?;
        self.by_ref("fermentable", &a.reference)
    }
}

// --- template ------------------------------------------------------------------------------

/// A line that the template does not hold.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Unmapped {
    /// `fermentables`, `hops` or `yeasts` (the source list).
    pub section: String,
    /// Name in the source.
    pub name: String,
    /// `no_library_match` (a fermentable: yield and colour unknown), `no_alpha` (a hop without
    /// alpha and without a library match) or `no_attenuation` (a yeast).
    pub reason: String,
}

/// One recipe template: the `VersionInput` of the recipe API with library references.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Template {
    /// Stable reference (`diydog:<file name>`). Gives the id.
    #[serde(rename = "ref")]
    pub reference: String,
    /// Name.
    pub name: String,
    /// One line about the beer (the tagline).
    pub summary: Option<String>,
    /// Notes copied into the recipe.
    pub notes: Option<String>,
    /// Recipe kind.
    pub kind: String,
    /// Batch volume, L.
    pub batch_volume_l: f64,
    /// What the source states.
    pub source: SourceValues,
    /// All source lines are in the template.
    pub complete: bool,
    /// Lines left out.
    pub unmapped: Vec<Unmapped>,
    /// `VersionInput` JSON. A line with a library match has `ingredient_ref` (the seed turns it
    /// into `ingredient_id`) and no copied values, so the values come from the library.
    pub version: Value,
}

/// Counts of the mapping, by source list.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Counts {
    /// Lines matched by exact name or code.
    pub exact: usize,
    /// Lines matched by normalised name.
    pub normalised: usize,
    /// Lines matched by the alias list.
    pub alias: usize,
    /// Lines without a match that keep the values of the source (a hop with alpha).
    pub kept_source_values: usize,
    /// Lines left out.
    pub unmapped: usize,
    /// Lines that became misc lines.
    pub misc: usize,
    /// Hop list lines that became fermentable lines.
    pub to_fermentable: usize,
}

impl Counts {
    fn add(&mut self, how: How) {
        match how {
            How::Exact => self.exact += 1,
            How::Normalised => self.normalised += 1,
            How::Alias => self.alias += 1,
        }
    }
}

/// Mapping counts of all templates.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Stats {
    /// Fermentable list lines.
    pub fermentables: Counts,
    /// Hop list lines.
    pub hops: Counts,
    /// Yeast lines.
    pub yeasts: Counts,
}

fn hop_usage(u: Option<&str>) -> &'static str {
    match u.unwrap_or("boil") {
        "dry hop" | "secondary" => "dry_hop",
        "whirlpool" | "aroma" => "whirlpool",
        "mash" => "mash",
        "first wort" => "first_wort",
        _ => "boil",
    }
}

fn misc_usage(u: Option<&str>) -> &'static str {
    match u.unwrap_or("boil") {
        "dry hop" | "secondary" => "secondary",
        "whirlpool" | "aroma" => "whirlpool",
        "mash" => "mash",
        _ => "boil",
    }
}

fn hop_form(f: Option<&str>) -> &'static str {
    match f.unwrap_or("pellet") {
        "leaf" | "whole" => "leaf",
        "plug" => "plug",
        _ => "pellet",
    }
}

fn fermentable_line(e: &LibraryEntry, name: &str, amount_kg: f64, usage: &str) -> Value {
    json!({"ingredient_ref": e.reference, "name": name, "amount_kg": amount_kg, "usage": usage})
}

/// A misc line; a library misc with the same name gives its reference (sodium chloride).
fn misc_line(m: &Matcher<'_>, name: &str, amount: f64, usage: &str, time_min: f64) -> Value {
    let mut o = json!({"name": name, "amount": amount, "usage": usage, "time_min": time_min});
    if let Some((e, _, _)) = m.find("misc", name) {
        o["ingredient_ref"] = json!(e.reference);
    }
    o
}

/// The notes without the transcriber line, with a line that names the left-out lines.
fn notes(source: Option<&str>, unmapped: &[Unmapped]) -> Option<String> {
    let mut text: Vec<&str> = source
        .unwrap_or_default()
        .lines()
        .filter(|l| !l.trim_start().starts_with("Contributed by:"))
        .collect();
    while text.last().is_some_and(|l| l.trim().is_empty()) {
        text.pop();
    }
    let mut out = text.join("\n");
    if !unmapped.is_empty() {
        let names: Vec<&str> = unmapped.iter().map(|u| u.name.as_str()).collect();
        if !out.is_empty() {
            out.push_str("\n\n");
        }
        out.push_str("Not in the ingredient lines (no library values): ");
        out.push_str(&names.join(", "));
    }
    Some(out).filter(|o| !o.trim().is_empty())
}

fn tagline(notes: Option<&str>) -> Option<String> {
    notes?
        .lines()
        .find_map(|l| l.trim().strip_prefix("Tagline:"))
        .map(|t| t.trim().chars().take(300).collect::<String>())
        .filter(|t| !t.is_empty())
}

/// The recipe with the reviewed corrections of its amounts.
fn corrected(key: &str, r: &SourceRecipe, m: &Matcher<'_>) -> SourceRecipe {
    let mut r = r.clone();
    for c in m.aliases.corrections.iter().filter(|c| c.recipe == key) {
        let lines = if c.section == "hops" {
            &mut r.hops
        } else {
            &mut r.fermentables
        };
        for l in lines.iter_mut().filter(|l| l.name == c.name) {
            l.amount_kg = c.amount_kg;
        }
    }
    r
}

/// Maps one recipe to a template and adds its counts to `stats`.
#[must_use]
pub fn to_template(key: &str, r: &SourceRecipe, m: &Matcher<'_>, stats: &mut Stats) -> Template {
    let r = &corrected(key, r, m);
    let mut fermentables = Vec::new();
    let mut hops = Vec::new();
    let mut yeasts = Vec::new();
    let mut miscs = Vec::new();
    let mut unmapped = Vec::new();

    for l in &r.fermentables {
        if m.is_misc(&l.name) {
            stats.fermentables.misc += 1;
            miscs.push(misc_line(m, &l.name, l.amount_kg, "mash", 0.0));
            continue;
        }
        if let Some((e, how, _)) = m.find("fermentable", &l.name) {
            stats.fermentables.add(how);
            let usage = if e.grain_type.as_deref().is_none_or(|g| g == "grain") {
                "mash"
            } else {
                "boil"
            };
            fermentables.push(fermentable_line(e, &l.name, l.amount_kg, usage));
        } else {
            stats.fermentables.unmapped += 1;
            unmapped.push(Unmapped {
                section: "fermentables".into(),
                name: l.name.clone(),
                reason: "no_library_match".into(),
            });
        }
    }

    for l in &r.hops {
        let usage = l.usage.as_deref();
        if let Some(e) = m.hop_list_fermentable(&l.name) {
            stats.hops.to_fermentable += 1;
            let u = match misc_usage(usage) {
                "secondary" => "secondary",
                "whirlpool" => "whirlpool",
                "mash" => "mash",
                _ => "boil",
            };
            fermentables.push(fermentable_line(e, &l.name, l.amount_kg, u));
            continue;
        }
        if m.is_misc(&l.name) {
            stats.hops.misc += 1;
            miscs.push(misc_line(
                m,
                &l.name,
                l.amount_kg,
                misc_usage(usage),
                l.time_min.unwrap_or(0.0),
            ));
            continue;
        }
        let mut o = Map::new();
        o.insert("name".into(), json!(l.name));
        o.insert("amount_kg".into(), json!(l.amount_kg));
        o.insert("usage".into(), json!(hop_usage(usage)));
        o.insert("time_min".into(), json!(l.time_min.unwrap_or(0.0)));
        if let Some((e, how, alias)) = m.find("hop", &l.name) {
            stats.hops.add(how);
            o.insert("ingredient_ref".into(), json!(e.reference));
            let form = alias
                .and_then(|a| a.form.clone())
                .unwrap_or_else(|| hop_form(l.form.as_deref()).to_owned());
            o.insert("form".into(), json!(form));
            // The alpha of the recipe wins; an empty one comes from the library.
            if let Some(a) = l.alpha_pct {
                o.insert("alpha_pct".into(), json!(a));
            }
            hops.push(Value::Object(o));
        } else if let Some(a) = l.alpha_pct {
            stats.hops.kept_source_values += 1;
            o.insert("form".into(), json!(hop_form(l.form.as_deref())));
            o.insert("alpha_pct".into(), json!(a));
            hops.push(Value::Object(o));
        } else {
            stats.hops.unmapped += 1;
            unmapped.push(Unmapped {
                section: "hops".into(),
                name: l.name.clone(),
                reason: "no_alpha".into(),
            });
        }
    }

    for y in &r.yeasts {
        let name = y.name.clone().unwrap_or_default();
        if let Some((e, how)) = m.find_yeast(y) {
            stats.yeasts.add(how);
            let shown = if name.is_empty() {
                e.name.clone()
            } else {
                name
            };
            yeasts.push(json!({"ingredient_ref": e.reference, "name": shown}));
        } else if let (Some(att), Some(form), false) = (y.attenuation_pct, &y.form, name.is_empty())
        {
            stats.yeasts.kept_source_values += 1;
            yeasts.push(
                json!({"name": name, "form": form, "min_attenuation_pct": att,
                "max_attenuation_pct": att}),
            );
        } else {
            stats.yeasts.unmapped += 1;
            unmapped.push(Unmapped {
                section: "yeasts".into(),
                name: if name.is_empty() {
                    "(no name)".into()
                } else {
                    name
                },
                reason: "no_attenuation".into(),
            });
        }
    }

    // The header and the mash profile come from the neutral model.
    // The API defaults are left out to keep the data file small.
    for (list, defaults) in [
        (&mut fermentables, &[("usage", json!("mash"))][..]),
        (
            &mut hops,
            &[
                ("usage", json!("boil")),
                ("form", json!("pellet")),
                ("time_min", json!(0.0)),
            ][..],
        ),
        (
            &mut miscs,
            &[("usage", json!("boil")), ("time_min", json!(0.0))][..],
        ),
    ] {
        for line in list.iter_mut() {
            if let Some(o) = line.as_object_mut() {
                for (k, v) in defaults {
                    if o.get(*k) == Some(v) {
                        o.remove(*k);
                    }
                }
            }
        }
    }
    let model = Recipe {
        name: r.name.clone(),
        kind: "all_grain".into(),
        batch_volume_l: Some(r.batch_volume_l),
        boil_volume_l: r.boil_volume_l,
        boil_time_min: r.boil_time_min,
        efficiency_pct: r.efficiency_pct,
        source: r.source.clone(),
        mash_steps: r.mash_steps.clone(),
        ..Recipe::default()
    };
    let mut version = model.version_input(None);
    if let Some(o) = version.as_object_mut() {
        o.insert("fermentables".into(), Value::Array(fermentables));
        o.insert("hops".into(), Value::Array(hops));
        o.insert("yeasts".into(), Value::Array(yeasts));
        o.insert("miscs".into(), Value::Array(miscs));
        if let Some(t) = r.primary_temp_c {
            o.insert(
                "fermentation_snapshot".into(),
                json!({"steps": [{"name": "Primary", "temp_c": t}]}),
            );
        }
    }
    let mut seen = HashSet::new();
    unmapped.retain(|u| seen.insert((u.section.clone(), u.name.to_lowercase())));
    Template {
        reference: format!("diydog:{key}"),
        name: r.name.chars().take(200).collect(),
        summary: tagline(r.notes.as_deref()),
        notes: notes(r.notes.as_deref(), &unmapped),
        kind: "all_grain".into(),
        batch_volume_l: r.batch_volume_l,
        source: r.source.clone(),
        complete: unmapped.is_empty(),
        unmapped,
        version,
    }
}

#[cfg(test)]
#[allow(clippy::float_cmp, clippy::many_single_char_names)]
mod tests {
    use super::*;

    const FILE: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<RECIPES><RECIPE>
  <NAME>Test Saint</NAME><VERSION>1</VERSION><TYPE>All Grain</TYPE>
  <BATCH_SIZE>20.0</BATCH_SIZE><BOIL_SIZE>25.0</BOIL_SIZE><BOIL_TIME>60</BOIL_TIME>
  <EFFICIENCY>75</EFFICIENCY>
  <HOPS>
    <HOP><NAME>Cascade</NAME><ALPHA>5.8</ALPHA><AMOUNT>0.0025</AMOUNT><USE>Boil</USE><TIME>60</TIME><FORM>pellet</FORM></HOP>
    <HOP><NAME>Challenger (UK)</NAME><ALPHA>0</ALPHA><AMOUNT>0.01</AMOUNT><USE>Dry Hop</USE><TIME>0</TIME></HOP>
    <HOP><NAME>Coriander Seed</NAME><ALPHA>0</ALPHA><AMOUNT>0.005</AMOUNT><USE>Boil</USE><TIME>5</TIME></HOP>
    <HOP><NAME>Honey</NAME><ALPHA>0</ALPHA><AMOUNT>0.2</AMOUNT><USE>Boil</USE><TIME>0</TIME></HOP>
    <HOP><NAME>Mystery Hop</NAME><ALPHA>0</ALPHA><AMOUNT>0.01</AMOUNT><USE>Boil</USE><TIME>10</TIME></HOP>
    <HOP><NAME>Unknown Hop</NAME><ALPHA>9</ALPHA><AMOUNT>0.01</AMOUNT><USE>Whirlpool</USE><TIME>0</TIME></HOP>
  </HOPS>
  <FERMENTABLES>
    <FERMENTABLE><NAME>Extra Pale</NAME><TYPE>Grain</TYPE><AMOUNT>2.56</AMOUNT><YIELD>0</YIELD><COLOR>0.0</COLOR></FERMENTABLE>
    <FERMENTABLE><NAME>munich</NAME><TYPE>Grain</TYPE><AMOUNT>0.63</AMOUNT><YIELD>0</YIELD><COLOR>0.0</COLOR></FERMENTABLE>
    <FERMENTABLE><NAME>Popcorn</NAME><TYPE>Grain</TYPE><AMOUNT>0.1</AMOUNT><YIELD>0</YIELD><COLOR>0.0</COLOR></FERMENTABLE>
  </FERMENTABLES>
  <YEASTS><YEAST><NAME>American Ale</NAME><FORM>Liquid</FORM><LABORATORY>Wyeast</LABORATORY><PRODUCT_ID>1056</PRODUCT_ID><ATTENUATION>75</ATTENUATION></YEAST></YEASTS>
  <MASH><MASH_STEPS><MASH_STEP><TYPE>Infusion</TYPE><INFUSE_AMOUNT>0.0</INFUSE_AMOUNT><STEP_TIME>75</STEP_TIME><STEP_TEMP>62</STEP_TEMP></MASH_STEP></MASH_STEPS></MASH>
  <NOTES>Brewdog Test Saint

Tagline: Bittersweet. Malty.
Contributed by: Someone &lt;handle&gt;
PunkAPI id: 1</NOTES>
  <PRIMARY_TEMP>19</PRIMARY_TEMP>
  <EST_OG>1050</EST_OG><EST_FG>1012</EST_FG><EST_COLOR>30.5</EST_COLOR><IBU>30</IBU>
</RECIPE></RECIPES>"#;

    fn entry(reference: &str, kind: &str, name: &str, manufacturer: Option<&str>) -> LibraryEntry {
        LibraryEntry {
            reference: reference.into(),
            kind: kind.into(),
            name: name.into(),
            manufacturer: manufacturer.map(str::to_owned),
            product_code: None,
            grain_type: (kind == "fermentable").then(|| "grain".to_owned()),
        }
    }

    fn library() -> Vec<LibraryEntry> {
        let mut honey = entry("g:honey", "fermentable", "Honey", None);
        honey.grain_type = Some("honey".into());
        let mut yeast = entry(
            "y:1056",
            "yeast",
            "1056 American Ale",
            Some("Wyeast Laboratories"),
        );
        yeast.product_code = Some("1056".into());
        vec![
            entry(
                "s:extra-pale",
                "fermentable",
                "Extra Pale Ale Malt",
                Some("Simpsons"),
            ),
            entry("b:munich", "fermentable", "Munich", Some("BESTMALZ")),
            honey,
            entry("h:cascade", "hop", "Cascade", None),
            entry("h:wye-challenger", "hop", "Wye Challenger", None),
            yeast,
        ]
    }

    fn aliases() -> Aliases {
        Aliases {
            format: 1,
            fermentables: vec![Alias {
                name: "Extra Pale".into(),
                reference: "s:extra-pale".into(),
                why: None,
                form: None,
            }],
            hops: vec![Alias {
                name: "Challenger (UK)".into(),
                reference: "h:wye-challenger".into(),
                why: None,
                form: None,
            }],
            yeasts: vec![],
            hop_list_fermentables: vec![Alias {
                name: "Honey".into(),
                reference: "g:honey".into(),
                why: None,
                form: None,
            }],
            misc: vec!["Coriander Seed".into()],
            corrections: vec![Correction {
                recipe: "test_saint".into(),
                section: "fermentables".into(),
                name: "munich".into(),
                amount_kg: 0.5,
                why: "test".into(),
            }],
        }
    }

    #[test]
    fn parses_the_export_fields() {
        let r = parse(FILE.as_bytes()).unwrap();
        assert_eq!(r.name, "Test Saint");
        assert_eq!(r.batch_volume_l, 20.0);
        assert_eq!(r.boil_time_min, Some(60.0));
        assert_eq!(r.source.og_sg, Some(1.05));
        assert_eq!(r.source.fg_sg, Some(1.012));
        assert!((r.source.srm.unwrap() - 30.5 / 1.97).abs() < 1e-9);
        assert_eq!(r.fermentables.len(), 3);
        // Yield and colour 0 of the export are not values.
        assert_eq!(r.hops[1].alpha_pct, None);
        assert_eq!(r.mash_steps.len(), 1);
        assert_eq!(r.mash_steps[0].temp_c, 62.0);
        assert_eq!(r.mash_steps[0].infusion_l, None);
        assert_eq!(r.primary_temp_c, Some(19.0));
    }

    #[test]
    fn maps_lines_to_the_library() {
        let r = parse(FILE.as_bytes()).unwrap();
        let lib = library();
        let al = aliases();
        let m = Matcher::new(&lib, &al).unwrap();
        let mut stats = Stats::default();
        let t = to_template("test_saint", &r, &m, &mut stats);
        assert_eq!(t.reference, "diydog:test_saint");
        assert_eq!(t.summary.as_deref(), Some("Bittersweet. Malty."));
        let v = &t.version;
        let f = v["fermentables"].as_array().unwrap();
        assert_eq!(f[0]["ingredient_ref"], "s:extra-pale");
        assert!(f[0].get("yield_pct").is_none());
        assert_eq!(f[1]["ingredient_ref"], "b:munich");
        assert_eq!(f[1]["amount_kg"], 0.5, "the reviewed correction is applied");
        // Honey of the hop list is a fermentable, added in the boil.
        assert_eq!(f[2]["ingredient_ref"], "g:honey");
        assert_eq!(f[2]["usage"], "boil");
        assert!(f[0].get("usage").is_none(), "the default usage is left out");
        let h = v["hops"].as_array().unwrap();
        assert_eq!(h[0]["alpha_pct"], 5.8);
        assert_eq!(h[1]["ingredient_ref"], "h:wye-challenger");
        assert_eq!(h[1]["usage"], "dry_hop");
        assert!(h[1].get("alpha_pct").is_none());
        assert_eq!(h[2]["name"], "Unknown Hop");
        assert_eq!(h[2]["alpha_pct"], 9.0);
        assert!(h[2].get("ingredient_ref").is_none());
        assert_eq!(v["miscs"][0]["name"], "Coriander Seed");
        assert_eq!(v["yeasts"][0]["ingredient_ref"], "y:1056");
        assert_eq!(v["target_og_sg"], 1.05);
        assert_eq!(v["mash_snapshot"]["steps"][0]["temp_c"], 62.0);
        assert_eq!(v["fermentation_snapshot"]["steps"][0]["temp_c"], 19.0);
        assert!(!t.complete);
        let names: Vec<&str> = t.unmapped.iter().map(|u| u.name.as_str()).collect();
        assert_eq!(names, ["Popcorn", "Mystery Hop"]);
        let notes = t.notes.unwrap();
        assert!(!notes.contains("Contributed by"));
        assert!(
            notes
                .ends_with("Not in the ingredient lines (no library values): Popcorn, Mystery Hop")
        );
        assert_eq!(stats.fermentables.exact, 1);
        assert_eq!(stats.fermentables.alias, 1);
        assert_eq!(stats.fermentables.unmapped, 1);
        assert_eq!(stats.hops.exact, 1);
        assert_eq!(stats.hops.alias, 1);
        assert_eq!(stats.hops.kept_source_values, 1);
        assert_eq!(stats.hops.misc, 1);
        assert_eq!(stats.hops.to_fermentable, 1);
        assert_eq!(stats.yeasts.exact, 1);
    }

    #[test]
    fn an_alias_to_a_missing_reference_is_an_error() {
        let lib = library();
        let mut al = aliases();
        al.hops[0].reference = "h:none".into();
        assert!(Matcher::new(&lib, &al).is_err());
    }

    #[test]
    fn hop_country_suffix_is_normalised() {
        let lib = library();
        let al = Aliases::default();
        let m = Matcher::new(&lib, &al).unwrap();
        let (e, how, _) = m.find("hop", "Cascade (US)").unwrap();
        assert_eq!(e.reference, "h:cascade");
        assert_eq!(how, How::Normalised);
    }
}
