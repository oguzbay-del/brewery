# API uç nokta özeti

Bu dosya sozlesme/openapi/openapi.json kaynağından belgeler/uret-api-ozet.py ile üretilir. Kaynak sözleşmeyi değiştirin; bu dosyayı elle düzenlemeyin.

Toplam **574** operasyon. Yetki ve adım bilgisi yalnız OpenAPI operasyon alanlarından alınır. Boş hücre, sözleşmede ilgili bilgi bulunmadığını gösterir.

## access

Roles, members, assignments, invitations and sharing

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| POST | `/v1/invitations/accept` | Accepts an invitation as the signed-in user: joins the workspace with the invited role. An unknown, used, revoked or expired token is `404`. An invitation to the whole workspace is also `404` while the workspace is in Home mode; it works again after a change to Business. |  |  |  |
| POST | `/v1/invitations/preview` | Shows the workspace name, role, expiry and status of an invitation to the token holder. An expired invitation answers `expired`. An unknown, used, revoked or deleted token, or one longer than 256 characters, is `404`. The token is the credential, so no permission is needed. |  |  |  |
| GET | `/v1/workspaces/{workspace_id}/invitations` | Lists pending invitations. | users.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/invitations` | Invites someone by mail. The link works once, for 7 days. | users.manage | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/invitations/{id}` | Revokes a pending invitation. | users.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/members` | Lists the members with their role assignments. | users.manage |  |  |
| DELETE | `/v1/workspaces/{workspace_id}/members/{id}` | Removes a member from the workspace together with their assignments. | users.manage |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/members/{id}` | Disables or re-enables a member. A disabled member loses access at once. | users.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/members/{id}/assignments` | Gives a member a role, for the whole workspace or one recipe, batch, vessel or area. | users.manage | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/members/{id}/assignments/{assignment_id}` | Removes a role assignment. | users.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/roles` | Lists the workspace's roles. | users.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/roles` | Creates a role from scratch. | users.manage | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/roles/{id}` | Deletes a role nobody holds; its pending invitations are revoked. `If-Match` is required. | users.manage |  | required |
| PATCH | `/v1/workspaces/{workspace_id}/roles/{id}` | Changes a role's name, landing screen or permissions. `If-Match` is required. | users.manage |  | required |
| POST | `/v1/workspaces/{workspace_id}/roles/{id}/copy` | Copies a role (preset or custom) under a new name. | users.manage | required |  |
| GET | `/v1/workspaces/{workspace_id}/shares` | Lists the shares of a Home workspace: every recipe or batch scope of a member and every open share invitation. Only a member with `users.manage` can read it. | users.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/shares` | Shares one recipe or batch with a friend (Home workspaces): a scoped invitation with the editor or viewer preset. | users.manage | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/shares/{id}` | Ends one share: removes the scope of the friend, or revokes the open invitation. A friend who then holds no assignment also leaves the workspace. Only a recipe or batch scope can go this way; a role for the whole workspace stays with the member routes. | users.manage |  |  |

## account deletion

Account deletion and restore during the grace period

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| DELETE | `/v1/me/deletion` | Cancels a pending request while its grace period remains open. |  |  |  |
| GET | `/v1/me/deletion` | Current deletion request. A null result means there is no request. |  |  |  |
| POST | `/v1/me/deletion` | Requests permanent account deletion after the configured grace period. |  | optional |  |

## api gaps

Contract-only operations for screen gaps

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/audit-entries` | Lists the audit entries of the workspace. The list is read-only. | workspace.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/recipes/{recipe_id}/style-fit` | Compares the stored results of a recipe with the ranges of a style. Uses the published version, or the draft if there is no published version. `style_id` must be the style declared on that recipe version; another style returns `404`. A missing stored calculation returns `404`. | recipe.view |  |  |

## approvals

Purchasing and sales documents that wait for a decision

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/trade/approvals` | Lists the purchasing and sales documents that the caller can decide. |  |  |  |

## auth

Sign-in with Apple, Google or an e-mail link

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| POST | `/v1/auth/apple` | Signs in with an Apple ID token. |  |  |  |
| POST | `/v1/auth/apple/callback` | Callback of Apple (`response_mode=form_post`). Answers `303` in every case. |  |  |  |
| POST | `/v1/auth/email/start` | Mails a sign-in link. Always `202`; whether the address is known never shows. |  |  |  |
| POST | `/v1/auth/email/verify` | Exchanges the mailed token for a session. The token works once. |  |  |  |
| POST | `/v1/auth/google` | Signs in with a Google ID token. |  |  |  |
| GET | `/v1/auth/google/callback` | Callback of Google (code in the query). Answers `303` in every case. |  |  |  |
| POST | `/v1/auth/nonce` | Opens a sign-in attempt: a single-use nonce (ADR-0009 rule 1.2). |  |  |  |
| GET | `/v1/auth/{provider}/start` | Starts a web sign-in with Apple or Google. Answers `303` to the provider authorize page. |  |  |  |

## batches

