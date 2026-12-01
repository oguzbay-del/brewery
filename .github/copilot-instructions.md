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
- Use `mai-code-2` for every agent and subagent that starts new work in this repository.
- Use only a lower-tier model from the MAI Code 2 model family when `mai-code-2` is not available.
- Do not use a model from another model family for new agents or subagents.
- Do not override this rule with a task-specific model assignment.
- If no allowed model is available, stop the task and state the limitation.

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
