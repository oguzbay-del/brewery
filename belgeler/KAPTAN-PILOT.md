# Kaptan Qwen coding pilot

Refs #1488. Owner selected the endpoint and model in direct conversation on 2026-12-11 (Europe/Istanbul).

| Setting | Value |
| --- | --- |
| Base URL | `https://kaptan.isnet.net.tr/api/v1/inference/v1` |
| Model | `Qwen/Qwen3.8-27B-FP8` |
| Secret | `KAPTAN_API_KEY` |
| Transport | OpenAI-compatible `POST /chat/completions` |
| Request limit | One request per helper invocation; no retry or provider fallback |
| Prompt limit | 65536 UTF-8 bytes, including supplied task and source context |
| Output limit | 4096 tokens per request, 1 MiB response bytes |
| Timeout | 90 seconds for the provider connection/read operation |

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