Batches, steps, actual amounts, measurements, the brew day package and the calendar

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/batch-costs` | Reports the litre cost of the completed batches and the batches far from their recipe median. | cost.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/batches` | Lists the batches of the workspace. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/batches` | Starts a batch from an approved or released recipe version and writes its steps. | batch.plan | required |  |
| POST | `/v1/workspaces/{workspace_id}/batches/{batch_id}/yeast-harvests` | Records a yeast harvest of a batch. The generation is the source generation plus one. | recipe.edit |  |  |
| DELETE | `/v1/workspaces/{workspace_id}/batches/{id}` | Deletes a batch (soft delete). Its open vessel occupancies end now. | batch.plan |  | required |
| GET | `/v1/workspaces/{workspace_id}/batches/{id}` | Reads a batch. | recipe.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/batches/{id}` | Changes the name, plan, volume or tasting note of a batch. A closed batch answers `409`. | batch.plan, batch.record |  | required |
| GET | `/v1/workspaces/{workspace_id}/batches/{id}/actuals` | Lists the actual amounts of a batch with plan and deviation. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/batches/{id}/actuals` | Records an ingredient that is not in the recipe. | batch.record | required |  |
| PUT | `/v1/workspaces/{workspace_id}/batches/{id}/actuals/{line_kind}/{line_id}` | Records the actual amount of a recipe line (create or replace). A deviation of 5 percent or more opens a deviation record (`ingredient_amount`). | batch.record |  |  |
| GET | `/v1/workspaces/{workspace_id}/batches/{id}/brew-day-package` | Reads the newest package of a batch. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/batches/{id}/brew-day-package` | Creates a signed brew day package for a batch. | batch.plan | required |  |
| GET | `/v1/workspaces/{workspace_id}/batches/{id}/calibration-suggestion` | Reads the calibration suggestion for the equipment of a batch, from the last 3 completed batches of that equipment. Less data gives `can_suggest` false with a reason, not an error. | recipe.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/batches/{id}/deviations` | Lists the deviation records of a batch. Business mode only. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/batches/{id}/deviations` | Opens a manual deviation and puts the batch on hold. A closed batch answers `409`. Business mode only. | batch.record | required |  |
| PATCH | `/v1/workspaces/{workspace_id}/batches/{id}/deviations/{deviation_id}` | Changes the status or the note of a deviation record. A resolved record cannot be reopened. A record that holds the batch closes only with a decision (`batchdeviation_decide`). Business mode only. | batch.record |  |  |
| POST | `/v1/workspaces/{workspace_id}/batches/{id}/deviations/{deviation_id}/decision` | Decides a deviation that holds the batch. `return` ends the hold: the batch continues at its stage, when no other open deviation holds it. `dispose` cancels the batch and empties its vessels; a batch with finished goods lots answers `409`. A decision is final. Business mode only. | release.approve |  |  |
| GET | `/v1/workspaces/{workspace_id}/batches/{id}/measurements` | Lists the measurements of a batch in time order. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/batches/{id}/measurements` | Sends measurements. An item with a known `id` is not stored again, so the client can repeat the request after a lost answer. An item that names a package is checked against the package. | batch.record |  |  |
| GET | `/v1/workspaces/{workspace_id}/batches/{id}/quality` | Reads the quality specification, laboratory results and release state of a batch. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/batches/{id}/quality/release` | Records the release decision of a batch. `held` and `rejected` need a reason. A current result with outcome `fail` blocks `released` (`409`), and so does a batch on hold. | batch.record | required |  |
| PUT | `/v1/workspaces/{workspace_id}/batches/{id}/quality/results/{parameter}` | Records a laboratory result. A new result for the same parameter supersedes the current one; the old result stays for audit. `outcome` compares the value with the recipe limit. The unit must be the unit of the parameter (`sg`, `%`, `IBU`, `SRM`, `pH`); the server does not convert it. `method` is `lab`, `in_house` (default) or `tasting`. | batch.record |  |  |
| GET | `/v1/workspaces/{workspace_id}/batches/{id}/steps` | Lists the steps of a batch in order. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/batches/{id}/steps` | Adds a step to the brew day of a batch. The recipe does not change. The later steps move one place and their planned times shift; a later step that already started answers `409`, and so does a closed batch. | batch.record | required |  |
| PUT | `/v1/workspaces/{workspace_id}/batches/{id}/steps/order` | Changes the order of the steps of a batch. The body names all steps. A list that does not match the steps of the batch answers `409` (`steps_changed`): read the steps again. A step that started keeps its place (`step_started`). The planned times follow the new order. | batch.record |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/batches/{id}/steps/{step_id}` | Records a step: start, end, status and input source. The newest write wins for each field. | batch.record |  | optional |
| GET | `/v1/workspaces/{workspace_id}/batches/{id}/summary` | Plan against actual for a batch: gravities, volume, alcohol, ingredient deviations, step times and the stage history. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/batches/{id}/transitions` | Moves a batch to its next stage, or cancels it. Other moves answer `409`. A batch on hold (`on_hold`) does not move: decide its deviation first (`batchdeviation_decide`). | batch.record |  | required |
| GET | `/v1/workspaces/{workspace_id}/brew-day-packages/{id}` | Reads one package. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/brew-day-packages/{id}/revoke` | Revokes a package. The server then rejects measurements that name it. The call is safe to repeat. | batch.plan |  |  |
| GET | `/v1/workspaces/{workspace_id}/calendar` | The calendar: batches with a planned brew day in a date range, and their steps. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/calendar/backward-plan` | Plans backward from the day the beer is ready: brew day, end of the fermentation and of the conditioning. The durations come from the fermentation profile of the recipe version. | recipe.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/equipment/{id}/calibration-suggestion` | Reads the calibration suggestion of an equipment profile, from its last 3 completed batches. Less data gives `can_suggest` false with a reason, not an error. | recipe.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/production/board` | Returns all active batches grouped by stage, with vessel, day count and next step. | recipe.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/production/today` | Lists open steps for batches planned on the selected production date. | recipe.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/recipes/{recipe_id}/quality-specs` | Lists the target ranges of a recipe, by parameter. All ranges are on one page. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/recipes/{recipe_id}/quality-specs` | Adds the target range of a parameter to a recipe. A second range for the same parameter is `409`. The range applies at once to all batches of the recipe. | release.approve | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/recipes/{recipe_id}/quality-specs/{id}` | Deletes a target range (soft delete). Results of the parameter then have the outcome `unknown` and do not block a release. While an open batch has a current result outside the range, the delete needs a `reason`. | release.approve |  | required |
| PATCH | `/v1/workspaces/{workspace_id}/recipes/{recipe_id}/quality-specs/{id}` | Changes the limits or the notes of a target range. The parameter does not change. The new range applies at once to all batches of the recipe; recorded release decisions stay. While an open batch has a current result outside the range, a change of a limit needs a `reason`. | release.approve |  | required |
| GET | `/v1/workspaces/{workspace_id}/tank-tour` | Reads the daily tank tour: for each vessel, the batch in it, its latest measurement, days in vessel and alerts. | recipe.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/today` | Reads the operator Today view: brew days, active batches, due tasks and unread notifications. | recipe.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/yeast-harvests` | Lists yeast harvests with their lineage. | recipe.view |  |  |

## billing

Web checkout, customer portal and billing state

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/billing` | Billing state: access, plan, seats, subscriptions and the live source. |  |  |  |
| POST | `/v1/billing/apple/sync` | Syncs a `StoreKit` 2 transaction after a purchase or a restore. The worker applies the change. | billing.manage | optional |  |
| POST | `/v1/billing/checkout` | Starts a web checkout (Paddle). Clients on iOS use `StoreKit` instead. | billing.manage | optional |  |
| POST | `/v1/billing/portal` | Opens a Paddle customer portal session for the web subscription of the workspace. | billing.manage |  |  |

## containers

Containers, scan codes, status changes, fills, recall and labels

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/cip-runs` | Lists CIP runs of a target in a time range, in creation order. | field.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/cip-runs` | Records a CIP run. A pass sets the status of each target container to clean. A repeated target id is stored once. | container.status | required |  |
| GET | `/v1/workspaces/{workspace_id}/containers` | Lists containers with the count of each status. | field.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/containers` | Creates many containers with serial numbers. Each container gets a scan code. The tokens are in the answer only. | container.manage | required |  |
| POST | `/v1/workspaces/{workspace_id}/containers/fill` | Fills containers from a packaging run line. The whole request fails with `409` when one container is dirty, in maintenance, retired, already filled or of another package type. | container.status | required |  |
| GET | `/v1/workspaces/{workspace_id}/containers/{id}` | Reads one container with its latest history. | field.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/containers/{id}` | Changes the card of a container: coupler, owner and day of purchase. The serial number and the size do not change. Fields: `connection_type`, `ownership`, `purchased_on`. | container.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/containers/{id}/maintenance` |  | field.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/containers/{id}/maintenance` |  | container.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/containers/{id}/maintenance/close` |  | container.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/containers/{id}/retire` | Retires a container for good. A retired container cannot be filled or changed. Repeat is safe. | container.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/containers/{id}/status` | Changes the status of one container from its detail page, without a scan. The same rules as a scan apply: the same status is a no-op, and a retired container does not change. | container.status |  |  |
| POST | `/v1/workspaces/{workspace_id}/labels` | Prints labels. Each target gets a new scan code whose token is in the QR code. The answer is one PDF with 24 labels on a page (A4 or US Letter by `paper`). Every call issues new codes. A reprint does not revoke earlier codes: retire a container to revoke its codes. | container.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/package-types` | Lists the system package types and the package types of the workspace. | field.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/package-types` | Creates a package type in the workspace. | container.manage | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/package-types/{id}` | Deletes a package type of the workspace (soft delete). Old packaging records keep it. A row with a container that is not retired, with a product card or with an open packaging run stays (`409`). | container.manage |  | required |
| PATCH | `/v1/workspaces/{workspace_id}/package-types/{id}` | Changes a package type of the workspace. A system row is read-only. The type and the volume of a row that a container, a packaging record or a product card uses do not change (`409`). | container.manage |  | required |
| POST | `/v1/workspaces/{workspace_id}/packaging-runs` | Opens a packaging run for a batch. `container_fill` then attaches to a run line. | container.status | required |  |
| GET | `/v1/workspaces/{workspace_id}/packaging-runs/{id}` | Reads a packaging run with its totals. | field.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/packaging-runs/{id}/lines` | Adds a line to a packaging run. The batch and the package type come from the run. | container.status | required |  |
| GET | `/v1/workspaces/{workspace_id}/recall/lots/{lot_id}/containers` | Recall query: the containers filled from a stock lot. A container matches when its last fill names the lot, or when its last fill line belongs to a batch that consumed the lot. Each container is listed once. | field.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/scan/resolve` | Resolves a scanned code to its target and the actions the caller may do. | field.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/scan/status` | Changes the status of the container that a scanned code points to. | container.status |  |  |
| POST | `/v1/workspaces/{workspace_id}/scan/status-batch` | Changes the status of many containers from many scans. Each code has its own result. A bad code does not stop the others. | container.status |  |  |

## dashboard-views

Saved dashboard and Today layouts, personal or shared with the workspace

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/dashboard-views` | Lists the saved views of the caller, by page, oldest first. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/dashboard-views` | Creates a personal saved view (not the default). Only Business mode edits the layout. |  | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/dashboard-views/{view_id}` | Deletes a personal saved view. Only Business mode edits the layout. |  |  | required |
| PATCH | `/v1/workspaces/{workspace_id}/dashboard-views/{view_id}` | Changes a personal saved view (merge patch). Only Business mode edits the layout. |  |  | required |

## devices

Devices: registration, pairing and the data address key

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/devices` | Lists the devices of the workspace. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/devices` | Registers a device and returns its key once. The key is part of the data address. | devices.manage |  |  |
| DELETE | `/v1/workspaces/{workspace_id}/devices/{id}` | Deletes a device (soft delete). Its data address stops working at once. | devices.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/devices/{id}` | Reads a device. | recipe.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/devices/{id}` | Changes the name, calibration or target (`null` unpairs). Clear the previous target explicitly when switching between a batch and a vessel. `If-Match` is optional: each reading also changes the version. | devices.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/devices/{id}/rotate-key` | Makes a new key and returns it once. The old key stops working at once. Needs the second step when the auth services run. | devices.manage |  |  |

## events

Live updates (SSE)

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{ws}/events` | Live updates of one workspace (SSE). |  |  |  |

