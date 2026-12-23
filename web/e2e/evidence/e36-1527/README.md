# E36 web global search: live server evidence (#1527)

- Code under test: `9035664b` (branch `e36-live`, base `origin/main`).
- Date: 2026-12-23 (UTC). No route mocks. Chromium at `/opt/pw-browsers/chromium`.

## Stack

PostgreSQL 17, Redis 7 and NATS 2 run in Docker (ports 55432, 56379, 54222).
`fake-oidc` (59000), `engine-service` (55051) and `api` (58080) run as native debug builds.
`serve.mjs` serves the built web app on port 4317 and sends `/v1` to the API.

## Commands

Run from the repository root. Use an empty database. The `cargo build` line was not run again after
the container restarts; the existing binaries were used.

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

`results.txt` has 62 checks: 46 PASS, 16 FAIL. `requests.txt` has the browser requests and statuses.

| Check (TR and EN, 400 and 1280 px) | Result |
| --- | --- |
| Open search from the shell | PASS |
| Real results for `zeytin` (stock, recipe, batch, ingredient) | PASS |
| No record from the other two workspaces | PASS |
| Select recipe, batch, stock lot, ingredient: route and record load | PASS (see limits) |
| No-result query `zzzqqq` | PASS |
| Query that matches a library ingredient (`citra`) | FAIL (defect 1) |
| Turkish letters (TR only) | PARTLY FAIL (defects 2 and 3) |

Cross-user requests give HTTP 404 in the two directions (`isolation.txt`).

## Product defects

1. Critical. `web/src/search/api.ts:26-30` accepts only RFC 4122 UUIDs. Library ingredient ids are
   `md5(...)::uuid` (`sunucu/crates/db/src/library.rs:262`). In this database 1055 of 1203 library
   ids fail the test. One such hit rejects the full answer: HTTP 200, but the screen shows
   "Search could not be completed". Fix: accept each 8-4-4-4-12 hexadecimal id. Add a test with an md5 id.
2. A capital `İ` in a part word finds nothing: `İzm`, `İzmir Buğ`. `izm` finds the recipe.
   Cause: `sunucu/crates/api/src/search.rs:71` `to_lowercase()` makes `i` + U+0307 from `İ`.
   Fix: change `İ` to `i` before `to_lowercase()`.
3. `ılık`, `ILIK`, `KIŞ`, `BUĞDAYI` find nothing. The index changes `I` to `i` (locale `en_US.utf8`),
   but keeps `ı`. Thus the stored `Ilık` is `ilık`. Fix: fold `I`, `İ`, `ı` to `i` in the `search`
   columns (new migration) and in the query.
4. Minor. The second line of an ingredient hit is the raw kind (`hop`) in TR and EN
   (`web/src/search/SearchScreen.tsx:195`). Fix: use a catalog label.
5. Minor, not E36. The TR batch screen has no Turkish letters: `Asama`, `Planlandi`
   (`web/src/batches/text.ts:142-146`).

## Concept comparison (`pane-se`)

- The concept groups results by type with headings. The app shows one flat list in server order.
  A stock hit and an ingredient hit can have the same title; only the second line is different.
- The concept has a Notes group, a cancel button, colour marks and quantities. The app has none of them.

## Limits

- The web sign-in screen shows only the email link. The script opens `/v1/auth/google/start`
  with the local `fake-oidc`. No real Apple or Google sign-in.
- A batch hit opens the batch list, not one batch (`web/src/shell/screenLinks.ts:71-72`).
  Stock and ingredient hits open the inventory page. The app does not mark the selected record.
- A library ingredient without stock was not selected (defect 1 blocks the result).
- Some inventory screenshots show the totals block while it still loads.
- After the run, only lint comments and format changed in the three `.mjs` files.
- Not tested: iOS, dark and high-contrast themes, keyboard use, a role without `recipe.view`.
