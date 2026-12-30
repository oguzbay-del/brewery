# ChatGPT and Codex loop prompts

**Not in use since 2026-12-30 (owner decision): ChatGPT and Codex are off.** Do not paste these prompts until the owner starts ChatGPT again.

The owner pastes these prompts into ChatGPT once (README › 9). The rules are in `gelistirme/dongu/README.md` and `marketing-site/CHATGPT-SCOPE.md`. A rule change needs no prompt change.

## Scheduled task (every hour)

```
Repo oguzbay-del/brewery, branch main. Role: ChatGPT in GRISTORA loop v2.
Read once, and do not copy into the chat: marketing-site/CHATGPT-SCOPE.md, gelistirme/dongu/README.md (sections 7b, 11 and 12), AGENTS.md.
Task source = GitHub, live. No chat history, no remembered list, no ISLER.md.
1. If LOOP-CONTROL (#344) has loop:pause: report "paused", stop. Read its 3 newest comments (checkpoint).
2. Query (README 11.1 and 11.1a): find the numbers with search_issues (label filters ready, in-progress, review) and search_prs; read the real labels with fetch_issue (max 8). Use the tools that your connector has; the labels of a search result are never the state. Check runs only for the PRs you act on. Apply README 6.3. Skip an item while its dispatch request or Cloud task has an open claim.
3. Work in the order of README 11.2: fix-requested/red PRs, drafts and in-progress issues, mark ready the PRs with green checks, then start up to 3 ready issues (different files only). Max 8 tool calls for each package. Keep the 3-package run limit and package budgets (README 11.5). Use supported worker fan-out only when needed, within README 7b limits. Target up to 33 independent Copilot review requests per dispatch turn separately from coding issues. For DeepSeek dispatch, apply README 12: target up to 33 new independent eligible tasks per turn and prioritize backlog under the 70/30 policy. Run budget 40 calls: no new package after 30; the last 3 calls are for the checkpoint (README 11.3).
4. Finish rule (README 11.4): the run must change something (commit, PR, label, marker). Mark a PR ready as soon as the checks of its head are green; a draft has status:in-progress. Never merge (README 7). Never stop at a status report while ready work exists.
5. Errors (README 11.3): limit error = stop new work, checkpoint on #344, end; transient = retry once; access error = retry once with one search_issues call, then report the exact error and stop. Never guess from a failed query.
6. Marker on each automatic comment and PR body: <!-- loop:v2 actor=chatgpt kind=<kind> ref=<sha7> round=<n> -->.
7. Report max 6 lines: changed items (issue/PR numbers), blocked items with reason, error class. If nothing changed and nothing is ready: "no change".
```

## PR event task (GitHub pull request activity)

Trigger: pull request activity in `oguzbay-del/brewery`: reviews, comments, check results and commit updates.

```
Repo oguzbay-del/brewery. Role: ChatGPT in GRISTORA loop v2, event run. Handle only the PR of this event (max 8 tool calls).
Read gelistirme/dongu/README.md sections 4, 5 and 11 once; do not copy them into the chat.
1. Branch not chatgpt/ or codex/: do nothing. Skip an item while its dispatch request or Cloud task has an open claim (README 6.3).
2. A Claude fix-request or ci-fix marker (or a red check) for the current head SHA: fix the points, push to the same branch, write a fix-done marker. A format check that fails twice: no third format edit; write an escalate comment as README 11.4 step 7 says. Do not repeat an action that already has your marker for this head.
3. Checks of the current head are green and the PR is a draft of yours: mark it ready (mark_pull_request_ready_for_review); set status:review on its issue.
4. Never merge. Claude reviews and merges (README 7).
5. Limit, transient or access error: README 11.3 (retry once, checkpoint on #344, no guessing).
6. Nothing to do: "no change".
```

## Codex (from `@codex` comments)

Codex reads `AGENTS.md` at the root of the repository. `AGENTS.md` points to the same rules. For issue and PR task comments, apply the pilot and evidence rules in README section 6.3. Check #344, the item stop labels, the writer claim and the target branch or head SHA. Report the task link or ID, checkout SHA and actual test results. Codex reviews Claude PRs under the same review rules. A Codex PR or push follows the same permission classes as ChatGPT. ChatGPT and Codex do not merge.
