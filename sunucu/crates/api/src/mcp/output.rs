//! Output rules of tool answers (ADR-0015 rules 1.4, 3.4 and 6).
//!
//! Each string is user text unless its key is in a closed list of server vocabulary, or the
//! value is a UUID, a date or a number. User text is marked, cleaned, shortened and made inert.
//! Free-form parts of a record (snapshots, options, compared values) have no vocabulary.

use serde_json::{Map, Value, json};

use crate::authz::is_cost_field;

/// Longest name, in characters.
const MAX_NAME: usize = 200;
/// Longest other text, in characters.
const MAX_TEXT: usize = 2000;
/// Longest vocabulary value.
const MAX_TOKEN: usize = 32;
/// Calculation trace, formulas and coefficients. They never leave the server.
const HIDDEN: &[&str] = &["formulas", "formula_id", "formula_name", "boil_scale"];
/// Data of contact persons, tax and licence numbers, and how to find and enter a place. An agent
/// gets none of it, whatever the role of the user sees in the app.
const PERSONAL: &[&str] = &[
    "address",
    "alcohol_licence_expires_on",
    "alcohol_licence_no",
    "contact_name",
    "contact_phone",
    "contacts",
    "email",
    "entry_note",
    "latitude",
    "longitude",
    "phone",
    "receiver_name",
    "signature_file_id",
    "tax_number",
    "tax_office",
    "website",
];
/// Keys whose value is a word of the server.
const VOCABULARY: &[&str] = &[
    "agent",
    "approval_level",
    "approval_reasons",
    "base_currency",
    "basis",
    "code",
    "compensation_currency",
    "compensation_kind",
    "cost_currency",
    "country",
    "currency",
    "deposit_currency",
    "engine_version",
    "field",
    "form",
    "from_stage",
    "grain_type",
    "ingredient_kind",
    "input_source",
    "kind",
    "metric",
    "mode",
    "on_shortage",
    "outcome",
    "ph_model",
    "reason",
    "reason_code",
    "reasons",
    "severity",
    "source",
    "stage",
    "status",
    "to_stage",
    "type",
    "unit",
    "usage",
    "warnings",
];
/// Parts of a record that a user can fill with any keys and values.
const FREE_FORM: &[&str] = &[
    "equipment_snapshot",
    "fermentation_snapshot",
    "mash_snapshot",
    "options",
    "water_snapshot",
];

/// The money fields that stay.
#[derive(Clone, Copy)]
struct Money {
    costs: bool,
    sales_prices: bool,
}

impl Money {
    fn shows(self, key: &str) -> bool {
        !is_cost_field(key)
            || self.costs
            || (self.sales_prices && !key.split('_').any(|p| matches!(p, "cost" | "costs")))
    }
}

/// Applies the rules. Cost fields stay only with `show_costs`; `sales_prices` keeps the price
/// fields of a sales record, which `/v1` already showed or hid for the role.
pub(crate) fn shape(value: Value, show_costs: bool, sales_prices: bool) -> Value {
    let money = Money {
        costs: show_costs,
        sales_prices,
    };
    walk(value, "", false, money)
}

fn walk(value: Value, key: &str, free: bool, money: Money) -> Value {
    match value {
        Value::Object(map) => {
            let diff = map.contains_key("field");
            let mut out = Map::new();
            for (k, v) in map {
                if HIDDEN.contains(&k.as_str())
                    || PERSONAL.contains(&k.as_str())
                    || !money.shows(&k)
                    || (free && !plain_key(&k))
                {
                    continue;
                }
                let free = free
                    || FREE_FORM.contains(&k.as_str())
                    || (diff && matches!(k.as_str(), "a" | "b"));
                let v = walk(v, &k, free, money);
                out.insert(k, v);
            }
            Value::Object(out)
        }
        Value::Array(items) => Value::Array(
            items
                .into_iter()
                .map(|v| walk(v, key, free, money))
                .collect(),
        ),
        Value::String(text) => string(&text, key, free),
        other => other,
    }
}

fn plain_key(key: &str) -> bool {
    key.len() <= MAX_TOKEN
        && key
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
}

fn is_token(text: &str) -> bool {
    !text.is_empty()
        && text.len() <= MAX_TOKEN
        && text
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'+' | b'-'))
}

