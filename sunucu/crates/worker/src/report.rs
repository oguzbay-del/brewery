//! Report runs (#1602, K23). The API queues a row in `export_jobs` with scope `report`; the
//! export loop claims it like an export and calls [`build`]. In v1 there is one definition, the
//! production summary (owner decision 2026-12-06 in #1002): the batch count, the volume and the
//! count for each stage of the batches in a date range.
//!
//! The day of a batch is its start day, else its planned day, else its creation day, in the time
//! zone of the workspace. The volume is the actual volume, else the target volume; cancelled
//! batches do not add volume. The widgets go to `export_jobs.result`; the same data goes to the
//! file (`json` or `csv`) in the object store.

use chrono::NaiveDate;
use interchange::csv;
use serde_json::{Value, json};
use sqlx::{PgConnection, Row};
use uuid::Uuid;

use crate::{Error, Result, export::Built};

/// The only report definition of v1.
pub const PRODUCTION_SUMMARY: &str = "production-summary";
/// The batch stages, in the order of the breakdown.
pub const STAGES: &[&str] = &[
    "planned",
    "brewing",
    "fermenting",
    "conditioning",
    "packaging",
    "completed",
    "cancelled",
];

fn format_err(msg: impl Into<String>) -> Error {
    Error::Format(msg.into())
}

fn day(parameters: &Value, name: &str) -> Result<NaiveDate> {
    parameters
        .get(name)
        .and_then(Value::as_str)
        .and_then(|t| NaiveDate::parse_from_str(t, "%Y-%m-%d").ok())
        .ok_or_else(|| format_err(format!("report parameter {name} is missing or invalid")))
}

/// The aggregate of the production summary.
#[derive(Debug, Clone, PartialEq)]
pub struct ProductionSummary {
    /// First day (inclusive).
    pub from: NaiveDate,
    /// Last day (inclusive).
    pub to: NaiveDate,
    /// Number of batches in the range.
    pub batch_count: i64,
    /// Sum of the volumes of the batches that are not cancelled, litres.
    pub total_volume_l: f64,
    /// Count for each stage, in the order of [`STAGES`].
    pub stage_counts: Vec<(String, i64)>,
}

/// Reads the production summary of the workspace in the transaction (RLS limits it to `ws`).
pub async fn production_summary(
    tx: &mut PgConnection,
    ws: Uuid,
    from: NaiveDate,
    to: NaiveDate,
) -> Result<ProductionSummary> {
    let rows = sqlx::query(
        "WITH tz AS (SELECT COALESCE((SELECT time_zone FROM workspaces WHERE id = $1), 'UTC') AS name), \
         b AS (SELECT stage, actual_volume_l, target_volume_l, \
                 COALESCE((started_at AT TIME ZONE tz.name)::date, planned_date, \
                          (created_at AT TIME ZONE tz.name)::date) AS day \
               FROM batches, tz WHERE workspace_id = $1 AND deleted_at IS NULL) \
         SELECT stage, count(*) AS n, \
                COALESCE(sum(COALESCE(actual_volume_l, target_volume_l)) \
                         FILTER (WHERE stage <> 'cancelled'), 0)::float8 AS volume \
         FROM b WHERE day BETWEEN $2 AND $3 GROUP BY stage",
    )
    .bind(ws)
    .bind(from)
    .bind(to)
    .fetch_all(&mut *tx)
    .await
    .map_err(db::Error::from)?;
    let mut batch_count = 0;
    let mut total_volume_l = 0.0;
    let mut stage_counts: Vec<(String, i64)> =
        STAGES.iter().map(|s| ((*s).to_owned(), 0)).collect();
    for row in rows {
        let stage: String = row.get("stage");
        let n: i64 = row.get("n");
        let volume: f64 = row.get("volume");
        batch_count += n;
        total_volume_l += volume;
        if let Some(entry) = stage_counts.iter_mut().find(|(s, _)| *s == stage) {
            entry.1 = n;
        }
    }
    Ok(ProductionSummary {
        from,
        to,
        batch_count,
        total_volume_l,
        stage_counts,
    })
}

/// The dashboard widgets of a production summary.
#[must_use]
pub fn widgets(s: &ProductionSummary) -> Vec<Value> {
    let items: Vec<Value> = s
        .stage_counts
        .iter()
        .map(|(stage, n)| json!({"status": stage, "count": n}))
        .collect();
    vec![
        json!({"id": "batch_count", "kind": "metric", "title": "Batches", "value": s.batch_count}),
        json!({"id": "total_volume_l", "kind": "metric", "title": "Volume", "unit": "L",
               "value": s.total_volume_l}),
        json!({"id": "status_counts", "kind": "breakdown", "title": "Batches by status",
               "items": items}),
    ]
}

/// The CSV file of a production summary: one row for each figure.
#[must_use]
pub fn summary_csv(s: &ProductionSummary) -> String {
    let mut out = csv::text_line(&["section", "key", "value"]);
    let from = s.from.format("%Y-%m-%d").to_string();
    let to = s.to.format("%Y-%m-%d").to_string();
    out.push_str(&csv::text_line(&["range", "from", &from]));
    out.push_str(&csv::text_line(&["range", "to", &to]));
    out.push_str(&csv::text_line(&[
        "summary",
        "batch_count",
        &s.batch_count.to_string(),
    ]));
    out.push_str(&csv::line(&[
        csv::cell("summary"),
        csv::cell("total_volume_l"),
        csv::number(s.total_volume_l),
    ]));
    for (stage, n) in &s.stage_counts {
        out.push_str(&csv::text_line(&["status", stage, &n.to_string()]));
    }
    out
}

