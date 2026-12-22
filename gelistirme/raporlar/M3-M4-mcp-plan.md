# M3 and M4: plan for the MCP server and the consent page

Source: `adr/0015-mcp-ve-oauth.md` (rules in brackets below), MCP specification `2026-07-28` and `2025-11-25`.

## State before this work (2026-12-22)

| Part | State |
|---|---|
| M1 ADR, M2 OAuth server (`api::oauth`), connected apps endpoints | done |
| "Connected apps" screen, web and iOS | code is on `main` (list and remove) |
| MCP server `/mcp` (M3) | not present |
| Web consent page `/oauth/consent` (M4) | not present. Without it, no agent can complete the sign-in |
| Edge route for `/mcp` | not present |

## Part A: `api::mcp` (M3)

Files: `sunucu/crates/api/src/mcp/{mod,protocol,tools,dispatch,output}.rs` (new), `context.rs`, `oauth/verify.rs`, `lib.rs` (one `pub mod` line), `modules.rs` (registry), `tests/mcp.rs` (new).

### A1. In-process dispatch [1.3]

1. Build one inner router from the `recipes`, `batches`, `stock` and `search` modules only. Do not use `modules::routes` (it would recurse). `mcp::routes` holds this router in an `Arc`.
2. A tool names an `operation_id`, never a free path. The dispatcher finds the method and path template from the `OpenAPI` table. It refuses an operation that is not in `scopes::OPERATION_SCOPES`.
3. Path parameters are parsed as UUID before they go into the path. Query values are percent-encoded. The workspace id comes only from the token.
4. The dispatcher puts a crate-private extension (`InProcessCall`) with the resolved `Identity` on the request. `context::resolve` uses it in place of the headers and then expects the MCP resource. All other checks stay: membership, scope, `narrow`, module gate, rate limit, RLS, audit channel. A network request cannot carry an extension. The token is not forwarded.
5. A bearer request on `/v1` with an MCP token still gives `401`.

### A2. Transport

- `POST /mcp` answers with one JSON object. No SSE and no session. `GET` and `DELETE` give `405`.
- Order: `Origin` check (`403`), bearer check (`401`), gates, parse, version, method.
- `401` carries `WWW-Authenticate: Bearer resource_metadata="...", scope="<default read scopes>"`. A token with a different resource also gives `401`.
- Modern era (`2026-07-28`): stateless. Validate `MCP-Protocol-Version`, `Mcp-Method` and `Mcp-Name` against the body (`-32020`, `400`). An unknown version gives `-32022` with `supported`. An unknown method gives `-32601` with `404`. Methods: `server/discover`, `tools/list`, `tools/call`. Results carry `resultType`, `_meta` server info, and (list and discover) `ttlMs` and `cacheScope: "private"`.
- Legacy era (`2025-03-26`, `2025-06-18`, `2025-11-25`): `initialize`, `ping`, `tools/list`, `tools/call`. Notifications give `202`. No session id is issued. Today's agents use this era.
- A missing scope on `tools/call` gives HTTP `403` with `error="insufficient_scope"` and the needed scope, so the agent can ask for more consent.

### A3. Tools [4]

- The 16 tools of the ADR table. The list order is fixed. Text and schemas are constants in code.
- `tools/list` leaves out tools whose module is off or whose permission the role lacks. It keeps tools that only lack a scope.
- Arguments: strict structs (`deny_unknown_fields`). An agent cannot send a derived number (OG, FG, IBU, color, ABV, cost).
- `update_draft_version` needs the `revision` (ETag) that the read tool gives. It refuses a version that is not a draft.
- `Idempotency-Key` of a create call: SHA-256 of grant, JSON-RPC id, tool, arguments and step.
- Annotations: `readOnlyHint` for read tools; `destructiveHint: false` for write tools; `openWorldHint: false`.

### A4. Output [6]

- `structuredContent` is JSON and `content[0].text` is the same JSON.
- Each string is user text unless its key is in a closed list of server vocabulary, or the value is a UUID, date or number. User text becomes `{"user_text": {"field", "value", "truncated"?}}`. The default is the safe side.
- Limits: name 200, other text 2 000 characters, answer 64 KiB, page 50.
- Remove control, bidi, zero-width and tag characters. Escape Markdown links and images. Make external addresses inert.
- No formula, coefficient or calculation trace in the output [1.4].

### A5. Limits [7]

Client and workspace: read 60 per minute, write 20 per minute and 500 per day, `calc` 30 per minute. Workspace total 300. User total 120. A limit gives `isError: true` with the wait time. Without Redis: write tools fail closed; read and `calc` tools continue.

## Part B: consent page and connection help (M4, web)

Files: `web/src/consent/*` (new), `web/src/main.tsx`, `web/src/shell/routes.tsx`, `web/src/connected/ConnectedAppsScreen.tsx`, `sozlesme/katalog/katalog.json`, `web/e2e/`.

- `/oauth/consent?request=...` becomes `#/oauth/consent/<request>` before the first render. Without a session: sign-in, then back to the same request.
- Content of ADR rule 8: "unverified" mark, client host, redirect host, `localhost` warning, one workspace, read and write groups, separate cost row, role note, fixed text "cannot publish, approve or delete". The user can remove each scope.
- The page goes to `redirect_to` only after a decision. It refuses `javascript:`, `data:` and other script schemes.
- "Connected apps" shows the MCP address (`mcp_url`) with a copy button and three steps.

## Part C: edge

`altyapi/k8s/base/gateway.yaml`: exact path `/mcp` on the `genel` route. `kind-test.sh`: `/mcp` without a token gives `401`; the `app` host does not serve it.

## Risks

- Highest: the `InProcessCall` extension skips header authentication. Proof: tests that an MCP token on `/v1` gives `401`, another workspace is not reachable, and a revoked token gives `401` on the next call.
- User text that is not marked. Proof: injection tests on recipe name, notes and step text.
- Class C path: `altyapi/k8s/**`, `ISLER.md`, `DURUM.md`.

## Proof

- `cargo test -p api --test mcp --test oauth`, `cargo clippy --workspace --all-targets -- -D warnings`.
- Web: typecheck, lint, format, unit tests, Playwright for the consent page.
- One full run on a real local server: register, authorize, consent, token, `initialize`, `tools/list`, `tools/call`.

## Not in this work

- iOS "connect" help text and the iOS UI test, a screen for the workspace MCP switch, the label "via MCP" in the history, and the concept update stay open in M4.
- M5 (independent security review) stays open. It is the gate before release (Home v2).
