# How to give a task to the DeepSeek agent

Read this file before you write an issue for the DeepSeek agent. Rules: `gelistirme/dongu/README.md` › 12. Decision: `adr/0017-deepseek-c-sinifi-kapisi.md`.

## When to use the agent

- Use the agent for a task with clear files and a clear test. Split a task only when it needs a dependency, a long time or a separate check.
- Give the agent small web, test and document tasks first. Give it larger A, B and C tasks when it has capacity.
- Standing rule (owner, 2026-11-29): give code work to the agent by default, including large class B and C tasks. Claude writes the design basis and the `/c-onay` comment for class C. Open tasks in waves of about 20. Open the next wave when the PRs of the previous wave are merged.
- Exception for single tasks: start at most 3 new independent tasks in one turn when you write issues by hand. There is no repository daily run-count cap. Respect provider limits and do not repeat failed runs without a reason.
- Do not start a task on a path that another open PR changes.

## Write the issue

1. Copy the template `.github/ISSUE_TEMPLATE/ai-code.md`.
2. Fill in each heading: Hedef, Hedef Dosyalar, Teknik Uygulama Talimatları, Kabul Kriterleri, Sınıf.
3. Write each file of "Hedef Dosyalar" in backticks, one for each line. Use real paths. The agent changes only these files (and new files in the same directory).
4. Write the steps, the test to add and the existing file to copy as an example.
5. Put no secret in the issue.
6. Add the label `ai-code` (or comment `/kod`).

## Class C

- Write the approved design in "Sınıf": an ADR, an issue or a plan section.
- Do not write `/c-onay` yourself. Only Claude or the owner approves class C, after a design check. The approval comment holds the hash of the issue text.
- Do not edit the issue text after the approval. The approval ends and the run is refused.
- A dependency needs the extra word `bagimlilik` in the approval. Claude gives it after an architecture review.
- These paths are always closed: `.github/**`, `adr/**`, `gelistirme/**`, `CLAUDE.md` files, `AGENTS.md`, baselines and snapshots, secrets.

## After the run

- The agent opens a PR on `deepseek/issue-<N>`. The PR has no CI at first. Close and reopen the PR to start CI.
- Claude reviews and merges. Class C PRs have the label `class:c` and only Claude or the owner merges them.
- After two failed automatic fix rounds, hand the task to Claude or do it yourself. Do not run the agent again and again.
- Report only real results. If the agent made no change, say so.