/// Builds the result of one report run. Returns the file and the widgets.
///
/// `params` is `export_jobs.params`: `definition_id` and `parameters`.
pub async fn build(
    tx: &mut PgConnection,
    ws: Uuid,
    format: &str,
    params: &Value,
) -> Result<(Built, Vec<Value>)> {
    let definition = params
        .get("definition_id")
        .and_then(Value::as_str)
        .unwrap_or_default();
    if definition != PRODUCTION_SUMMARY {
        return Err(format_err(format!(
            "report definition {definition} is not supported"
        )));
    }
    let parameters = params.get("parameters").cloned().unwrap_or(Value::Null);
    let from = day(&parameters, "from")?;
    let to = day(&parameters, "to")?;
    let summary = production_summary(tx, ws, from, to).await?;
    let widgets = widgets(&summary);
    let built = match format {
        "json" => Built {
            bytes: serde_json::to_vec_pretty(&json!({
                "definition_id": PRODUCTION_SUMMARY,
                "parameters": parameters,
                "widgets": widgets,
            }))
            .unwrap_or_default(),
            content_type: "application/json",
            ext: "json",
        },
        "csv" => Built {
            bytes: summary_csv(&summary).into_bytes(),
            content_type: "text/csv",
            ext: "csv",
        },
        other => {
            return Err(format_err(format!(
                "report format {other} is not supported"
            )));
        }
    };
    Ok((built, widgets))
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    fn summary() -> ProductionSummary {
        ProductionSummary {
            from: NaiveDate::from_ymd_opt(2025, 1, 1).unwrap(),
            to: NaiveDate::from_ymd_opt(2025, 3, 31).unwrap(),
            batch_count: 42,
            total_volume_l: 1234.5,
            stage_counts: vec![
                ("planned".to_owned(), 5),
                ("brewing".to_owned(), 3),
                ("fermenting".to_owned(), 7),
                ("conditioning".to_owned(), 4),
                ("packaging".to_owned(), 6),
                ("completed".to_owned(), 15),
                ("cancelled".to_owned(), 2),
            ],
        }
    }

    #[test]
    fn day_returns_date_for_valid_string() {
        let params = json!({"from": "2025-01-15"});
        let result = day(&params, "from").unwrap();
        assert_eq!(result, NaiveDate::from_ymd_opt(2025, 1, 15).unwrap());
    }

    #[test]
    fn day_returns_error_when_key_is_missing() {
        let params = json!({});
        let result = day(&params, "from");
        assert!(result.is_err());
        let msg = result.unwrap_err().to_string();
        assert!(msg.contains("from"));
    }

    #[test]
    fn day_returns_error_for_invalid_text() {
        let params = json!({"from": "not-a-date"});
        let result = day(&params, "from");
        assert!(result.is_err());
        let msg = result.unwrap_err().to_string();
        assert!(msg.contains("from"));
    }

    #[test]
    fn widgets_with_empty_summary() {
        let s = ProductionSummary {
            from: NaiveDate::from_ymd_opt(2025, 1, 1).unwrap(),
            to: NaiveDate::from_ymd_opt(2025, 1, 1).unwrap(),
            batch_count: 0,
            total_volume_l: 0.0,
            stage_counts: vec![],
        };
        let w = widgets(&s);
        assert_eq!(w.len(), 3);
        assert_eq!(w[0]["value"], json!(0));
        assert_eq!(w[1]["value"], json!(0.0));
        assert_eq!(w[2]["items"], json!([]));
    }

    #[test]
    fn widgets_with_filled_summary() {
        let s = summary();
        let w = widgets(&s);
        assert_eq!(w.len(), 3);
        assert_eq!(w[0]["id"], json!("batch_count"));
        assert_eq!(w[0]["value"], json!(42));
        assert_eq!(w[1]["id"], json!("total_volume_l"));
        assert_eq!(w[1]["value"], json!(1234.5));
        assert_eq!(w[2]["id"], json!("status_counts"));
        assert_eq!(w[2]["items"].as_array().unwrap().len(), 7);
        assert_eq!(w[2]["items"][0], json!({"status": "planned", "count": 5}));
    }

    #[test]
    fn summary_csv_has_header_and_range_lines() {
        let s = summary();
        let csv_text = summary_csv(&s);
        assert!(csv_text.starts_with("section,key,value\r\n"));
        assert!(csv_text.contains("range,from,2025-01-01\r\n"));
        assert!(csv_text.contains("range,to,2025-03-31\r\n"));
    }

    #[test]
    fn summary_csv_has_summary_and_status_lines() {
        let s = summary();
        let csv_text = summary_csv(&s);
        assert!(csv_text.contains("summary,batch_count,42\r\n"));
        assert!(csv_text.contains("status,planned,5\r\n"));
        assert!(csv_text.contains("status,cancelled,2\r\n"));
    }
}
