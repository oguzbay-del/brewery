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

## Open gaps (not fixed)

| Screen | Gap against the concept panel | Needs |
| --- | --- | --- |
| E14 | No target equipment choice. No "keep the original targets" choice. No compare table of source and result. No unit conversion note. | Web work for equipment (`ApplyRecipe.equipment_id` exists). The other points were not checked against the server. |
| E17 | No "add to recipe" action. The lot filter asks for an ingredient identifier. The substitute list was not checked on screen: the mock case is a malt. | Web work. A hop mock case. |
| E22 | No packaging run list. No operator and verifier names. No release data. The CIP form does not record steps. Duration shows "—". The columns show no units. | Server operation for the list. Web work for the other points. |
| E23 | The list has no lot and no last scan. The detail has no fill date, last cleaning, next service or user name. | Server data: the contract gives identifiers only for lot and user. |
| E26 | No efficiency or cost metrics, no chart, no tank use, no regulatory draft. No links to lot trace and cost reports. | Server report definitions. |
| E31 | Goods receipt has no best-before date, supplier or unit cost. The contract `Receipt` accepts these fields. Home mode shows the lot code. | Web work. |
| E47 | No "how" column. No OG, IBU, colour or water totals before and after. "Apply" writes the draft, not a new version. Hop amounts show in kg. | Server data and a product check. |
| E58 | No switches for the features that Home mode can turn on (yeast, lot tracking, batch cost). The module list on `/settings` is read only. | Server operation. A search of the contract found none. |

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
