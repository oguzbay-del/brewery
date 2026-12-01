# WEB-04 screen package

This package implements the feature-local web work for issue #854. It does not add routes, catalog
entries, shared Kit parts or a shared shell.

| Key | Panel       | Platform and mode      | API dependency                                                                                                | Local delivery and evidence                                                                                           |
| --- | ----------- | ---------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| E31 | `pane-rcv`  | Web; Home and Business | `GET {workspace}/stock/lots`, `POST {workspace}/stock/receipts`, `POST {workspace}/stock/lots/{id}/movements` | Reuses `stock/receiving`. Existing feature tests pass. Route integration is a #849 handoff.                           |
| E32 | `pane-cal`  | Web; Home and Business | `GET {workspace}/calendar`, `POST {workspace}/calendar/backward-plan`                                         | Reuses `calendar`. Existing feature tests pass. Route and catalog integration are a #849 handoff.                     |
| E33 | `pane-mead` | Web; Home and Business | `POST /v1/workspaces/{workspace}/recipes` with the documented `mead`, `cider` or `seltzer` kind               | Adds `AlternativeRecipeForm`. The server owns calculation. The route and draft-editor handoff go to #849.             |
| E34 | `pane-es`   | Web; Home and Business | Feature request errors: `403`, `409`, `412`, `429` and `5xx`                                                  | Reuses `StateView`, `ModuleGate` and `RootErrorBoundary`. Route-level offline and conflict evidence stays with #849.  |
| E35 | `pane-sub`  | Web; Home and Business | `GET /v1/billing`, `POST /v1/billing/checkout`, `POST /v1/billing/portal`                                     | Reuses `settings/SubscriptionDetails`. Existing feature tests pass. Route and catalog integration are a #849 handoff. |
| E36 | `pane-se`   | Web; Home and Business | `GET {workspace}/search`                                                                                      | Reuses `search`. Existing feature tests pass. Route and result navigation are a #849 handoff.                         |
| E38 | `pane-sg`   | Web; Home and Business | `/style-guides`, `/styles`, stored recipe-version calculation summary                                         | Reuses open PR #798. This branch does not duplicate its files. Route integration is a #849 handoff.                   |
| E39 | `pane-mv`   | Web; Business          | No documented web transfer, split or merge API in the current OpenAPI                                         | Blocked exactly by the missing API contract. No client rule or form was invented.                                     |
| E40 | `pane-us`   | Web; Business          | `GET /v1/shared-devices/{id}/members`, `POST /v1/shared-devices/{id}/switch`                                  | Adds `SharedDeviceSwitch`. The host supplies the device key. The component does not store the key, PIN or session.    |
| E41 | `pane-us`   | Web; Business          | `GET                                                                                                          | POST {workspace}/invitations`, `DELETE {workspace}/invitations/{id}`, `GET {workspace}/roles`                         | Adds `InvitationScreen`. Step-up, permission, empty, mail status and revocation states are explicit. |

## Acceptance evidence

- Typecheck, lint, format, token check and production build passed.
- Vitest passed: 86 files and 572 tests.
- Standard Chromium E2E passed: 36 tests.
- Feature-local UIQ harness passed 36 responsive geometry and axe checks at 9 widths, 4 themes and
  320/640 CSS px reflow. `e2e/visual/web04-report.spec.ts` runs this matrix against the multi-page
  WEB-04 build.
- The Chromium harness produced four EN screenshots at 820 and 1366 px in light and dark themes.
- TR catalog and real-route evidence remain blocked by the #849 shared-catalog and shell handoff.
