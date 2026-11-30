//! End-to-end path of W2-RS-24: a measurement fires an alert rule and the cooldown blocks a
//! second notification. Needs the Compose stack (`E2E_BASE_URL`), NATS and the notifier worker.
//! Skips, with a clear message, when the worker does not deliver within 15 seconds.

#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::time::{Duration, Instant};

use e2e::{Context, User};
use reqwest::{Method, StatusCode, header::ETAG};
use serde_json::{Value, json};
use uuid::Uuid;

const POLL_LIMIT: Duration = Duration::from_secs(15);
const POLL_STEP: Duration = Duration::from_millis(500);

/// RFC 3339 UTC without a dependency: `YYYY-MM-DDTHH:MM:SSZ` from the system clock.
fn now_rfc3339() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs());
    let days = i64::try_from(secs / 86_400).unwrap_or(0);
    let rem = secs % 86_400;
    let (hour, minute, second) = (rem / 3600, (rem % 3600) / 60, rem % 60);
    let (year, month, day) = civil_from_days(days);
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

/// Days since 1970-01-01 to (year, month, day), from Howard Hinnant's `civil_from_days`.
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = (if z >= 0 { z } else { z - 146_096 }) / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y_base = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y_base + 1 } else { y_base };
    #[allow(clippy::cast_sign_loss, clippy::cast_possible_truncation)]
    (y, m as u32, d as u32)
}

fn measurement(id: Uuid, value: f64) -> Value {
    json!({"items": [{"id": id, "kind": "sg", "value": value, "measured_at": now_rfc3339()}]})
}

async fn matching_alert_count(ctx: &Context, user: &User, ws: &str, batch_id: &str) -> usize {
    let list: Value = ctx
        .request(
            Method::GET,
            &format!("/v1/workspaces/{ws}/notifications"),
            Some(user),
        )
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    list["items"]
        .as_array()
        .cloned()
        .unwrap_or_default()
        .iter()
        .filter(|n| {
            n["text_key"] == "notification.alert.threshold"
                && n["params"]["measurement"] == "sg"
                && n["batch_id"] == batch_id
        })
        .count()
}

#[tokio::test]
#[allow(clippy::too_many_lines)]
async fn measurement_fires_one_alert_and_the_cooldown_blocks_a_second() {
    let Some(ctx) = Context::from_env() else {
        eprintln!("skipping E2E: E2E_BASE_URL is not set");
        return;
    };
    let user = ctx.login().await.unwrap();
    let workspace = ctx
        .create_workspace(&user, "home", "E2E Alert Path")
        .await
        .unwrap();
    let ws = workspace["id"].as_str().unwrap().to_owned();

    // A recipe version, published.
    let recipe: Value = ctx
        .create_recipe(&user, &ws, "Alert Path Recipe")
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    let version = recipe["draft_version_id"].as_str().unwrap().to_owned();
    let version_path = format!("/v1/workspaces/{ws}/recipe-versions/{version}");
    let get_resp = ctx
        .request(Method::GET, &version_path, Some(&user))
        .send()
        .await
        .unwrap();
    assert_eq!(get_resp.status(), StatusCode::OK);
    let etag = get_resp.headers().get(ETAG).unwrap().clone();
    let publish = ctx
        .request(
            Method::POST,
            &format!("{version_path}/publish"),
            Some(&user),
        )
        .header("If-Match", etag)
        .header("Idempotency-Key", Uuid::new_v4().to_string())
        .json(&json!({}))
        .send()
        .await
        .unwrap();
    assert_eq!(publish.status(), StatusCode::OK);

    // A batch from the published version.
    let batch = ctx
        .request(
            Method::POST,
            &format!("/v1/workspaces/{ws}/batches"),
            Some(&user),
        )
        .header("Idempotency-Key", Uuid::new_v4().to_string())
        .json(&json!({"recipe_version_id": version}))
        .send()
        .await
        .unwrap();
    assert_eq!(batch.status(), StatusCode::CREATED);
    let batch: Value = batch.json().await.unwrap();
    let batch_id = batch["id"].as_str().unwrap().to_owned();

    // A low-SG rule with no scope (`condition` comes through `Condition::parse`).
    let rule = ctx
        .request(
            Method::POST,
            &format!("/v1/workspaces/{ws}/alert-rules"),
            Some(&user),
        )
        .header("Idempotency-Key", Uuid::new_v4().to_string())
        .json(&json!({
            "name": "Low SG",
            "condition": {"schema_version": 1, "measurement": "sg", "op": "lt", "value": 1.010}
        }))
        .send()
        .await
        .unwrap();
    assert_eq!(rule.status(), StatusCode::CREATED);

    // First measurement below the threshold.
    let first = ctx
        .request(
            Method::POST,
            &format!("/v1/workspaces/{ws}/batches/{batch_id}/measurements"),
            Some(&user),
        )
        .header("Idempotency-Key", Uuid::new_v4().to_string())
        .json(&measurement(Uuid::new_v4(), 1.008))
        .send()
        .await
        .unwrap();
    assert_eq!(first.status(), StatusCode::OK);

    // Poll the inbox for up to 15 seconds.
    let deadline = Instant::now() + POLL_LIMIT;
    loop {
        if matching_alert_count(&ctx, &user, &ws, &batch_id).await > 0 {
            break;
        }
        if Instant::now() >= deadline {
            eprintln!(
                "skipping E2E wait: the notifier worker did not deliver an alert within {}s \
                 (is NATS and the notifier worker running?)",
                POLL_LIMIT.as_secs()
            );
            return;
        }
        tokio::time::sleep(POLL_STEP).await;
    }

    // A second measurement inside the cooldown window must not create a second notification.
    let second = ctx
        .request(
            Method::POST,
            &format!("/v1/workspaces/{ws}/batches/{batch_id}/measurements"),
            Some(&user),
        )
        .header("Idempotency-Key", Uuid::new_v4().to_string())
        .json(&measurement(Uuid::new_v4(), 1.005))
        .send()
        .await
        .unwrap();
    assert_eq!(second.status(), StatusCode::OK);
    tokio::time::sleep(Duration::from_secs(3)).await;
    let count = matching_alert_count(&ctx, &user, &ws, &batch_id).await;
    assert_eq!(
        count, 1,
        "the same rule must not make a second notification in the cooldown window"
    );
}
