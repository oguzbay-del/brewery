# Testler (#2124)

- **İncelenen commit:** `a9fff8b2425c3a5dabeee5e256740c7623e0e155`
- **Yöntem:** Kaptan (Qwen4-35B) aday bulgu üretti. Claude her adayı koddan doğruladı. Kod değiştirilmedi, test koşulmadı.
- **Kapsam:** Kapsamdaki 627 dosyanın 15'i 12 parça halinde gönderildi. Bu, dosyaların %2'si, satırların yaklaşık %16'sıdır (131.608 satırın 21.355'i). 15 dosyanın hepsi büyük Rust entegrasyon testidir: 12'si `api/tests`, 2'si `worker/tests`, 1'i `ingest/tests`.
- **Kapsanmayan:** Web testlerinin (273 dosya: Vitest ve Playwright) ve iOS testlerinin (191 dosya) hiçbiri taranmadı. Rust tarafında 147 dosya taranmadı; `db`, `engine`, `e2e` ve `interchange` testleri bunların içindedir. Bu rapor depo genelinde test kalitesi veya kapsam ölçümü değildir. Eksik test (kapsam boşluğu) araması da yapılmadı.

## Sonuç

| Karar | Sayı |
| --- | --- |
| DOĞRU | 10 |
| DÜŞÜK DEĞER | 13 |
| YANLIŞ | 9 |
| KANITSIZ | 0 |
| **Toplam** | **32** |

10 doğru bulgu aşağıda 7 blokta toplandı; aynı işle kapanan adaylar birleştirildi. Ayrıca Claude'un bir ek bulgusu var; tabloya dahil değildir.

En önemliler:

1. P0 veya P1 bulgu yok. Kaptan'ın iki P1 adayından biri yanlış, diğeri P2'dir.
2. Dört Python test dosyası (78 test) hiçbir CI işinde koşmuyor; biri canlı kullanılan dal eşitleme mantığını sınıyor (ek bulgu, P2).
3. Cihaz testindeki bekleme döngüsü zaman aşımında hata vermiyor; Tilt olayı hiç işlenmese de test geçer (P2).
4. OAuth test yardımcıları `oauth.rs` ve `mcp.rs` içinde birebir iki kopya (P2).
5. "Kırılgan bekleme" adaylarının çoğu gerçek sorun değil: bekleme sınırlı ve süre dolunca test açık hata veriyor.

## Doğrulanan bulgular

### P2 · Bekleme döngüsü zaman aşımını yutuyor

- **Yer:** `sunucu/crates/api/tests/devices.rs:391-404` (`rapt_and_brewfather_formats_and_unpaired_devices`).
- **Kanıt:** Döngü `done == 2` olunca çıkar. 50 deneme biterse hata vermeden devam eder. Sonraki denetimler yalnız RAPT cihazına bakar. RAPT olayı işlenmezse `last_data_at` boş kalır ve test düşer; Kaptan'ın "hiç olay işlenmese de geçer" iddiası bu yüzden yanlıştır. Ama Tilt (Brewfather biçimi) olayı işlenmezse test yine geçer. Aynı dosyadaki `wait_for_measurements` (`:195-204`) süre dolunca `panic!` ile durur.
- **Öneri:** Döngüden sonra `done == 2` için `assert` ekle. Tilt cihazının `last_data_at` değerini de doğrula.
- **Risk / efor:** Düşük / S.
- **Davranış değişir mi:** Hayır, yalnız test.
- **Regresyon testi:** Tilt olayının işlenmesini geçici olarak boz; test düşmelidir.

### P2 · OAuth ve oturum açma yardımcıları test dosyalarına kopyalanmış

İki aday (mcp.rs ve passkey.rs) tek işte birleşti.

- **Yer:** `sunucu/crates/api/tests/mcp.rs:122-331`, `oauth.rs` (aynı adlı işlevler), `passkey.rs:38-161`, `account_deletion.rs:95-124`.
- **Kanıt:**
  - `call`, `form`, `get_plain`, `sign_in`, `new_workspace`, `register`, `authorize_query`, `query_of`, `location`, `start`, `approve`, `exchange` ve `connect` işlevlerinin 13'ü de iki dosyada birebir aynıdır. `mcp.rs:4` ve `:122` bunu kendisi söylüyor.
  - `world_with` yalnız motor bağlantısıyla ayrılıyor.
  - `passkey.rs` ve `account_deletion.rs` aynı oturum açma akışını kendi `call` imzasıyla yeniden yazıyor.
  - Kaptan `passkey.rs` için "`support/mod.rs` içinde hazırı var" dedi. Bu yanlıştır: `support/mod.rs` içinde `World`, `sign_in` veya `new_workspace` yoktur. Ortak modül yazılmalıdır.
