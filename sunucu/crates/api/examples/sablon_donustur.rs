//! Converter: `BrewDog` DIY Dog `BeerXML` files to the recipe template data file (T3.11).
//!
//! ```sh
//! cargo run -p api --example sablon_donustur -- \
//!   --src /tmp/veri-kaynak/diydog --commit <sha> \
//!   --aliases crates/db/data/sablon_eslestirme.json --out crates/db/data/sablonlar.json
//! ```
//!
//! The reader and the mapping are in `interchange::diydog`; the library is the embedded
//! `db::library` file. The output has one template on each line, so a change is easy to review.
//! Sources, licences and rules: `crates/db/data/KAYNAKLAR.md`.

#![allow(clippy::print_stdout, clippy::print_stderr)]

use std::{fmt::Write as _, path::PathBuf};

use interchange::diydog::{self, Aliases, LibraryEntry, Matcher, Stats};
use serde_json::{Value, json};

const SOURCE_URL: &str = "https://github.com/stuartraetaylor/diydog-beerxml";

fn arg(args: &[String], name: &str) -> Option<String> {
    args.iter()
        .position(|a| a == name)
        .and_then(|i| args.get(i + 1).cloned())
}

fn library() -> Result<Vec<LibraryEntry>, Box<dyn std::error::Error>> {
    let data = db::library::library_data()?;
    Ok(data
        .ingredients
        .iter()
        .map(|r| LibraryEntry {
            reference: r.reference.clone(),
            kind: r.kind.clone(),
            name: r.name.clone(),
            manufacturer: r.manufacturer.clone(),
            product_code: r.product_code.clone(),
            grain_type: r
                .detail
                .get("grain_type")
                .and_then(Value::as_str)
                .map(str::to_owned),
        })
        .collect())
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().collect();
    let usage = "--src DIR --commit SHA --aliases FILE --out FILE";
    let src = PathBuf::from(arg(&args, "--src").ok_or(usage)?);
    let commit = arg(&args, "--commit").ok_or(usage)?;
    let aliases: Aliases =
        serde_json::from_slice(&std::fs::read(arg(&args, "--aliases").ok_or(usage)?)?)?;
    let out = PathBuf::from(arg(&args, "--out").ok_or(usage)?);

    let lib = library()?;
    let matcher = Matcher::new(&lib, &aliases)?;
    let mut files: Vec<PathBuf> = std::fs::read_dir(&src)?
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "xml"))
        .collect();
    files.sort();

    let mut stats = Stats::default();
    let mut templates = Vec::new();
    let mut failed = Vec::new();
    for path in &files {
        let key = path
            .file_stem()
            .and_then(|s| s.to_str())
            .ok_or("file name")?
            .to_owned();
        match diydog::parse(&std::fs::read(path)?) {
            Ok(r) => templates.push(diydog::to_template(&key, &r, &matcher, &mut stats)),
            Err(e) => failed.push(format!("{key}: {e}")),
        }
    }
    let complete = templates.iter().filter(|t| t.complete).count();
    let mut unmapped: Vec<String> = templates
        .iter()
        .flat_map(|t| {
            t.unmapped
                .iter()
                .map(|u| format!("{}: {}", u.section, u.name))
        })
        .collect();
    unmapped.sort();
    unmapped.dedup();

    let head = json!({
        "format": 1,
        "source": {"key": "diydog", "url": SOURCE_URL, "commit": commit, "license": "NOASSERTION"},
        "counts": {"files": files.len(), "templates": templates.len(), "complete": complete,
            "failed": failed},
        "mapping": stats,
    });
    // One template on each line.
    let mut text = String::from("{\n");
    if let Value::Object(m) = &head {
        for (k, v) in m {
            writeln!(
                text,
                "  {}: {},",
                serde_json::to_string(k)?,
                serde_json::to_string(v)?
            )?;
        }
    }
    text.push_str("  \"templates\": [\n");
    for (i, t) in templates.iter().enumerate() {
        let sep = if i + 1 < templates.len() { "," } else { "" };
        writeln!(text, "    {}{sep}", serde_json::to_string(t)?)?;
    }
    text.push_str("  ]\n}\n");
    std::fs::write(&out, text)?;

    println!(
        "{} files, {} templates, {} complete, {} failed",
        files.len(),
        templates.len(),
        complete,
        failed.len()
    );
    println!("{}", serde_json::to_string_pretty(&stats)?);
    for f in &failed {
        eprintln!("failed: {f}");
    }
    for u in &unmapped {
        println!("unmapped: {u}");
    }
    Ok(())
}