## files

Attachments and scanned documents (direct upload to the object store)

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/attachments` | Lists completed attachments. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/attachments` | Creates an attachment record and returns the upload instructions. | batch.record | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/attachments/{id}` | Deletes an attachment (soft delete). | batch.record |  |  |
| GET | `/v1/workspaces/{workspace_id}/attachments/{id}` | Reads one attachment. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/attachments/{id}/complete` | Confirms that the bytes were uploaded; the stored object is checked first. | batch.record |  |  |
| GET | `/v1/workspaces/{workspace_id}/attachments/{id}/download` | Gives a short lived link to download the file. |  |  |  |
| GET | `/v1/workspaces/{workspace_id}/scanned-documents` | Lists completed scanned documents. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/scanned-documents` | Creates a scanned document record and returns the upload instructions. | batch.record | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/scanned-documents/{id}` | Deletes a scanned document (soft delete); refused under legal hold. | batch.record |  |  |
| GET | `/v1/workspaces/{workspace_id}/scanned-documents/{id}` | Reads one scanned document. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/scanned-documents/{id}/complete` | Confirms that the bytes were uploaded; the stored object is checked first. | batch.record |  |  |
| GET | `/v1/workspaces/{workspace_id}/scanned-documents/{id}/download` | Gives a short lived link to download the file. |  |  |  |

## import-export

Recipe import (BeerXML, BeerJSON, Brewfather) and data export jobs

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| POST | `/v1/workspaces/{workspace_id}/exports` | Queues an export. The full export (`scope` `workspace`) runs once in 24 hours for a user. | reports.export |  |  |
| GET | `/v1/workspaces/{workspace_id}/exports/{id}` | Reads an export job. A finished job carries a download link with its expiry time. | reports.export |  |  |
| POST | `/v1/workspaces/{workspace_id}/imports` | Uploads a recipe file and parses it (nothing is created yet). | recipe.edit |  |  |
| GET | `/v1/workspaces/{workspace_id}/imports/{id}` | Reads an uploaded import file. | recipe.edit |  |  |
| POST | `/v1/workspaces/{workspace_id}/imports/{id}/apply` | Creates the recipes of an uploaded file, with the mapping and the calculated values. | recipe.edit |  |  |
| GET | `/v1/workspaces/{workspace_id}/report-definitions` | Lists the report and dashboard definitions. | reports.export |  |  |
| POST | `/v1/workspaces/{workspace_id}/report-runs` | Starts a report run. | reports.export |  |  |
| GET | `/v1/workspaces/{workspace_id}/report-runs/{id}` | Returns a report run, with the download link or the dashboard widgets when it is done. | reports.export |  |  |

## library

Ingredient library, style guides, styles and mappings between guides

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/ingredients` | Lists the ingredients of the shared library and of the workspace. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/ingredients` | Adds an ingredient to the workspace. | recipe.edit | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/ingredients/{id}` | Deletes an ingredient of the workspace (soft delete). A shared library ingredient answers `403`. | recipe.edit |  | required |
| GET | `/v1/workspaces/{workspace_id}/ingredients/{id}` | Reads one ingredient with its detail. |  |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/ingredients/{id}` | Changes an ingredient of the workspace. A shared library ingredient answers `403`. | recipe.edit |  | required |
| GET | `/v1/workspaces/{workspace_id}/ingredients/{id}/substitutes` | Lists the hops that the data source of the library names as substitutes of an ingredient. A workspace ingredient has none. |  |  |  |
| GET | `/v1/workspaces/{workspace_id}/style-guides` | Lists the style guides. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/style-guides` | Creates an own style guide without styles. | recipe.edit |  |  |
| POST | `/v1/workspaces/{workspace_id}/style-guides/import` | Creates an own style guide from a `BeerJSON` file with `styles`. The names, the codes and the number ranges are kept. The description texts of the file are not stored. One bad style stops the full import (`422`, with the index of the style in the field path). | recipe.edit |  |  |
| DELETE | `/v1/workspaces/{workspace_id}/style-guides/{id}` | Deletes an own style guide and its styles (soft delete). A guide with a style that the draft or the approved version of a recipe uses stays (`409`). | recipe.edit |  | required |
| GET | `/v1/workspaces/{workspace_id}/style-guides/{id}` | Reads one style guide. |  |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/style-guides/{id}` | Changes the name or the year of an own style guide. A shared guide answers `403`. | recipe.edit |  | required |
| GET | `/v1/workspaces/{workspace_id}/style-guides/{id}/styles` | Lists the styles of one guide. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/style-guides/{id}/styles` | Adds a style to an own guide. A shared guide answers `403`. | recipe.edit |  |  |
| GET | `/v1/workspaces/{workspace_id}/style-mappings` | Lists the mappings between the styles of two guides. |  |  |  |
| GET | `/v1/workspaces/{workspace_id}/styles` | Lists styles of all guides. |  |  |  |
| DELETE | `/v1/workspaces/{workspace_id}/styles/{id}` | Deletes a style of an own guide (soft delete). A style that the draft or the approved version of a recipe uses stays (`409`). | recipe.edit |  | required |
| GET | `/v1/workspaces/{workspace_id}/styles/{id}` | Reads one style. |  |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/styles/{id}` | Changes a style of an own guide. A shared style answers `403`. | recipe.edit |  | required |

## me

The signed-in user: session, sessions, sign-in methods

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/me/identities` | The user's sign-in methods. |  |  |  |
| POST | `/v1/me/identities` | Links another sign-in method to the account. The session is replaced. |  |  |  |
| DELETE | `/v1/me/identities/{id}` | Removes a sign-in method. The last one stays; a sign-in in the last 10 minutes is needed. |  |  |  |
| GET | `/v1/me/passkeys` | Lists the user's passkeys. |  |  |  |
| POST | `/v1/me/passkeys/registration/finish` | Finishes a passkey registration. The new session carries the second step. | step-up |  |  |
| POST | `/v1/me/passkeys/registration/start` | Starts a passkey registration. Needs the second step (a passkey check when the user already has one, otherwise a sign-in in the last 10 minutes). | step-up |  |  |
| DELETE | `/v1/me/passkeys/{id}` | Removes a passkey. Needs the second step. | step-up |  |  |
| DELETE | `/v1/me/session` | Signs out of the current session. |  |  |  |
| GET | `/v1/me/session` | The current session, the user and the user's workspaces. |  |  |  |
| DELETE | `/v1/me/sessions` | Signs out everywhere, this session included. A shared device session cannot do this. |  |  |  |
| GET | `/v1/me/sessions` | The user's open sessions. |  |  |  |
| DELETE | `/v1/me/sessions/{id}` | Closes one of the user's sessions. A shared device session can close only itself. |  |  |  |
| POST | `/v1/me/step-up/finish` | Finishes the second step: writes `step_up_at` and replaces the session token. | step-up |  |  |
| POST | `/v1/me/step-up/start` | Starts the second step with a passkey. | step-up |  |  |

## meta

Definitions and client requirements

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/meta` | Product modules for one workspace. The caller must be an active workspace member. |  |  |  |
| GET | `/v1/meta/client-requirements` | Lowest supported client versions; readable before sign-in (ADR-0008 rule 8.3). |  |  |  |
| GET | `/v1/meta/fields` | Field definitions: limits, units, steps, modes and texts, from `common::catalog` (the one source the server validation also reads; ADR-0008 rule 7). |  |  |  |

## notifications

Notification inbox, preferences and alert rules

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/alert-rules` | The alert rules of the workspace. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/alert-rules` | Creates an alert rule. An escalation chain also requires `workspace.manage` and Business mode. The worker sends each step `after_minutes` after the alert, until a notification of the alert is approved, ignored or closed. | batch.record | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/alert-rules/{id}` | Deletes an alert rule. | batch.record |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/alert-rules/{id}` | Changes an alert rule. An escalation chain also requires `workspace.manage`; a chain with steps also requires Business mode. `If-Match` is optional; a stale version gives `412` with the current rule. | batch.record |  | optional |
| GET | `/v1/workspaces/{workspace_id}/me/notification-preferences` | The notification preferences of the caller. Defaults when nothing is saved. |  |  |  |
| PUT | `/v1/workspaces/{workspace_id}/me/notification-preferences` | Changes the notification preferences of the caller. |  |  |  |
| GET | `/v1/workspaces/{workspace_id}/notification-shifts` | The on-call shift windows of the workspace, oldest first. |  |  |  |
| PUT | `/v1/workspaces/{workspace_id}/notification-shifts` | Replaces the full list of on-call shift windows. A stored shift that is not in the list is deleted; a shift that an escalation step of a rule names cannot be deleted (`409`). Business mode only. `If-Match` must hold the list version of `notificationshift_list` (`428` without it, `412` with the current list when another write came first). | workspace.manage | required | required |
| GET | `/v1/workspaces/{workspace_id}/notifications` | The inbox of the caller, newest first. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/notifications/{id}/actions` | Approves, postpones or ignores a notification. |  |  |  |