- **Öneri:** `tests/support/oauth.rs` ekle. Önce birebir aynı 13 işlevi taşı. `world_with` için motoru isteğe bağlı parametre yap. `passkey.rs` ve `account_deletion.rs` ikinci adımda geçsin.
- **Risk / efor:** Düşük / M. Yaklaşık 200 satır silinir.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** `cargo test -p api --test oauth --test mcp --test passkey --test account_deletion`. Test sayısı önce ve sonra aynı olmalıdır.

### P3 · Kap (vessel) ekleme yardımcısı dört dosyada aynı

- **Yer:** `sunucu/crates/api/tests/vessel_transfers.rs:36`, `vessel_transfer_target_state.rs:36`, `vessel_transfer_vessels.rs:38`, `vessel_placements.rs:15`; genel hali `batches.rs:2249` (`board_vessel`).
- **Kanıt:** Dört dosyadaki `vessel` işlevi birebir aynıdır. `batches.rs` içindeki `board_vessel` aynı kaydı `kind` parametresiyle ekler. Kaptan'ın kanıtı ise hatalıdır: saydığı adların hiçbiri başka dosyada yok ve listedeki on işlevin çoğunu yalnız `batches.rs` kullanıyor.
- **Öneri:** Yalnız `vessel(pool, ws, code, kind)` işlevini `tests/support` veya `tests/domain` altına taşı. Diğer işlevler yerinde kalsın.
- **Risk / efor:** Düşük / S.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Beş test dosyasını koş.

### P3 · `app_worker` rollü bağlantı havuzu kopyalanmış

- **Yer:** `sunucu/crates/api/tests/devices.rs:51-61` ve `:576-588`; ayrıca `vessel_transfers.rs:46` ve `sse.rs:60`.
- **Kanıt:** Dört yerde aynı `PgPoolOptions` ve `SET ROLE app_worker` bloğu var. Yalnız bağlantı sayısı farklı (2, 3, 4). `app_api` için ortak `support::app_pool` zaten var.
- **Öneri:** `support::worker_pool(base, max)` ekle; dört yeri ona geçir.
- **Risk / efor:** Düşük / S.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** `devices`, `vessel_transfers` ve `sse` testlerini koş.

### P3 · Bildirim testleri uygulamayı elle yeniden kuruyor

- **Yer:** `sunucu/crates/api/tests/notifications.rs:297`, `:452`, `:493`, `:703`, `:792`.
- **Kanıt:** Beş test `FakeAuth`, `state_with` ve `api::build` bloğunu yalnız izin listesini değiştirmek için tekrar yazıyor. Kaptan dört yer saydı; `:452` eksikti.
- **Öneri:** Dosya içinde `app_with(&w, &[(kullanıcı, izinler)])` yardımcısı yaz.
- **Risk / efor:** Düşük / S.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** `cargo test -p api --test notifications`.

### P3 · Aynı dosyadaki hazır yardımcı kullanılmıyor

Üç aday tek blokta (bir `auth.rs`, iki `escalation.rs`).

- **Yer:** `sunucu/crates/worker/tests/escalation.rs:357-365` ve `:376-386`; `sunucu/crates/api/tests/auth.rs:275-284` ve `:329-338`.
- **Kanıt:**
  - `the_channel_of_a_level_selects_the_delivery`, `push_targets_for_all` (`:410`) ile aynı SQL'i elle yazıyor. Teslim bloğu da `deliver_again` (`:423`) ile aynı; tek fark `rollback` yerine `commit`. Test sonrasında veritabanını okumadığı için fark sonucu etkilemiyor. `Deliverer` kurulumu da `apns_to` ile aynı.
  - `auth.rs` içindeki iki Apple testi anahtar, PEM ve `token_url` hazırlığını birebir tekrar ediyor.
- **Öneri:** `escalation.rs` testini üç hazır yardımcıya geçir. `auth.rs` için `apple_test_keys()` yaz.
- **Risk / efor:** Düşük / S.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** `cargo test -p worker --test escalation` ve `cargo test -p api --test auth`.

### P3 · MCP hesap testi yalnız "ibu" metnini arıyor

