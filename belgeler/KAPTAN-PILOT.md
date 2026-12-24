# Kaptan Qwen coding pilot

Refs #1488. Owner selected the endpoint and model in direct conversation on 2026-12-11 (Europe/Istanbul).

| Setting | Value |
| --- | --- |
| Base URL | `https://kaptanprod.isnet.net.tr/api/v1/inference/v1` |
| Model | `Qwen/Qwen4-35B-A3B-FP8` |
| Secret | `KAPTAN_API_KEY` |
| Transport | OpenAI-compatible `POST /chat/completions` |
| Request limit | One request per helper invocation; no retry or provider fallback |
| Prompt limit | 65536 UTF-8 bytes, including supplied task and source context |
| Output limit | 4096 tokens per request, 1 MiB response bytes |
| Timeout | 90 seconds for the provider connection/read operation |

## Model change (2026-12-20)

The owner requested the switch to `Qwen/Qwen4-35B-A3B-FP8` in direct conversation. Source: [#1719](https://github.com/oguzbay-del/brewery/issues/1719). Coding, direct-edit, pilot and peer-review calls use this model. Endpoint, credential isolation, token limits, scope gates and retry rules are unchanged. The historical smoke tests below used `Qwen/Qwen3.8-27B-FP8`; they do not verify the new model.

## Verified smoke-test result (2026-12-11)

The authenticated test passed: https://github.com/oguzbay-del/brewery/actions/runs/48652268144 . Workflow source head: `690946c330929b589c65aaa18290231990ac2b50`. Fixed helper checkout: `46f12e2019457162b3d200e6d3317d0e0aa1c2d4`. Three fixture assertions passed. Usage on the successful request: 166 prompt tokens, 335 completion tokens, 501 total tokens.

The first real request reached the completion parser but failed strict diff-format validation. The helper was then fixed to normalize one optional diff/patch Markdown fence and a same-path standard unified diff. Eight offline tests passed before the second manual request. Both requests can incur cost. Usage for the first rejected output was not retained. The 501-token count is for the successful request only; no currency cost was measured.

This verifies the selected account/key/model and a tiny generated code patch. Full production source-task dispatch remains unimplemented. No repository code was changed by either smoke-test run.

## Workflow authorization and smoke test (2026-12-11)

Owner explicitly authorized ChatGPT to edit the workflow for this integration and run the small test. Source: https://github.com/oguzbay-del/brewery/issues/1488#issuecomment-7600693057 . This is a task-specific exception to the workflow editing restriction. Class C merge, CI and production rules remain in force.

The proposed workflow uses the existing manual issue input value `kaptan-pilot`. The DeepSeek coding job excludes this value. The new job has read-only repository permissions. It checks stop labels, checks out the fixed helper at `46f12e2019457162b3d200e6d3317d0e0aa1c2d4`, makes one provider request, and tests a temporary addition fixture. It cannot commit or open a PR. Only the request step receives `KAPTAN_API_KEY`. The validation step accepts only the AST of a two-argument addition function before executing three assertions. No generated repository code is applied. The model response and key are not logged. Numeric usage and a patch digest are reported.

To run the proposed branch before merge: open the existing deepseek-agent workflow, select branch `chatgpt/1488-kaptan-workflow`, enter issue `kaptan-pilot`, and run once. This verifies inference and a tiny code patch. It does not verify full production-task dispatch or bulk execution. The operational integration steps below still apply to real source tasks. The main workflow remains DeepSeek-only until the owner or Claude merges this workflow PR.

## What this PR supplies

`tools/kaptan/pilot.py` uses the Python standard library. It reads a task and exact source context from standard input. It writes a proposed git diff to standard output and numeric provider usage to standard error. It does not read repository files, fetch URLs, execute commands, apply the diff, commit, push or merge. There is no credential in the prompt. Redirects are refused. Provider error bodies are not printed. Missing credentials, malformed output and incomplete completions fail closed.

A `diff --git` prefix is a format screen, not validation of the patch or its scope. Treat all model output as untrusted. Never execute generated shell text. Validate allowed paths with the trusted main-branch gate and review the full diff before any application. A model response must never supply the gate, helper, workflow, credentials or validation rules used for its own run.

The byte limit also bounds input size; it is not an exact input-token limit. The output token limit is per request. These are not a currency budget. Use a provider-side spending limit when available and verify actual usage and billing before increasing the pilot size. A request can be billed even when its result fails validation.

## Offline validation

Run from the repository root:

```sh
python3 -m unittest discover -s tools/kaptan/tests -v
```

The eight offline tests cover the fixed destination/model/token limit, one request only, redacted HTTP failures, missing key and input limits, incomplete/non-diff/credential-echo output, redirect refusal and malformed JSON. No network or real key is used in these tests.

## Owner setup

Add the key as repository Actions secret `KAPTAN_API_KEY` at:
https://github.com/oguzbay-del/brewery/settings/secrets/actions

Do not put the value in an issue, command argument, task prompt, PR or file. A model name does not prove that this account can invoke it. The authenticated smoke test above verified key availability and model access. The ChatGPT GitHub connector cannot verify the secret value or its availability.

## Workflow integration handoff to Claude

This helper is a partial delivery. The workflow and governance files are unchanged. The existing agent is DeepSeek-only. Do not send `/kod` expecting it to use Kaptan.

1. Record the owner-selected provider/model in the canonical rules. Review the new helper as class C.
2. Integrate a manual, single-issue pilot into the existing trusted workflow. Keep current DeepSeek scheduled pickup and `/kod` behavior. Do not enable Kaptan bulk pickup. Use the same per-issue concurrency group across providers, and check claims before dispatch.
3. Load `KAPTAN_API_KEY` only into the provider step from Actions secrets. Run only the reviewed helper from a trusted main SHA. Do not run a task-branch helper while the key is present. Do not pass a GitHub token into the model request. Keep the provider key out of generated artifacts and logs.
4. Check #344 and item stop labels, write permission, the owner claim, exact source head, issue targets, competing writers, dependencies and approval requirements before loading the key or invoking inference.
5. Supply one small allowed task with exact source files in the prompt. Do not include credentials. Invoke the helper once using standard input and redirect stdout to a temporary patch file. Capture stderr separately. Do not publish raw model output as a workflow command or shell script.
6. Check the patch against the allowed task paths and closed paths. Use `git apply --check` and a safe isolated worktree. Apply only after the trusted path check. Run the existing trusted gate again after application. Keep dependency, class C, CI, independent review and merge gates.
7. Run real acceptance tests. Record the request/run link, checkout SHA, generated commit, provider numeric usage and actual checks separately. Keep history and temporary patches outside the repository. Open a PR; do not merge automatically.
8. Verify one pilot before increasing concurrency or task count. Do not retry a failed provider request automatically. A missing key, authentication failure, unsupported model or malformed patch is a blocker to investigate.

Provider transport reference: https://kptndocs.isnet.net.tr/docs/api . The small fixture pilot passed. Full repository-task compatibility remains unverified.


## Bulk integration candidate (2026-12-11)

Owner requested the three peer coding roles and authorized bulk routing: https://github.com/oguzbay-del/brewery/issues/1488#issuecomment-7601361833 . PR #1490 now includes the implementation, not only the small API fixture. Until this PR is merged, main remains DeepSeek-only.

- Writers: a single live `assigned-deepseek` or `assigned-kaptan` owner. Prefer these providers for code. ChatGPT coordinates and reviews their current-head PRs; it can also write eligible tasks, which need a different reviewing actor.
- Pickup reads both ready-provider queues, at most five candidates per pass. It does not manufacture 100 ready tasks or infer readiness from an old report. New Kaptan work uses `kaptan/issue-N`; existing DeepSeek branches remain unchanged. Class C and dependency rules remain in force.
- `tools/kaptan/queue_guard.py` filters deterministic snapshots. `live_guard.py` obtains fresh dependencies, claims and open-PR scopes. Unknown active scopes and API failures stop dispatch. Directory reservations include room for allowed new files, so sibling tasks cannot write a new file concurrently.
- `leases.py` stores non-sensitive run/issue/path/body/head reservations in `coord/coding-leases`, file `.coding/leases.json`. GitHub Contents blob-SHA compare-and-swap is the atomic reservation. It is a coordination branch, not a task source and never a main/product commit. Only live completed Actions runs release stale entries. An absent task branch is a 40-zero sentinel and only authenticated HTTP 404 means absent.
- Issue and PR requests use the same canonical issue lease. The body digest and exact branch state are rechecked before inference and before push. A PR repair must cite the current head marker. An API failure, changed body/head/owner or stop label prevents continuation.
- `full_diff_gate.py` uses the default-branch gate on the complete merge-base-to-worktree change, including existing commits, staged/untracked files, rename deletions and special modes. The worker cannot change symlinks, submodules or its own control files. Validate before inference, after formatting and before push. The existing dependency and closed-path checks stay.
- `reconcile.py` safely moves interrupted in-progress work to review when its task PR exists, or to blocked with the run link when no PR exists. Recovery reserves the issue through CAS first. It never makes an unknown/failed task ready or starts another provider to hide a failure.
- Credentials are step-scoped. Only the selected provider key reaches the model process, which starts with an empty GitHub-token environment. Git credentials are not persisted in the checkout. Trusted Git steps use ephemeral authentication; Git metadata is read-only while the editor runs. No raw model output or key is published on errors. CI and manual review remain required.
- A reserved attempt marker is not proof of a billed API call. The workflow deduplicates same-provider/head/body attempts and allows at most the initial implementation plus two automatic repairs across providers. No automatic provider fallback or automatic merge is enabled. Kaptan generation is capped at 8192 output tokens per model request; the session timeout is not a currency cap.
- PR bodies default to `Refs #N`. A different reviewer verifies acceptance before using `Closes #N`, and verifies that the review covers the current head. C merge remains with Claude or the owner. Closed governance and production rules are not broadened.

The existing HTTP pilot proved a tiny code patch. `kaptan-aider-pilot` is a separate manual issue-input sentinel that checks the production pinned Aider adapter against a temporary fixture before provider queue activation. Its result must be recorded separately; until it passes, do not claim production Aider compatibility. The pilot uses three safe AST-checked assertions and cannot push a task branch.

Validation command: `python3 -m unittest discover -s tools/kaptan/tests -v`. Queue, CAS, recovery and full-branch-gate tests use mocked API responses or temporary Git repositories. Offline tests do not prove a live lease or dispatch. Drain any older coding run that does not use the common lease before initial activation. New automatic work requires this reviewed PR on main; do not dispatch production jobs from an unreviewed workflow branch.


The release candidate also isolates repository-controlled web formatter/lint tools under a separate unprivileged UID in a temporary copy, kills those processes before returning, and copies only validated regular target files back. Neither Git metadata nor provider/GitHub credentials are supplied to those tools. The source tree is gated again before authenticated push. Offline control suite: 39 tests passed; the existing HTTP helper suite has 8 tests. A separate read-only coding-control-tests job runs both suites in GitHub.


## Direct diff adapter rollout (2026-12-11)

The actual Aider source run48666721402 completed with no allowed change. Do not report a code delivery or automatically retry it. The pure helper compatibility task was completed separately in #1495 after independent review and57local tests.

The reviewed direct adapter uses one stdlib HTTP request to the fixed Kaptan endpoint/model. It accepts only a bounded validated git diff for explicitly named existing regular UTF-8 files, then uses git apply --check and git apply without a shell. The first rollout refuses new files, dependency files, closed runtime/governance paths, symlinks, renames, binary/mode changes and incomplete output. Combined prompt/source input is capped at128KiB and output at8192tokens. Redirects, retries and provider fallback are disabled. The isolated single-writer checkout and trusted full-branch gate remain required; this adapter grants no path authority.

The existing coding worker uses this adapter for Kaptan and retains pinned Aider for DeepSeek. The provider step has no GitHub token. Git subprocesses receive no provider credential or inherited Git configuration. Logs contain only fixed errors, provider-reported numeric usage and a diff digest. Do not publish raw model output or API error bodies.

Before activation, manually run the kaptan-diff-pilot sentinel on the reviewed workflow branch. It edits only a temporary owner tuple fixture and verifies its exact AST. Passing this fixture proves the adapter request/apply path, not a product delivery. Then merge only after current-head CI/guards and independent review pass, and probe one semantically ready existing-file source task before expanding. Keep unsupported new-file tasks blocked or route them explicitly to an eligible writer; never fall back automatically.
