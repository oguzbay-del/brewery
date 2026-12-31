# Status

Each session reads this file first. Keep it to one page. Update it after each task. Write it in ASD-STE100 (root `CLAUDE.md` › Yazım standardı). Older log entries are in `gelistirme/DURUM-arsiv.md`.

## Owner summary (read on mobile)

Update this section after each important merge and each stage change. The live task source is GitHub (issues, PRs, CI on the current head).

**1. Owner decisions that wait** (label `loop:needs-owner`), 2026-12-22: GCP WIF command and GCP decisions (`altyapi/GCP-HAZIRLIK.md`); #1003 cleaning check and loss record for merge; iOS e-mail link as universal link; place of "recently deleted". #1004 and #1341 are closed (K44, K45). #804 UIQ-12 waits for its dependencies (owner decision 2026-12-01: report mode now, required after all screens are done).

**2. Merge queue** (shared contract files merge one at a time, `gelistirme/dongu/README.md` › 5.10):

1. Merged on main (2026-12-04/06): #1028, #1029, #1030, #1031 (API-GAP contracts), #1032, #1026 (E48), #1038 (`/signin`), #1037 (P0-3 router), #1050, #1051, #1064–#1067 (API-GAP handlers). API-GAP batch map: `gelistirme/raporlar/API-GAP-harita-1027.md` (issue #1027; 19 issues, 7 blocked by owner or Claude decisions; 6 contradictions to fix in the issues, see the map).
2. Open, checked 2026-12-06: #1057 (P0-1 context builder, Codex, class C-like change in `belgeler/dongu/`). CI green, but `mergeable_state` is `dirty` (conflict with main); the author must rebase. #1053 (Codex controlled dispatch, class C): CI red in `tutarlılık ve formül testleri`; cause `Out of date: belgeler/api-ozet.md`; fix is to run `python3 -I belgeler/uret-api-ozet.py` on its branch (to be verified after the fix). Drafts: #1069 (P0-3 router, Claude), #1070 (K1 route map), #1071 (UIQ catalog labels).

