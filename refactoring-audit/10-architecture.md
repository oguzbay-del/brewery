# Mimari (#2126)

- **İncelenen commit:** `a9fff8b2425c3a5dabeee5e256740c7623e0e155`
- **Yöntem:** Kaptan (Qwen4-35B) aday bulgu üretti. Claude her adayı koddan doğruladı. Kod değiştirilmedi, test koşulmadı.
- **Kapsam:** Seçilen 54 dosyanın 54'ü 3 parça halinde gönderildi: 20 `Cargo.toml`, 19 `lib.rs`, 6 `main.rs`, 7 web dosyası (yönlendirme, modül kapısı, eslint) ve `belgeler/dongu` altındaki 2 Python dosyası.
- **Kapsanmayan:** Crate'lerin iç modülleri, iOS mimarisi, web ekranları, Kubernetes ve ağ katmanı, ADR'lerin kodla karşılaştırması. Bu rapor giriş noktalarına ve bağımlılık bildirimlerine bakar; tam bir mimari inceleme değildir.

## Sonuç

| Karar | Sayı |
| --- | --- |
| DOĞRU | 4 |
| DÜŞÜK DEĞER | 3 |
| YANLIŞ | 2 |
| KANITSIZ | 0 |
| **Toplam** | **9** |

P0 veya P1 yok. En önemliler:

