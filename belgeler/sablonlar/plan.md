# Plan template (one plan for each change)

Write the plan before you write code. A reviewer compares the diff with the plan (`REVIEW.md` › Pass 3). Write the plan in ASD-STE100.

## Where the plan goes

GitHub stays the only record of the task. The plan does not keep its own status or owner. The owner is the `assigned-*` label and the status is the `status:*` label of the issue.

| Work | Place of the plan |
|---|---|
| A pull request of Claude, ChatGPT/Codex or Copilot | The `## Plan` section at the top of the pull request body (`.github/pull_request_template.md`). Open the pull request as a draft with the plan first when the change is large. |
| A DeepSeek or Kaptan task | The issue body (`.github/ISSUE_TEMPLATE/ai-code.md`): "Hedef Dosyalar" holds the files; "Teknik Uygulama Talimatları" holds the order, the risks and the proof; "Kabul Kriterleri" holds the acceptance. The agent copies the plan into its pull request body. A missing risk or proof line does not stop the pickup. |
| A chain of pull requests for one issue | One plan in an issue comment that starts with `## Plan`. Each pull request links to it and gives its own step. |

## When a plan is necessary

- Write a plan for each change that touches more than one file, a class C path, a contract file or a migration.
- A one-file fix, a text fix or a format fix can have a one-line plan: the file and the proof.

## Template

```markdown
## Plan

Issue: Refs #N
Source: <spec, ADR or plan section that this change implements>

### Files that change
- `path/one.rs` (new)
- `path/two.ts`

### Order of work
1. <first step>
2. <second step>

### Risks
- <what the change can break, and the step with the highest risk>
- <class C paths, contract files or migrations in the change>

### Proof
- <test file or test name that proves each acceptance criterion>
- <CI job, screenshot or command output>

### Not done (out of scope)
- <what this change does not do>
```

## When the work leaves the plan

Update the plan in the same push as the code. Add a `## Plan deviation` section to the pull request body: what changed and why. A changed file that the plan does not name, and that has no deviation note, is a review finding.

## Later (not active)

Two playbook items wait until the release is near. They are notes, not rules:

- Agent evals: a small set of fixed tasks that a CI job gives to each agent configuration (`CLAUDE.md`, skills, task templates). The job checks that the result still passes after a configuration change.
- Production gate hook: a `PreToolUse` hook that blocks a production deploy command without a recorded owner approval. Production approval stays with the owner (root `CLAUDE.md` › Soru kuralı).
