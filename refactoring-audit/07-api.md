# API sözleşmeleri (#2123)

- **İncelenen commit:** `a9fff8b2425c3a5dabeee5e256740c7623e0e155`
- **Yöntem:** Kaptan (Qwen4-35B) aday bulgu üretti. Claude her adayı koddan doğruladı. Kod değiştirilmedi, test koşulmadı.
- **Kapsam:** Seçilen 23 dosyanın 23'ü 5 parça halinde gönderildi: 8 proto dosyası, `sozlesme/katalog/uret.py`, `SCREEN_ENDPOINT_GAPS.md`, `sunucu/crates/api/src` altından 9 çekirdek dosya, `web/src/api` altından 4 dosya.
- **Kapsanmayan:** `openapi.json` ve üretilen istemci tipleri aday taramasına girmedi. `sunucu/crates/api/src` 76 dosyadır; tarif, parti, stok, kap gibi alan uçları bu işte taranmadı (`01-backend` işinin konusu). iOS istemcisi de taranmadı. Claude bu dosyalara yalnız bir bulguyu doğrularken baktı. Proto dosyaları için hiç aday çıkmadı; bu, sorun olmadığını kanıtlamaz.

## Sonuç

| Karar | Sayı |
| --- | --- |
| DOĞRU | 3 |
| DÜŞÜK DEĞER | 8 |
| YANLIŞ | 3 |
| KANITSIZ | 0 |
| **Toplam** | **14** |

8 düşük değerli bulgunun ikisi aynı iddianın tekrarıdır.

En önemliler:

1. Salt okunur modül için sunucu, ADR'ler ve istemciler üç farklı hata kodu bekliyor (P1).
2. Denetim kaydının `summary` alanı okunur metin yerine ham eylem kodu taşıyor (P2).
3. Denetim kaydında `request_id` zorunlu alan ama her zaman boş (P3).
4. Kaptan'ın tek P0 adayı (idempotency anahtarı) bilinçli tasarımdır; P0 değildir.

## Doğrulanan bulgular

### P1 · Salt okunur modülün hata kodu üç yerde farklı

- **Yer:** `web/src/api/errors.ts:75-78`, `sunucu/crates/api/src/context.rs:388-391` (ve `:367-369`), `sunucu/crates/api/src/error.rs:136-137`.
- **Kanıt:**
  - `module_read_only` OpenAPI `ErrorCode` listesinde yok. Sunucu kodunda da hiç geçmiyor.
  - Sunucu `Disabled` ve `ReadOnly` durumlarını ayırmıyor; ikisinde de `403 module_disabled` dönüyor. `sunucu/crates/e2e/tests/s12_trial_end.rs:107-109` bunu deneme bitişi için sabitliyor.
  - ADR-0009 (satır 177) ve ADR-0008 (satır 81) aynı durum için `403 entitlement_required` diyor.
  - `entitlement_required` dönen `require_paid_write` (`subscription.rs:94`) yalnız testlerden çağrılıyor; hiçbir uç kullanmıyor.
  - Web ve iOS `module_read_only` bekliyor (`StartBatchForm.tsx:438`, `StockReceiving.tsx:654,677`, `WaterProfiles.tsx:78`, `ios/Demleme/Modules/ModulesStore.swift:90`). Bu dallar gerçek sunucuyla çalışmaz; yalnız sahte yanıtlı testlerde geçer.
