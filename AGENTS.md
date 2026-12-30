# AGENTS.md (Codex and other coding agents)

This repository is GRISTORA (brewing software). Claude, ChatGPT/Codex, the DeepSeek agent, the Kaptan agent and the Grok agent work on it in parallel. The Grok agent is a cloud agent started by `.github/workflows/grok-agent.yml` when an issue has the single owner label `assigned-grok` and `status:ready` (owner decision, 2026-12-28). Its branch is `grok/issue-<N>`. It does not merge. ChatGPT and Codex are one contributor (owner decision, 2026-12-04): Codex is the coding worker of the ChatGPT account, so the same permission classes, round limit and merge rules apply to both. A limit on one agent does not stop the others. Read these files before you change anything: **Since 2026-12-30 ChatGPT and Codex are off** (owner decision). Claude does their work (`gelistirme/dongu/README.md`, top).

1. `gelistirme/dongu/README.md`: the development loop v2 rules (markers, round limit, CI fixes, merge rules).
2. `marketing-site/CHATGPT-SCOPE.md`: your permission classes A, B and C and the work rules.
3. The `CLAUDE.md` file of the area that you change (`sunucu/`, `web/`, `ios/`). It has the build and test commands.
4. `belgeler/URUN-EKRAN-MATRISI.md` when the task changes a product screen. It is the screen index and the delivery evidence index.

Rules for each Codex task:

- The task source is GitHub, queried live (`gelistirme/dongu/README.md` › 11). Do not use a chat history or `gelistirme/ISLER.md` as the list of tasks. Read all pages of the issues with `assigned-chatgpt`.
- Work only on the issue or PR that started the task. Push to the branch of that PR, or open a new branch `codex/<issue>-<name>`.
- Start each PR body and each comment with the loop marker (`gelistirme/dongu/README.md` › 4) with `actor=codex`.
- Do not merge. Do not change `.github/workflows/`, `.github/scripts/`, `adr/`, `gelistirme/ISLER.md`, `gelistirme/DURUM.md`, `AGENTS.md`, `REVIEW.md`, `.claude/` or any `CLAUDE.md` file.
- The DeepSeek agent writes branches `deepseek/issue-<N>`. Its class C work needs no `/c-onay` since 2026-12-06; a Claude or owner review and merge is required (`gelistirme/dongu/README.md` › 12). Dependency files still need `/c-onay <hash> bagimlilik`. Do not edit its branch or its issue text.
- Do not put calculation code in `web/` or `ios/`. The calculation engine runs only on the server.
- Do not add a dependency without a Claude review.
- Write the screen key, the concept panel ID, the platform, the mode, the API dependency and the acceptance evidence in the issue or the PR body of a product screen task. Do not edit an approved issue body; write the screen reference in a comment.
- Do not make a new screen, a different navigation or a new account rule. Claude resolves a plan and concept gap. A screen is complete only when the required platforms, the API link, the acceptance tests, the required CI and review, the main merge and the real visual evidence pass. The matrix is an index, not a task queue.
- Write the plan of the change first: the `## Plan` section of the PR body (`belgeler/sablonlar/plan.md`). Review a PR by `REVIEW.md`.
- Run the checks of the changed area. Report the real result.
- Write notes, `TODO` text and PR text in ASD-STE100 (root `CLAUDE.md` › Yazım standardı).

## Autonomous delivery — owner decision, 2026-12-11

Source: [direct owner instruction recorded in #344](https://github.com/oguzbay-del/brewery/issues/344#issuecomment-7602443836). This decision takes precedence over older actor-only dispatch and per-item routine merge restrictions in this file.

- ChatGPT/Codex coordinates six low-cost review workers and one delivery coordinator, within actual runtime slots. Prefer DeepSeek or Kaptan for code writing. Claude reviews the changed code before merge. Use the least expensive model that can do the task correctly.
- The owner authorizes ChatGPT/Codex to assign or reassign unclaimed development work and to implement the reviewed provider integration. ChatGPT and Codex do not merge; merge follows `gelistirme/dongu/README.md` › 7 (owner decision, 2026-12-30). Do not request routine approval again. Record the first reasonable reversible choice and its reason.
- Keep current-head CI, guards, required repository reviews, conflict checks, expected head SHA and pause/stop labels. Keep dependency architecture approval, secret isolation, server-only calculations, baseline permissions and production approval boundaries. Do not bypass failed checks or use GitHub auto-merge, force pushes or direct main pushes.
- Keep one writer per issue and reserved file scope. Use the shared coding lease on coord/coding-leases. Merge shared contracts serially, regenerate with the real generator, then validate the new head. Never hand-edit generated contracts to hide an error.
- Build a queue of substantive existing work across screen, API, UIQ and E2E layers. Queue assignment is not a provider start or a completed delivery. Dispatch only ready, unclaimed, independent scopes. Retain precise blockers; do not create filler work to reach a count.
- The writing watchdog and review watchdog check each other's GitHub checkpoints. Resume eligible unclaimed work when one fails. Do not recursively create automations or automatically retry a paid failure. Preserve one action per head, quiet time and fix-round limits.
- A screen is complete only with live integration, required states, acceptance tests, UIQ/visual evidence and main merge. Keep partial source issues open. Record actual run, commit, review and merge links.
