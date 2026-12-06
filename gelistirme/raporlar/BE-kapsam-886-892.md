# Backend teslim kapsamı: BE-02 – BE-08 (#886 – #892)

Tarih: 2026-12-06. Taban: `origin/main` `61d6122d`. Sahip kararı (06.12.2026): backend işi yazılı kapsamdan sonra başlar. Bu belge kapsamdır; kod, issue ve etiket değiştirilmedi.

Kaynak gösterimi: `dosya:satır` (main), `#N yorum <id>` (issue yorumu), `ops` = `sozlesme/openapi/openapi.json` içindeki `operationId` (309 işlem). Kod yolları `sunucu/crates/` altındadır. Göçler `sunucu/migrations/` altındadır; en yüksek numara `0259` (`0259_denetim_oauth_sutunlari.sql`), `0260` BE-04'e ayrıldı (#888 yorum 7433591749).

Durum terimleri: **served** = rota bağlı, gerçek mantık; **stub** = handler 503 / `contract_only()` / `not_served()` döner.

## 0. Kapsanan issue'lar

| Issue | Paket | Etiket (canlı) | Not |
|---|---|---|---|
| #886 | BE-02 Tarif ve hesap motoru | assigned-chatgpt, status:blocked, class:c | |
| #887 | BE-03 Demleme günü, fermantasyon, üretim | assigned-chatgpt, status:blocked, loop:needs-owner, class:c | |
| #888 | BE-04 PostgreSQL, göç, RLS | assigned-chatgpt, status:blocked, class:c | |
| #889 | BE-05 Kimlik, yetki, güvenlik | assigned-chatgpt, status:blocked, class:c | |
| #890 | BE-06 Faturalama ve abonelik | assigned-chatgpt, status:blocked, class:c | |
| #891 | BE-07 Bildirim, olay, worker | assigned-claude, status:in-progress, class:c | Issue var (görevde "olmayabilir" denmişti). |
| #892 | BE-08 IoT, depolama, entegrasyon | assigned-chatgpt, status:blocked, class:c | |

Açık PR'lar (#1076, #1071, #1070, #1069, #1057) bu yedi paketin sunucu dosyalarına dokunmuyor (`pulls?state=open`, 2026-12-06). Bağlı paketler: #885 BE-01 (sözleşme, kayıt), #893 BE-09 (test), #894 BE-10 (merge koordinasyonu), #921 (blocker kuyruğu).

**Sınıf C işareti:** `[C-göç]`, `[C-auth]`, `[C-RLS]`, `[C-engine]`, `[C-proto]`, `[C-OpenAPI]`. Yedi paketin tamamı `class:c` etiketlidir (issue etiketleri). C yolunda varsayım yok; Claude incelemesi ve merge'ü zorunlu (CLAUDE.md › Yetki sınıfları).

## 1. #886 BE-02: Tarif ve hesap motoru