**3. Loop v3 (#712, ADR-0018):** P0-1 #1033 (PR #1057, open, conflicts with main), P0-2 #1034 (state to be verified), P0-3 #1035 (PR #1037 merged; draft #1069 open), P0-4 #1036 (state to be verified).

**4. Active limits:** 33 packages and 33 reviews for each run, 3 fix rounds for each PR, 1 own Claude task for each run. Stop switch: `loop:pause` on #344.

**5. Owner decisions 2026-12-05:**

- UIQ-12 visual gate stability period is one day, permanent ([comment on #804](https://github.com/oguzbay-del/brewery/issues/804#issuecomment-7433587405); also in `gelistirme/uiq/README.md` and `adr/0016-arayuz-kalite-programi.md`).
- The dependency gate applies only to DeepSeek-owned tasks. No change.
- Settings links to account deletion at `#/settings/account-deletion` (merged on main as `4f68f6c8`).
- E48 sends `Idempotency-Key` on the deletion POST (merged on main as `68626718`).
- PR #1050 fixes the `Idempotency-Key` OpenAPI document. It is open and CI is not green yet. The OpenAPI check was red on the old base; rebase is in progress.
- PR #1051 adds the `landing_screen` contract. It is open and CI is not green yet.
- The old GCP session is archived. The GCP resources (dev and canli Cloud SQL, Redis, GKE clusters) were deleted on 2026-12-05 at owner request. No data is kept.

## Current work

- 2027-01-01, #2280 and #2281: business alerts, approval box, search, members and roles, price lists and new agent tools are in one PR. Not built: document number format, agent production-plan proposal, webhooks (later version).
- 2027-01-01, v2 modules (#2263-#2281): the server work is on `main` through PR #2342. The web screens for sales, complaints and returns are on `main` (PR #2343). The web screens for purchase requests, shipments, kegs, planning, equipment service and accounting export are in the next PR. Not tested in a browser against a real server.

**Stage:** 3, web (Home MVP screens). Stage 2 is closed (ADR-0014, 2026-11-27).
**Next task:** review the merge queue above first. Then #744 (dependency approval marker, Claude, class C) and the #917 ADR (Opus). Then T3.6 (sign-in screens) and T3.28 (Claude, Sonnet). The UIQ-13 iOS part waits for UIQ-12.

**Recent log:**

- 2026-12-31 (Claude, #2305): the quality specification of a recipe has server operations (`/v1/workspaces/{ws}/recipes/{recipe_id}/quality-specs`: list, create, change, delete; writes need `release.approve`) and the web screen E21 uses them. A result outside the range now blocks the release. No migration. iOS does not have the edit form.
- 2026-12-31 (Claude, #2309): G7: the overlays `dev`, `test` and `canli` have the gristora.com host names and public addresses. No DNS record, no apply. G8: the brand report is current. The owner adds the DNS records.
- 2026-12-30 (Cursor, O10): #2204 is merged as `e4dcc101`. The web app opens the Paddle.js sandbox checkout. No real sandbox payment was made; the owner must give the Paddle sandbox keys.
- 2026-12-31 (Claude, #2263): PS1 part 1 is in the server: purchase items, warehouses and product cards (`/v1/workspaces/{ws}/trade/...`), migrations 0295 and 0310. No web or iOS screen uses the endpoints yet. PS2 suppliers (0296, `/trade/suppliers`, prices, documents) and purchase orders with approval (0297, `/trade/purchase-orders`) follow. PS3 goods receipt (0298, `/trade/receipts`) follows. Migrations 0299 to 0309 and 0311, 0312 are only on branch `claude/satin-alma-satis-moduller`, without review.
- 2026-12-30 (Claude, owner decision "close the 22 records"): #849 to #856, #858 to #869, #712 and #2254 are closed as not planned. The open screen acceptance work is in #2260. #712 is not finished (only the dry-run router is on main). This replaces the open question in the line below.
- 2026-12-30 (Claude, owner request "close all open issues"): #2251 (Grok, tests for 4 web text items) and #2252 (E50 lot report date) are merged. Closed with proof: the 10 audit records #2117 to #2126, #802 (web visual report passes), #894 (BE-01 to BE-09 closed), #1914 (handover record), #1291 (duplicate of #391). Agent test: the DeepSeek job #2255 opened a PR; Kaptan answers the smoke test; Grok pickup starts a run. Open for the owner: whether to close the screen delivery records #849 to #856 and #858 to #869 (no full acceptance evidence) and #712; the device checks of #391, #1515, #1516, #1913, #2191.
- 2026-12-22 (Claude, owner request): M3 is done and M4 is done in part. The API has a remote MCP server at `/mcp` with 16 tools. The web app has the consent page `/oauth/consent` and a connect box in Connected apps. The marketing site has the page `connect-your-ai-agent` (EN, TR). Each write with an OAuth token now writes the audit event `oauth.write`. Open: the rest of M4 (see `ISLER.md`), M5 (security review, a gate before release), a test with a real client, and the iOS part of M6. Merged as PR #1895. M6 (owner approved, 2026-12-22): the "From your agent" box is on web Home; the source is `agent_record_list`, which reads the audit trail.
- 2026-12-22 (Claude): #1542 item K17 is done on branch `claude/pensive-pascal-0is8ca` (owner decision K50: a second value of the same device and kind in the same minute is dropped; RAPT `created_date` is the measurement time when it is usable). Tests of `devices`, `ingest` (`device_ratelimit`), `api` (`devices`) and clippy pass. Not on main: waits for a PR. #1765 (open) also changes `devices/src/apply.rs`; merge the two one at a time.
- 2026-12-21/22 (Claude, owner approved 11 gap items, parallel subagents): merged #1782 (E26/E39/E45/E51 shell routes), #1783 (E57 `group` escalation target, optional shift `id`; K46), #1784 (iOS workspace setup), #1785 (E16 web tools use contract names), #1786 (web fermentation chart), #1787 (web workspace setup), #1788 + #1794 (iOS brew day: step close, readings, timers, hop alarms, Live Activity, new target `DemlemeWidgets`), #1789 (iPad recipe editor, save, publish), #1791 (iPad fermentation chart), #1792 (iPhone More list), #1793 (web nav reaches every route), #1796 (web E02 lines, publish or send for review), #1797 (target adjust: engine, RPC, `recipe_version_adjust`, web panel on E47), #1798 (web export action), #1816 (GCP prep: `altyapi/GCP-HAZIRLIK.md`, manual WIF workflows, management scripts; no deploy), #1817 (ingredient library: 1203 rows from open-brewing-data ODbL and HopDatabase MIT, migration 0269, seeded by `migrate`; sources in `sunucu/crates/db/data/KAYNAKLAR.md`). 17 web review issues closed. DeepSeek issues opened: #1799–#1815. Owner answers: K47 (tank merge only for the same recipe version). Open: GCP WIF command (first run had no active gcloud account), GCP decisions in GCP-HAZIRLIK.md section 6 (two service accounts, `gcp-dev` environment, Redis TLS, Istio on Autopilot, secrets, dev overlay), template store for BrewDog recipes (T3.11), B8/B9 server calculations, iOS sign-in rest, `DownloadLink` contract name clash.
- 2026-12-19/20 (Claude, owner blocker-resolution request): A live triage of 154 blocked or review issues closed 24 finished records and set the real blocker on the rest. Finding: many contract operations had only stub handlers (503 or not routed). Merged on 2026-12-19/20: #1699, #1702–#1718 (E19, E44, E63 web; iOS live services, iPad sidebar routes, E11–E15, iPhone E35; `production_board_get`, `packagingrun_*`, recipe review steps, `tank_tour_get`, K25 CIP override, E64 preview, E13 starter), #1734 (measurement kinds), #1736 (calculation explanation), #1737 (lot trace), #1716 (report runs, migration 0267, owner approved as K43), #1739 (E21 quality handlers, K28 `outcome`), #1740 (E50 web route), #1742 (#391 iPhone field view tab set), #1741 (E20 approval box: `recipe_review_queue` and web route `#/approvals`), #1743 (E21 web route `#/batches/:batchId/quality`). #1744 (#1159 style-fit doc). 2026-12-20/21: #1750 (owner K45: onboarding stub operations removed, #1004 and #1157 closed), #1751 (owner K44: E56 personal views and the `pane-dz` card set, #1341 closed), #1753 (iPad E20 reads `recipe_review_queue`). Next: E26 web and iPad report bindings, #391 App Intents, visual evidence for E20, E21, E50, #804 UIQ. Claude subagents reached the weekly limit on 2026-12-19 (reset 2026-12-23); the work runs in the main session.
- 2026-12-14 (Claude): Guard snapshot merged (#1610). The pickup job builds one snapshot of open PRs and issues; workers read it. The GitHub API rate limit no longer stops the runs. Now the folder reservations of about 40 open PRs limit new tasks. Kaptan cannot create new files (`tools/kaptan/edit.py` calls `lstat` on each target): give new-file tasks to DeepSeek. Merged iOS PRs: #1609, #1390, #1364, #1598, #1451, #1444, #1413, #1387, #1427, #1423, #1477. Screen matrix refreshed (#1611): web 62, iPad 56, iPhone 37 screens with partial source on main; D (full acceptance) is still 0. The macOS CI queue is the bottleneck: most PR heads wait 30 minutes or more. Waiting for owner: #1359 (E22 form invents CIP result, times and program). Owner decisions recorded in `SORU-KAYDI.md` K26-K31.

- 2026-12-12 (owner decisions, answers to a table of 14 questions): #1342 (`parent_harvest_id` optional, harvest in all stages except `planned` and `cancelled`, 422 for zero or many yeasts, `viability_pct` only when sent); #1155 and #1156 (loss as `loss_l` field, merge needs the same recipe); #1153 (no reopen); #1175 (no web E24); #1152 (preview shows name, role, expiry, status; expired shows as expired); #1007 (three escalation steps, E57 Home basic alerts only). Closed as not planned: #1285, #1288, #1290, #1293, #1295, #1300, #1149. PR #1465 merged as `f6f29e70`; #1463 waits for CI; #1474, #1475, #1476, #1478, #1479 follow in order. 26 issues set `status:ready`; #885 set `status:ready`.
- 2026-12-12 (Claude): #885 (contract writer) stopped with "A target or its parent is a symlink." The cause was `ios/Demleme/API/openapi.json` in Hedef Dosyalar; it is a symlink. Claude removed that line, the gate passes, and `/kod` started the agent again (to be verified: run result). Dispatch target raised to 100 DeepSeek tasks and 100 Kaptan tasks per turn (owner, 2026-12-12; `gelistirme/dongu/README.md` 11 and 12). Three Sonnet subagents triage the blocked records: 20 PRs, issues from #1500 up, older issues. 197 items carry `status:blocked` (177 issues, 20 PRs); most wait for #885.
- 2026-12-12 (Claude, PR review): PR #1458 (E35, subscription details) is merged as `48ed912d` (Refs #1303). The ContentView loader waits for #803, which reserves `ios/Demleme/App`. PR #1468 (E46) reached the 3-round limit. It has `loop:needs-owner`: one test compile error is open (a mutating call inside `#expect`).
- 2026-12-12 (Claude): PR #1468 (E46, quick batch start) is merged as `53a82c94` (Refs #1313). The test compile error and the conflict with #1464 are fixed. `PhoneE01E11CompactView` is not yet used by the app.
- 2026-12-12 (Claude, triage): 82 open DeepSeek PRs. 11 green PRs have review comments with changes. #1439, #1445, #1446 and #1460 are closed. About 50 iOS PRs fail because their base is older than #1487 and #1464. They need a rebase onto `main`.
- 2026-12-04 (owner decisions, answers to the Gemini SDLC proposal): Copilot stays a contributor as now (`assigned-copilot`, `copilot/*`); Claude closed the empty draft PR #926 (no files). The class A and B merge rule stays the same. #917 is approved: Flux, a manual canary with weighted Gateway API `HTTPRoute`, the test overlay only ([comment](https://github.com/oguzbay-del/brewery/issues/917#issuecomment-7425110890)); Claude writes the ADR next. #744: the dependency gate will read a Claude approval comment with the head SHA and the package list ([comment](https://github.com/oguzbay-del/brewery/issues/744#issuecomment-7425112401)); Claude implements it (class C), then #477 and #728 can merge.
- 2026-12-04 (T3.5, Claude): `web-static` now has compose service `web`, k8s `web.yaml`, the `uygulama` route (`/v1` to `api`, other paths to `web`), policy `web-giris` and a kind check for the app host. Tests: `cargo test -p web-static` 6 pass; clippy clean; compose and port checks OK. Not run here (no Docker): `make up`, `make kind-test`, image build. Risk: the web CSP `default-src 'self'` is not yet checked against the real app's inline styles.
- 2026-11-30 (DeepSeek backlog review): the loop reviewed the open DeepSeek pull requests. GitHub shows 78 DeepSeek pull requests merged on this date. The open non-draft count is now 17: 9 Rust, 7 iOS and 1 marketing. The loop merged the web, marketing, iOS, Sentry and Rust test pull requests. Each merge had a green CI run on the current head SHA. Three blockers are closed. PR #723 corrects the #719 worker flake. PR #733 corrects the stale-base diff of the #711 dependency gate. PR #517 corrects the canonical route of `index.html` and the duplicate finding code. These items stay open: 9 Rust pull requests with clippy and fmt corrections, 7 iOS pull requests with 0-byte files (issue #735), marketing PR #501 with 0-byte files, and protected-instruction PR #732 in review. Rule learned: a green `Marketing site checks` run does not run `node --test` for a new `marketing-site/scripts/*.test.mjs` file. The reviewer must run that test file in the local worktree.
- 2026-11-29 (owner: "C sınıfı Ok"): DS-C1 is done (ADR-0017). The DeepSeek agent can do class C tasks after a `/c-onay <hash>` comment by a user with write permission (hash of the issue text; `bagimlilik` for dependency files). No approval opens `.github/**`, `adr/**`, `gelistirme/**`, `CLAUDE.md`, `AGENTS.md`, baselines and secrets. The gate and the class C list come from the default branch. Gate tests: `python3 -I .github/scripts/test_deepseek_gate.py` (23 pass; also in `belgeler.yml`). Not tested end to end: the workflow runs only on issue events. Limit: all actors share one GitHub account, so the review of each class C PR is the real control. The first real run should be a small task. Open: PR #485 (project instructions) waits for the `belgeler` check to run again.
- 2026-11-29 (Oğuz): the DeepSeek agent is a third contributor. Flow: label `ai-code` on an issue (or the comment `/kod ...`) starts the workflow `.github/workflows/deepseek-agent.yml`; Aider runs with `deepseek-flash` (not `deepseek-chat`); the gate `.github/scripts/deepseek-gate.py` refuses class C paths, dependency changes and files outside Hedef Dosyalar; the workflow pushes `deepseek/issue-<N>` and opens a PR. Rules: `gelistirme/dongu/README.md` › 12 and ADR-0011. Repository settings (not in git): secret `DEEPSEEK_API_KEY`; "Allow GitHub Actions to create and approve pull requests" is on. A PR from the workflow does not start CI: close and reopen it. Test: #478 and PR #479 (CI green; closed, not merged). Open: quality on real code to be verified (T3.3 split, in progress). The branch `deepseek/issue-478` stays; the owner or ChatGPT deletes it.
**Method:** ADR-0003 (Python → JSON vectors → Rust parity test; `make vektor`).

## Environment

- Installed: Rust 1.97, Node 22, Docker client. Start `dockerd` manually at the start of each session.
- In scratchpad/bin: terraform 1.17.2, kind 0.33.0, kubectl 1.37.2, actionlint 1.7.12. If the scratchpad is empty in a new session, download them again (the README files give the steps).
- The tests need PostgreSQL. Start it with `docker compose -f altyapi/compose/compose.yaml up -d --wait postgres` or with `make up`. `make test` sets DATABASE_URL to the compose default (`postgres://demleme:demleme-yerel@127.0.0.1:5432/demleme`). If Docker Hub gives 429, use the local PostgreSQL 16 (`pg_ctlcluster`) and `redis-server`.
- The disk allowance is small. In parallel worktrees, set `CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0`.
- Do not use a shared `CARGO_TARGET_DIR`. Cargo names workspace crates by relative path, so worktrees overwrite the test binaries of other worktrees. Delete the target directory of a worktree when its task is done.
- To build images in this environment, use `make up BUILD_CA_FILE=/root/.ccr/ca-bundle.crt` (TLS proxy).
- CI: GitHub Actions, 6 workflows. iOS runs on GitHub macOS machines. `altyapi.yml` also runs actionlint, kustomize and the kind smoke test. Leave the kind and compose end-to-end checks to CI. Locally, the test of the related crate is sufficient. After a push, check the CI result with `actions_list`.
- Database roles: `app_owner` (owner, NOLOGIN), `app_api`, `app_worker`. `migrate` sets their passwords (`APP_*_PASSWORD`).

## Blockers

- T2.21: `est_cells_ml` and `honey_pct` are calculated in the API (`TODO`: move them into the engine). Publish is one step (`recipe.edit` in Home, `recipe.approve` in Business); submit and review come in stage 6. `calculate` on a published version returns the stored `calc_summary`. `scale` is a preview only. The 412 body has `current.conflicting_fields` as the difference.
- T2.22: the actual ABV comes from an `abv_pct` measurement (the engine needs a call for measured OG/FG). The brew day package key is `BREW_PACKAGE_KEY` (or `_FILE`) and `BREW_PACKAGE_KEY_ID`; without a key the package endpoints give 503. Only the current key verifies, so a key change makes open packages invalid (`TODO`: key rotation). The `device` measurement source comes in T2.25. The SSE delivery of edit session events is not tested end to end.

- T2.39: object lock is off locally (`S3_OBJECT_LOCK_MODE` not set); T2.32 configures a lock-enabled bucket (`S3_DIGEST_BUCKET`) in the cluster and in Terraform. The digest retention is 400 days (approved by Oğuz, 2026-11-20). A finding of the weekly check goes to the log and to `maintenance_runs` only; there is no alert yet.

- T2.38: the engine accepts `conversion_efficiency_pct` and `lauter_efficiency_pct` (proto fields 14, 15). The equipment endpoints (T2.20) do not have these fields yet and do not send them to the engine. Add them in T2.21 or in a small follow-up task. The scripts in `karsilastirma/testler/` still use the rounded BeerSmith constants (not part of the parity tests).

- T2.19: ingredient writes use `recipe.edit` (there is no `library.edit`). Style guides, styles and mappings are read-only. The sample seed (`db` binary `seed-sample`) is not in compose or the Makefile. The source of real library data is open.
- T2.20: the engine has no calibration function. The API calls `BrewhouseEfficiency` for each observation and averages the last 3 values if their spread is 5 points or less (`TODO`: move the rule into the engine; to be verified: brewhouse yield against `efficiency_pct`). The wizard defaults are to be verified. Boil values are equipment columns (no `boil_profiles` table). Workspace settings use `workspaces.version` as the ETag, so an unrelated update can make an optional `If-Match` fail.
- T2.28: the iOS client must set `appAccountToken` to the workspace ID at purchase. The Paddle adapter is not written; the web payment route gives 503 in production. A grace period of 16 days is used when Apple sends no `gracePeriodExpiresDate`. Set `APPLE_BUNDLE_ID` in production. The trial is `workspaces.created_at` plus 1 month (no row).

- T2.9: the measurement endpoint (T2.22) must call `db::validate_measured_at`. `purge_workspace` has no worker job yet. F2.1 items 8–12 are decided (2026-11-20, see Recent decisions). Their implementation is not done yet.

- T2.14: if an attacker deletes both the rows and the head of the chain, the check does not find it. An external anchor is necessary: write a periodic digest to the object store. If the canonical field list changes, add a format version.
- T2.16: `EngineClient` is not connected to `AppState` yet (T2.20 and T2.21 connect it). The proto has no separate field for the intermediate values of "Nasıl hesaplandı".
- T2.11: the web redirect code flow and CORS come in stage 3. The Apple refresh token comes in T2.31. Session events are not written to the audit log yet.
- T2.15: the consumer is not registered yet (add `consumer::run` to `worker/src/background.rs`). Each SSE connection opens its own JetStream consumer. If scale makes it necessary, use a shared subscription.
- T2.18: the file limits (25 MiB; jpeg, png, heic, webp, pdf, text) are approved (2026-11-20). No worker job deletes the object bytes of deleted or incomplete uploads. The object store for k8s and Terraform comes in T2.32. There is no Azure Blob implementation (the interface is ready).
- There is no seed data for tax rates. Rows start as `unverified`. Load them after a check against the official source (T2.8).
- T2.22: a batch starts only from an `approved` version (also in Home mode). To start a batch from a draft, publish the version first.
- T2.10 decisions (they apply until someone objects):
  - An unknown path and an incorrect method give 404 (the ADR code list has no 405).
  - Idempotency keeps only 2xx responses.
  - Rate limits: 300 requests per minute per IP, 600 per user, 1200 per workspace.
  - `/v1/meta/fields` has `max-age=3600`. The request ID is UUIDv7.
  - Each new endpoint adds a row to the `OPERATIONS` table in `api/src/openapi.rs`.
  - The `/internal` listener and SSE come in later tasks.
- T2.30: only `app_worker` writes `subscriptions` and `entitlements`. Support corrections go through the worker (decision 2026-11-20).
- T2.17: the field limits are a product proposal (`verify: true`, to be verified). Done in T2.38 (2026-11-20): the engine and the Python references use the exact unit definitions; 235 vectors were generated again; the tolerance did not change.
- T2.28: the web payment provider is Paddle (O6). The Paddle adapter (webhook signature, events) is not written yet. Other open items are in ADR-0002 (legal and cost decisions for Terraform, cloud account O4, AppIcon).

- T2.23: a yeast line in `count` units is not deducted (`skipped`, `unit_mismatch`). Add a pack amount to the batch actual record. The stock endpoints do not publish SSE events yet. Search has no paging (`limit` 1–50).
- T2.37: `trash_list` and `trash_restore` have `x-permission: none`, because the permission depends on the kind (to be decided). Restore writes no audit row and no outbox event (to be decided). `require_for` scoped permissions do not apply to trash. The list has no cursor.

- T2.24, T2.29, T2.30: APNs and GitHub App tokens are to be verified against the real services. The alert scope `vessel` has no effect. No job sets a request to `closed` after 14 days. `subscription_reverify` only writes an outbox event (no store client). `deletion_request` stays `pending`. The grant note in the Issue is not written. The `INTERNAL_PROXY_TOKEN` and oauth2-proxy header names are an assumption; T2.32 must confirm them. Compose and Helm do not have the `GITHUB_*`, `GITHUB_WEBHOOK_SECRET`, `APNS_*` and `/internal` settings yet (T2.32).
- T2.25: the device body formats are to be verified with real devices (sources in `devices/src/formats.rs`). The iSpindel gravity unit is auto (1.2 or more is Plato) unless `calibration.gravity_unit` is set. ingest has no rate limit for each device. RAPT battery, aux and external temperature, bpm and iSpindel angle are not stored. Tank pairing (`vessel_id`) needs the Business tank endpoints. Set `INGEST_PUBLIC_URL` in production.
- T2.26: the Brewfather parser assumptions (hop grams, `potential` in SG) are to be verified with a real export. The full export ZIP builds in memory (limit 512 MiB). Water profiles, devices, support requests, documents and photos are not in the full export (T2.31). The worker export loop needs `S3_ENDPOINT`. BeerJSON has no first wort or whirlpool use.

- T2.26 `.bsmx`: the BeerSmith index tables (grain type, hop use, yeast form) and the dry hop time unit (days) are to be verified with files from other BeerSmith versions. Misc lines are not imported. Source OG, IBU and color come from the `DESIRED` fields.
- BeerXML 1.0 check: the reader reads fermentable `COLOR` as SRM, but the specification says Lovibond. The writer omits `BREWER`, the `STYLE` sub-fields and empty `ALPHA`, `YIELD`, `COLOR`. The reader does not check required fields and sets yeast `packs` to 1. Decide if the writer must make a fully valid BeerXML 1.0 file.

## Recent decisions

- 2026-12-15 (merge rounds 15-29): Claude merged iOS and web PRs one at a time with the expected head SHA: #1400, #1447, #1399, #1403, #1401, #1471, #1467, #1466, #1473, #1615, #1614, #1613, #1381, #1440, #1431, #1452, #1480, #1362, #1449, #1618. Open and checked: #1612 (E29, macOS CI running), #1616 (E38, rerun), #1382 (E04, CI running). Do not merge #1359 (invented CIP values, owner decision) or #1470 (blank labels).
- 2026-12-15 (lessons): (1) PRs that compile alone can break main after a sequential merge (#1387 + #1377, fixed by #1619). After each merge, check the macOS CI of main. (2) PRs that edit one shared list (`PhoneScreenDefinitions.all`) conflict again after each merge. Merge them one at a time and merge main into the next. (3) Many switch cases raise cyclomatic complexity above 10. `PhoneScreenDefinitions.byScreen` is a dictionary now. (4) macOS runs are often cancelled. Rerun failed jobs. (5) `tsc --noEmit` misses project references. Use `tsc -b` as CI does. (6) Kaptan cannot create new files (`tools/kaptan/edit.py` `read_target()` calls `lstat()`). Give new-file tasks to DeepSeek.

- 2026-11-24 (O9, Oğuz): Sentry receives errors and crash reports from the server, the web and iOS (ADR-0010). Traces, metrics and logs stay in OpenTelemetry. Do not send personal data to Sentry. Write the Sentry tasks into the task lists for stages 3, 4 and 5. The web payment provider stays Paddle (O6).

- 2026-11-20 (Oğuz): the iPhone shows data and does short tasks in the field. Design, planning and management are on the iPad and the web only (plan › iPhone kapsamı). In Home mode, the recipe wizard, the equipment wizard and the quick batch start stay on the iPhone. Business version 2 gets a field view on the iPhone: one scan screen for tank, lot and container QR codes, with the new role "Saha" and three new permissions. The concept has 64 screens. Tasks K1, K2 and K4 changed.

- 2026-11-20 (Oğuz): Business version 2 gets light keg and cask tracking in the Production module. It has a QR label for each container, a status from a scan, and a link to the lot at fill. Customers, deposits and overdue alerts stay out of scope (ERP). Tasks K1–K4 are in stage 6. The concept has the new screen "Fıçılar" (63 screens). The marketing site now says that only customer keg tracking and keg deposits are out of scope.

- 2026-11-20 (Oğuz): the product has modules (plan › Modüller; tasks P1–P3 in stage 5). The marketing site shows the same modules (work package W13 in `web-stratejisi/46-*`).

- 2026-11-20: competitor review of Breww (Business mode) is in `karsilastirma/breww-2026-11.md`. Oğuz approved the plan additions (2026-11-20): stock reservation and alerts, CIP state in the tank proposal (Business core); equipment maintenance, stock count freeze, month-end valuation and xlsx export, light purchasing without invoices or accounting (Business version 2); contract packaging later (product decision).

- 2026-11-20 (Oğuz): we do not train an own model now. Added to the plan: a target-to-recipe solver in the engine (clone a beer uses it; no AI) in Home version 2, and style statistics from open recipes (simple statistics, not a model) later. A model on our own measurement data stays an idea in plan › Analitik modeller.

- 2026-11-20 (Oğuz): no AI recipe generator of our own. The user can connect an own agent through a remote MCP server (OAuth 2.1; the engine calculates the numbers; no publish, approve or delete). ADR in stage 5, release in Home version 2. Tasks M1–M5.

- 2026-11-20 (Oğuz): the daily audit digests stay retention-locked in the object store for 400 days (T2.39).

- 2026-11-20 (competitor review, Oğuz approved Claude proposals; report `karsilastirma/rakipler-2026-11.md`):
  - Import of recipes and equipment from Brewfather JSON and `.bsmx` in Home MVP (T2.26). Batches and stock in Home version 2.
  - Device intake accepts the Brewfather "Custom Stream" format (T2.25).
  - "Recently deleted" screen with restore for 30 days in Home MVP (T2.37).
  - Rule-based "what can I brew from stock" in Home version 2. A recipe draft from a language model comes later, after a separate decision.
  - Conversion and lauter efficiency split also in Home mode, as an advanced setting (T2.38).
  - Claude writes the tier matrix draft before the beta; Oğuz approves it (O8).

- 2026-11-20 (Oğuz): the product name is GRISTORA and the domain is gristora.com. The app design and the marketing site design are separate; only the name, the logo, the app icon and the accent color are shared. Tasks G1–G8 in `gelistirme/ISLER.md` (stages 3–5).

- 2026-11-20 (F2.1 items 8–12, Oğuz approved Claude proposals):
  - 8: the deletion reason is a value from a fixed list, with an optional short note. The client shows a warning: do not write personal data in the note.
  - 9: an ingredient, a lot or a recipe version that is in use cannot be deleted permanently. It can only be archived. When it is not in use, a permanent delete is possible, and references change to a snapshot.
  - 10: only the workspace owner can shorten or remove a legal hold or a retention end. The operation needs step-up and writes an audit log row. A delete request for a workspace with mandatory retention is postponed to the retention end, and the user gets a notification.
  - 11: the payload of an external event that is not processed is kept for 30 days, then cleared. The event ID is kept for 13 months for the duplicate check.
  - 12: each day, the worker writes the digests of the chain heads to an immutable (retention-locked) area of the object store. A weekly job verifies the chain against these digests.
- 2026-11-20 (Oğuz approved Claude proposals):
  - T2.30: support corrects a subscription or an entitlement through a request with a reason in the support panel. The worker applies the request and writes an audit log row. The API does not write these tables.
  - T2.17: the engine will use the exact unit definitions of the catalog. The BeerSmith parity tests keep their tolerance. This is a task for the engine (not started).
  - T2.18: the file limits are approved: 25 MiB; jpeg, png, heic, webp, pdf, text.
- 2026-11-20 (O6, Oğuz): the web payment provider is Paddle (merchant of record).

- 2026-11-14 (F2.1 decisions, Oğuz):
  - Permanent delete: change an immutable reference to a snapshot, then delete the original record.
  - Audit log: for a personal field, write only "changed" (no digest of the value). The legal opinion is to be verified.
  - A device measurement without a batch goes to the tank only if the device is connected to a tank. Reject data from a device that is not connected.
  - Business mode: build the infrastructure for mandatory retention (retention end, legal hold) now. Keep the periods in configuration as "to be verified". Stage 6 sets them.
- 2026-11-14 (F2.1 decisions, Claude):
  - Only the worker deletes a workspace permanently, through a narrow function (`app_api` loses the DELETE privilege).
  - After a delete, keep a small deletion record and the last digest of the audit chain outside the workspace.
  - Account-level events go to an account log without a chain.
  - Lot-specific raw material values come in stage 6.
- T2.8: add the steps of the tax chain. The effective date is the first day of the period. A change inside a period gives an error (split the period).
- 2026-11-11: full development. The interviews and the golden test are the gate of stage 5.
- ADR-0001: repository layout. ADR-0002: stage 0 closure and deviations.
- F1: Fable did an independent check of the formulas. We processed 22 findings and 14 decisions. Floating-point rule: gravity thresholds use integer units (`round(SG*100000)`); continuous quantities use 1e-9 (formuller/00-OKU-BENI.md).
- Open a new session for each stage.
- ADR-0006: stage 1 closed (2026-11-13). T1.17 engine gaps.
- ADR-0008: API rules. Workspace in the path, RFC 9457 errors, cursor pagination, Merge Patch, ETag/If-Match (optimistic, field_lww, append), Idempotency-Key, SSE events without content, `/internal` on a separate port, oasdiff check for breaking changes.
- ADR-0009: identity, session, authorization.
  - Apple and Google tokens: JWKS and a single-use nonce.
  - Opaque session: digest in PostgreSQL, Redis cache.
  - Web: cookie and CSRF. iOS: Bearer.
  - Passkey as second factor (mandatory for administrators).
  - Shared device: PIN only. Face ID does not identify the person (the plan and the concept are updated).
  - The permission list is in code; `api::authz` is the only place.
  - Istio ambient mTLS. Secrets come from the environment or from `*_FILE`.
- ADR-0003: engine parity; one module per section; engine functions use the units of the specification; money uses `rust_decimal`.

## Stage 2 (closed)

T2.0 task list · T2.1 data model (ADR-0007) · T2.2 API rules (ADR-0008) · T2.3 identity and authorization (ADR-0009) · T2.4 `db` crate, sqlx 0.9, migration service and Job · T2.17 field, unit and text catalog (`sozlesme/katalog`, `make gen`, `common::catalog`) · T2.5 core migrations (23 tables, FORCE RLS, three roles, SECURITY DEFINER functions before login, RLS scan) · T2.6 Home MVP domain migrations (0007–0013, `secure_workspace_table`, partitioned measurements, immutable version, scope trigger) · T2.10 API core (context and `SET LOCAL`, RFC 9457, idempotency, ETag/If-Match, cursor, Redis rate limit fail-open, OTel, OpenAPI and oasdiff, `/v1/meta/fields`) · T2.7 Business and tax tables (0014–0015) · T2.14 audit chain (RFC 8785, `audit-verify`) · T2.16 engine client (`engine-client` crate, Redis and `calc_results` cache, error mapping) · T2.15 outbox → NATS relay, consumer framework, SSE · T2.18 object store (`storage` crate, SigV4, SeaweedFS, file endpoints) · T2.11 login (Apple/Google JWKS, email link, opaque session, cookie and CSRF, `fake-oidc`) · T2.8 tax chain (09: 459 parity cases) · F2.1 report · T2.13 authorization (`api::authz`, standard roles from the matrix, scope, cost field removal, roles and members, last administrator protection, 7-day invitation, Home sharing, permission cache in Redis) · T2.12 passkey (webauthn-rs 0.6.2), step-up for protected actions, shared device (6-digit Argon2id PIN, lock for 15 minutes after 5 failures, migration 0090). 421 tests passed before T2.12 and T2.13.

Order: decisions → data and F2.1 → API core → domain endpoints → support → cluster and end-to-end → F2.2 → gate. The data model also contains the Business tables. Business endpoints come in stage 6.

## Stage 1 (closed)

T1.0 ADR-0003 · T1.1–T1.10 ports · T1.14 calculations without a reference · T1.12 Fable review (5 reports) · T1.15 finding fixes · T1.16 common model, error type, names (ADR-0004) · T1.11 8 gRPC services (Tool, Recipe, Mash, Water, Yeast, Fermentation, Brewery, Engine), endpoint tests with vectors and an end-to-end test over TCP; 203 tests pass in the workspace · T1.17 engine gaps · T1.13 gate (ADR-0006). 10 269 parity cases, all equal.

## Stage 0 (closed)

T0.1 repository layout · T0.2 Rust skeleton · T0.3 Docker Compose · T0.4 API contract · T0.5 web · T0.6 iOS · T0.7 Kubernetes and kind · T0.8 Terraform · T0.9 CI · T0.10 module documents · T0.11 gate · T0.12 dark high contrast · F1, F1.1, F1.2 formula check