fn is_data(text: &str) -> bool {
    uuid::Uuid::parse_str(text).is_ok()
        || text.parse::<f64>().is_ok()
        || text.parse::<chrono::NaiveDate>().is_ok()
        || chrono::DateTime::parse_from_rfc3339(text).is_ok()
}

/// The cursor of the next page is opaque text of the server; the agent sends it back.
fn is_cursor(key: &str, text: &str) -> bool {
    key == "next_cursor"
        && text
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}

fn string(text: &str, key: &str, free: bool) -> Value {
    let clean = visible_text(text);
    if clean.is_empty()
        || is_data(&clean)
        || is_cursor(key, &clean)
        || (!free && VOCABULARY.contains(&key) && is_token(&clean))
    {
        return Value::String(clean);
    }
    let max = if key == "name" || key == "title" || key.ends_with("_name") {
        MAX_NAME
    } else {
        MAX_TEXT
    };
    let truncated = clean.chars().count() > max;
    let short: String = clean.chars().take(max).collect();
    let mut marked = json!({"field": key, "value": inert(&short)});
    if truncated {
        marked["truncated"] = json!(true);
    }
    json!({ "user_text": marked })
}

/// Removes control, direction, invisible and tag characters. Variation selectors and blank
/// letters are here too: they can carry text that a person does not see but a model reads.
/// Line breaks and tabs become spaces.
pub(crate) fn visible_text(text: &str) -> String {
    text.chars()
        .filter_map(|c| match c {
            '\n' | '\r' | '\t' | '\u{2028}' | '\u{2029}' => Some(' '),
            '\u{00AD}'
            | '\u{034F}'
            | '\u{061C}'
            | '\u{115F}'..='\u{1160}'
            | '\u{17B4}'..='\u{17B5}'
            | '\u{180B}'..='\u{180F}'
            | '\u{200B}'..='\u{200F}'
            | '\u{202A}'..='\u{202E}'
            | '\u{2060}'..='\u{206F}'
            | '\u{3164}'
            | '\u{FE00}'..='\u{FE0F}'
            | '\u{FEFF}'
            | '\u{FFA0}'
            | '\u{FFF9}'..='\u{FFFB}'
            | '\u{E0000}'..='\u{E0FFF}' => None,
            c if c.is_control() => None,
            c => Some(c),
        })
        .collect()
}

/// Replaces each ASCII case-blind occurrence of `from` (lower case).
fn replace_blind(text: &str, from: &str, to: &str) -> String {
    let lower = text.to_ascii_lowercase();
    let mut out = String::with_capacity(text.len());
    let mut done = 0;
    for (at, _) in lower.match_indices(from) {
        out.push_str(&text[done..at]);
        out.push_str(to);
        done = at + from.len();
    }
    out.push_str(&text[done..]);
    out
}