**Ekranlar:** E01, E02, E03, E12, E13, E18, E27, E33, E38, E47, E51, E53, E54 (#886 gövdesi).

**Dosyalar:** `engine/**` [C-engine], `engine-service/**`, `engine-client/**`, `api/src/recipes.rs`, `api/src/tools.rs`, `api/src/engine.rs`, `api/src/recipe_org.rs`, `api/src/api_gaps.rs` (E38); `sozlesme/proto/engine/v1/*.proto` [C-proto] (#886 yorum 7323987921; dosyalar main'de var).

**Mevcut durum (main):**
- E01/E02: `recipe_version_calculate` served (`api/src/recipes.rs:1845`); `RecipeService.Calculate` (`engine/BE02-GAP-INDEX.md:24`).
- E12/E53: `tool_water_calculate` (`tools.rs:890`), `tool_acid_adjust` (`tools.rs:999`), `tool_profile_match` (`tools.rs:1074`) served; proto `water.proto:26-47`.
- E18: `recipe_version_compare` served (`BE02-GAP-INDEX.md:27`).
- E38: `style_fit_get` served (`api_gaps.rs:536`, rota `api_gaps.rs:35-38`, PR #1067). Uyum durumu API'de hesaplanıyor (`api_gaps.rs:620` `style_fit_metric`); gap indeksi saf engine fonksiyonu ister (`BE02-GAP-INDEX.md:37-39`). **Çelişki.**
- E47: `recipe_version_scale` served, doğrusal katsayı API handler'ında (`recipes.rs:2177-2236`, PR #1012); engine ölçekleme kuralları var ama kullanılmıyor (`BE02-GAP-INDEX.md:31,41-44`). #886 yorum 7336064660 "scaling RPC yok" der; bu yorum eski, işlem artık var. **Çelişki.**
- E51: `recipe_version_calculation_explain` stub (`recipes.rs:2011-2020`, TODO API-GAP E51); öneri #992.
- E13: `yeast_starter_calculate` stub, rota bağlı (`tools.rs:1186-1200`); #1008 blocked. `PitchPlan` RPC var (`yeast.proto:25`); mash RPC'leri var (`mash.proto:11-26`).
- E54: `equipment_calibrate` var (ops, `settings.equipment`); `CalibrateIspindel`/`CalibrateTilt` (`fermentation.proto:31,38`) için HTTP işlemi yok (ops'ta yok).
- E03: kaynatma programı için işlem yok (`BE02-GAP-INDEX.md:50-52`).
- E27/E33: engine boşluğu yok (`BE02-GAP-INDEX.md:28-29`).

**Uygulanacak onaylı işlemler (ops):** `recipe_version_calculation_explain` (#992), `yeast_starter_calculate` (#1008), `recipe_version_scale` engine'e taşıma (onay gerekir). Yeni işlemler (E54 kalibrasyon, E03) sözleşmede yok [C-OpenAPI], [C-proto].

**Bağımlılık:** #885 (proto ve OpenAPI kaydı), #992, #1008, `formuller/` test vektörleri (#992 ve #1008 Acceptance, `API-GAP-harita-1027.md:47,104`).

**Göç:** hayır. Hesap sonuçları `calc_results` tablosunda zaten var (`0009_parti_ve_demleme_gunu.sql:384`).

**Kabul testleri:** `cargo test -p engine -p engine-service -p engine-client`; engine kenar durumları (sonsuz değer, sıfır bölen, birim aralığı), servis hata testleri, API sözleşme testi; formül yalnız `engine` içinde (`BE02-GAP-INDEX.md:54-63`).

## 2. #887 BE-03: Demleme günü, fermantasyon, üretim

**Ekranlar:** E04, E05, E06, E09, E15, E19, E20, E21, E22, E23, E25, E39, E43, E44, E45, E46, E49, E50, E55, E56 (#887 gövdesi).

**Dosyalar:** `api/src/batches.rs`, `api/src/brew_day.rs`, `api/src/containers.rs`, `api/src/stock.rs` (E05, E50), `api/src/dashboard_views.rs` (E56), `api/src/api_gaps.rs` (E39), `api/src/recipes.rs` (E20) (#887 gövdesi; `API-GAP-harita-1027.md:24-26`).

**Mevcut durum (main):**
- E19: `production_today` served (`batches.rs:1722`, PR #899); `today_get` served (`batches.rs:2514`, PR #1065).
- E39: `vessels_transfer` served (transfer, split); `merge` türü `not_supported_yet` (`api_gaps.rs:128-166`, PR #1067).
- E43: `batchactual_list` served (#887 yorum 7426467790); `batchdeviation_list` served (PR #1066); `batchdeviation_create/update` stub (`batches.rs:2219-2240`, `2248-2271`).
- E25: `yeast_harvest_list` served (PR #1066); `yeast_harvest_create` stub (`batches.rs:2039-2060`).
- E45: `tank_tour_get` stub (`batches.rs:1829-1854`); E09: `production_board_get` stub (`batches.rs:2127-2150`).
- E21: `batchquality_get/result_put/release` stub (`batches.rs:2398-2431`). E22: `cip_log_create/list`, `packagingrun_create/get` stub (`containers.rs:2094-2176`).
- E05: `stock_correction_create` stub (`stock.rs:1664`). E50: `lot_trace_get` stub (`stock.rs:1551-1588`). E56: `dashboardview_*` stub (`dashboard_views.rs:135-170`).
- E20: `recipe_version_submit_review/approve/reject/release` rota bağlı stub (`recipes.rs:2383-2543`; `API-GAP-harita-1027.md:101`).
- E04, E06, E15, E23, E44, E46, E49, E55: mevcut ops (`batch_*`, `batchstep_*`, `measurement_*`, `brewdaypackage_*`, `container_*`, `label_print`, `scan_*`, `vessels_*`) var; ayrı boşluk bildirilmedi (ops; #887 yorum 7426602351). Ekran düzeyi doğrulama: to be verified.

**Onaylı sözleşme işlemleri:** yukarıdaki stub işlemlerin hepsi main'de tanımlı (ops); her birinin öneri issue'sunda sahip onayı var ("uygulama ayrı PR ile", #991–#1009, `API-GAP-harita-1027.md:7`). Uygulama için ayrıca alan kararı gerekir (bölüm 8).

**Bağımlılık:** #885 (kayıt), #888 (göç), #891 (olay etkileri), #889 (izin), #893 (test sahipliği; #887 yorum 7426467790).

**Göç [C-göç] [C-RLS]:**
- Gerekmez (mevcut tablolar): E21 `quality_specs`, `lab_results`, `releases` (`0014_isletme_uretim.sql:198,224,249`); E22 `cleaning_records`, `packaging_runs` (`0014:269,150`); E25 `yeast_generations` (`0014:299`); E39 `transfers`, `transfer_batches` (`0014:98,129`); E43 `deviations` (`0009:183`). Kesin yanıt alan kararına bağlı: to be verified.
- Muhtemelen gerekir: E56 kayıtlı görünüm (tablo yok, migrations taraması), E20 durum modeli (`released/rejected` sözleşmede; DB `draft/in_review/approved/archived`, `API-GAP-harita-1027.md:118`).

**Kabul testleri:** gerçek PostgreSQL API testleri (`tests/batches.rs`, `tests/vessel_transfers.rs`, `tests/w2_operator_today.rs`); çapraz workspace reddi, eski durum (sürüm çakışması), salt okunur abonelik, işlem geri alma, idempotency yeniden oynatma (#887 gövdesi).

## 3. #888 BE-04: PostgreSQL, göç, RLS

**Ekranlar:** E39, E42, E45 doğrudan; diğer paketlerin şema ihtiyacı dolaylı (#888 gövdesi).

**Dosyalar:** `db/**`, `sunucu/migrations/0260_*.sql` [C-göç] [C-RLS] (#888 gövdesi; #888 yorum 7433591749).

**Mevcut durum:** onaylı somut şema boşluğu yok (#888 yorum 7439747777). #905 kapandı ve `0260`'ı ayırdı (#888 yorum 7433591749). E42 `audit_list` stub (`api_gaps.rs:704-730`); `audit_log` append-only ve zorunlu workspace RLS (`0006_denetim_ve_altyapi.sql`; #888 yorum 7433591749).

**Onaylı sözleşme işlemleri:** yok (BE-04 işlem sahibi değildir). `audit_list` #1006 kapsamındadır.

**Bağımlılık:** BE-03/BE-07/BE-08 alan kararları; #894 (sıra onayı). Tek göç yazarı: BE-04 (#888 gövdesi).

**Göç adayları (her biri sahip onayı ister):** E56 görünüm tablosu (#994), E57 vardiya depolama (#1007), E20 tarif sürümü durum modeli (#1009), E10 onboarding durumu (#1004; BE paketlerinin dışında). Tablo taraması: `dashboard_view`, `shift`, `onboarding` adlı tablo yok (`sunucu/migrations/*.sql`).

**Kabul testleri:** göç ileri uygulama ve geri alma politikası, zorunlu RLS kapsamı, iki workspace reddi, eşzamanlı işlem testi (#888 gövdesi); `cargo test -p db` gerçek PostgreSQL ile.

## 4. #889 BE-05: Kimlik, yetki, güvenlik [C-auth]

**Ekranlar:** E40, E41, E48, E61, E62, E63, E64 (#889 gövdesi).

**Dosyalar:** `api/src/context.rs`, `api/src/auth/session.rs`, `api/src/auth/shared_device.rs`, `api/src/auth/pin.rs`, `api/src/auth/access.rs`, `api/src/auth/step_up.rs`, `api/src/account_deletion.rs`, `api/src/support_access.rs`, `api/src/oauth/**`, `apple-auth/**`, `fake-oidc/**` (#889 gövdesi; dosyalar main'de var).

**Doğrulanmış boşluklar (main):**
1. Ortak cihaz oturumu workspace'e bağlı değil: `resolve` workspace'i yoldan alır ve yalnız üyelik kontrol eder (`context.rs:192-215`); cihaz anahtarı yalnız `X-Device-Key` başlığında okunur (`context.rs:335`) (#889 yorum 7336012077).
2. Oturum yenileme yarışı: yeni oturum önce eklenir (`session.rs:390-408`), eski oturumun iptali `RETURNING` satır sayısını denetlemeden commit edilir (`session.rs:432-438`) (#889 yorum 7425651304).
3. Step-up aktör denetimi: doğrulanmadı (#889 yorum 7336012077). to be verified.

**İlgili mevcut ops:** `shareddevices_switch` (`auth/shared_device.rs:674`), `shareddevices_pinset` (`:460`), `invitations_accept` (`auth/access.rs:1594`), `me_identities_link` (`auth/handlers.rs:1247`), `account_deletion_request` (`account_deletion.rs:229`), `me_stepup_start` (`auth/passkey.rs:461`), `supportgrant_create` (`support_access.rs:127`). Yeni işlem yok.

**Bağımlılık:** E61 düzeltmesi #891'de yapıldı (PR #898, merge `9ac1aecd`; #891 yorum 7426416508). #800/#801 yalnız test ekledi (#889 yorum 7425651304). #888 göç gerekmez (#889 yorum 7324318959).

**Göç:** 1 için to be verified (oturuma workspace kimliği eklemek kolon ister mi?); 2 için hayır.

**Kabul testleri:** iki workspace üyesi ortak cihaz kullanıcısının B workspace'ine erişiminin reddi; kişisel oturum davranışının korunması; eşzamanlı iki yenilemede tek halef ve kaybedenin geri alınması; tekrar ve süre aşımı negatif testleri (#921 yorumu, #889 yorum 7336862756).

## 5. #890 BE-06: Faturalama ve abonelik

**Ekranlar:** E35 (#890 gövdesi).

**Dosyalar:** `api/src/billing_api.rs`, `api/src/subscription.rs`, `billing/**` (#890 gövdesi; #890 yorum 7323991863).

**Doğrulanmış boşluk:** `billing_checkout`, `billing_portal`, `billing_apple_sync` POST işlemleri `crate::idempotent` katmanını kullanmıyor (`billing_api.rs:295-302`; dosyada `idempotent` geçmiyor). ADR-0008 idempotency ister (#890 yorum 7425654139).

**Mevcut (doğrulanmış, #890 yorum 7336954457):** Paddle HMAC (`billing/src/paddle.rs:139-179`), olay tekilleştirme (`billing/src/apply.rs:34-108`), deneme bitişi ve salt okunur (`billing/src/access.rs:19-37,88-106`). Satır numaraları bu çalışmada yeniden okunmadı: to be verified.

**Onaylı sözleşme işlemleri:** mevcut üç işlem; `Idempotency-Key` başlığı eklenirse sözleşme değişir [C-OpenAPI].

**Bağımlılık:** #477 merge edildi (`0fdb4aa8`), deneme bitişi E2E testi var (#890 yorum 7436784252). #893 BE-09 test koordinasyonu.

**Göç:** hayır (idempotency tablosu mevcut katmanda). to be verified.

**Kabul testleri:** aynı anahtarla yeniden oynatma, farklı gövdeyle çakışma (409/422), geçerli ve geçersiz webhook imzası, çift olay, Business→Home düşürmede modül kapanması (testi yok, #890 yorum 7336954457), süre dolumu, kalıcı worker hatası kurtarma.

## 6. #891 BE-07: Bildirim, olay, worker

**Ekranlar:** E28, E57, E61 (#891 gövdesi).

**Dosyalar:** `api/src/notifications.rs`, `api/src/events.rs`, `notifier/**` (`deliver.rs`, `alert.rs`, `tick.rs`), `events/**`, `worker/**` (#891 gövdesi).

**Mevcut durum:**
- E61 workspace bağlı alıcı araması merge edildi (PR #898, `9ac1aecd`; #891 yorum 7426416508). [C-RLS] incelemesi tamam.
- Karışık hedef teslim hatası: bir push kabul edilip öbürü geçici hata verirse bildirim teslim edildi sayılır ve yeniden denenmez (`notifier/src/deliver.rs:303-311`; #891 yorum 7426430022). #1055 yalnız tek hedefli yeniden deneme testini ekledi (`worker/tests/notifications.rs`).
- E57: `notificationshift_list/put` rota bağlı stub (`notifications.rs:784-820`); escalation yazımı `not_supported_yet` (#1064; #1007).
- Sessiz saat uygulanıyor (`notifier/src/deliver.rs:4,204-226`).

**Onaylı sözleşme işlemleri:** `notificationshift_list`, `notificationshift_put`, `AlertRule.escalation` (#1007; ops).

**Bağımlılık:** #889 (güvenlik incelemesi), #888 (vardiya depolama göçü), #849/#850 (istemci devri; #891 gövdesi).

**Göç:** E57 vardiya için evet (tablo yok) [C-göç]; teslim düzeltmesi için hedef başına durum gerekirse evet: to be verified.

**Kabul testleri:** iki workspace izolasyonu, çift eylem, bir kabul + bir geçici hedefle sahte APNs testi (kabul edilen hedefe tekrar gönderim yok), outbox sırası, salt okunur kural, canlı dış teslim yok.

## 7. #892 BE-08: IoT, depolama, entegrasyon

**Ekranlar:** E07, E08, E14, E16, E17, E29, E30, E31, E32, E36, E52, E53, E54, E59, E63 (#892 gövdesi).

**Dosyalar:** `devices/**`, `ingest/**`, `storage/**`, `interchange/**`, `support/**`; `api/src/devices.rs`, `files.rs`, `import_export.rs`, `library.rs`, `stock.rs`, `support.rs`, `settings/**` (#892 gövdesi).

**Doğrulanmış boşluklar (main):**
1. `import_create` idempotency kullanmıyor: rota `import_export.rs:1135`, dosyada `idempotent` yok (#892 yorum 7336954811). Diğer modüller kullanıyor (`support.rs:568`, `batches.rs:2277`).
2. Stok değişikliği SSE olayı TODO (`stock.rs:9`; #892 yorum 7425661105).
3. Destek devam sorgusu `workspace_id` filtresi içermiyor (`support.rs:229-235`). `support_requests` zorunlu workspace RLS altında (`0240_destek_otomatik_kapatma.sql:14`) ve işlem `ctx.begin` ile açılıyor (`context.rs:149-150`); RLS'in bu sorguyu sınırladığı: to be verified (test ile).

**Mevcut (doğrulanmış, #892 yorum 7336954811):** cihaz anahtarı özeti ve döndürme (`devices.rs`), ingest aralık ve hız sınırı (`ingest/src/`), dosya checksum ve temizlik (`files.rs:538-600`). Satır numaraları yeniden okunmadı: to be verified.

**Onaylı sözleşme işlemleri:** `import_create` (mevcut), `device_*`, `stock_receive` (`stock.rs:671`), `ingredient_create` (`library.rs:1086`), `supportrequest_create` (`support.rs:190`). E54 iSpindel/Tilt kalibrasyonu HTTP işlemi yok (BE-02 ile ortak karar).

**Bağımlılık:** #886 (hesap), #889 (destek erişimi), #888 (şema), #885 (kayıt), #891 (stok olay konusu).

**Göç:** hayır (bilinen boşluklarda). to be verified.

**Kabul testleri:** bozuk girdi, boyut sınırı, import idempotency yeniden oynatma, workspace izolasyonu, hata ve yeniden deneme, içe aktarma uyumluluğu, depolama temizliği (#892 gövdesi).

## 8. Sahibin vermesi gereken kararlar (her satır bir karar)

1. #886 E47: Doğrusal API ölçeklemesi (`recipes.rs:2177`) kalsın mı, yoksa engine'in ekipman bilinçli ölçeklemesine mi taşınsın?
2. #886 E38: Stil uyumu API'de mi kalsın (`api_gaps.rs:620`), yoksa engine fonksiyonuna mı taşınsın?
3. #886 E51 (#992): Hesap açıklaması kayıt biçimi (formül, kaynak, ara değer, hassasiyet) onayı.
4. #886 E13 (#1008): Maya starter için onaylı pitch rate kaynağı.
5. #886 E54: iSpindel/Tilt kalibrasyonu için HTTP işlemi açılsın mı?
6. #886 E03: Kaynatma programı için sunucu işlemi gerekli mi?
7. #887 E21 (#995): Kalite sonucu geçersiz kılma ve release izni.
8. #887 E05 (#996): Stok düzeltmesinde taranmış belge bağı ve geri alma kapsamı.
9. #887 E22 (#998): Çok hedefli CIP kaydı ve başarısız CIP'in dolumu engellemesi.
10. #887 E09 (#1000): Bölünmüş batch'in pano gösterimi ve `next_step` kaynağı.
11. #887 E25 (#999): Hasat create için suş, nesil sınırı ve yazma izni (`recipe.edit` mi?).
12. #887 E43 (#1001): Sapma yaşam döngüsü durumları ve çözme izni.
13. #887 E45 (#993): Tank turu ölçüm ve uyarı seçimi, `site_id` eşlemesi.
14. #887 E39 (#1003): `merge` türü, kayıp ve harman soyu kuralları.
15. #887 E20 (#1009): Tarif sürümü durum modeli ve göçü (`released/rejected`).
16. #887 E56 (#994): Paylaşılan görünüm izni ve depolama göçü.
17. #888: `0260` göçünün içeriği; hangi alan kararı önce gelir (E56, E57, E20).
18. #888 E42 (#1006): Denetim kaydı projeksiyonu (aktör maskeleme, özet, istek kimliği).
19. #889: Ortak cihaz oturumunun yalnız kendi workspace'inde geçerli olması kuralı.
20. #889: Oturum yenilemede tek halef ve atomik iptal kuralı.
21. #890: Checkout, portal ve Apple sync için ADR-0008 idempotency eklenmesi (sözleşme değişir).
22. #890: Kalıcı worker hatasında (silinmiş workspace) kurtarma yolu.
23. #891: Hedef başına yeniden deneme ve idempotency semantiği.
24. #891 E57 (#1007): Vardiya depolama modeli, `role_code` eşlemesi, escalation çalıştırma kuralı.
25. #892: `POST /imports` için idempotency eklenmesi.
26. #892: Stok değişikliği olayının sözleşmesi ve işlem davranışı.
27. #892: Destek devam sorgusunun workspace kapsamı.

## 9. Doğrulanamayanlar (to be verified)

- #889 step-up aktör denetimi (hiçbir çalışma doğrulamadı).
- #887 E04/E06/E15/E23/E44/E46/E49/E55 ekran düzeyi boşluk durumu.
- #890 ve #892 yorumlarındaki satır numaraları (bu çalışmada yeniden okunmadı).
- #892 destek devam sorgusunun RLS ile sınırlandığı (test yok).
- BE-03 alan kararlarından sonra mevcut tabloların yeterliliği (göç gerekip gerekmediği).
- Bu çalışmada hiçbir test koşulmadı; kapsam yalnız kaynak okumasıdır.