- **Etki:** Yazma isteği salt okunur modülde reddedilirse kullanıcı "modül kapalı" veya "yetki yok" anlamında metin görür, "salt okunur" metnini görmez. Bazı formlar modül durumunu önceden okuyup kilitlenir (`StartBatchForm.tsx:239-241`); hata, durum eskidiğinde veya ön kilit olmayan ekranda görünür. Veri kaybı yoktur.
- **Öneri:** Tek kod seç. ADR'ye uygun yol `ReadOnly` için `entitlement_required` dönmektir. Diğer yol `module_read_only` kodunu `ErrorCode`'a eklemek ve ADR'leri güncellemektir. Sonra `make gen` çalıştır, istemcideki `String(error.code)` geçişlerini kaldır, OpenAPI'de ücretli modül 403 örneğini güncelle (`openapi.rs:190-196`).
- **Risk / efor:** Orta / M. Eski istemciler yeni kodu tanımayabilir; web ve iOS aynı sürümde güncellenmeli. Kod seçimi bir sözleşme kararıdır.
- **Davranış değişir mi:** Evet, 403 gövdesindeki `code` değişir.
- **Regresyon testi:** `s12_trial_end.rs` ve `tests/modules.rs` içinde iki durumu ayrı doğrula: modül modda yok, modül salt okunur. Web'de `moduleErrorKind` testini sözleşmedeki kodla yaz.

### P2 · Denetim kaydının `summary` alanı ham eylem kodu

- **Yer:** `sunucu/crates/api/src/api_gaps.rs:995`; sözleşme `:940-941` ve örnek `:1027`.
- **Kanıt:** `summary: row.action.clone()`. Alan açıklaması "Short text for the screen", örnek değer "Recipe approved". Test ham kodu sabitliyor (`tests/audit_read.rs:193`). Web `Özet` sütununda bu değeri çevirmeden rozet olarak gösteriyor (`web/src/screens/e42/api.ts:47`; `E42Route.tsx` yalnız `action` ve `target` alanlarını çeviriyor). iOS da ham değeri yazıyor (`ProductScreenAuditViews.swift:86`).
- **Etki:** Kullanıcı `recipe.approve` gibi bir kod görür. Web'de aynı satırda çevrilmiş eylem adı da vardır; bu yüzden P2.
- **Öneri:** Sunucuda dil metni üretme. `summary` alanını sözleşmeden kaldır veya "eylem kodu" diye belgele. İstemciler metni eylem kodundan üretsin; web'de çeviri tablosu hazır (`e42/text.ts`). Web'de yinelenen `Özet` sütununu kaldır.
- **Risk / efor:** Düşük / S–M. Alanı kaldırmak iOS çözümleyicisini bozar (`AuditLogService.swift:84` zorunlu okur). Önce istemciyi güncelle.
- **Davranış değişir mi:** Evet, ekranda.
- **Regresyon testi:** Web'de `recipe.approve` içeren satırda ham kodun görünmediğini doğrula. iOS için aynı kontrolü ekle.

### P3 · Denetim kaydında `request_id` zorunlu ama hep boş

- **Yer:** `sunucu/crates/api/src/api_gaps.rs:996`; örnek `:1028`.
- **Kanıt:** `request_id: String::new()`. Üstteki yorum nedeni yazıyor: tabloda istek kimliği yok. Şema alanı `required` sayıyor ve örnek dolu bir değer gösteriyor. `actor.display_name` de aynı şekilde boş (`:990`), ama örnekte "Ada". Web ve iOS `request_id` alanını kullanmıyor.
- **Öneri:** Alanı şemadan kaldır veya `null` olabilen alan yap. Örnekleri gerçek yanıta uydur.
- **Risk / efor:** Düşük / S. `make gen` gerekir.
- **Davranış değişir mi:** Yanıtın biçimi değişir, ekran değişmez.
- **Regresyon testi:** `audit_read.rs` içinde gerçek yanıtın şema örneğiyle aynı doluluk kuralına uyduğunu doğrula.

### Claude'un ek bulgusu · P2 · iOS denetim kaydında kullanıcı adı boş görünüyor

- **Yer:** `ios/Demleme/Screens/ProductScreenAuditViews.swift:84`, `ios/Demleme/Screens/AuditLogService.swift:64`.
- **Kanıt:** Sunucu `display_name` alanını bilerek boş gönderiyor (`api_gaps.rs:982-990`). Web boş ad için yedek metin gösteriyor (`E42Route.tsx`, `text.unknownActor`). iOS değeri doğrudan yazıyor; satır boş kalır.
- **Öneri:** iOS'ta web'deki yedek metni kullan.
- **Risk / efor:** Düşük / S. **Davranış değişir mi:** Evet, yalnız ekran metni.
- **Regresyon testi:** Boş `display_name` ile yedek metnin göründüğünü doğrula.