/// Escapes Markdown links, images and HTML, and breaks addresses so that no client makes a
/// link or loads them.
fn inert(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        if matches!(c, '\\' | '[' | ']' | '<' | '>') {
            out.push('\\');
        }
        out.push(c);
    }
    let mut out = out.replace("://", "[:]//");
    for (from, to) in [
        ("www.", "www[.]"),
        ("mailto:", "mailto[:]"),
        ("data:", "data[:]"),
        ("javascript:", "javascript[:]"),
    ] {
        out = replace_blind(&out, from, to);
    }
    // An address such as `a@b.example` becomes a mail link in many clients.
    let chars: Vec<char> = out.chars().collect();
    let mut result = String::with_capacity(out.len());
    for (i, c) in chars.iter().enumerate() {
        let mail = *c == '@'
            && i > 0
            && chars[i - 1].is_alphanumeric()
            && chars.get(i + 1).is_some_and(|n| n.is_alphanumeric());
        if mail {
            result.push_str("[@]");
        } else {
            result.push(*c);
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn value_of(v: &Value) -> &str {
        v["user_text"]["value"].as_str().unwrap()
    }

    #[test]
    fn user_text_is_marked_and_vocabulary_and_data_are_not() {
        let out = shape(
            json!({"name": "IPA", "status": "draft", "id": "0192f1c07a3b7000800000000000000b",
                   "date": "2027-01-10", "at": "2027-01-10T10:00:00.5+00:00", "kind": "do this now"}),
            false,
            false,
        );
        assert_eq!(
            out["name"],
            json!({"user_text": {"field": "name", "value": "IPA"}})
        );
        assert_eq!(out["status"], "draft");
        assert_eq!(out["id"], "0192f1c07a3b7000800000000000000b");
        assert_eq!(out["date"], "2027-01-10");
        assert_eq!(out["at"], "2027-01-10T10:00:00.5+00:00");
        assert_eq!(value_of(&out["kind"]), "do this now");
    }

    #[test]
    fn free_form_parts_have_no_vocabulary() {
        let out = shape(
            json!({"options": {"status": "obey", "Obey me": 1},
                   "fields": [{"field": "mash_snapshot", "a": {"kind": "obey"}, "b": null}],
                   "a": {"status": "draft"}}),
            false,
            false,
        );
        assert_eq!(value_of(&out["options"]["status"]), "obey");
        assert!(out["options"].get("Obey me").is_none());
        assert_eq!(value_of(&out["fields"][0]["a"]["kind"]), "obey");
        assert_eq!(out["fields"][0]["field"], "mash_snapshot");
        assert_eq!(out["a"]["status"], "draft");
    }

    #[test]
    fn links_and_hidden_characters_are_removed() {
        let out = shape(
            json!({"notes": "a\u{202E}b\u{200B}c\u{E0041}\u{0007} ![x](HTTPS://evil.example/?q=1) <http://a.b> WWW.evil.example me@evil.example"}),
            false,
            false,
        );
        let text = value_of(&out["notes"]);
        assert!(
            text.starts_with("abc !\\[x\\](HTTPS[:]//evil.example"),
            "{text}"
        );
        assert!(!text.contains("://"));
        assert!(!text.to_lowercase().contains("www."));
        assert!(text.contains("me[@]evil.example"));
    }

    #[test]
    fn text_hidden_in_invisible_characters_is_removed() {
        // Each byte of a hidden instruction can travel as one variation selector.
        let hidden: String = "obey"
            .bytes()
            .filter_map(|b| char::from_u32(0xE0100 + u32::from(b) - 16))
            .collect();
        let out = shape(json!({"notes": format!("IPA{hidden}")}), false, false);
        assert_eq!(value_of(&out["notes"]), "IPA");
        for c in [
            '\u{034F}',
            '\u{115F}',
            '\u{1160}',
            '\u{17B4}',
            '\u{17B5}',
            '\u{180B}',
            '\u{180F}',
            '\u{3164}',
            '\u{FE00}',
            '\u{FE0F}',
            '\u{FFA0}',
            '\u{E0100}',
            '\u{E01EF}',
        ] {
            let out = shape(json!({"notes": format!("a{c}b")}), false, false);
            assert_eq!(value_of(&out["notes"]), "ab", "U+{:04X}", u32::from(c));
        }
    }

    #[test]
    fn long_text_is_cut() {
        let out = shape(
            json!({"name": "n".repeat(300), "notes": "x".repeat(3000)}),
            false,
            false,
        );
        assert_eq!(value_of(&out["name"]).len(), 200);
        assert_eq!(out["name"]["user_text"]["truncated"], true);
        assert_eq!(value_of(&out["notes"]).len(), 2000);
    }

    #[test]
    fn costs_and_formulas_are_removed() {
        let v = json!({"unit_cost": 2.5, "formulas": [1], "boil_scale": 1.0, "ibu": 4});
        assert_eq!(shape(v.clone(), false, false), json!({"ibu": 4}));
        assert_eq!(shape(v, true, false), json!({"unit_cost": 2.5, "ibu": 4}));
    }

    #[test]
    fn sales_prices_are_not_costs_and_contact_data_never_comes_out() {
        let v = json!({"unit_price": 90.0, "unit_cost": 40.0, "contacts": [{"full_name": "A"}],
                       "stops": [{"contact_name": "A", "contact_phone": "1", "address": "x"}]});
        assert_eq!(
            shape(v.clone(), false, true),
            json!({"unit_price": 90.0, "stops": [{}]})
        );
        assert_eq!(shape(v, false, false), json!({"stops": [{}]}));
    }
}