- **Yer:** `sunucu/crates/api/tests/mcp.rs:759`.
- **Kanıt:** `calc.to_string().contains("ibu")`. Yanıtta `ibu` anahtarı `null` veya `0` olsa da test geçer; "contribution" gibi bir sözcük de yeter. Hesap ucu `ibu` alanını sayı olarak en üst düzeyde döner (örnek: `recipes.rs:2881`). Kaptan'ın aynı bulguda andığı diğer iki denetim sorunlu değil: gizli alan denetimi tırnaklı anahtar arar (`:768-775`), `cost` denetimi (`:1104`) fazla sıkıdır, gevşek değildir.
- **Öneri:** `calc["ibu"].as_f64()` değerinin sıfırdan büyük olduğunu doğrula. Test tarifinde şerbetçiotu var (`:494`).
- **Risk / efor:** Düşük / S.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Değişen test kendisidir.

## Claude'un ek bulgusu

### P2 · Dört Python test dosyası hiçbir yerde koşmuyor

- **Yer:** `.github/scripts/test_branch_sync_check.py` (13 test), `.github/scripts/test_context_builder.py` (20), `.github/scripts/test_task_router.py` (24), `altyapi/compose/test_check_compose.py` (21).
- **Kanıt:** Bu adlar GitHub iş akışlarında, CircleCI ayarında ve `Makefile` içinde geçmiyor; yalnız dosyaların kendi "Run:" satırında var. `belgeler.yml:56-68` ve `.circleci/test-suites.yml:24` testleri tek tek adla sayıyor ve bu dördü listede yok. `belgeler.yml` `.github/scripts/**` değişince başlıyor, ama bu testleri koşmuyor.
- **Etki:** En önemlisi ilkidir. `branch_sync_check.py`, `branch-sync.yml:55` ile çalışan `branch_sync.py` tarafından kullanılıyor (`:28`, `:71`). CI'da yalnız `test_branch_sync.py` (4 test) onu dolaylı sınıyor. `context_builder.py`, `task_router.py` ve `check_compose.py` hiçbir iş akışında çağrılmıyor. Bu yüzden `check_compose.py` kuralları (sabit imaj sürümü, 127.0.0.1 bağlaması, sağlık denetimi) da CI'da uygulanmıyor.
- **Aynı durumda olanlar:** `araclar/test_*.py` (3 dosya, 17 test), `ios/scripts/test_catalog_keys.py` (13), `belgeler/dongu/tests/` (4 dosya, 57 test) ve `belgeler/scripts/test_*.py` (2 dosya, 24 test) da hiçbir iş akışında geçmiyor. Pazarlama sitesi bu denetimin dışında bırakıldı.
- **Öneri:** Adla saymak yerine kalıpla bul: `.github/scripts/test_*.py` ve `altyapi/compose/test_*.py`. Aynı kalıbı iki CI'da da kullan. `check_compose.py` için `altyapi.yml` işine bir adım ekle. `task_router.py` ve `context_builder.py` iki ayrı yerde duruyor (`.github/scripts` ve `belgeler/dongu`); kullanılmayanları silmek ayrı bir karardır.
- **Risk / efor:** Düşük / S. Testler CI'da koşmadığı için ilk koşuda düşen çıkabilir; şu anki sonuçları bilinmiyor. İş akışı dosyaları korumalı yol olabilir.
- **Davranış değişir mi:** Ürün için hayır; CI daha çok test koşar.
- **Regresyon testi:** İlk koşuda dört dosyanın adı CI günlüğünde görünmelidir.

## Düşük değer

