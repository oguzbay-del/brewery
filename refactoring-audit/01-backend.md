# Rust backend (#2117)

- **İncelenen commit:** `a9fff8b2425c3a5dabeee5e256740c7623e0e155`.
- **Yöntem:** Kaptan (Qwen4-35B) aday bulguları üretti. Claude her adayı aynı commit'teki koddan, göçlerden ve testlerden doğruladı. Kod değiştirilmedi. Test, derleme ve ölçüm koşulmadı.
- **Kapsam:** Kapsamdaki 159 Rust dosyasından yalnız 8'i Kaptan'a gönderildi (21.351 / 79.916 satır, 12 parça). Hepsi `sunucu/crates/api/src/` altında: `recipes.rs`, `batches.rs`, `containers.rs`, `stock.rs`, `library.rs`, `auth/access.rs`, `import_export.rs`, `tools.rs`. `tools.rs` için bulgu gelmedi.
- **Bakılmayan:** Diğer 151 dosya taranmadı. Bunların içinde oturum ve OAuth (`auth/handlers.rs`, `oauth/*`), `authz.rs`, `idempotency.rs`, bildirimler, dosyalar, MCP ve `billing`, `worker`, `events`, `ingest`, `interchange`, `storage`, `support`, `devices`, `notifier`, `common` crate'leri var. Bu rapor backend'in tamamı için bir sonuç vermez.

## Sonuç

31 aday: **6 DOĞRU**, **17 DÜŞÜK DEĞER**, **7 YANLIŞ**, **1 KANITSIZ**. DOĞRU olanlar: 1 P1, 3 P2, 2 P3. P0 yok.

En önemliler:

1. P1: Bir yetki bulgusu. Ayrıntı özel güvenlik raporunda.
2. P2: Tarif satırı yazımında kolon ve bind sırası elle eşleniyor. API testleri bazı alanları hiç yazmıyor.
3. P2: Sapma sorgusu iki işleyicide aynı metinle duruyor.
4. P2: İşletme modu denetimi, hazır yardımcı varken iki yerde açık yazılmış.
5. Kaptan'ın tek P0 bulgusu (dışa aktarma işinin başka çalışma alanından okunması) yanlış. RLS bunu engelliyor.

## Doğrulanan bulgular

### P1 · Bir yetki bulgusu

Depo herkese açık olduğu için ayrıntı özel güvenlik raporunda tutuluyor.

### P2 · Tarif satırı yazımında kolon ve bind sırası elle eşleniyor

- **Yer:** `sunucu/crates/api/src/recipes.rs:852` (`write_section`), kolon listesi `SECTIONS` (71).
- **Kanıt:** Beş dal var. Her dal yer tutucuları ve bind sırasını elle yazar; kolon sırası ayrı bir sabitte durur. Sayı hatasını PostgreSQL yakalar. Aynı tipte iki alanın yer değiştirmesini yakalamaz (`yield_pct` ile `color_srm` gibi). `sunucu/crates/api/tests` içinde `ibu_l_per_kg`, `late_extract_min`, `cells_per_ml_billion` ve `dry_pitch_rate_g_per_hl` adları hiç geçmiyor.
- **Öneri:** Önce her satır türü için bütün alanları farklı değerlerle yazıp okuyan test ekle. Sonra her dalda kolon adını ve değeri yan yana tutan küçük bir yapı düşün. Kaptan'ın genel `Value` yardımcısı tip bilgisini kaybettirir; önerilmez.
- **Risk / efor:** Test için düşük / S. Yeniden düzenleme için orta / M.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Yukarıdaki yaz-oku testi, beş bölüm için.

### P2 · Sapma sorgusu iki yerde aynı

- **Yer:** `sunucu/crates/api/src/batches.rs:2959` (`batchdeviation_list`) ve `:3064` (`batchdeviation_update`).
- **Kanıt:** Kolonlar, `CASE` ifadeleri, birleştirme ve temel `WHERE` aynı. Yalnız son koşul ve sıralama farklı.
- **Öneri:** Ortak kısmı `CURRENT_LAB_SQL` gibi tek yerde tut. `ACTUAL_SQL` eklendiği için küçük bir işlev de olur.
- **Risk / efor:** Düşük / S.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Aynı sapmanın liste ve güncelleme yanıtları aynı alan ve değerleri verir.

### P2 · İşletme modu denetimi yinelenmiş

