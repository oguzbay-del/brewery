# E01-E64 endpoint gap index

Source: generated `openapi.json` at `9a416cb`, checked on 2026-12-01. The document has 270 operations. This index is a contract audit, not product acceptance.

- `Existing` means that the current generated contract has a usable operation.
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
| E09 | Partial | `batch_list`, `vessels_list`, `batch_summary` | core, production; view permissions | No | No production-board aggregate operation. |
| E10 | Partial | `equipment_wizard`, `workspaces_create`, auth operations | core; signed-in or public by operation | No | No single onboarding-session contract. |
| E11 | Existing | `recipe_list`, `batch_list`, `folder_*`, `tag_*`, `search` | core; `recipe.view` | No | Pagination and frontend route remain. |
| E12 | Existing | `water_profiles_*`, `mash_profiles_*`, tool operations | core; settings permissions | No | Profile-match composition remains frontend work. |
| E13 | Partial | `mash_profiles_*`, `recipe_version_get` | core; settings and recipe permissions | No | No dedicated yeast-starter workflow operation. |
| E14 | Existing | `import_create`, `import_get`, `import_apply` | core; `data.import` | No | None in the endpoint contract. |
| E15 | Existing | `batch_summary`, `batchactual_*`, `batchstep_list` | core; `recipe.view`, batch permissions | No | Tasting-note semantics are not explicit. |
| E16 | Existing | `tool_*` | core; `tools.use` or operation-specific permission | No | None in the endpoint contract. |
| E17 | Existing | `ingredient_*` | core; `recipe.view`, `ingredient.manage` | No | None in the endpoint contract. |
| E18 | Existing | `recipe_version_compare` | core; `recipe.view` | No | None in the endpoint contract. |
| E19 | Missing | Related: `batch_list`, `notification_list`, `calendar_list` | core; permissions vary | No | Needs an approved operator Today aggregate/read contract. |
| E20 | Partial | `recipe_version_publish` | core; `recipe.edit` (`recipe.approve` in Business behavior) | No | Submit, review, reject and release are explicitly absent. |
| E21 | Partial | `batchactual_*`, `batch_summary` | core; batch and recipe permissions | No | No quality specification, laboratory or release contract. |
| E22 | Partial | `container_fill`, `package_type_*` | production; container permissions | No | No CIP workflow or packaging record contract. |
| E23 | Existing | `container_*`, `label_print`, `scan_resolve`, `package_type_*` | production; container permissions, `field.view` | No | Frontend and print-device integration remain. |
| E24 | Existing | `scan_resolve`, `scan_status`, `scan_status_batch` | production; `field.view`, field update permissions | No | Serial-scan UI is a platform integration. |
| E25 | Missing | None | — | No | Needs approved yeast harvest/generation data and behavior. |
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
| E38 | Partial | `style_guide_*`, `style_mapping_list`, `style_*` | core; library read permission | No | No recipe-fit comparison operation is explicit. |
| E39 | Missing | Related only: `vessels_*` and stock movements | production; vessel/stock permissions | No | No tank transfer, split or merge operation. Needs approved domain design. |
| E40 | Existing | `shareddevices_members`, `shareddevices_switch`, `shareddevices_lock` | team; `none` for switch/members by contract | No | Shared-device PIN behavior is already contract-owned. |
| E41 | Existing | `invitations_create`, `invitations_list`, `invitations_revoke`, `roles_*` | team; `users.manage` | No | None in the endpoint contract. |
| E42 | Missing | No read operation for audit entries | — | No | Audit rows are write-only side effects. Needs approved audit-read schema and permission. |
| E43 | Partial | `batchactual_*`, `batch_summary`, `stock_movement_list` | core, stock | No | No quality-deviation record lifecycle endpoint. |
| E44 | Existing | `scan_resolve`, `label_print` | production; `field.view`, `container.manage` | No | The earlier "label info absent" claim is not accurate: scan resolution returns target and actions. |
| E45 | Missing | Related: `vessels_list`, `batch_list`, `measurement_list` | production/core read permissions | No | No approved daily tank-tour output operation. |
| E46 | Existing | `batch_create`, `recipe_version_publish` | core; batch/recipe permissions | No | None in the endpoint contract. |
| E47 | Existing | `recipe_version_scale` | core; recipe permission | No | None in the endpoint contract. |
| E48 | Existing | `account_deletion_*`, `me_identities_*`, `me_passkeys_*`, `me_sessions_*` | core; step-up and session rules | No | Account identity behavior remains a protected owner area. |
| E49 | Existing | `vessels_get`, `vessels_history`, `batch_list` | production; `recipe.view` for vessel reads | No | Tank detail can compose these operations. |
| E50 | Partial | `stock_movement_list`, `recall_containers`, `scan_resolve` | stock/production; stock and field permissions | No | No single lot-traceability report operation. |
| E51 | Partial | `recipe_version_calculate`, `batch_summary` | core; recipe permissions | No | No calculation-explanation or formula-detail operation. |
| E52 | Existing | `ingredient_create` | core; `ingredient.manage` | No | None in the endpoint contract. |
| E53 | Existing | `scanned_document_*`, `water_profiles_*` | core; document and settings permissions | No | Frontend maps report fields into a water profile. |
| E54 | Existing | `equipment_calibrate`, `equipment_history` | core; equipment permissions | No | "Learn from this batch" input semantics need product verification. |
| E55 | Partial | Operations for E04, E09, E19, E49 | core, production | No | Composition is frontend-only, but the E19 aggregate gap remains. |
| E56 | Partial | `settings_get`, `settings_update`, `user_settings_*` | core; settings permissions | Yes | No explicit saved-view or dashboard-layout schema. |
| E57 | Partial | `notificationpreference_*`, `alertrule_*` | core; notification permissions | No | Shift and escalation fields are not explicit in the current contract. |
| E58 | Existing | `meta_modules_get`, `settings_*` | core; public metadata, settings permission for writes | Yes | UI mode gating is client composition over module metadata. |
| E59 | Existing | `container_*`, `package_type_*` | production; container permissions | No | None in the endpoint contract. |
| E60 | N/A | Existing operations for target screens | Permissions vary | Yes | Navigation, sheets, deletion confirmation and deep links are frontend concerns. |
| E61 | Existing | `notification_list`, `notification_action` | core; `notifications.view`, `notifications.manage` | No | Product package #796/PR #799 owns integration proof. |
| E62 | Existing | auth, `me_identities_*`, `me_passkeys_*` operations | core; public start/callback and signed-in identity permissions | No | Identity conflict and full account-link UX remain client orchestration. |
| E63 | Existing | `supportrequest_*`, `supportmessage_*`, `supportgrant_*` | core; support and support-access permissions | No | None in the endpoint contract. |
| E64 | Partial | `invitations_accept`; `shareddevices_switch`, `shareddevices_pinset` | core/team; signed-in for accept, `none` for PIN switch | No | No pre-accept token detail/expiry endpoint. PIN exists only as shared-device login, not invitation proof. |

## Priority handoff

The verified missing endpoint families are E19, E25, E39, E42 and E45. The partial families that need approved semantics are E20, E21, E22, E26, E43, E50, E51, E57 and the E64 invitation preview. Do not implement any of these from this index alone. Assign a domain owner and define the response, permission, errors and concurrency rule first.

E44 is not an API gap: use `scan_resolve` for label target metadata and `label_print` for label output. E64 has a real accept operation; only the pre-accept detail, expiry presentation and invitation-to-PIN flow need an approved contract.

No route or OpenAPI registration change was required. Every generated OpenAPI operation has a registry `OperationSpec`, and every current operation path has `x-module`, `x-permission`, `x-concurrency` and `security` metadata.