- `sunucu/crates/api/tests/batches.rs:157` ve `:722`: `harvest_batch` ile `tour_batch` benzer. Ortak kısım iki çağrıdır; dönüş türleri farklı.
- `batches.rs:1821`: 190 satırlık tek test. Doğru, ama sıralı bir parti yaşam döngüsünü sınıyor ve denetimlerin çoğu yanıt gövdesini yazıyor. Bölmek kurulumu çoğaltır.
- `recipes.rs:814`, `:1275`, `:1675`: `new_user` yerine elle kullanıcı ekleniyor. Üç küçük blok; dosyaya dokunulursa düzeltilir. `:1675` için `support::insert_user` uygundur.
- `authz.rs:1419-1436`: Mailpit yoklaması. Süre 3 saniye; SMTP teslimi yoklamadan önce doğrulanıyor (`email_sent`). Süre dolarsa test açık mesajla düşer.
- `auth.rs:1452-1484`: aynı yoklama, 2 saniye. Mailpit bağımlılığı dosya başında yazılı ve iki CI'da da servis olarak var.
- `authz.rs:1515` ve `:1604`: iki aynı küçük closure. Beş satır.
- `authz.rs:214` ve `:311`: posta metninden belirteç okuma iki kez. `login`, `token_for` işlevini çağırabilir; üç satır kazandırır.
- `auth.rs:1591-1593`: sonucu atılan istek. Doğru; üç satır silinebilir, zararı yok.
- `ingest/tests/subscription.rs:1000` ve `:86`: aynı `INSERT INTO workspaces`. Küçük tekrar; deneme süresi parametresi farklı.
- `auth.rs:1905` ve `:1920`: `perms.len() == 20`. Yeni izin eklenince elle güncellenir, ama ilk yöneticinin bütün izinleri aldığını sabitler. Kaptan'ın `>= 20` önerisi denetimi gevşetir.
- `oauth.rs:40`: her testte üç satırlık kurulum. Yardımcılar zaten var; bir katman daha az kazandırır.
- `devices.rs:195-204` ve `:277-286`: yoklama döngüleri 10 saniyeyle sınırlı ve süre dolunca hata veriyor. Asıl sorun `:391` satırındaki döngüdür (yukarıda).
- `notifications.rs:769-784`: `pg_stat_activity` yoklaması 5 saniyeyle sınırlı ve `panic!` ile bitiyor. Kilit bekleyen isteği dışarıdan görmenin doğrudan yoludur.

## Yanlış veya kanıtsız

- `batches.rs:1449`, "`count_measurements` yanlış sütunu sorguluyor" (P1): `id` ölçümün kimliğidir. İki çağrı da ölçüm kimliğini (`mid`) verir (`:1647`, `:1653`) ve tekrarın ikinci kayıt açmadığını sınar. Öneri testi bozar.
- `batches.rs:1006`, "`Utc::now()` belirsizlik katıyor": bu değerle zaman karşılaştıran test yok. Sunucu yalnız çok eski ve gelecekteki zamanı reddeder (`db/src/measurement.rs:36-47`).
- `batches.rs:2358`, "24 saat sınırı kayabilir": sınıra uzaklık 2 saat (26 saatlik ölçüm) ve 23 saattir (1 saatlik ölçüm). Yavaş koşu bunu aşamaz.
- `ingest/tests/subscription.rs:387`, "300 ms bekleme kırılgan, `settle(1)` kullan": bekleme bir şeyin olmadığını sınar. `settle(1)` hemen döner, çünkü olay zaten işlenmiştir (`:383`). Öneri testi zayıflatır; kısa süre yanlış hata üretmez.
- `oauth.rs:1443`, "kullanılmayan değişkenler, eksik test": `sign_in` yabancı kullanıcıyı, `connect` ise testin okuduğu yetki kaydını oluşturur. İkisi de gereklidir.
- `ingest/tests/subscription.rs:1333`, "tam 20 saniye kırılgan": `refunded_at` aynı `now` değerinden 20 saniye çıkarılarak yazılır (`:1302`). İki ayrı saat okunmaz.
- `mcp.rs:1373`, "dakika sınırında `n >= 20` düşebilir": sınır dakikada 20 yazmadır (`mcp/mod.rs:50`). Dakika değişirse ret daha geç gelir; `n` 20'nin altına inmez.
- `adr0008.rs:789`, "61 saniyeye kadar bekler": bekleme yalnız dakikanın 40. saniyesinden sonra başlar; en çok 21 saniyedir. Dakika sınırındaki kırılganlığı önlemek için bilerek yazılmıştır.
- `worker/tests/escalation.rs:384`, "gece yarısı veya yaz saati sonucu değiştirir": yerel saat yalnız sessiz saatlerde önemlidir ve bu testlerde sessiz saat tanımlı değildir. `notify_quiet_until` bu durumda `NULL` döner (göç 0180).

## Doğrulama planı

1. Önce ek bulguyu yap: dört Python testini elle koş, düşen varsa ayır, sonra CI'ya ekle.
2. `devices.rs` ve `mcp.rs:759` denetimlerini tek küçük PR'da düzelt.
3. Yardımcı taşımalarını ayrı PR'larda yap. Her PR'da `cargo test --workspace` test sayısını önce ve sonra karşılaştır.
4. Web ve iOS testleri için ayrı bir tarama aç; bu rapor onları kapsamıyor.
