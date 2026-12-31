# #2260: web acceptance check

Date: 2026-12-31. Scope: web only. iPad and iPhone are the work of a different session.

## Result

- No screen in this report is accepted. Full evidence is not available.
- The check fixed four small defects. Each gap that stays open is in the table below.
- `belgeler/URUN-EKRAN-MATRISI.md` is not changed. A different session edits it. The proposed text is at the end.

## Method

- Screenshots came from the mock cases in `web/e2e/visual/screens/`, in Turkish, in Chromium.
- E22, E23, E26, E31, E47 and E58 were checked at 1280 px. E22, E23, E26, E31 and E47 were also checked at 400 px.
- E14 and E17 were checked at 1280 px. The E14 screenshot shows the start state only. The E14 preview was compared from the source code.
- Each screen was compared with its panel in `arayuz/demleme-arayuz-konsepti.html`.
- The check did not use a real server, a real device or a visual baseline.

## Fixed defects

| Screen | Defect | Test |
| --- | --- | --- |
| E22 | A CIP run with steps showed as one row. The steps of the server did not show. | `screens/e22/E22Route.test.tsx` |
| E47 | A water addition had no name. A misc amount had no unit. | `screens/e47/E47Route.test.tsx` |
| E26 | The metrics heading showed with no content before the first report run. | `screens/e26/E26Screen.test.tsx` |
| E58 | The visual report opened `/settings` only. The mode screen `/settings/mode` had no visual case. | `e2e/visual/screens/settings.ts` |

## Product points of the issue

| Point | State on web |
| --- | --- |
| E26 | Open. The server has one definition: `production-summary`. A regulatory definition is not available. |
| E58 | The mode change screen works with `workspace_mode_get` and `workspace_mode_set` (decision K77). |
| E22 | The CIP form and the packaging form are on the screen. The steps now show. |
| E23 | A status change without a scan is on the keg detail. |
| E31 | Goods receipt and count are on the screen. Barcode entry is not on web. The concept shows barcode entry on iPhone. |
| E47 | Target equipment, scale mode and apply to a draft are on the screen (#2082). |
| E44 | Decision K78: do not add a required-field rule before an expert review. No code change. |

## Second pass: closed web gaps (no new server API)

The product points and the first table show the state before this pass. This section replaces them where they differ.

| Screen | Closed | Test |
| --- | --- | --- |
| E14 | Target equipment choice (`ApplyRecipe.equipment_id`). Figures of the source file. | `imports/ImportScreen.test.tsx` |
| E17 | The lot filter uses the ingredient name. The mock case is a hop with a substitute. | `inventory/InventoryReadView.test.tsx`, visual case E17 |
| E22 | The CIP form records steps. Duration, units of time and temperature, operator name. | `screens/e22/E22Route.test.tsx` |
| E23 | Keg detail shows the content lot, fill date, last cleaning and user names. | `containers/ContainersScreen.test.tsx` |
| E26 | Links to lot traceability (from the stock list) and the cost report. | `screens/e26/E26Route.test.tsx` |
| E31 | Goods receipt has best-before date, supplier and unit cost. Home mode asks no lot code. | `stock/receiving/ReceiptDetails.test.tsx` |
| E47 | Hop amounts in g. OG, IBU, colour and total water before and after. | `screens/e47/E47Route.test.tsx` |

## Open gaps (not fixed)

| Screen | Gap against the concept panel | Needs |
| --- | --- | --- |
| E14 | No "keep the original targets" choice. No "your equipment" column in the compare table. No unit conversion note. | `import_apply` with a scaling option. A preview calculation for the target equipment. Source units in `ImportPreview`. |
| E17 | No "add to recipe" action. | No new API. Web work in the recipe line editor (amount, use and time of the new line). |
| E22 | No packaging run list. No verifier name. No release data. No unit for the concentration. | List operation for packaging runs. Verifier and release fields. A concentration unit in the contract. |
| E23 | The list has no lot and no last scan. No next service date. | Lot code and last scan in `container_list`. A service date field. |
| E26 | No efficiency or cost metrics, no chart, no tank use, no regulatory draft. | Server report definitions. |
| E31 | No barcode entry, location or certificate scan on web. | A location field and a certificate upload for a receipt. The concept shows barcode entry on iPhone. |
| E47 | No "how" column. "Apply" writes the draft, not a new version. | A reason for each line in the `recipe_version_scale` answer. A product check for the new version. |
| E58 | No switches for the features that Home mode can turn on. | Server operation to set these features. |

Second pass checks: `typecheck`, `lint`, `format:check`, `check:tokens` pass. `npm test`: 2732 tests pass.
Product e2e, related specs: 110 pass. Visual `screen-report` for E14, E17, E22, E23, E26, E31, E47: pass.

## Test results

The results after the merge of `origin/main` (`dfeaeb67`):

- `npm run typecheck`, `lint`, `format:check`, `check:tokens`: pass.
- `npm test`: 338 files, 2647 tests pass.
- Product e2e on port 4591: 424 tests pass, 2 fail. The 2 `consent-route` cases use the fixed port 4173. They pass on port 4173.
- Visual report, `screen-report` cases for the screens of this report: 51 pass.

## Proposed matrix text

Keep each platform cell and the "Test / görsel" cell as it is. Add this text at the start of the evidence cell. Write it in Turkish, as the matrix is in Turkish.

| Screen | Text to add |
| --- | --- |
| E14 | **Web kontrolü 2026-12-31 (#2260):** konsept karşılaştırması yapıldı; hedef ekipman, hedefleri koru ve kaynak/sonuç tablosu eksik. Kabul edilmedi. |
| E17 | **Web kontrolü 2026-12-31 (#2260):** "tarife ekle" eksik; lot süzgeci malzeme kimliği istiyor. Kabul edilmedi. |
| E22 | **Web kontrolü 2026-12-31 (#2260):** CIP adımları gösteriliyor; ambalaj kaydı listesi, onaylayan ve serbest bırakma eksik. Kabul edilmedi. |
| E23 | **Web kontrolü 2026-12-31 (#2260):** taramasız durum değişikliği var; lot, son tarama ve kullanıcı adı eksik. Kabul edilmedi. |
| E26 | **Web kontrolü 2026-12-31 (#2260):** yalnız `production-summary`; mevzuat ve pano tanımları eksik. Kabul edilmedi. |
| E31 | **Web kontrolü 2026-12-31 (#2260):** mal kabulde son kullanma, tedarikçi ve birim maliyet eksik. Kabul edilmedi. |
| E44 | **Web kontrolü 2026-12-31 (#2260):** K78: uzman doğrulamasından önce zorunlu alan kuralı yok. |
| E47 | **Web kontrolü 2026-12-31 (#2260):** hedef ekipman, ölçek modu ve taslağa uygulama var; "nasıl" sütunu ve önce/sonra değerleri eksik. Kabul edilmedi. |
| E58 | **Web kontrolü 2026-12-31 (#2260):** `/settings/mode` görsel rapora eklendi (K77); Ev modunda açılabilen özellik anahtarları eksik. Kabul edilmedi. |