## oauth

OAuth 2.1 authorization server, consent, connected apps (ADR-0015)

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/.well-known/oauth-authorization-server` | `GET /.well-known/oauth-authorization-server` (RFC 8414). |  |  |  |
| GET | `/.well-known/oauth-protected-resource/mcp` | `GET /.well-known/oauth-protected-resource/mcp` (RFC 9728). Write scopes are requested when needed, so the document lists the read scopes. |  |  |  |
| GET | `/.well-known/oauth-protected-resource/v1` | `GET /.well-known/oauth-protected-resource/v1` (RFC 9728), the open API. |  |  |  |
| GET | `/authorize` | `GET /authorize`: validates the request, stores it and sends the browser to the consent screen. Only the code flow with PKCE `S256` exists. |  |  |  |
| POST | `/register` | `POST /register` (RFC 7591) for clients that cannot use a metadata document. Only public clients register; registration gives no access by itself. |  |  |  |
| POST | `/revoke` | `POST /revoke` (RFC 7009). The answer is `200` for any token, known or not. |  |  |  |
| POST | `/token` | `POST /token`: authorization code exchange and refresh with rotation. |  |  |  |
| DELETE | `/v1/me/connected-apps` | `DELETE /v1/me/connected-apps`: remove every connection of the caller. |  |  |  |
| GET | `/v1/me/connected-apps` | `GET /v1/me/connected-apps`. |  |  |  |
| DELETE | `/v1/me/connected-apps/{grant_id}` | `DELETE /v1/me/connected-apps/{grant_id}`. |  |  |  |
| GET | `/v1/me/oauth/requests/{request}` | `GET /v1/me/oauth/requests/{request}`. |  |  |  |
| POST | `/v1/me/oauth/requests/{request}/decision` | `POST /v1/me/oauth/requests/{request}/decision`. |  |  |  |
| GET | `/v1/workspaces/{workspace_id}/agent-records` | `GET /v1/workspaces/{ws}/agent-records`: what the agents of the caller added through MCP in the last 30 days. A member sees only the records of their own agents. A draft leaves the list when it is no longer a draft. Each kind needs the read permission of its records. `403` when the caller has none of them. |  |  |  |
| GET | `/v1/workspaces/{workspace_id}/mcp` | `GET /v1/workspaces/{ws}/mcp`. | workspace.manage |  |  |
| PUT | `/v1/workspaces/{workspace_id}/mcp` | `PUT /v1/workspaces/{ws}/mcp`: an administrator of a Business workspace turns MCP on or off. Off closes every MCP grant of the workspace; on does not bring them back. | workspace.manage |  |  |

## recipe-templates

Built-in recipe templates to copy into a workspace

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/recipe-templates` | Lists the built-in recipe templates. | recipe.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/recipe-templates/{id}` | Reads a template with its content. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/recipe-templates/{id}/copy` | Copies a template into the workspace as a new recipe with a draft. | recipe.edit | required |  |

## recipes

Recipes, versions, folders, tags, favorites and the edit session

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/folders` | Lists the folders of the workspace. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/folders` | Creates a folder. | recipe.edit | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/folders/{id}` | Deletes an empty folder (soft delete). A folder with subfolders or recipes answers `409`. | recipe.edit |  | optional |
| PATCH | `/v1/workspaces/{workspace_id}/folders/{id}` | Renames or moves a folder. | recipe.edit |  | optional |
| GET | `/v1/workspaces/{workspace_id}/ingredients/{id}/recipes` | The recipes of the workspace whose current version uses the ingredient, by name. The current version is the approved one, or the draft when no version is approved. | recipe.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/recipe-reviews` | Lists the versions that wait for an approver (Business mode, E20): versions in review and approved versions that are not released. Oldest request first, at most 200. | recipe.approve |  |  |
| GET | `/v1/workspaces/{workspace_id}/recipe-versions/{id}` | Reads a version with its lines, snapshots and the calculation summary (`null` when the version has no fermentables or the calculation was not available). | recipe.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/recipe-versions/{id}` | Changes a draft. Arrays replace the lines of their section. A stale `If-Match` answers `412` with the current version and `conflicting_fields` (the fields of the patch that differ). | recipe.edit |  | required |
| POST | `/v1/workspaces/{workspace_id}/recipe-versions/{id}/adjust` | Previews a recipe adjusted to a target OG, IBU or colour (plan: Tarif editörü, Hedefle ayarlama). The engine changes only fermentable and hop amounts. Nothing is saved: send the lines in a patch to a draft (`recipe_version_update`) to keep them. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/recipe-versions/{id}/approve` | Approves a version in review (Business mode). TODO: state machine and storage (contract only). An invalid transition gives 409. | recipe.approve |  | required |
| POST | `/v1/workspaces/{workspace_id}/recipe-versions/{id}/calculate` | Calculates a version with the engine. A published version returns its stored summary; a draft is calculated now (its `calc_summary`, written when it is saved, is for lists). | recipe.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/recipe-versions/{id}/calculation-explanation` | Explains how the calculated values of a recipe version were derived. A published version returns the stored explanation; a draft is recalculated, as in `recipe_version_calculate`. | recipe.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/recipe-versions/{id}/compare/{other_id}` | Compares two versions (of the same recipe or of two recipes): header fields, lines by name, and the calculation summaries. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/recipe-versions/{id}/cost` | Calculates the cost of a recipe version with the engine batch cost: FIFO stock lots, the last purchase price for the part that the stock does not cover, cost per litre of the batch volume. | cost.view |  |  |
| PUT | `/v1/workspaces/{workspace_id}/recipe-versions/{id}/fermentation-profile` | Copies a saved fermentation profile into a recipe draft, or removes it (`profile_id: null`). The step times are stored in days. A profile without steps answers `422`. A version that is not a draft answers `409`. The calculation summary of the draft is made again. | recipe.edit |  | required |
| POST | `/v1/workspaces/{workspace_id}/recipe-versions/{id}/publish` | Publishes a draft: refreshes the equipment snapshot, calculates, stores the summary and makes the version immutable. Home mode needs `recipe.edit`; Business mode needs `recipe.approve`. TODO: the review steps of Business mode (submit, review, reject) come in stage 6. | recipe.edit | required | required |
| POST | `/v1/workspaces/{workspace_id}/recipe-versions/{id}/reject` | Rejects a version in review with a reason (Business mode). TODO: state machine and storage (contract only). An invalid transition gives 409. | recipe.approve |  | required |
| POST | `/v1/workspaces/{workspace_id}/recipe-versions/{id}/release` | Releases an approved version (Business mode). TODO: state machine and storage (contract only). An invalid transition gives 409. | recipe.approve |  | required |
| POST | `/v1/workspaces/{workspace_id}/recipe-versions/{id}/scale` | Previews a recipe scaled to a new batch volume and, optionally, to another equipment profile (formuller/07 §4). The engine scales the lines: in `target` mode mash grain by `r·η0/η1`, then the OG and the IBU of the source recipe are reached with the target equipment; in `ratio` mode every line by `r`. Nothing is saved: send the lines in a patch to a draft to keep them. TODO: rounding of small amounts (07 §4.3), salts by the mash and sparge water volumes, acid and yeast packs recalculated (07 §4.1) come with the scaling screen. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/recipe-versions/{id}/submit-review` | Submits a draft for review (Business mode). TODO: state machine and storage (contract only). An invalid transition gives 409. | recipe.edit |  | required |
| GET | `/v1/workspaces/{workspace_id}/recipes` | Lists the recipes of the workspace. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/recipes` | Creates a recipe with its first draft. | recipe.edit | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/recipes/{id}` | Deletes a recipe (soft delete). Batches that use its versions keep their data. | recipe.edit |  | required |
| GET | `/v1/workspaces/{workspace_id}/recipes/{id}` | Reads a recipe. | recipe.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/recipes/{id}` | Changes the name, folder, notes or lock of a recipe. | recipe.edit |  | required |
| DELETE | `/v1/workspaces/{workspace_id}/recipes/{id}/edit-session` | Releases the edit session of the caller. The call is safe to repeat. | recipe.edit |  |  |
| GET | `/v1/workspaces/{workspace_id}/recipes/{id}/edit-session` | Reads the edit session (soft lock) of a recipe. The answer is `null` when nobody holds it. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/recipes/{id}/edit-session` | Starts an edit session (takes the soft lock). Another user who holds it gets `409` with the holder in `current`, unless `take_over` is true. | recipe.edit |  |  |
| PUT | `/v1/workspaces/{workspace_id}/recipes/{id}/edit-session` | Extends the edit session of the caller (heartbeat). Use it about every 30 seconds. | recipe.edit |  |  |
| DELETE | `/v1/workspaces/{workspace_id}/recipes/{id}/favorite` | Removes the favorite mark of the caller. The call is safe to repeat. | recipe.view |  |  |
| PUT | `/v1/workspaces/{workspace_id}/recipes/{id}/favorite` | Marks a recipe as favorite for the caller. The call is safe to repeat. | recipe.view |  |  |
| DELETE | `/v1/workspaces/{workspace_id}/recipes/{id}/tags/{tag_id}` | Removes a tag from a recipe. The call is safe to repeat. | recipe.edit |  |  |
| PUT | `/v1/workspaces/{workspace_id}/recipes/{id}/tags/{tag_id}` | Puts a tag on a recipe. The call is safe to repeat. | recipe.edit |  |  |
| GET | `/v1/workspaces/{workspace_id}/recipes/{id}/versions` | Lists the versions of a recipe, newest first (header only, no lines). | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/recipes/{id}/versions` | Starts a new draft that copies a published version. | recipe.edit | required |  |
| GET | `/v1/workspaces/{workspace_id}/tags` | Lists the tags of the workspace. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/tags` | Creates a tag. | recipe.edit | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/tags/{id}` | Deletes a tag (soft delete) and removes it from the recipes. | recipe.edit |  | optional |
| PATCH | `/v1/workspaces/{workspace_id}/tags/{id}` | Renames a tag or changes its color. | recipe.edit |  | optional |

## search

Global search over the records of a workspace

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/search` | Searches the records of the workspace that the caller may read. A type without the right gives no hits; a caller who may read no type at all gets 403. |  |  |  |