## Düşük değer

- `sozlesme/katalog/uret.py:60`: `$ref` yanındaki anahtarlar atlanıyor. Doğru, ama `katalog.schema.json` içindeki 6 `$ref`'in hiçbirinde kardeş anahtar yok. İleride eklenirse sessizce geçmesin diye tek satırlık hata yeter.
- `sozlesme/katalog/uret.py:60`: Üstteki bulgunun aynısı, ikinci kez gelmiş.
- `sunucu/crates/api/src/idempotency.rs:118`: Çalışma alanı anahtarları kullanıcıya göre ayrılmıyor. Bilinçli karar: ADR-0007 (satır 150), migration `0006` satır 73-93 ve modül açıklaması aynı kapsamı yazıyor. Tablo iki kimliğin birlikte dolmasını yasaklıyor. Farklı gövde `422` alır.
- `sunucu/crates/api/src/idempotency.rs:104`: Özet, istek başlıklarını içermiyor. Modül açıklaması kapsamı açıkça yazıyor. Aynı anahtar, yol ve gövdenin farklı `Content-Type` ile gelmesi gerçek bir istemci akışı değil.
- `sunucu/crates/api/src/routes.rs:91`: `readyz` notu hata yanıtlarını yazmıyor. Hatalar bilerek tek yerden, `OperationSpec` ile ekleniyor. Üretilen belge doğru ve test ediliyor (`openapi.rs:290-296`).
- `sunucu/crates/api/src/routes.rs:129`: `version` hata dönemez, ama spec 4 kod sayıyor. Kodlar ara katmanlardan gelir. En fazla bir yorum satırı gerekir.
- `sunucu/crates/api/src/openapi.rs:194`: Ücretli modülde 403 yanıtı üzerine yazılıyor. Kod öyle, ama hiçbir handler kendi 403 yanıtını yazmıyor. Spec'teki bütün 403 kodları zaten tek yanıtta birleşiyor (`openapi.rs:103-121`). Kayıp yok.
- `web/src/api/billing.ts:36`: Ödeme isteği `Idempotency-Key` göndermiyor. Sunucuda anahtar isteğe bağlı ve yorum bunu biliyor (`billing_api.rs:343-345`). Çift tıklama `useBillingActions.ts:12` ile engelli, otomatik tekrar yok, canlı abonelik varsa sunucu `409` döner. Portal için anahtar zaten bilerek yok.

## Yanlış veya kanıtsız

- `sunucu/crates/api/src/api_gaps.rs:1078`: "`to` süzgeci belgeyle çelişiyor." Yanlış. Belge "before this time" diyor, SQL `<` kullanıyor. İkisi aynı.
- `sozlesme/katalog/uret.py:85`: "Yalnız ilk desen uygulanıyor." Yanlış. Döngü bütün eşleşen desenleri uygular. Kaptan bulguyu kendi metninde geri çekmiş.
- `sunucu/crates/api/src/error.rs:386`: "NaN yüzünden hata gövdesi boş kalabilir." Yanlış. `current` bir `serde_json::Value`'dur ve NaN taşıyamaz. Gövdenin diğer alanları metin, sayı ve sabit listedir; bu tiplerde serileştirme hatası yolu yok.

## Doğrulama planı

1. Hata kodu kararını ver, sonra sunucu, OpenAPI, web ve iOS'u tek zincirde değiştir.
2. `make gen` çalıştır ve üretilen dosyalarda yalnız beklenen farkı gör.
3. `cargo test -p api --test audit_read --test modules`, `s12_trial_end` ve web birim testlerini çalıştır.
4. E42 ekranını Türkçe ve İngilizce aç; ham kod ve boş ad kalmadığını gör.
