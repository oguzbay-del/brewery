# How to give a task to the DeepSeek agent

Read this file before you write an issue for the DeepSeek agent. Rules: `gelistirme/dongu/README.md` › 12. Decision: `adr/0017-deepseek-c-sinifi-kapisi.md`.

## When to use the agent

- Use the agent for a task with clear files and a clear test. Split a task only when it needs a dependency, a long time or a separate check.
- Give the agent small web, test and document tasks first. Give it larger A, B and C tasks when it has capacity.
- Start up to 33 new independent DeepSeek tasks in one dispatch turn. Dispatch only ready tasks with valid scope and approval, independent file and dependency ownership, available provider capacity and authorized cost. This is a task-count target, not a simultaneous-run limit. Apply the 70/30 backlog-first priority in the canonical project instructions.
- Keep the 20-minute run limit and the separate session and checkpoint budgets. There is no repository daily run-count cap. Do not repeat failed runs without a reason.
- Do not start a task on a path that another open PR changes.

## Write the issue

1. Copy the template `.github/ISSUE_TEMPLATE/ai-code.md`.
2. Fill in each heading: Hedef, Hedef Dosyalar, Teknik Uygulama Talimatları, Kabul Kriterleri, Sınıf, Ekran bağlantısı.
3. For a product screen task, fill "Ekran bağlantısı": read `belgeler/URUN-EKRAN-MATRISI.md` and write the screen key (`E01`–`E64`), the concept panel ID (`pane-*`), the platform, the mode and the API dependency. If the task is not a product screen task, write "ekran işi değil". Do not edit an approved issue body; write a missing screen reference in a comment.
4. Write each file of "Hedef Dosyalar" in backticks, one for each line. Use real paths. The agent changes only these files (and new files in the same directory).
5. Write the steps, the test to add and the existing file to copy as an example.
6. Put no secret in the issue.
7. Add the label `ai-code` (or comment `/kod`).

## Class C

- Write the approved design in "Sınıf": an ADR, an issue or a plan section.
- Do not write `/c-onay` yourself. Only Claude or the owner approves class C, after a design check. The approval comment holds the hash of the issue text.
- Do not edit the issue text after the approval. The approval ends and the run is refused.
- A dependency needs the extra word `bagimlilik` in the approval. Claude gives it after an architecture review.
- These paths are always closed: `.github/**`, `adr/**`, `gelistirme/**`, `CLAUDE.md` files, `AGENTS.md`, `REVIEW.md`, `.claude/**`, baselines and snapshots, secrets.

## After the run

- The agent opens a PR on `deepseek/issue-<N>`. The PR has no CI at first. Close and reopen the PR to start CI.
- ChatGPT independently reviews eligible class A and B PRs and merges them when required checks and guards pass. Class C PRs have the label `class:c`; Claude or the owner reviews and merges them. DeepSeek does not approve or merge its own PRs.
- After three failed automatic fix rounds, hand the task to Claude or do it yourself. Do not run the agent again and again.
- Report only real results. If the agent made no change, say so.