## settings

Equipment, profiles, vessels, workspace and user settings (last writer wins for each field, with a change history)

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/carbonation-profiles` | Lists records: Carbonation profile: method and target CO2 volumes | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/carbonation-profiles` | Creates a record: Carbonation profile: method and target CO2 volumes | settings.equipment | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/carbonation-profiles/{id}` | Deletes a record (soft delete; the history can restore it) | settings.equipment |  | optional |
| GET | `/v1/workspaces/{workspace_id}/carbonation-profiles/{id}` | Reads one record | recipe.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/carbonation-profiles/{id}` | Changes fields of a record (merge patch). Last writer wins for each field; `If-Match` is optional | settings.equipment |  | optional |
| GET | `/v1/workspaces/{workspace_id}/carbonation-profiles/{id}/history` | Change history of a record, newest first. `previous_value` holds the replaced values of the changed fields | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/carbonation-profiles/{id}/history/{history_id}/restore` | Writes the values of a history row back (a new change with its own history row) | settings.equipment |  |  |
| GET | `/v1/workspaces/{workspace_id}/equipment` | Lists records: Equipment profile: volumes, losses, efficiency, altitude and hop utilization | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/equipment` | Creates a record: Equipment profile: volumes, losses, efficiency, altitude and hop utilization | settings.equipment | required |  |
| POST | `/v1/workspaces/{workspace_id}/equipment/wizard` | Creates an equipment record from the answers of the equipment wizard. The boil volume is the engine pre-boil volume (spec 05 §5.2); a missing boil time, boil-off, trub or cooling answer takes the default | settings.equipment | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/equipment/{id}` | Deletes a record (soft delete; the history can restore it) | settings.equipment |  | optional |
| GET | `/v1/workspaces/{workspace_id}/equipment/{id}` | Reads one record | recipe.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/equipment/{id}` | Changes fields of a record (merge patch). Last writer wins for each field; `If-Match` is optional | settings.equipment |  | optional |
| POST | `/v1/workspaces/{workspace_id}/equipment/{id}/calibration-proposal` | Proposes a new efficiency from measured results of past batches (the engine calculates the yields). Changes nothing | settings.equipment |  |  |
| GET | `/v1/workspaces/{workspace_id}/equipment/{id}/history` | Change history of a record, newest first. `previous_value` holds the replaced values of the changed fields | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/equipment/{id}/history/{history_id}/restore` | Writes the values of a history row back (a new change with its own history row) | settings.equipment |  |  |
| GET | `/v1/workspaces/{workspace_id}/fermentation-profiles` | Lists records: Fermentation profile with its temperature steps | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/fermentation-profiles` | Creates a record: Fermentation profile with its temperature steps | settings.equipment | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/fermentation-profiles/{id}` | Deletes a record (soft delete; the history can restore it) | settings.equipment |  | optional |
| GET | `/v1/workspaces/{workspace_id}/fermentation-profiles/{id}` | Reads one record | recipe.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/fermentation-profiles/{id}` | Changes fields of a record (merge patch). Last writer wins for each field; `If-Match` is optional | settings.equipment |  | optional |
| GET | `/v1/workspaces/{workspace_id}/fermentation-profiles/{id}/history` | Change history of a record, newest first. `previous_value` holds the replaced values of the changed fields | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/fermentation-profiles/{id}/history/{history_id}/restore` | Writes the values of a history row back (a new change with its own history row) | settings.equipment |  |  |
| GET | `/v1/workspaces/{workspace_id}/mash-profiles` | Lists records: Mash profile with its steps | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/mash-profiles` | Creates a record: Mash profile with its steps | settings.equipment | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/mash-profiles/{id}` | Deletes a record (soft delete; the history can restore it) | settings.equipment |  | optional |
| GET | `/v1/workspaces/{workspace_id}/mash-profiles/{id}` | Reads one record | recipe.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/mash-profiles/{id}` | Changes fields of a record (merge patch). Last writer wins for each field; `If-Match` is optional | settings.equipment |  | optional |
| GET | `/v1/workspaces/{workspace_id}/mash-profiles/{id}/history` | Change history of a record, newest first. `previous_value` holds the replaced values of the changed fields | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/mash-profiles/{id}/history/{history_id}/restore` | Writes the values of a history row back (a new change with its own history row) | settings.equipment |  |  |
| GET | `/v1/workspaces/{workspace_id}/me/settings` | Reads the user settings of the caller |  |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/me/settings` | Changes keys of the user settings of the caller (merge patch; `null` removes a key). Last writer wins for each key |  |  | optional |
| GET | `/v1/workspaces/{workspace_id}/me/settings/history` | Change history of the user settings of the caller, newest first |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/me/settings/history/{history_id}/restore` | Writes the keys of a history row back into the user settings of the caller |  |  |  |
| GET | `/v1/workspaces/{workspace_id}/settings` | Reads the workspace settings |  |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/settings` | Changes keys of the workspace settings (merge patch; `null` removes a key). Last writer wins for each key | workspace.manage |  | optional |
| GET | `/v1/workspaces/{workspace_id}/settings/history` | Change history of the workspace settings, newest first |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/settings/history/{history_id}/restore` | Writes the keys of a history row back into the workspace settings | workspace.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/vessels` | Lists records: Vessel (fermenter, kettle, keg store, ...) as Home mode uses it | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/vessels` | Creates a record: Vessel (fermenter, kettle, keg store, ...) as Home mode uses it | settings.equipment | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/vessels/{id}` | Deletes a record (soft delete; the history can restore it) | settings.equipment |  | optional |
| GET | `/v1/workspaces/{workspace_id}/vessels/{id}` | Reads one record | recipe.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/vessels/{id}` | Changes fields of a record (merge patch). Last writer wins for each field; `If-Match` is optional | settings.equipment |  | optional |
| GET | `/v1/workspaces/{workspace_id}/vessels/{id}/history` | Change history of a record, newest first. `previous_value` holds the replaced values of the changed fields | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/vessels/{id}/history/{history_id}/restore` | Writes the values of a history row back (a new change with its own history row) | settings.equipment |  |  |
| POST | `/v1/workspaces/{workspace_id}/vessels/{id}/placements` | Records the first placement of a batch: from `occurred_at`, the empty and clean vessel holds the volume of the batch. | batch.record | required |  |
| POST | `/v1/workspaces/{workspace_id}/vessels/{id}/transfers` | Records a transfer, split or merge, with an optional loss. | batch.record | required |  |
| GET | `/v1/workspaces/{workspace_id}/water-profiles` | Lists records: Source or target water profile; `source_document_id` links the lab water analysis report (a scanned document) | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/water-profiles` | Creates a record: Source or target water profile; `source_document_id` links the lab water analysis report (a scanned document) | settings.equipment | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/water-profiles/{id}` | Deletes a record (soft delete; the history can restore it) | settings.equipment |  | optional |
| GET | `/v1/workspaces/{workspace_id}/water-profiles/{id}` | Reads one record | recipe.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/water-profiles/{id}` | Changes fields of a record (merge patch). Last writer wins for each field; `If-Match` is optional | settings.equipment |  | optional |
| GET | `/v1/workspaces/{workspace_id}/water-profiles/{id}/history` | Change history of a record, newest first. `previous_value` holds the replaced values of the changed fields | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/water-profiles/{id}/history/{history_id}/restore` | Writes the values of a history row back (a new change with its own history row) | settings.equipment |  |  |