- **Yer:** `sunucu/crates/api/src/batches.rs:2542` (`yeast_harvest_create`) ve `:2813` (üretim panosu).
- **Kanıt:** İki blok da `dashboard_views::require_business` ile aynı sorguyu ve aynı `403 business_only` hatasını verir. `batches.rs` bu yardımcıyı zaten içe aktarıyor (41) ve iki yerde kullanıyor (2955, 3022). `notifications.rs:596` aynı işlevin ayrı bir kopyasını taşıyor.
- **Öneri:** İki bloğu yardımcı çağrısıyla değiştir. `notifications.rs` kopyasını da kaldır.
- **Risk / efor:** Düşük / S.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Ev modunda maya hasadı ve üretim panosu `403` ve `business_only` verir.

### P3 · İçe aktarma önizlemesinde ekipman adı yinelenebilir

- **Yer:** `sunucu/crates/api/src/import_export.rs:203` (`preview`).
- **Kanıt:** `dedup()` yalnız yan yana eşleri siler. Liste önce tariflerin, sonra dosyadaki bağımsız profillerin adlarını içerir ve sıralanmaz. `[A, B, A]` iki kez `A` verir. Etki yalnız API yanıtındadır: web ekranı bu üst düzey listeyi göstermiyor, iOS'ta kullanım bulunmadı. Uygulama adımı adları haritada tuttuğu için bu listeden yinelenen ekipman oluşmaz. Kaptan'ın P1 önceliği fazla.
- **Öneri:** İlk görülme sırasını koruyan `HashSet` süzgeci kullan.
- **Risk / efor:** Düşük / S.
- **Davranış değişir mi:** Evet, yalnız yinelenen adlar kalkar.
- **Regresyon testi:** `Kettle`, `Pump`, `Kettle` ekipmanlı üç tariflik dosyanın önizlemesi iki ad verir.

### P3 · Toplu kap oluşturma her kap için üç sorgu yapıyor

- **Yer:** `sunucu/crates/api/src/containers.rs:1126` (`container_create`).
- **Kanıt:** Her seri no için kap `INSERT`, kod `INSERT` ve `SELECT` çalışır. Sınır 500 kayıttır (`BULK_MAX_ITEMS`), yani döngüde en çok 1500 sorgu. Süre ölçülmedi; seyrek bir yönetim işidir.
- **Öneri:** İlk adımda yalnız son okumaları tek sorguda topla. Seri no hatasının dizinini (`/serial_numbers/{i}`) koru.
- **Risk / efor:** Düşük / S (yalnız okuma), M (toplu yazma).
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Çok kayıtlı istek sırayı ve kap-kod eşini korur. Var olan seri no aynı dizinle `409` verir.

## Düşük değer

Dosya yolları `sunucu/crates/api/src/` altındadır.

- `recipes.rs:1555`: Dizinle satır eşleme. `build_request` satırları bire bir çevirir; bugün kayma yolu yok.
- `recipes.rs:2786` (Kaptan 2785 dedi): Başlık alanları üç yerde. Doğru, ama SQL'ler farklı ve `header_json` aynı kümeyi taşımaz; makro kazancı küçük.
- `recipes.rs:1772`: İstek kopyası. Motor isteği tüketir, sonraki hesaplar da ister. Maliyet ölçülmedi.
- `recipes.rs:3831`: İnceleyen başına sorgu. En çok 50 kısa sorgu, seyrek işlem.
- `recipes.rs:3564`: Karesel satır eşleme. Bir tarifin satırları için bellek içinde küçük iş; ölçüm yok.
- `recipes.rs:3356` ve `:3510`: Aynı tek satırlık g→kg çevrimi. Önemsiz.
- `batches.rs:1629` (Kaptan 1628 dedi): Ölçüm başına iki sorgu. 500 ile sınırlı; öğe başına `created`/`duplicate` yanıtı korunmalı. Ölçüm yavaşlık gösterirse yapılır.
- `containers.rs:920`: Tarama çözme ucu olay yazar. Kasıtlı: uç `POST`, göç 0250'de `scan` olay türü var ve yalnız durum yetkisi olan için yazılır. `ios/Demleme/Phone/PhoneCipRecordView.swift:118` yorumundaki "It writes nothing" yanlış.
- `stock.rs:1200`: Malzeme başına iki sorgu. Malzeme sayısı küçük; lot kilidi ve sıra mantığı toplu sorguda zorlaşır.
- `library.rs:883`: Ekleme ve güncelleme bind'leri benzer. SQL'ler ve parametreler farklı; makro okunurluğu düşürür.
- `library.rs:520`: Bilinmeyen tür `Misc` olur. İşlev Kaptan'ın dediği gibi `pub(crate)` değil, modüle özel; oluşturma `KINDS` ile denetler (1271).
- `library.rs:574`: Uzun `validate`. Düz alan denetimleri; dosyaya dokunulunca bölünebilir.
- `auth/access.rs:922`: Üye-atama eşlemesi bellekte. Üye sayısı küçük, sorgu sayısı sabit (üç). Kaptan'ın alıntısı birebir değil, ama kod var.
- `auth/access.rs:651`: Uzun `roles_update`. Akış sıralı; iki denetim kaydı iki ayrı olay için gerekli.
- `import_export.rs:789`: Uygulamada eşleme yinelenir. Önizleme ayrı istektir, kütüphane arada değişebilir. Tarif başına tek sorgu var ve sınır 100 tarif.
- `import_export.rs:1015`: `ExportJob` ve `ReportRun` benzer. Durum ve bağlantı mantığı zaten ortak (`visible_status`, `download_link`); kalan yalnız alan kopyası.
- `import_export.rs:1094`: Tablo adı `format!` ile. İki sabit değerden biri; kullanıcı girdisi girmez.

