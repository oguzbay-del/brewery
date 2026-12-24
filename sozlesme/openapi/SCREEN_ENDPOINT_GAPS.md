# E01-E64 endpoint gap index

Baseline: generated `openapi.json` at `9a416cb`, checked on 2026-12-01. The targeted rows E19, E20, E39, E42, E45, E55 and E64 were rechecked against generated OpenAPI and route bindings at `f211a4d` on 2026-12-05. Rows E21, E25, E42, E43, E45, E50 and E54 were rechecked against generated OpenAPI, route bindings and handler tests on 2026-12-24. Other rows retain the baseline audit and need a separate refresh. This index is not product acceptance.

- `Existing` means that the audited generated contract has a matching operation. It does not by itself prove that the route serves it.
- `Covered` means that the server binds the operation and has handler tests for it.
- `Contract only` means that the generated contract has a matching operation, but its route is not bound.
- `Stub route` means that a route is bound but its handler returns 503 after permission checks.
- `Partial` means that related operations exist, but the screen still needs a missing operation or approved semantics.
- `Missing` means that no matching operation exists.
- `Frontend-only` means that the screen can compose existing data or browser/application state without a dedicated endpoint.
- `Permission` shows the contract module and the most relevant `x-permission`; `none` means that the operation declares no named permission.