## shared-devices

Shared device mode: devices, member PINs, user switching

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| POST | `/v1/shared-devices/{id}/lock` | Locks the device: the signed-in member's session ends at once. |  |  |  |
| GET | `/v1/shared-devices/{id}/members` | The tiles of the device: members who have a PIN. |  |  |  |
| POST | `/v1/shared-devices/{id}/switch` | A member steps up to the device: PIN in, user session out. |  |  |  |
| PUT | `/v1/workspaces/{ws}/me/pin` | Sets (or replaces) the caller's own PIN. Replacing clears a lock. |  |  |  |
| DELETE | `/v1/workspaces/{ws}/members/{member}/pin` | Clears a member's PIN (forgotten PIN, lock): the member sets a new one. | devices.manage |  |  |
| GET | `/v1/workspaces/{ws}/shared-devices` | Lists the workspace's shared devices. | devices.manage |  |  |
| POST | `/v1/workspaces/{ws}/shared-devices` | Opens shared device mode for a device. Needs `devices.manage` and the second step. | devices.manage; step-up |  |  |
| DELETE | `/v1/workspaces/{ws}/shared-devices/{id}` | Revokes a device: its key stops working and its sessions close. | devices.manage |  |  |
| POST | `/v1/workspaces/{ws}/shared-devices/{id}/rotate-key` | Replaces the device key. Needs `devices.manage` and the second step; the device's open session closes. | devices.manage; step-up |  |  |

## stock

Stock lots, the movement ledger, goods receipt, count, deduction for a batch and the shopping list

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| POST | `/v1/workspaces/{workspace_id}/batches/{id}/stock-deduction` | Deducts the actual amounts of a batch from stock. Each ingredient is taken from the oldest lots first (best-before day, then receipt day); a lot that the actual record names comes first. The call is safe to repeat: it deducts only what the earlier calls did not deduct. A shortage goes to the last lot, which then shows a `negative_stock` warning. | stock.move | required |  |
| GET | `/v1/workspaces/{workspace_id}/ingredient-barcodes/{gtin}` | Finds the ingredient of a barcode. An unknown code, or a code of a deleted ingredient, answers `404`. | recipe.view |  |  |
| PUT | `/v1/workspaces/{workspace_id}/ingredient-barcodes/{gtin}` | Links a barcode to an ingredient of the workspace or of the shared library. A code that has another ingredient moves to the new one. | stock.move |  |  |
| GET | `/v1/workspaces/{workspace_id}/shopping-list` | Lists the shopping list. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/shopping-list/from-recipe` | Builds shopping list items from a recipe version: the amounts of the recipe (scaled to the batch volume) minus the stock on hand. An item for the same ingredient, unit and recipe version that is still open gets a new amount, so the call is safe to repeat. | stock.move | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/shopping-list/{id}` | Removes an item from the list (soft delete). | stock.move |  | required |
| PATCH | `/v1/workspaces/{workspace_id}/shopping-list/{id}` | Ticks off an item or changes its amount. | stock.move |  | required |
| POST | `/v1/workspaces/{workspace_id}/stock/corrections` | Corrects stock in one transaction: writes the movement and stores the link to a scanned document. Repeating the same key returns the first result. | stock.move | required |  |
| GET | `/v1/workspaces/{workspace_id}/stock/lots` | Lists the stock lots of the workspace. | recipe.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/stock/lots/{id}` | Reads one lot. | recipe.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/stock/lots/{id}` | Changes the supplier, best-before day, cost or notes of a lot. The amount changes only with a movement. | stock.move |  | required |
| POST | `/v1/workspaces/{workspace_id}/stock/lots/{id}/movements` | Writes a movement on a lot: `receive`, `consume`, `adjust` or `count`. The answer carries a `negative_stock` warning when the lot is below zero afterwards. | stock.move | required |  |
| GET | `/v1/workspaces/{workspace_id}/stock/lots/{lot_id}/trace` | Traces a stock lot: the ledger rows, the batches that consumed it and the containers that it reached. Needs `recipe.view` and `field.view`. | recipe.view, field.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/stock/movements` | Lists the ledger rows. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/stock/receipts` | Receives goods: finds or creates the lot (ingredient and lot code) and writes a `receive` row. | stock.move | required |  |
| GET | `/v1/workspaces/{workspace_id}/stock/totals` | Totals for each ingredient and unit, calculated from the ledger rows. An ingredient below zero gets a `negative_stock` warning. | recipe.view |  |  |

## subscription

Trial, entitlement and subscriptions

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{ws}/subscription` | Subscription state of the workspace (trial, entitlement, subscriptions). |  |  |  |

## support

Support requests of the customer

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/support/access-history` | The grants and the operations of the support team in the workspace. | support.grant |  |  |
| POST | `/v1/workspaces/{workspace_id}/support/grants` | Gives support access to the content of the workspace. | support.grant | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/support/grants/{id}` | Revokes a grant. The access stops at once. | support.grant |  |  |
| GET | `/v1/workspaces/{workspace_id}/support/requests` | The requests that the caller opened, newest first. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/support/requests` | Opens a support request with its first message. |  | required |  |
| GET | `/v1/workspaces/{workspace_id}/support/requests/{id}` | A request with its messages. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/support/requests/{id}/messages` | Adds a message. A request that was answered or resolved opens again. A closed request takes no message: the customer opens a new request that continues the old one. |  | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/support/requests/{id}/messages/{message_id}` | Retracts a message of the caller. The comment in the Issue is deleted. |  |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/support/requests/{id}/messages/{message_id}` | Edits a message of the caller. The comment in the Issue changes too. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/support/requests/{id}/resolve` | The customer marks a request as resolved. The Issue closes. |  |  |  |

## system

Service status and version

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/healthz` | Liveness probe (unversioned). |  |  |  |
| GET | `/readyz` | Readiness probe (unversioned): the database must answer. |  |  |  |
| GET | `/v1/version` | Reports the API and engine versions. |  |  |  |

## tank plan

Vessel occupancy over days and planned placements

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/tank-plan` | Reads the tank plan: the vessels, the actual and planned occupancies, the cleanings and the conflicts. | recipe.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/vessels/{id}/planned-placements` | Plans a batch for a vessel. An overlap with another entry is allowed; `tank_plan_get` reports it as a conflict. | batch.plan | required |  |
| DELETE | `/v1/workspaces/{workspace_id}/vessels/{id}/planned-placements/{occupancy_id}` | Removes a planned placement. An actual occupancy cannot be removed here. | batch.plan |  |  |

## tools

Calculators and water tools on the engine (no recipe needed)

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| POST | `/v1/workspaces/{workspace_id}/tools/acid-adjust` | Acid amount for a mash and a sparge target pH. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/alcohol` | Alcohol by volume and by weight from OG and FG. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/backsweeten` | Backsweetening tool: the agent volume and its weight. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/blend` | `Blend` — a blend of tanks or batches: volume-weighted ABV, IBU, SRM, CO2 and extract. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/blend-to-target` | Volume of a second component that brings the blend to a target value. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/carbonation` | Priming sugar by agent, keg pressure and the residual CO2. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/cask-conditioning` | `CaskConditioning`: priming sugar from remaining extract, finings dose and days. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/decoction-volume` | Mash volume to pull and boil for a decoction step. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/diastatic-check` | The grain bill weight-average diastatic power and the self-conversion check. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/dilution` | Dilutes a batch with water or with wort of another gravity. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/fermentation-schedule` | `FermentationSchedule`: ramp durations, lagering suggestion and the default trigger offset. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/fermentation-track` | `TrackFermentation`: forecast, trigger, progress and FG stability from one batch's readings. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/gravity-convert` | Converts a gravity reading between SG, degrees Plato and degrees Brix. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/hydrometer-correct` | Corrects a hydrometer reading for the sample temperature. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/infusion-amount` | Amount of infusion water for a step. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/infusion-temp` | Temperature of the infusion water for a step. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/ispindel-calibrate` | Fits the iSpindel angle -> SG polynomial (`SG = Σ c_i·angle^i`). |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/ispindel-convert` | Converts iSpindel angles to SG with a stored calibration. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/keg-priming` | Sugar for natural carbonation of a keg, with pressures and warnings. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/label-energy` | EU 1169/2011 label energy and nutrition per 100 mL, and the declaration that applies. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/landed-price` | Lot unit price including the shipping share, at stock acceptance. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/malt-analysis` | Malt lab sheet to recipe potential and colour. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/mash-schedule` | The whole mash schedule: per-step water, temperatures and decoction volumes. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/mead-nutrients` | Mead tool: yeast amount, rehydration, the TOSNA/TiOSNA nutrient programme and YAN. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/no-chill-ibu` | `NoChillIbu`: the base IBU and the IBU with the no-chill extra standing time. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/profile-describe` | `DescribeProfile`: the derived figures of one ion profile (alkalinity, hardness, RA, the sulfate/chloride ratio and balance, the suggested colour range). |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/profile-match` | Best salt additions for a target water profile. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/profile-tool` | `ProfileTool`: mix the base and dilution water, then the best salt additions for the target. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/refractometer-fermenting` | Refractometer reading of fermenting wort (with a known OG) to the current gravity. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/refractometer-unfermented` | Refractometer reading of unfermented wort to original gravity. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/sparge-plan` | A batch sparge plan: the drain and add steps in order. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/spunding` | Spunding: closing gravity, valve setting and warnings for a tank. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/strike-temp` | Strike water temperature for a mash step. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/tax-report` | Regulatory tax report for one period: taxable volume per line, tax per line and the total. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/tilt-calibrate` | Fits the Tilt bias correction (`SG_flat = slope·SG_tilt + offset_sg`). |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/tilt-convert` | Applies a Tilt bias correction to raw readings. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/total-water` | Total brewing water for a recipe kind. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/water-calculate` | Water screen: ion profiles, mash figures and the mash pH, for one set of source waters and salts. It needs no recipe. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/wine-stabilizers` | Wine tool: recommended free SO2, potassium metabisulfite and sorbate. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/tools/yeast-reuse` | Harvested-yeast reuse: cells needed, slurry density, viability and the slurry volume. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/yeast-starters/calculate` | Yeast starter plan: viability, cells needed and the step plan with DME mass. The engine (`YeastService.PitchPlan`) does the maths; the API loads the yeast and the recipe version values and maps the answer. | recipe.view |  |  |

