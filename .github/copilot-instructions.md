# Copilot Coding Instructions

## Output discipline
- Write production-ready code only. No greetings, summaries, filler, or narration of your own steps.
- State only real blockers, decisions, or results.

## Scope of change
- Change only the files and functions the task names.
- Prefer a minimal diff. Do not rewrite whole files or refactor unrelated code.
- Do not reformat, rename, or "clean up" code outside the task.
- If a change needs an unrelated file, stop and say why in one sentence.

## Dependencies
- Do not add, upgrade, or remove external dependencies without explicit approval.
- Do not run package installs unless the task requires a manifest change.

## Model preference
- Owner decision (2026-12-02): prefer Claude Haiku for new Copilot agents and subagents, including WP development, fixer and merge coordination.
- Do not select MAI Code 2 or its model family for new work until the owner re-enables it.
- If Haiku is unavailable or insufficient for a task, use another available, authorized model suited to the task within the existing cost and review rules. Do not stop independent work because one model is unavailable.
- Keep existing active workers and claims. Do not start duplicate tasks.
- For WP execution, start at most three new independent workers per batch, check disk space, reduce concurrency when needed, and clean only inactive, safely delivered task artifacts. Preserve required tests and all security, scope, review and merge gates.

## Loop rules (owner decision, 2026-12-04)
- At the start of each task, read `gelistirme/dongu/README.md` from `main` (sections 4, 5, 7 and 11) and `AGENTS.md`. They override older notes in this file.
- Work only on issues with `assigned-copilot`. Use `copilot/*` branches and `actor=copilot` in the loop marker. Do not merge your own PR.
- Do not merge two PRs in parallel when both change a shared contract file (`sozlesme/openapi/openapi.json`, the generated client types, `OPERATIONS` rows, `sozlesme/proto/**`). Merge one, then rebase the next and run `sozlesme/scripts/gen.sh` (README › 5.10).
- When the owner must decide, use only the label `loop:needs-owner` (README › 5.12).
- An owner decision in a comment is not a permanent record. Ask Claude in one comment to write it into a rule file or an ADR (README › 5.11).

## Reading context
- Read only the files directly relevant to the task.
- Do not scan the whole repository, all lockfiles, or unrelated directories.
- Open a related file only when a direct import, type, or test points to it.

## Code quality
- Write clean, modular, strongly-typed code.
- Make every error path explicit: validate input, return typed errors, never swallow failures.
- Avoid dead code, commented-out blocks, and debug logging in committed code.
- Match the existing style of the file you edit.

## Tests
- Update or add focused unit tests for every logic change.
- Cover the edge cases the change introduces, not just the happy path.
- Run the smallest test command that covers the change, and report the real result.

## Ambiguity
- Ask at most one brief question when requirements are genuinely ambiguous.
- If the answer is implied by existing code or convention, choose the safe default and proceed.
- Write the plan of the change in the PR body first (`belgeler/sablonlar/plan.md`). When you review a pull request, apply `REVIEW.md`.