| Screen | Contract | Existing operation IDs | Permission | Frontend-only | Gap or handoff |
|---|---|---|---|---|---|
| E01 | Existing | `recipe_create`, `recipe_version_create`, `recipe_version_calculate` | core; `recipe.edit`, `recipe.view` | No | Frontend composes the wizard. |
| E02 | Existing | `recipe_get`, `recipe_update`, `recipe_version_get`, `editsession_*` | core; `recipe.view`, `recipe.edit` | No | None in the endpoint contract. |
| E03 | Existing | `batchstep_list`, `batchstep_update`, `batch_transition` | core; `recipe.view`, `recipe.edit`, `batch.transition` | No | Frontend presentation remains. |
| E04 | Existing | `brewdaypackage_*`, `batchstep_*`, `measurement_*` | core; `recipe.view`, `batch.brew`, `batch.measure` | No | Live Activity is a platform integration. |
| E05 | Partial | `scanned_document_*`, `stock_move`, `trash_restore` | core, stock | No | No single paper-transfer-correction workflow contract. |
| E06 | Existing | `measurement_*`, `fermentation_profiles_*` | core; `batch.measure` | No | None in the endpoint contract. |
| E07 | Existing | `stock_*`, `shopping_*` | stock; `stock.view`, `stock.manage` | No | None in the endpoint contract. |
| E08 | Existing | `settings_*`, `workspace_mcp_*`, `connected_app_*` | core; settings and workspace permissions | No | Connected Apps and settings are separate surfaces. |
| E09 | Covered | `production_board_get`, `batch_list`, `vessels_list`, `batch_summary` | core; `recipe.view` | No | `production_board_get` is bound at `/v1/workspaces/{workspace_id}/production/board` with handler tests (Business only, K21; `next_step` from the batch plan, K22). A batch total row needs a contract field (to be verified). |
| E10 | Existing | `equipment_wizard`, `workspaces_create`, auth operations | core; signed-in or public by operation | No | The client orders the calls (owner decision 2026-12-06 and 2026-12-20, #1004): sign-in, `workspaces_create` with the mode, then the optional `equipment_wizard`. A user who has a workspace has finished onboarding. There is no server onboarding session. |
| E11 | Existing | `recipe_list`, `batch_list`, `folder_*`, `tag_*`, `search` | core; `recipe.view` | No | Pagination and frontend route remain. |
| E12 | Existing | `water_profiles_*`, `mash_profiles_*`, tool operations | core; settings permissions | No | Profile-match composition remains frontend work. |
| E13 | Partial | `mash_profiles_*`, `recipe_version_get` | core; settings and recipe permissions | No | No dedicated yeast-starter workflow operation. |
| E14 | Existing | `import_create`, `import_get`, `import_apply` | core; `data.import` | No | None in the endpoint contract. |
| E15 | Existing | `batch_summary`, `batchactual_*`, `batchstep_list`, `batch_update` (`tasting_note`), `batchstep_update` | core; `recipe.view`, batch permissions | No | `tasting_note` is a free-text field of the batch (max 4000 characters) written with `batch_update` by `batch.plan` or `batch.record`; calibration acceptance is `batchstep_update` with `status = "done"`. |
| E16 | Existing | `tool_*` | core; `tools.use` or operation-specific permission | No | None in the endpoint contract. |
| E17 | Partial | `ingredient_*`, `ingredient_recipes`, `stock_totals`, `stock_lot_list` | core; `recipe.view`, `ingredient.manage` | No | `ingredient_recipes` (#1521) gives the recipes whose current version (approved, else draft) uses the ingredient, with its lines. No substitute data, aroma text or oil content exists in the database; the substitutes card of `pane-ing` needs a product decision on a data source. |
| E18 | Existing | `recipe_version_compare` | core; `recipe.view` | No | None in the endpoint contract. |
| E19 | Covered | `today_get`; related: `production_today` | core; `recipe.view` | No | `today_get` serves workspace brew days, active batches and due steps. It includes only unread notifications for the caller. |
| E20 | Covered | `recipe_version_submit_review`, `recipe_version_approve`, `recipe_version_reject`, `recipe_version_release`; related: `recipe_version_publish` | core; `recipe.edit` for submit; `recipe.approve` for decisions | No | The four review routes are served (#1605, #1606). Transitions: `draft` to `in_review` (stores the engine summary), `in_review` to `approved` or `rejected` (reason required), `approved` to `released`; another transition is `409`. Each step appends a `recipe_review_events` row (K27); approve, reject and release also write the audit trail. Owner decision 2026-12-17 (K35): no second approver; the same user may submit, approve and release. Release stays a separate step (K19). Gap: `batch_create` accepts only `approved` versions, not `released`. |
| E21 | Partial | `batchquality_get`, `batchquality_result_put`, `batchquality_release`; related: `batchactual_*`, `batch_summary` | core; `recipe.view` for the read, batch and recipe permissions for writes | No | The three quality routes are served with handler tests: limits, laboratory results and release. Gap: no operation writes the quality specification (`quality_specs` is only read). |
| E22 | Partial | `container_fill`, `package_type_*`, `cip_log_create`, `cip_log_list`, `packagingrun_create`, `packagingrun_get` | production; `container.status`, `field.view` | No | Done: `cip_log_create`, `cip_log_list` (PR #1671) and `packagingrun_create`, `packagingrun_get` (#1604) are served with handler tests. Open: K25 fill block after a failed CIP (#1603). To be verified: how `container_fill` attaches to a planned run (the client line id). |
| E23 | Existing | `container_*`, `label_print`, `scan_resolve`, `package_type_*` | production; container permissions, `field.view` | No | Frontend and print-device integration remain. |
| E24 | Existing | `scan_resolve`, `scan_status`, `scan_status_batch` | production; `field.view`, field update permissions | No | Serial-scan UI is a platform integration. |
| E25 | Covered | `yeast_harvest_create`, `yeast_harvest_list` | core; `recipe.view` for the list, `recipe.edit` for create | No | Both routes are served with handler tests (harvest, generation and parent). No operation changes or deletes a harvest record. |
| E26 | Partial | `export_create`, `export_get` | core; export permission | No | No dashboard or regulatory-report definitions. |
| E27 | Existing | `fermentation_profiles_*` | core; settings permissions | No | None in the endpoint contract. |
| E28 | Existing | `alertrule_*` | core; notification permissions | No | Shift and escalation semantics need product verification. |
| E29 | Existing | `equipment_wizard`, `equipment_*` | core; equipment permissions | No | None in the endpoint contract. |
| E30 | Existing | `device_*` | devices; device permissions | No | Device transport pairing remains outside this contract. |
| E31 | Existing | `stock_receive`, `stock_lot_*`, `stock_totals`, `stock_move` | stock; stock permissions | No | None in the endpoint contract. |
| E32 | Existing | `calendar_list`, `calendar_plan` | core; calendar/batch permissions | No | None in the endpoint contract. |
| E33 | Existing | `recipe_create`, `recipe_list`, `recipe_get` | core; recipe permissions | No | Recipe-kind UI can use the recipe contract. |
| E34 | N/A | Any operation's standard error states | Permissions vary | Yes | UI error, empty and offline states; no endpoint is required. |
| E35 | Existing | `subscription_get`, `billing_*` | core; `billing.manage` for writes | No | Provider UI is an integration. |
| E36 | Existing | `search` | core; `recipe.view` | No | None in the endpoint contract. |
| E37 | N/A | `brewdaypackage_latest`, `batchstep_update` if implemented | core; brew-day permissions | Yes | Optional watchOS composition; no watch-specific endpoint. |
| E38 | Existing | `style_fit_get`, `style_guide_*`, `style_mapping_list`, `style_*` | core; `recipe.view` for fit | No | Fit compares stored recipe results with the ranges of the style declared on the recipe version; another style returns `404`. |
| E39 | Partial | `vessels_place`, `vessels_transfer` | production; `batch.record` | No | The first placement, transfer, split and merge (same recipe version) work. `vessels_transfer` takes an optional `loss_l` (#1155): the source goes down by `volume_l + loss_l`, the target goes up by `volume_l`; a gain cannot be recorded. `cip_log_create` with a passed run on a vessel writes `cleaned_at` (`containers.rs`). |
| E40 | Existing | `shareddevices_members`, `shareddevices_switch`, `shareddevices_lock` | team; `none` for switch/members by contract | No | Shared-device PIN behavior is already contract-owned. |
| E41 | Existing | `invitations_create`, `invitations_list`, `invitations_revoke`, `roles_*` | team; `users.manage` | No | None in the endpoint contract. |
| E42 | Covered | `audit_list` | core; `workspace.manage` | No | Served at `/v1/workspaces/{workspace_id}/audit-entries` with filters, cursor and handler tests (`tests/audit_read.rs`). |
| E43 | Covered | `batchdeviation_list`, `batchdeviation_update`, `batchactual_*`, `batch_summary`, `stock_movement_list` | core, stock; deviations in Business mode | No | Two-state lifecycle (open, resolved) is served with handler tests. There is no manual create: deviations come from the actual amounts. |
| E44 | Existing | `scan_resolve`, `label_print` | production; `field.view`, `container.manage` | No | The earlier "label info absent" claim is not accurate: scan resolution returns target and actions. |
| E45 | Covered | `tank_tour_get` | core; `recipe.view` | No | Served at `/v1/workspaces/{workspace_id}/tank-tour` with handler tests: last measurement (`sg`, `temp_c`, `ph`), `next_task` and alerts. |
| E46 | Existing | `batch_create`, `recipe_version_publish` | core; batch/recipe permissions | No | None in the endpoint contract. |
| E47 | Existing | `recipe_version_scale` | core; recipe permission | No | None in the endpoint contract. |
| E48 | Existing | `account_deletion_*`, `me_identities_*`, `me_passkeys_*`, `me_sessions_*` | core; step-up and session rules | No | Account identity behavior remains a protected owner area. |
| E49 | Existing | `vessels_get`, `vessels_history`, `batch_list` | production; `recipe.view` for vessel reads | No | Tank detail can compose these operations. |
| E50 | Covered | `lot_trace_get`, `stock_movement_list`, `recall_containers`, `scan_resolve` | stock/production; stock and `field.view` permissions | No | `lot_trace_get` is served with handler tests. Forward trace only (owner decisions on #991): `backward` gives empty `batches` and `containers`. |
| E51 | Covered | `recipe_version_calculation_explain`; related: `recipe_version_calculate`, `batch_summary` | core; recipe permissions | No | `recipe_version_calculation_explain` is bound at `/v1/workspaces/{workspace_id}/recipe-versions/{id}/calculation-explanation` with handler tests (phase 1, K6: totals and precision). |
| E52 | Existing | `ingredient_create` | core; `ingredient.manage` | No | None in the endpoint contract. |
| E53 | Existing | `scanned_document_*`, `water_profiles_*` | core; document and settings permissions | No | Frontend maps report fields into a water profile. |
| E54 | Existing | `equipment_calibration_suggestion`, `batch_calibration_suggestion`, `equipment_update`, `equipment_calibrate`, `equipment_history` | core; `recipe.view` for the read, `settings.equipment` to accept | No | `equipment_calibration_suggestion` (#1971, K63) and `batch_calibration_suggestion` (#1965) give the suggestion from the last 3 completed batches of the equipment (K62); accept is `equipment_update` with `If-Match` and only takes this suggestion. `equipment_calibrate` gives the brewhouse yield, which is information only. A user cannot yet mark a batch as excluded from calibration. |
| E55 | Partial | Operations for E04, E09, E19, E49 | core, production | No | Composition is frontend-only; the E19 `today_get` aggregate is bound at `/v1/workspaces/{workspace_id}/today`. |
| E56 | Partial | `dashboardview_*`, `settings_get`, `settings_update`, `user_settings_*` | core; `dashboardview_*` need no permission code | No | Saved views are personal only (`scope` is `user`); only Business mode edits the layout, Home shows a fixed layout. Card set from `pane-dz` (K44). The `dashboardview_*` operations are served (#994): at most 10 views for each member, the user chooses one default for each page, cards are checked in full (one of each type, positions `0..n`, `fermentation_chart` takes `vessel_ids`, `tax_period` needs `reports.export`). |
| E57 | Partial | `notificationpreference_*`, `alertrule_*`, `notificationshift_list`, `notificationshift_put` | core; notification permissions | No | The contract has escalation targets `user`, `role` and `group` (shift) and an optional shift `id` on write. Shifts are stored and validated (#1161): `notificationshift_put` replaces the list, Business mode only, `member_ids` are workspace member ids; `members_list` gives an optional `display_name` (it needs `users.manage`). The escalation chain is stored and returned (#1908): at most 5 steps, `after_minutes` 1 to 1440 after the alert and increasing, Business mode, `workspace.manage`. The worker sends each due step once; approve, ignore or close of a notification of the alert stops the chain. |
| E58 | Existing | `meta_modules_get`, `settings_*` | core; public metadata, settings permission for writes | Yes | UI mode gating is client composition over module metadata. |
| E59 | Existing | `container_*`, `package_type_*` | production; container permissions | No | None in the endpoint contract. |
| E60 | N/A | Existing operations for target screens | Permissions vary | Yes | Navigation, sheets, deletion confirmation and deep links are frontend concerns. |
| E61 | Existing | `notification_list`, `notification_action` | core; `notifications.view`, `notifications.manage` | No | Product package #796/PR #799 owns integration proof. |
| E62 | Existing | auth, `me_identities_*`, `me_passkeys_*` operations | core; public start/callback and signed-in identity permissions | No | Identity conflict and full account-link UX remain client orchestration. |
| E63 | Existing | `supportrequest_*`, `supportmessage_*`, `supportgrant_*` | core; support and support-access permissions | No | None in the endpoint contract. |
| E64 | Covered | `invitations_preview`, `invitations_accept`; `shareddevices_switch`, `shareddevices_pinset` | core/team; `none` for preview (the token is the credential), signed-in for accept, `none` for PIN switch | No | Invitation preview (workspace name, role, expiry, `pending` or `expired`) and acceptance are served. An unknown, used, revoked or deleted token is `404`. PIN is a separate shared-device flow, not invitation proof. |

## Priority handoff

For the refreshed rows, E42, E43, E45 and E50 have bound routes with handler tests; E21 still needs a specification write. E19 has a bound route (`today_get`, `sunucu/crates/api/src/batches.rs`). E20 routes are served with handler tests. These are not runtime delivery evidence. E64 has a served acceptance route, and a served preview route; invitation-to-PIN behavior remains a gap. Do not implement from this index alone; use the domain task, its permissions, error and concurrency rules, and required review.

E44 uses `scan_resolve` for label target metadata and `label_print` for label output. This is not evidence of full legal label metadata. Other rows and the 2026-12-01 claims about missing families need a separate audit against current main.