## Yanlış veya kanıtsız

- `recipes.rs:491`, kullanıcı UUID'si SQL'e gömülüyor: **YANLIŞ.** İki çağıran da `"$1"` verir ve UUID'yi bağlar (499, 2143). İşlev modüle özeldir, `pub(crate)` değildir.
- `recipes.rs:2616`, sürüm no silinenleri de sayıyor: **YANLIŞ.** `UNIQUE (workspace_id, recipe_id, number)` silinen satırları da kapsar (göç 0008). Önerilen süzgeç, silinmiş numarayı yeniden verip çakışma hatası üretebilir.
- `batches.rs:688`, parti kodu bütün çalışma alanlarına bakıyor: **YANLIŞ.** İstek, `app.workspace_id` ayarlı işlemde ve `app_api` rolüyle çalışır. `batches` tablosundaki `workspace_isolation` politikası satırları süzer.
- `batches.rs:3329`, ikinci sıralama gereksiz: **YANLIŞ.** SQL depo adına göre sıralar, Rust API adına göre. `srm` API'de `color` olur; sıralama silinirse yanıt sırası değişir.
- `stock.rs:393`, GTIN-13 ağırlıkları yanlış: **YANLIŞ.** 14 hanede soldan 3,1 dizisi, sağdan GS1 kuralıyla aynıdır. `4006381333931` toplamı 10'a bölünür. Birim testi GTIN-8, -12 ve -13'ü kapsar (2166).
- `auth/access.rs:190`, `format!` ile SQL kırılgan: **YANLIŞ.** `HOLDERS` işlev içi bir `const`; çalışma zamanı verisi alamaz. Sorguyu kopyalamak iki korumanın ayrışma riskini artırır.
- `import_export.rs:1180`, başka çalışma alanının işi okunabilir (Kaptan P0): **YANLIŞ.** Yoldaki çalışma alanında üyelik yoksa `404` döner (`context.rs`, `resolve`). `export_jobs` tablosunda zorunlu RLS var (göç 0011, `secure_workspace_table`). Göç 0210'daki açık politika yalnız `app_owner` içindir. `report_run_get` için de aynısı geçerli.
- `containers.rs:1360`, toplu taramada bir hata hepsini durduruyor: **KANITSIZ.** Durum ve not döngüden önce denetlenir, `filled` reddedilir; ürün akışında kısıt hatası veren yol bulunmadı. Veritabanı hatasından sonra işlem zaten bozulur, bu yüzden önerilen genel yakalama tek başına çalışmaz. Not: boş veya 512 karakterden uzun bir kod, döngüden önce bütün isteği reddeder.

## Doğrulama planı

1. P1 için doğrulama planı özel güvenlik raporunda.
2. P1 testini yaz, eski kodda düştüğünü gör, sonra düzelt.
3. Tarif satırı yaz-oku testini yeniden düzenlemeden önce ekle.
4. P2 yinelemelerini tek küçük PR'da topla. `make lint` ve `make test` yeşil olmalı.
5. Dışa aktarma ve rapor uçları için iki çalışma alanlı `404` testi düşün. Bu bir hata düzeltmesi değil, RLS korumasının güvencesidir.
6. Taranmayan 151 dosya için ayrı tur aç. Öncelik: `auth`, `oauth`, `idempotency.rs`, `billing`, `worker`.
