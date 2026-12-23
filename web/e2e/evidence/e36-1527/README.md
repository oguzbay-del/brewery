# E36 web global search: live server evidence (#1527)

- Code under test: the session branch with the search corrections of #1527, on `main` 589fd884.
- Date: 2026-12-23 (UTC). No route mocks. Chromium at `/opt/pw-browsers/chromium`.

## Stack

PostgreSQL 17, Redis 7 and NATS 2 run in Docker (ports 55432, 56379, 54222).
`fake-oidc` (59000), `engine-service` (55051) and `api` (58080) run as native debug builds.
`serve.mjs` serves the built web app on port 4317 and sends `/v1` to the API.

## Commands

Run from the repository root. Use an empty database.

```bash
(cd sunucu && CARGO_TARGET_DIR=$PWD/target-yerel cargo build -p db -p api -p engine-service -p fake-oidc)
(cd web && npm ci && npm run build)
web/e2e/evidence/e36-1527/stack.sh <log-dir>
cd web
node e2e/evidence/e36-1527/serve.mjs &
node e2e/evidence/e36-1527/seed.mjs <data.json>
node e2e/evidence/e36-1527/verify.mjs <data.json> e2e/evidence/e36-1527
```

## Data

The real API made all data. User A has two workspaces. User B has one workspace.
Each workspace has a `Zeytin Pale Ale` recipe (with a suffix outside the main one),
a `Zeytin` hop item, a stock lot and a batch. The main workspace also has
`Kış Ilık Şağ Birası` and `İzmir Buğdayı`.

## Results

`results.txt` has 62 checks: 62 PASS, 0 FAIL. `requests.txt` has the browser requests and statuses.

| Check (TR and EN, 400 and 1280 px)                                 | Result            |
| ------------------------------------------------------------------ | ----------------- |
| Open search from the shell                                         | PASS              |
| Real results for `zeytin` (stock, recipe, batch, ingredient)       | PASS              |
| No record from the other two workspaces                            | PASS              |
| Select recipe, batch, stock lot, ingredient: route and record load | PASS (see limits) |
| No-result query `zzzqqq`                                           | PASS              |
| Query that matches a library ingredient (`citra`)                  | PASS              |
| Turkish letters (TR only)                                          | PASS              |

Cross-user requests give HTTP 404 in the two directions (`isolation.txt`, from the first run; the
second run gave the same status).

## Defects of the first run, now corrected

The first run (code `9035664b`) had 46 PASS and 16 FAIL. The causes were:

1. The web client refused the library ingredient ids (`md5(...)::uuid`), and one such id rejected
   the full answer. `web/src/search/api.ts` now accepts each 8-4-4-4-12 hexadecimal id.
2. `KIŞ`, `ılık`, `ILIK`, `BUĞDAYI`, `İzm` and `İzmir Buğ` found nothing. Migration
   `0277_arama_turkce_i.sql` and `crates/api/src/search.rs` now make `I`, `İ` and `ı` an `i`.
3. The second line of an ingredient hit was the raw kind (`hop`). It now has the catalog label.

## Concept comparison (`pane-se`)

- The concept groups results by type with headings. The app shows one flat list in server order.
  A stock hit and an ingredient hit can have the same title; only the second line is different.
- The concept has a Notes group, a cancel button, colour marks and quantities. The app has none of them.

## Limits

- The web sign-in screen shows only the email link. The script opens `/v1/auth/google/start`
  with the local `fake-oidc`. No real Apple or Google sign-in.
- A batch hit opens the batch list, not one batch (`web/src/shell/screenLinks.ts:71-72`).
  Stock and ingredient hits open the inventory page. The app does not mark the selected record.
- The run shows a library ingredient without stock in the results. It does not select it.
- Some inventory screenshots show the totals block while it still loads.
- Not tested: iOS, dark and high-contrast themes, keyboard use, a role without `recipe.view`.