1. Görev yönlendirici için üç ayrı, bağlam üretici için iki ayrı uygulama var; hiçbirini bir iş akışı çağırmıyor (Claude'un ek bulgusu, P2).
2. Kalıcı veritabanı hatası kuralı dört crate'te, `enter_workspace` iki crate'te kopya (P2).
3. `storage` crate'i iki bağımlılığın sürümünü ortak tablodan almıyor (P3).

## Doğrulanan bulgular

### P2 · Olay tüketicilerinde aynı hata kuralı dört kez yazılmış

- **Yer:** `sunucu/crates/notifier/src/lib.rs:66-89`, `sunucu/crates/support/src/lib.rs:86-108`. Kaptan'ın görmediği iki kopya daha: `sunucu/crates/billing/src/apply.rs:91-102`, `sunucu/crates/devices/src/apply.rs:31-42`.
- **Kanıt:** Dört yerde de SQLSTATE `23` ile başlayan hata kalıcı, kalanı tekrar denenir sayılıyor. `enter_workspace` işlevi `notifier` ve `support` içinde satır satır aynı. `support` zaten `notifier`'a bağlı; `billing` de `notifier::enter_workspace` kullanıyor.
- **Öneri:** `events::consumer` içine tek bir sınıflandırma işlevi koy; dört crate onu çağırsın. `enter_workspace` işlevini `db` crate'ine taşı.
- **Risk / efor:** Düşük / S. `events` crate'i `db`'ye bağlı; yeni bir döngü oluşmaz. Crate'lerin hata tipleri farklı, dönüşüm yerinde kalmalı.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Ortak işlev için `23505` kalıcı, `40001` tekrar, veritabanı dışı hata tekrar. Dört crate'in mevcut testleri.

### P3 · `storage` crate'i `hmac` sürümünü kendisi yazıyor

- **Yer:** `sunucu/crates/storage/Cargo.toml:12`; ortak tablo `sunucu/Cargo.toml:52`.
- **Kanıt:** İki yerde de `0.13.0` yazıyor. `api` crate'i `hmac.workspace = true` kullanıyor. Bugün sürüm farkı yok; risk, ortak tablo yükseltilince `storage`'ın eski sürümde kalmasıdır.
- **Öneri:** `hmac.workspace = true`.
- **Risk / efor:** Çok düşük / S. **Davranış değişir mi:** Hayır.
- **Regresyon testi:** `cargo check -p storage`, `cargo test -p storage`; `Cargo.lock` değişmemeli.

### P3 · `storage` crate'i `reqwest` sürümünü ve özelliklerini kendisi yazıyor

- **Yer:** `sunucu/crates/storage/Cargo.toml:13`; ortak tablo `sunucu/Cargo.toml:56`.
- **Kanıt:** Sürüm aynı, özellik listesi dar: yalnız `rustls`. Ortak tabloda `json` ve `http2` de var. `storage` kodunda `json` kullanımı yok; eksik özellik hatası da yok. `api` ve `worker` ikilileri ortak listeyi kullanan crate'lerle derlendiği için Cargo özellikleri orada zaten birleşir.
- **Öneri:** `reqwest.workspace = true`. Dar liste bilerek seçildiyse nedenini tek satırla yaz. `hmac` ile aynı PR'da yap.
- **Risk / efor:** Düşük / S. **Davranış değişir mi:** `api` ve `worker` için hayır. `storage` tek başına derlenirse `http2` açılır.
- **Regresyon testi:** `cargo test -p storage` ve `tests/s3_live.rs`.

### P3 · Görev yönlendiricinin A7 açıklaması eski

- **Yer:** `belgeler/dongu/task_router.py:34-35` ve `:194`.
- **Kanıt:** Açıklama yalnız DeepSeek'in `hard` yollardan men edildiğini söylüyor. Kod Kaptan'ı da engelliyor. Test Kaptan engelini bekliyor (`belgeler/dongu/tests/test_task_router.py:93-100`). Yani kod doğru, açıklama eski. Bu dosyayı çalıştıran bir iş akışı yok; Kaptan'ın verdiği P1 bu yüzden yersiz.
- **Öneri:** A7'ye Kaptan'ı ekle. Aşağıdaki ek bulguda bu kopya silinirse iş kendiliğinden kapanır.
- **Risk / efor:** Yok / S. **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Mevcut test yeterli.

### Claude'un ek bulgusu · P2 · Döngü yardımcıları kopya ve bağlı değil

- **Yer:** `belgeler/dongu/context_builder.py` (264 satır) ve `.github/scripts/context_builder.py` (496 satır). `belgeler/dongu/task_router.py` (297 satır) ve `.github/scripts/task_router.py` (479 satır). Üçüncü yönlendirici: `belgeler/scripts/loop_task_router.py` (376 satır).
- **Kanıt:**
  - Dosyalar aynı işin farklı uygulamaları; yalnız birkaç satır sapmış kopyalar değil. Örnek: `.github` yönlendiricisi varsayılan 5 yeni iş açar ve Kaptan'ı tanımaz (`:35`, `:51`). `belgeler/dongu` sürümü 33 kullanır ve Kaptan'ı tanır (`:53-56`). `loop_task_router.py` sahip listesinde de Kaptan yok (`:19`).
  - Depo genelinde ad araması yalnız dosyaların kendilerini ve testlerini buluyor. `.github/workflows`, `.circleci` ve `Makefile` hiçbirini çağırmıyor.
  - Testleri de CI'da koşmuyor. `belgeler.yml:55-68` ve `.circleci/test-suites.yml` test dosyalarını tek tek sayıyor; bu dosyalar listede yok.
- **Etki:** Bugün çalışan sisteme etkisi yok. Kurallar üç yerde ayrışıyor ve biri bağlanırsa hangisinin doğru olduğu belli değil.
- **Öneri:** Loop v3 (#712) için tek sürüm seç, diğerlerini sil. Seçilen sürümün testini `belgeler.yml` listesine ekle. Loop v3 artık istenmiyorsa hepsini sil. Seçim sahibin veya döngü sorumlusunun kararıdır.
- **Risk / efor:** Düşük / S. `.github/` C sınıfı yoldur; silme için onay gerekir.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Seçilen sürümün mevcut birim testleri CI'da koşsun. Silmeden önce ad aramasını tekrarla.

## Düşük değer

- `sunucu/crates/api/Cargo.toml:20`: `engine-client` ortak tabloda değil. Doğru, ama onu kullanan tek crate `api`. Sürümü zaten çalışma alanından gelir. Yalnız görünüş tutarlılığı.
- `sunucu/crates/ingest/src/lib.rs:20`: `billing::jws` yeniden dışa açılıyor. `billing::jws` zaten açık bir modül; `api` testleri de `ingest::jws` yolunu kullanıyor. Zararı yok, kazancı yalnız içe aktarma yolu.
- `sunucu/crates/api/src/main.rs:60`: Bazı ortam değişkenleri `ApiConfig` dışında okunuyor. Doğru, ama diğer servisler de böyle: `ingest/src/lib.rs:112-165` ve `worker/src/background.rs:162-187`. Paddle ve motor ayarlarının kendi `from_env` işlevleri var. Eksik değer başlangıçta uyarı veriyor. Toplu taşıma şimdi değmez.

## Yanlış veya kanıtsız

- `sunucu/crates/ingest/src/lib.rs:102`: "GitHub webhook'u cihaz gövde sınırı ve hız sınırı altında." Yanlış. Axum'da `.layer()` yalnız kendisinden önce eklenen rotaları sarar. GitHub rotası iki katmandan sonra ekleniyor (`:100-102`); 8 KiB cihaz sınırı ve cihaz sınırlayıcısı ona uygulanmaz. Satırı `hooks` grubuna taşımak yalnız okunurluğu artırır.
- `belgeler/dongu/context_builder.py:249`: "Reddetme ve karartma farkı belgelenmemiş." Yanlış. Fark satır 26'daki yorumda ve `build_context` açıklamasında (satır 211-215) yazıyor.

## Doğrulama planı

1. `storage` bağımlılıklarını tek küçük PR'da düzelt: `cargo check --workspace`, `cargo test -p storage`, `Cargo.lock` farkı.
2. Ortak hata sınıflandırmasını ayrı PR'da yap: `notifier`, `support`, `billing`, `devices`, `events` testleri.
3. Döngü yardımcıları için önce hangi sürümün kalacağına karar ver, sonra sil ve CI listesini güncelle.
