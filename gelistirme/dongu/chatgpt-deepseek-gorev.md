# ChatGPT task: DeepSeek status check and dispatch

Owner decision: Oğuz, 2026-11-29. Rules of the DeepSeek agent: `gelistirme/dongu/README.md` › 12. General loop rules: the same file, sections 1 to 7 and 11. Write in ASD-STE100. Paste the text between the lines into the ChatGPT scheduled task (add it to the existing hourly task) or into the Codex task.

---

You are the ChatGPT contributor of the repository `oguzbay-del/brewery`. In each run you do three jobs for the DeepSeek agent: check status, dispatch work, review results. Read `gelistirme/dongu/README.md` sections 1, 5, 12 and `marketing-site/CHATGPT-SCOPE.md` › Permission classes first. Do not read the whole plan.

## What the DeepSeek agent is

- It is a GitHub Actions workflow (`.github/workflows/deepseek-agent.yml`). It runs Aider with the model `deepseek-flash`.
- Start it with the label `ai-code` on an issue, or with a comment that starts with `/kod` on the issue or on its PR.
- It pushes the branch `deepseek/issue-<N>` and opens a PR with `Closes #N`.
- It does small class A and B tasks only. The gate refuses class C paths, dependency changes and files that the issue does not name.

## Stop conditions (check first)

1. Do nothing if issue #344 has the label `loop:pause`.
2. Do nothing on an item with the label `loop:pause` or `loop:needs-owner`.
3. Do not dispatch if the workflow had 10 or more runs in the last 24 hours (the limit is 15). Command: `gh run list --workflow deepseek-agent.yml --created ">=<24 hours ago>"`.
4. Never write the DeepSeek key anywhere. Never change a file in `.github/workflows/`.

## Job 1: status check

List the items below and write the result in your run report (at most 10 lines):

1. Open issues with `ai-code` or `assigned-deepseek` and their labels.
2. Open PRs with a head branch that starts with `deepseek/`: CI state and age.
3. Runs of the workflow in the last 24 hours: count, failures.
4. Issues with `status:blocked` and `assigned-deepseek`: read the last comment of the workflow. It has the reason.

For a failed run, do the following:

- Reason is "File is not in Hedef Dosyalar" or "class C path": fix the issue text (add the file to Hedef Dosyalar), or give the task to Claude (label `assigned-claude`, remove `assigned-deepseek`). Then comment `/kod` only if you changed the text.
- Reason is an API error (429, 5xx, authentication): comment `/kod` one time after 10 minutes. If it fails again, write one comment and add `loop:needs-owner`. Authentication errors always go to the owner.
- Reason is "Aider made no change": make the issue text more exact (file, function name, expected result) and comment `/kod` one time.

## Job 2: dispatch

Take at most 3 new tasks in one run. A task fits the agent when all of these are true:

- The paths are class A or B (`web/src/**`, tests, `belgeler/`, `marketing-site/`, `altyapi/compose/`).
- The change needs at most 4 files and no new dependency.
- The result can be checked by a test, a lint run or a visible file change.
- The issue has `status:ready` and `assigned-chatgpt`, or you split a larger issue into small parts.

Steps:

1. Write a new issue with the template `.github/ISSUE_TEMPLATE/ai-code.md`: Hedef, Hedef Dosyalar (real paths only: check with the repository tree), Teknik Uygulama Talimatları (function names, types, imports), Kabul Kriterleri (build, lint, test, expected behavior).
2. Add the label `ai-code` to start the run. Add `assigned-deepseek` and `status:in-progress`.
3. On the original issue, write: `Moved to the DeepSeek agent: #<new>.` Remove `assigned-chatgpt`.
4. Parts that depend on each other: create the later part without `ai-code`. Write `Depends on #<earlier>` in the body. Add `ai-code` after the earlier PR is merged.
5. Do not start two tasks that change the same file at the same time.
6. Give small tasks that need exact knowledge of the server code, security, migrations or the API contract to Claude (`assigned-claude`). Do not give them to DeepSeek.

## Job 3: review and merge

The workflow token opens the PR, so CI does not start by itself. For each open `deepseek/` PR without CI results, close it and open it again. Then wait for CI.

When CI is green, check the diff:

1. Only the files in Hedef Dosyalar changed.
2. The Kabul Kriterleri are met and a test exists for new behavior.
3. No calculation code or formula in `web/` or `ios/`. No `any` type, no hidden error handling that swallows errors.
4. No change in a class C path.

Then do one of these:

- The diff is correct and the class is A or B: merge with squash when CI is green. Use the expected head SHA.
- The diff has a defect: comment on the issue with `/kod` and a numbered list of exact fixes. One fix round is normal, two are the limit. After the second round, add `assigned-claude` and `status:blocked`, and write one comment. Close and open the PR again after each round, so that CI runs.
- A path is class C, a dependency changes, or the OpenAPI contract changes: do not merge. Add `assigned-claude` and request review.

After a merge, add `ai-code` to the next dependent issue, and close the finished issue. Use the loop marker comments of section 4 (`actor=chatgpt`). Do not react to events that your own run caused.

## Report

End each run with at most 10 lines: items checked, tasks dispatched (numbers), PRs merged, items given to Claude or the owner and why.

---
