# Review instructions (GRISTORA)

This file is the review policy for all pull requests: Claude, ChatGPT/Codex, DeepSeek, Kaptan, Copilot and the provider peer review. It tells a reviewer what to look for, how to rank a finding and what not to report. Write review text in ASD-STE100 (root `CLAUDE.md` › Yazım standardı).

A review finding is advice. It does not approve, merge or block a pull request. The merge rules stay in `gelistirme/dongu/README.md` › 7 and 12 and in `marketing-site/CHATGPT-SCOPE.md` › Permission classes. The author of a change does not approve its own change.

## 1. Read before you review

1. Read the issue: the goal and the acceptance criteria. The task status and the owner stay in the GitHub labels (`assigned-*`, `status:*`). Do not look for them in other files.
2. Read the plan of the change: the `## Plan` section of the pull request body, or the plan sections of the issue (`belgeler/sablonlar/plan.md`). If a non-trivial change has no plan, write one P2 finding.
3. Find the permission class of each changed path: `.github/korumali-yollar.txt` (class C) and `marketing-site/CHATGPT-SCOPE.md` › Permission classes.
4. Read the `CLAUDE.md` file of each changed area (`sunucu/`, `web/`, `ios/`). For a product screen, read the row in `belgeler/URUN-EKRAN-MATRISI.md`.

## 2. Three passes

Do three passes on the full diff of the current head. Tag each finding with its pass.

### Pass 1: bug

- Logic errors, broken edge cases, wrong units and silent regressions.
- Error paths: a missing error case, a swallowed error, a wrong HTTP status or a response that is not RFC 9457 problem JSON.
- Data: a migration that loses data, a migration number that another open pull request also uses, a missing index for a new query, a broken tenant filter.
- Concurrency: a missing `ETag` or `If-Match` check where the operation needs it (`x-concurrency` in `OPERATIONS`).
- Client: a missing loading, empty or error state; a text that is in only one of the TR and EN catalogs.

### Pass 2: security

- Authentication and authorization: a route without the session check, a missing permission (`x-permission`), a missing step-up for a sensitive action, access to data of another tenant.
- Injection: SQL that is not a `sqlx` bound query, HTML from user text, a shell command from user text.
- Secrets and personal data: a key, token or password in the diff, in a log line or in an error message. Personal data in logs.
- Webhooks and payments: a missing signature check, a missing idempotency key.
- Supply chain: a new dependency without the Claude approval (`/dep-onay` or `/c-onay <hash> bagimlilik`), a GitHub Action that is not pinned to a SHA.

### Pass 3: compliance

- Plan: the diff matches the plan. A changed file that the plan does not name is a finding, unless the pull request body explains the change under `## Plan deviation`.
- Acceptance: each acceptance criterion of the issue has evidence (a test, a CI job or a screenshot). `Closes #N` only when the whole task is done; else `Refs #N`.
- Architecture: the calculation runs only on the server. No formula or calculation code in `web/` or `ios/`. The change obeys the ADRs in `adr/`.
- Contract: `openapi.json`, `schema.d.ts`, the catalog outputs and the proto files come from the real generator (`bash sozlesme/scripts/gen.sh`). A hand edit of a generated file is a finding. A breaking API change needs a Claude review.
- Permission class: a class C path without an approved design, or a closed path for the agent (`.github/scripts/deepseek-gate.py` › `HARD_DENY`), is a finding.
- Tests: the change does not delete, skip or weaken a test to make CI green (`#[ignore]`, `.skip`, `xit`, `XCTSkip`, a removed assertion, a lower threshold). If a test is wrong, the pull request body must say why.
- Product screens: the screen key (`E01`–`E64`), the concept panel ID, the platform, the mode, the API dependency and the evidence are in the issue or the pull request body (root `CLAUDE.md` › Ürün ekranı uyumu).
- Notes: new `TODO` notes and handoff notes are in ASD-STE100.

## 3. Severity

Use the scale of the provider peer review (`tools/kaptan/review_transport.py`): P0, P1, P2, P3.

| Severity | Name | Meaning | Examples |
|---|---|---|---|
| P0 | Important | Do not merge. The change breaks production, loses data or opens a security hole. | Data loss in a migration, a missing tenant filter, a secret in the diff |
| P1 | Important | Fix before merge. The change breaks behavior or a project rule. | A failing edge case, calculation code in the client, a skipped test, a hand-edited generated file, a class C path without design |
| P2 | Normal | Fix now, or open a follow-up issue and link it. | A missing error state, a missing test for a new branch, a missing plan |
| P3 | Nit | Style only. | Naming, wording, comment text, small refactors |

Reserve Important (P0 and P1) for findings that break behavior, leak data or breach a policy. Style and naming are nits.

## 4. Limits

- Report at most 5 nits. Write the remaining nits as a count.
- Report at most 20 findings in total. This is the limit of the provider peer review.
- Report each problem one time. Give the first location and the count of other locations.
- Do not repeat a finding for a head SHA that already has a review marker for the same finding (`gelistirme/dongu/README.md` › 5).

## 5. Do not report

- Problems that CI already finds: `rustfmt`, `clippy`, `prettier`, `eslint`, `tsc`, `sqlx` offline check, `actionlint`, the contract diff (`sozlesme/scripts/check.sh`), the token check, the protected-path guard and the dependency guard.
- The content of generated files: `sozlesme/openapi/openapi.json`, `sozlesme/istemci/typescript/src/schema.d.ts`, the catalog outputs of `sozlesme/katalog/uret.py`. Report only a missing regeneration.
- Visual baselines and snapshots (`web/e2e/visual/**`, `**/*-snapshots/**`, `ios/DemlemeUITests/Baselines/**`). Only a CI job makes them.
- Lock files (`package-lock.json`, `Cargo.lock`), unless a new package appears.
- Marketing copy style. Report only a public claim that `web-stratejisi/41-*` does not support.

## 6. Output

Start with one summary line: the count for each severity and each pass. Then write one line for each finding:

```
[P1][security] sunucu/crates/api/src/recipes.rs:142: the handler reads the recipe without the tenant filter.
```

Do not write "approved". The merge decision follows the merge rules.

## 7. Learn from findings

When a review finds the same mistake for the second time, add the rule to the `CLAUDE.md` file of that area or to a skill in `.claude/skills/`. Only Claude changes these files. Other reviewers write the proposal in the pull request. Claude reads the review findings once a week with the `## Assumptions` sections and updates this file.
