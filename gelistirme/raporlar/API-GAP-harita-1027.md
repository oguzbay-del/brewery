# API-GAP iş dağıtım haritası (#1027)

Tarih: 2026-12-06. Kaynak: GitHub canlı issue, PR ve yorumları; `origin/main` (`ef28543b`) üzerindeki `sozlesme/openapi/openapi.json`, `sozlesme/openapi/SCREEN_ENDPOINT_GAPS.md` ve `sunucu/crates/api/src/*.rs`. Her iddianın yanında kaynağı (issue, PR veya `main`) yazılıdır. Bu rapor issue gövdesini değiştirmez; hiçbir şey merge edilmedi.

## 1. Ortak kurallar ve sahip onayları

- 19 öneri issue'sunun (#991–#1009) her birinde sahip onayı var: "Owner onayladı. Sözleşme işi bu issue üzerinden ilerleyecek; uygulama ayrı PR ile yapılır." (2026-12-04 yorumları, #991–#1009).
- #1027 gövdesi: yalnız `sozlesme/openapi/openapi.json` değişir, batch başına bir PR, `class:c`, merge yok (#1027 gövdesi).
- Sahip kararı 2026-12-06 (#1027 yorumu): Seçenek A. Batch A–E ve #1033 `assigned-chatgpt` ile ChatGPT/Codex döngüsüne verildi. `openapi.json` Rust koddan üretildiği için (`sozlesme/scripts/gen.sh`) batch PR'ı handler, annotation ve TS tiplerini de içerir. Açık sorularda varsayım PR gövdesinde `## Assumptions` altına yazılır; C yollarında varsayım yok, soru Claude'a gider (#1027 yorumu, 2026-12-06 09:33).
- Sözleşme PR'ları (ilk tur) beşi de merge edildi: A #1029, B #1028, C #1031, D #1030, E #1032 (PR kayıtları, 2026-12-04).
- İkinci tur (handler ve test) PR'ları merge edildi: E #1064, B #1065, C #1066, D #1067 (PR kayıtları, 2026-12-06). Batch A için ikinci tur PR'ı yok.
- Şu an açık API-GAP PR'ı yok. Açık PR'lar: #1071, #1070, #1069, #1057, #1053; hiçbiri API-GAP batch'i değil (`pulls?state=open`, 2026-12-06).

## 2. Ortak (paylaşılan) dosyalar

Bu dosyalara her batch dokunur. CLAUDE.md › Paralel geliştirme kuralı gereği ortak sözleşme dosyalarına dokunan PR'lar tek tek merge edilir.

| Dosya | Dokunan batch'ler (kaynak) |
|---|---|
| `sozlesme/openapi/openapi.json` | A, B, C, D, E (#1028–#1032, #1064, #1065, #1067) |
| `sozlesme/istemci/typescript/src/schema.d.ts` | A, B, C, D, E (#1028–#1032, #1064, #1065, #1067) |
| `sozlesme/openapi/SCREEN_ENDPOINT_GAPS.md` | B, D (#1065, #1067) |
| `belgeler/api-ozet.md` | D, E (#1064, #1067) |
| `sunucu/crates/api/src/batches.rs` | A (tank tour), B (kalite), C (maya, pano, sapma) (#1028, #1029, #1031, #1065, #1066) |
| `sunucu/crates/api/src/stock.rs` | A (lot izi), B (stok düzeltme) (#1028, #1029) |
| `sunucu/crates/api/src/recipes.rs` | A (hesap açıklaması), E (tarif inceleme) (#1029, #1032) |
| `sunucu/crates/api/src/lib.rs`, `modules.rs` | A, D (#1029, #1030) |

Sonuç: `batches.rs` A, B ve C arasında çakışma noktasıdır. Bu üç batch aynı anda değişirse sırayla merge edilmelidir.

## 3. Batch haritası

Durum sütunu `main` kodundan okunmuştur: **served** = rota bağlı ve gerçek mantık var; **stub (rota yok)** = yalnız sözleşme, handler 503 döner, rota bağlı değil; **stub (rota var)** = rota bağlı, 503 döner.

### Batch A: `claude/api-a` (#991–#994)

Etiket: `assigned-claude`, `status:in-progress` (#991–#994). Sözleşme PR #1029 merge edildi. İkinci tur PR yok.

| Issue | Ekran | İşlem (main) | İzin (main) | Durum (main) |
|---|---|---|---|---|
| #991 | E50 | `lot_trace_get` GET `/stock/lots/{lot_id}/trace` | `recipe.view` | stub (rota yok), `stock.rs` |
| #992 | E51 | `recipe_version_calculation_explain` GET `/recipe-versions/{id}/calculation-explanation` | `recipe.view` | stub (rota yok), `recipes.rs` |
| #993 | E45 | `tank_tour_get` GET `/tank-tour` | `recipe.view` | stub (rota yok), `batches.rs` |
| #994 | E56 | `dashboardview_list/create/update/delete` `/dashboard-views[/{view_id}]` | `none` | stub (rota yok), `dashboard_views.rs` |

Sahip olunan dosyalar: `sunucu/crates/api/src/stock.rs`, `recipes.rs`, `batches.rs`, `dashboard_views.rs`, `lib.rs`, `modules.rs` ve ortak dosyalar (#1029).
Bağımlılık: #992 hesap motoru (Rust engine) ve `formuller/` test vektörü ister (#992 Acceptance). #994 workspace paylaşımlı görünüm izni açık (#994 Permission).
Engel: etiketli engel yok. İlerleme yok: dört handler da stub (main).

### Batch B: `claude/api-b` (#995–#998)

Sözleşme PR #1028, handler PR #1065 merge edildi.

| Issue | Ekran | İşlem (main) | İzin (main) | Durum (main) |
|---|---|---|---|---|
| #995 | E21 | `batchquality_get`, `batchquality_result_put`, `batchquality_release` `/batches/{id}/quality...` | `recipe.view`, `batch.record`, `batch.record` | stub (rota yok), `batches.rs` — **blocked** |
| #996 | E05 | `stock_correction_create` POST `/stock/corrections` | `stock.move` | stub (rota yok), `stock.rs` — **blocked** |
| #997 | E19 | `today_get` GET `/today` | `recipe.view` | **served**, test `tests/w2_operator_today.rs` (#1065); gap satırı E19 Covered (main) |
| #998 | E22 | `cip_log_create`, `cip_log_list`, `packagingrun_get`, `packagingrun_create` | `container.status` / `field.view` | stub (rota yok), `containers.rs` — **blocked** |

Sahip olunan dosyalar: `sunucu/crates/api/src/batches.rs`, `stock.rs`, `containers.rs`, `notifications.rs`, `tests/w2_operator_today.rs` ve ortak dosyalar (#1028, #1065).
Bağımlılık: #995 göç 0014'teki tarif kapsamlı spesifikasyon ve lab sonucu tablolarına dayanır (#995 yorumu, 2026-12-06).

### Batch C: `claude/api-c` (#999–#1002)

Sözleşme PR #1031, handler PR #1066 merge edildi.

| Issue | Ekran | İşlem (main) | İzin (main) | Durum (main) |
|---|---|---|---|---|
| #999 | E25 | `yeast_harvest_create` POST `/batches/{batch_id}/yeast-harvests`; `yeast_harvest_list` GET `/yeast-harvests` | `recipe.edit`; `recipe.view` | list **served** (#1066); create stub (rota yok) — kısmen engelli |
| #1000 | E09 | `production_board_get` GET `/production/board` | `recipe.view` | stub (rota yok), `batches.rs` — **blocked** |
| #1001 | E43 | `batchdeviation_list` GET; `batchdeviation_create` POST; `batchdeviation_update` PATCH | `recipe.view`; `batch.record` | list **served** (#1066); create/update stub — kısmen engelli |
| #1002 | E26 | `report_definition_list`, `report_run_create`, `report_run_get` | `reports.export` | stub (rota yok), `import_export.rs` — **blocked** |

Sahip olunan dosyalar: `sunucu/crates/api/src/batches.rs`, `import_export.rs`, `tests/batches.rs` ve ortak dosyalar (#1031, #1066).
Bağımlılık: #999 için `yeast_harvest_pitch` eklenmedi (öneride isteğe bağlı; #1027 yorumu, Batch C update). #1000, #1003 (tank transferi) ile ilgilidir: pano, birden çok tanka bölünmüş batch'i nasıl gösterecek sorusu açık (#1000 yorumu).

### Batch D: `claude/api-d` (#1003–#1006)

Etiket: `assigned-claude`, `status:in-progress`. Sözleşme PR #1030, handler PR #1067 merge edildi.

| Issue | Ekran | İşlem (main) | İzin (main) | Durum (main) |
|---|---|---|---|---|
| #1003 | E39 | `vessels_transfer` POST `/vessels/{id}/transfers` | `batch.record` | **served** (transfer, split); `merge` türü `not_supported_yet` (`api_gaps.rs`); gap satırı E39 Partial (main) |
| #1004 | E10 | `onboarding_get`, `onboarding_update`, `onboarding_complete` `/v1/me/onboarding...` | `none` | stub (rota yok), `api_gaps.rs` |
| #1005 | E38 | `style_fit_get` GET `/recipes/{recipe_id}/style-fit` | `recipe.view` | **served** (#1067); gap satırı E38 Existing (main) |
| #1006 | E42 | `audit_list` GET `/audit-entries` | `workspace.manage` | stub (rota yok); gap satırı E42 Contract only (main) |

Sahip olunan dosyalar: `sunucu/crates/api/src/api_gaps.rs`, `lib.rs`, `modules.rs`, `tests/recipes.rs`, `tests/vessel_transfers.rs` ve ortak dosyalar (#1030, #1067).
Bağımlılık: E39'da harman soyu, kayıp, ilk doluluk ve temizlik zamanı açık (gap satırı E39, main). `vessels_transfer_list` (isteğe bağlı) yok (main).
Engel: etiketli engel yok.

### Batch E: `claude/api-e` (#1007–#1009)

Sözleşme PR #1032, düzeltme PR #1064 merge edildi.

| Issue | Ekran | İşlem (main) | İzin (main) | Durum (main) |
|---|---|---|---|---|
| #1007 | E57 | `notificationshift_list` GET, `notificationshift_put` PUT `/notification-shifts`; `AlertRule.escalation` alanı | `none` / `workspace.manage`; alertrule yazma `batch.record` | stub (rota var, 503); escalation yazımı `workspace.manage` ister ve `not_supported_yet` döner (#1064) — kısmen engelli |
| #1008 | E13 | `yeast_starter_calculate` POST `/yeast-starters/calculate` | `recipe.view` | stub (rota var, 503), `tools.rs` — **blocked** |
| #1009 | E20 | `recipe_version_submit_review`, `_approve`, `_reject`, `_release` | `recipe.edit`; `recipe.approve` | stub (rota var, 503), `recipes.rs`; gap satırı E20 Stub route — **blocked** |

Sahip olunan dosyalar: `sunucu/crates/api/src/notifications.rs`, `recipes.rs`, `tools.rs`, `tests/notifications.rs` ve ortak dosyalar (#1032, #1064).
Bağımlılık: #1008 hesap motoru girdisi ve `formuller/` spesifikasyonu ister (#1008 Acceptance). #1009 göç ve `recipe.approve` rol matrisi ister (#1009 Acceptance). `recipe_version_review_history` (isteğe bağlı) yok (main; #1027 yorumu, Batch E update).

## 4. Engelli işler ve nedenleri

Tüm engeller sahip veya Claude kararı bekler. Engelleyen issue, işin kendi issue'sudur; karar sorusu o issue'daki Codex `escalate` yorumundadır. Hepsi C sınıfı yoldur; varsayımla ilerlenemez (#1027 yorumu, 2026-12-06).

| Issue | Ekran | Batch | Engel (kaynak) |
|---|---|---|---|
| #995 | E21 | B | Spesifikasyonu olmayan eski sonuç için `pass` değeri; yöntem ve sapma bağı alanları; sonucu geçersiz kılma kuralı; release izni ve onay şartı (#995 yorumu, PR #1065) |
| #996 | E05 | B | Stok defterinde taranmış belge bağı yok; aynı workspace bağı onayı; yüklenmemiş veya legal hold altındaki belge; geçmiş hareketi geri alma ve lot geri yükleme kapsamı (#996 yorumu, PR #1065) |
| #998 | E22 | B | Çok hedefli CIP kaydı depolaması; başarısız CIP'in dolumu engellemesi; planlı paketleme run depolaması; `container_fill` satır kimliği; çok satırlı eski run okuma (#998 yorumu, PR #1065) |
| #1000 | E09 | C | Birden çok tanka bölünmüş batch'in panoda gösterimi; `next_step` ve vade verisinin kaynağı (#1000 yorumu, PR #1066) |
| #1002 | E26 | C | İlk rapor tanımları, girdileri ve biçimleri; rapor işinin tanım kimliğini ve pano sonucunu saklaması (#1002 yorumu, PR #1066) |
| #1008 | E13 | E | Sözleşme açık hedef hücre sayısı ister, motor `PitchPlan` talebi wort ve pitch rate'ten türetir; tarifte onaylı pitch rate kaynağı yok (#1008 yorumu, PR #1064) |
| #1009 | E20 | E | Sözleşme `released/rejected` ister; veritabanı `draft/in_review/approved/archived` ve değişmez onaylı sürüm tutar; durum modeli, göç ve eski `publish` geçişi onayı (#1009 yorumu, PR #1064) |

Etiketi `in-progress` olan ama kısmen engelli işler:

- #999 E25: create işlemi için suş ve kaynak nesil tanımı; yazma izni, viability girdisi, nesil sınırı, Home opt-in (#999 yorumu, PR #1066).
- #1001 E43: create/update için durum depolama, ölçüm geçmişi, izinler, not; liste için mod kapısı (#1001 yorumu, PR #1066).
- #1007 E57: kalıcı vardiya ve escalation teslimi; depolama modeli, `role_code` eşlemesi, escalation çalıştırma kuralı (#1007 yorumu, PR #1064).

## 5. Çelişkiler (issue ile main arasında)

1. **Kapsam:** #1027 gövdesi "yalnız `openapi.json`, başka dosya yok" der. Sahip kararı (06.12) ve tüm PR'lar Rust kaynağı ve TS tiplerini de değiştirir (#1027 yorumları; #1028–#1032 dosya listeleri). Gövde güncellenmedi; geçerli kural 06.12 sahip kararıdır.
2. **#1027 "Status" bölümü eski:** gövde "No batch PR is open yet" der; beş sözleşme PR'ı ve dört handler PR'ı merge edildi (PR kayıtları).
3. **Atama etiketi:** sahip kararı (06.12) A–E'yi `assigned-chatgpt` yaptı. #991–#994 ve #1003–#1006 hâlâ `assigned-claude` etiketli (issue etiketleri).
4. **`SCREEN_ENDPOINT_GAPS.md` eski:** E05, E09, E10, E13, E21, E22, E25, E26, E43, E50, E51, E56, E57 satırları "No ... contract/operation" der; işlemler `main`'deki `openapi.json`'da vardır (main). E25 "Missing" der, ama `yeast_harvest_list` served (main, #1066).
5. **#991 izni:** öneri `recipe.view` + `field.view` der; `main`'de `x-permission` yalnız `recipe.view` (main; Codex incelemesi, #1027 yorumu).
6. **#1007 izni:** öneri escalation yazımı için `workspace.manage` der; `alertrule_create/update` `x-permission` hâlâ `batch.record`. Kod escalation varsa ayrıca `workspace.manage` ister (#1064; main `notifications.rs`). Sözleşme meta verisi bunu göstermez.
7. **#999 izni:** öneri `batch.edit` der; bu izin yok, `main` `recipe.edit` kullanır. Karar #999'da açık (#1027 yorumu, Batch C update).
8. **#1000 modülü:** öneri `x-module: production` der; `main`'de `production_board_get` `core` modülündedir (main).
9. **Rota bağlı stub'lar:** #1027 sözleşme-only der. `main`'de rota bağlı 503 dönen işlemler var: `notificationshift_list/put`, `yeast_starter_calculate`, dört tarif inceleme işlemi (main; Codex incelemesi, #1027 yorumu).
10. **DURUM.md eksik:** `gelistirme/DURUM.md` merge listesinde yalnız A, D, C (#1029, #1030, #1031) var; #1028, #1032 ve #1064–#1067 yok (main).

## 6. Özet sayılar

- Batch: 5 (A–E), issue: 19, `main`'de tanımlı işlem: 39; eksik isteğe bağlı işlem: 3 (`yeast_harvest_pitch`, `vessels_transfer_list`, `recipe_version_review_history`).
- Served işlem: 5 (`today_get`, `yeast_harvest_list`, `batchdeviation_list`, `vessels_transfer`, `style_fit_get`).
- Engelli issue: 7 (#995, #996, #998, #1000, #1002, #1008, #1009); kısmen engelli: 3 (#999, #1001, #1007).
