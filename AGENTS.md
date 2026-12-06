# AGENTS.md (Codex and other coding agents)

This repository is GRISTORA (brewing software). Claude, ChatGPT/Codex and the DeepSeek agent (a GitHub Actions workflow) work on it in parallel. ChatGPT and Codex are one contributor (owner decision, 2026-12-04): Codex is the coding worker of the ChatGPT account, so the same permission classes, round limit and merge rules apply to both. A limit on one agent does not stop the others. Read these files before you change anything:

1. `gelistirme/dongu/README.md`: the development loop v2 rules (markers, round limit, CI fixes, merge rules).
2. `marketing-site/CHATGPT-SCOPE.md`: your permission classes A, B and C and the work rules.
3. The `CLAUDE.md` file of the area that you change (`sunucu/`, `web/`, `ios/`). It has the build and test commands.
4. `belgeler/URUN-EKRAN-MATRISI.md` when the task changes a product screen. It is the screen index and the delivery evidence index.

Rules for each Codex task:

- The task source is GitHub, queried live (`gelistirme/dongu/README.md` › 11). Do not use a chat history or `gelistirme/ISLER.md` as the list of tasks. Read all pages of the issues with `assigned-chatgpt`.
- Work only on the issue or PR that started the task. Push to the branch of that PR, or open a new branch `codex/<issue>-<name>`.
- Start each PR body and each comment with the loop marker (`gelistirme/dongu/README.md` › 4) with `actor=codex`.
- Do not merge. Do not change `.github/workflows/`, `.github/scripts/`, `adr/`, `gelistirme/ISLER.md`, `gelistirme/DURUM.md`, `AGENTS.md` or any `CLAUDE.md` file.
- The DeepSeek agent writes branches `deepseek/issue-<N>`. Its class C work needs no `/c-onay` since 2026-12-06; a Claude or owner review and merge is required (`gelistirme/dongu/README.md` › 12). Dependency files still need `/c-onay <hash> bagimlilik`. Do not edit its branch or its issue text.
- Do not put calculation code in `web/` or `ios/`. The calculation engine runs only on the server.
- Do not add a dependency without a Claude review.
- Write the screen key, the concept panel ID, the platform, the mode, the API dependency and the acceptance evidence in the issue or the PR body of a product screen task. Do not edit an approved issue body; write the screen reference in a comment.
- Do not make a new screen, a different navigation or a new account rule. Claude resolves a plan and concept gap. A screen is complete only when the required platforms, the API link, the acceptance tests, the required CI and review, the main merge and the real visual evidence pass. The matrix is an index, not a task queue.
- Run the checks of the changed area. Report the real result.
- Write notes, `TODO` text and PR text in ASD-STE100 (root `CLAUDE.md` › Yazım standardı).