## trade

Trade master data: items, warehouses, finished products

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/trade/accounting/exports` |  | accounting.export |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/accounting/exports` |  | accounting.export |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/accounting/exports/{id}` |  | accounting.export |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/accounting/exports/{id}/file` |  | accounting.export |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/accounting/mappings/{kind}` |  | accounting.export |  |  |
| PUT | `/v1/workspaces/{workspace_id}/trade/accounting/mappings/{kind}` |  | accounting.export |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/checklist-events` | Reports an event and opens the tasks of its triggers. The server reports `keg_wash` itself when a CIP run on containers is saved. | checklists.view | required |  |
| GET | `/v1/workspaces/{workspace_id}/trade/checklist-runs` | Lists the filled checklists. Without the manage right: the own ones. | checklists.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/checklist-runs` | Starts a checklist. It keeps the instruction version that is approved now. | checklists.view | required |  |
| GET | `/v1/workspaces/{workspace_id}/trade/checklist-runs/{id}` | Reads a filled checklist. | checklists.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/checklist-runs/{id}/answers` | Saves answers. Steps that are not in the body keep their answer. | checklists.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/checklist-runs/{id}/status` | Completes or abandons a checklist. `422` names each required step without an answer. | checklists.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/checklist-tasks` | Lists the tasks. Without the manage right: the own ones and the open ones for anybody. | checklists.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/checklist-tasks/{id}` | Reads a task. | checklists.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/checklist-tasks/{id}/status` | Skips a task that nobody started. | checklists.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/checklist-templates` | Lists the checklist templates. | checklists.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/checklist-templates` | Creates a checklist template. | checklists.manage | required |  |
| GET | `/v1/workspaces/{workspace_id}/trade/checklist-templates/{id}` | Reads a checklist template. | checklists.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/checklist-templates/{id}` | Changes a template. `steps` replaces all steps. An inactive template opens no tasks. | checklists.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/checklist-triggers` | Lists the triggers. | checklists.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/checklist-triggers` | Creates a trigger. A schedule opens its first task at once. | checklists.manage | required |  |
| GET | `/v1/workspaces/{workspace_id}/trade/checklist-triggers/{id}` | Reads a trigger. | checklists.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/checklist-triggers/{id}` | Changes a trigger. A new time or `active` replaces its open task that nobody started. | checklists.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/complaints` |  | complaints.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/complaints` |  | complaints.create |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/complaints/report` |  | complaints.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/complaints/{id}` |  | complaints.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/complaints/{id}` |  | complaints.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/complaints/{id}/compensation` |  | complaints.manage |  | required |
| POST | `/v1/workspaces/{workspace_id}/trade/complaints/{id}/deviation` |  | complaints.manage |  | required |
| POST | `/v1/workspaces/{workspace_id}/trade/complaints/{id}/status` |  | complaints.manage |  | required |
| GET | `/v1/workspaces/{workspace_id}/trade/customer-returns` |  | complaints.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/customer-returns` |  | complaints.return |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/customer-returns/{id}` |  | complaints.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/customer-returns/{id}` |  | complaints.return |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/customer-returns/{id}/cancel` |  | complaints.return |  | required |
| POST | `/v1/workspaces/{workspace_id}/trade/customer-returns/{id}/compensation` |  | complaints.manage |  | required |
| POST | `/v1/workspaces/{workspace_id}/trade/customer-returns/{id}/decisions` |  | complaints.manage |  | required |
| POST | `/v1/workspaces/{workspace_id}/trade/customer-returns/{id}/receive` |  | complaints.return |  | required |
| GET | `/v1/workspaces/{workspace_id}/trade/customer-visits` |  | sales.manage |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/customer-visits/{id}` |  | sales.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/customers` |  | sales.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/customers` |  | sales.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/customers/import` |  | sales.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/customers/{id}` |  | sales.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/customers/{id}` |  | sales.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/customers/{id}/delivery-points` |  | sales.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/customers/{id}/delivery-points` |  | sales.manage |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/customers/{id}/delivery-points/{point_id}` |  | sales.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/customers/{id}/keg-statement` |  | field.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/customers/{id}/keg-statement/pdf` |  | field.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/customers/{id}/keg-statement/xlsx` |  | field.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/customers/{id}/order-templates` |  | sales.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/customers/{id}/order-templates` |  | sales.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/customers/{id}/prices` |  | sales.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/customers/{id}/visits` |  | sales.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/finished-lots` |  | packaging.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/finished-lots` |  | packaging.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/finished-lots/{id}` |  | packaging.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/finished-lots/{id}` |  | packaging.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/finished-lots/{id}/adjustments` |  | packaging.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/finished-lots/{id}/status` |  | packaging.view |  | required |
| GET | `/v1/workspaces/{workspace_id}/trade/finished-products` |  | sales.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/finished-products` |  | packaging.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/finished-products/{id}` |  | sales.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/finished-products/{id}` |  | packaging.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/finished-stock` |  | packaging.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/keg-balances` |  | field.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/keg-losses` |  | field.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/keg-losses` |  | container.status |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/keg-losses/{id}/decision` |  | workspace.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/keg-positions` |  | field.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/keg-returns` |  | container.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/keg-settings` |  | field.view |  |  |
| PUT | `/v1/workspaces/{workspace_id}/trade/keg-settings` |  | workspace.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/kegs/import` |  | container.manage |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/order-templates/{id}` |  | sales.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/order-templates/{id}/orders` |  | sales.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/packaging-orders` |  | packaging.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/packaging-orders` |  | packaging.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/packaging-orders/{id}` |  | packaging.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/packaging-orders/{id}/status` |  | packaging.manage |  | required |
| GET | `/v1/workspaces/{workspace_id}/trade/planning/affected-orders` |  | planning.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/planning/board` |  | planning.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/planning/brew-suggestions` |  | planning.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/planning/brew-suggestions/accept` |  | planning.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/planning/demand` |  | planning.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/planning/earliest-delivery` |  | planning.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/planning/products/{product_id}` |  | planning.view |  |  |
| PUT | `/v1/workspaces/{workspace_id}/trade/planning/products/{product_id}/minimum` |  | planning.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/planning/purchase-request` |  | planning.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/planning/standing-orders` |  | planning.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/planning/standing-orders` |  | planning.manage |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/planning/standing-orders/{id}` |  | planning.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/price-lists` |  | sales.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/price-lists` |  | workspace.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/price-lists/{id}` |  | sales.manage |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/price-lists/{id}` |  | workspace.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/purchase-approval-settings` |  | purchasing.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/purchase-approval-settings` |  | workspace.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/purchase-items` |  | purchasing.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/purchase-items` |  | purchasing.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/purchase-items/{id}` |  | purchasing.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/purchase-items/{id}` |  | purchasing.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/purchase-items/{id}/prices` |  | cost.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/purchase-orders` |  | purchasing.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/purchase-orders` |  | purchasing.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/purchase-orders/{id}` |  | purchasing.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/purchase-orders/{id}` |  | purchasing.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/purchase-orders/{id}/decision` |  | purchasing.approve |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/purchase-orders/{id}/pdf` |  | purchasing.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/purchase-orders/{id}/status` |  | purchasing.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/purchase-requests` |  | purchasing.request |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/purchase-requests` |  | purchasing.request |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/purchase-requests/{id}` |  | purchasing.request |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/purchase-requests/{id}` |  | purchasing.request |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/purchase-requests/{id}/decision` |  | purchasing.approve |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/purchase-requests/{id}/orders` |  | purchasing.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/purchase-requests/{id}/status` |  | purchasing.request |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/receipts` |  | purchasing.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/receipts` |  | stock.move |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/receipts/{id}` |  | purchasing.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/receipts/{id}/reversals` |  | stock.move |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/receiving/open-orders` |  | purchasing.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/reorder-suggestions` |  | purchasing.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/reports/deliveries` |  | sales.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/reports/dormant-customers` |  | sales.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/reports/sales` |  | sales.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/sales-orders` |  | sales.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/sales-orders` |  | sales.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/sales-orders/{id}` |  | sales.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/sales-orders/{id}` |  | sales.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/sales-orders/{id}/decision` |  | sales.approve |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/sales-orders/{id}/repeat` |  | sales.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/sales-orders/{id}/status` |  | sales.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/service/calendar` |  | service.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/service/cleaning-plans` |  | service.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/service/cleaning-plans` |  | service.manage |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/service/cleaning-plans/{id}` |  | service.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/service/cleaning-plans/{id}/cleanings` |  | service.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/service/customers/{customer_id}/history` |  | service.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/service/equipment` |  | service.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/service/equipment` |  | service.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/service/equipment/{id}` |  | service.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/service/equipment/{id}` |  | service.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/service/equipment/{id}/assign` |  | service.manage |  | required |
| POST | `/v1/workspaces/{workspace_id}/trade/service/equipment/{id}/return` |  | service.manage |  | required |
| GET | `/v1/workspaces/{workspace_id}/trade/service/tickets` |  | service.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/service/tickets` |  | service.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/service/tickets/{id}` |  | service.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/service/tickets/{id}` |  | service.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/service/tickets/{id}/status` |  | service.manage |  | required |
| GET | `/v1/workspaces/{workspace_id}/trade/service/visits` |  | service.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/service/visits` |  | service.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/service/visits/{id}` |  | service.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/service/visits/{id}` |  | service.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/service/visits/{id}/signature` |  | service.manage |  | required |
| GET | `/v1/workspaces/{workspace_id}/trade/shipments` |  | sales.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/shipments` |  | delivery.perform |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/shipments/{id}` |  | sales.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/shipments/{id}` |  | delivery.perform |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/shipments/{id}/close` |  | delivery.perform |  |  |
| DELETE | `/v1/workspaces/{workspace_id}/trade/shipments/{id}/kegs/{container_id}` |  | delivery.perform |  |  |
| DELETE | `/v1/workspaces/{workspace_id}/trade/shipments/{id}/loads/{load_id}` |  | delivery.perform |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/shipments/{id}/status` |  | delivery.perform |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/shipments/{id}/stops/{stop_id}/delivery` |  | delivery.perform |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/shipments/{id}/stops/{stop_id}/kegs` |  | delivery.perform |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/shipments/{id}/stops/{stop_id}/loads` |  | delivery.perform |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/shippable-orders` |  | delivery.perform |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/supplier-documents` |  | purchasing.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/suppliers` |  | purchasing.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/suppliers` |  | purchasing.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/suppliers/{id}` |  | purchasing.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/suppliers/{id}` |  | purchasing.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/suppliers/{id}/documents` |  | purchasing.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/suppliers/{id}/documents` |  | purchasing.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/suppliers/{id}/performance` |  | purchasing.view |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/suppliers/{id}/prices` |  | cost.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/suppliers/{id}/prices` |  | purchasing.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/vehicles` |  | sales.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/vehicles` |  | delivery.perform |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/vehicles/{id}` |  | delivery.perform |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/warehouses` |  | purchasing.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/warehouses` |  | warehouse.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/warehouses/{id}` |  | purchasing.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/warehouses/{id}` |  | warehouse.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/work-instructions` | Lists the instructions. | checklists.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/work-instructions` | Creates an instruction and its first draft. | checklists.manage | required |  |
| GET | `/v1/workspaces/{workspace_id}/trade/work-instructions/{id}` | Reads an instruction. | checklists.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/work-instructions/{id}` | Changes the code, the title, the description or `active`. The text changes in a version. | checklists.manage |  |  |
| GET | `/v1/workspaces/{workspace_id}/trade/work-instructions/{id}/versions` | Lists the versions of an instruction. Without the manage right the drafts are left out. | checklists.view |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/work-instructions/{id}/versions` | Writes a new draft. An instruction has one draft at a time. | checklists.manage | required |  |
| GET | `/v1/workspaces/{workspace_id}/trade/work-instructions/{id}/versions/{version_id}` | Reads a version, also the archived one that a finished checklist used. | checklists.view |  |  |
| PATCH | `/v1/workspaces/{workspace_id}/trade/work-instructions/{id}/versions/{version_id}` | Changes the text of a draft. | checklists.manage |  |  |
| POST | `/v1/workspaces/{workspace_id}/trade/work-instructions/{id}/versions/{version_id}/status` | Approves a draft or archives the approved version. | checklists.manage |  |  |

## trash

Recently deleted records (30 days) and their restore

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| GET | `/v1/workspaces/{workspace_id}/trash` | Lists the records deleted in the last 30 days that the caller may restore. |  |  |  |
| POST | `/v1/workspaces/{workspace_id}/trash/{kind}/{id}/restore` | Restores a deleted record within 30 days of its deletion. |  |  |  |

## workspaces

Workspaces

| Yöntem | Yol | Açıklama | Yetki / ek adım | Idempotency-Key | If-Match |
|---|---|---|---|---|---|
| POST | `/v1/workspaces` | Opens a workspace; the caller becomes its first member with the administrator role. |  |  |  |
| GET | `/v1/workspaces/{workspace_id}/mode` | Shows the workspace mode, and the members and shared devices that a mode change concerns. | workspace.manage |  |  |
| PUT | `/v1/workspaces/{workspace_id}/mode` | Changes the workspace mode. Needs `workspace.manage` and the second step. Nothing is deleted: Business records are hidden in Home and come back with Business. A request for the current mode changes nothing and succeeds, also with a stale `If-Match`, so a retry is safe. | workspace.manage; step-up |  | required |

## Ortak hata kodları

OpenAPI ErrorCode enum:

- `malformed_request`
- `unauthenticated`
- `forbidden`
- `step_up_required`
- `entitlement_required`
- `module_disabled`
- `not_found`
- `conflict`
- `idempotency_in_progress`
- `version_mismatch`
- `payload_too_large`
- `unsupported_media_type`
- `validation_failed`
- `idempotency_mismatch`
- `calculation_failed`
- `upgrade_required`
- `precondition_required`
- `rate_limited`
- `internal`
- `unavailable`
- `billing_unavailable`

Hata gövdesi RFC 9457 ProblemDetails biçimindedir. Zorunlu alanlar: type, title, status, code. İsteğe bağlı alanlar: current, errors, request_id. request_id açıklaması: Request id (`X-Request-Id`).

## Ortak ve operasyonel başlıklar

| Başlık | Kullanım |
|---|---|
| `ETag` | Strong entity tag: the record version (yanıt başlığı) |
| `Idempotency-Key` | Client generated key (ADR-0008 rule 6); with it, the server replays the first answer for 24 hours (bazı operasyonlarda zorunlu, bazılarında isteğe bağlı) |
| `If-Match` | Version `ETag` of the rule (bazı operasyonlarda zorunlu, bazılarında isteğe bağlı) |
| `If-None-Match` | Version `ETag` the client holds (isteğe bağlı) |
| `Last-Event-ID` | Last event id the client saw; the server replays what followed (one hour) (isteğe bağlı) |
| `Location` | Web app address (yanıt başlığı) |
| `Retry-After` | Seconds to wait before retrying (yanıt başlığı) |
| `Set-Cookie` | `__Host-session` (on success) and the cleared `__Host-oauth_state` (yanıt başlığı) |
| `X-Device-Key` | The device key (zorunlu) |
| `X-Request-Id` | Request id (`X-Request-Id`). (yanıt başlığı) |
