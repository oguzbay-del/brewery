# PostgreSQL (#2119)

- **İncelenen commit:** `a9fff8b2425c3a5dabeee5e256740c7623e0e155`
- **Yöntem:** Kaptan (Qwen4-35B) 24 aday bulgu üretti. Claude her adayı koddan doğruladı. Kod değiştirilmedi, test koşulmadı, veritabanı çalıştırılmadı.
- **Kapsam:** Kapsamdaki 102 dosyanın 102'si Kaptan'a gönderildi: `sunucu/migrations/` altındaki 84 göç ve `sunucu/crates/db/src/` altındaki 18 dosya.
- **Kapsam dışı:** `crates/db/tests`, tohum verisi (`crates/db/data`), API, worker ve billing içindeki SQL, `altyapi/` PostgreSQL ayarları, yedekleme, sorgu planları (`EXPLAIN`) ve gerçek veriyle performans. Bu alanlardaki kod yalnız bir adayı doğrulamak için açıldı. "Bulgu yok" bu alanlar için geçerli değildir.

> Güncelleme: incelenen commit'ten sonra `main`'e giren PR #2131 (`4d68869b`), worker bakımına `ensure_measurement_partitions` ve `purge_expired_idempotency_keys` çağrılarını ekledi. Aşağıdaki iki ek bulgu bu yüzden güncel `main`'de kapanmıştır.

## Sonuç

| Karar | Sayı |
| --- | --- |
| DOĞRU | 0 |
| DÜŞÜK DEĞER | 10 |
| YANLIŞ | 14 |
| KANITSIZ | 0 |
| **Toplam** | **24** |

En önemli:

- Kaptan'ın hiçbir adayı yapılmaya değer çıkmadı. P1 dediği dört adayın ikisi yanlış (#2, #13), ikisi düşük değerli (#4, #16).
- #13 önerisi uygulanmamalı: hesap silmede kullanıcının dosyaları depoda kalır.
- **P1 (Claude'un ek bulgusu):** Ölçüm bölümlerini açan işlevi hiçbir servis çağırmıyor. Göçten iki ay sonra bütün ölçüm kayıtları reddedilir.
- **P2 (Claude'un ek bulgusu):** Süresi dolan tekrar güvenliği (idempotency) kayıtlarını silen işlevi hiçbir servis çağırmıyor.
- 2 güvenlik maddesi (1 aday, 1 ek bulgu) özel güvenlik raporunda tutulur. Aday, yukarıdaki sayılara dahildir.

## Doğrulanan bulgular

Kaptan adaylarından DOĞRU çıkan yok. Aşağıdaki iki madde adaylar doğrulanırken bulundu ve 24'lük sayıma girmez.

### P1 · Claude'un ek bulgusu: ölçüm bölümleri göçten iki ay sonra biter

- **Yer:** `sunucu/migrations/0009_parti_ve_demleme_gunu.sql:314` (`ensure_measurement_partitions`), `:343` (ilk bölümler); eksik çağrı: `sunucu/crates/worker/src/maintenance.rs` (`tick_with_github`)
- **Kanıt:**
  - Göç, bölümleri göç gününden iki ay sonrasına kadar açar. Varsayılan (DEFAULT) bölüm yok.
  - `ensure_measurement_partitions` yalnız `crates/db/tests/batches.rs` içinde çağrılıyor. Worker'da, `migrate` ikilisinde ve `altyapi/` altında çağrı yok. `measurement.rs:5` yorumu ise worker'ın bölümleri önceden açtığını söylüyor.
  - Bölüm yoksa ekleme `23514` verir. API bunu `constraint_violated` alan hatasına çevirir (`crates/api/src/batches.rs:466`).
  - Cihaz okumasında 23 sınıfı hata kalıcı sayılır (`crates/devices/src/apply.rs:31`). Okuma yeniden denenmez, ölü mektup akışına gider.
  - Örnek: Aralık 2026'da kurulan ortamda 1 Mart 2027'den sonraki ölçümler yazılamaz.
- **Öneri:** Worker bakımına günlük bir iş ekle: `SELECT ensure_measurement_partitions(2)`. Hata olursa alarm üret. İlk dağıtımdan önce yap.
- **Risk / efor:** Düşük risk; işlev hazır, tekrar çalışması güvenli, hak `app_worker`'da. Efor S.
- **Davranış değişir mi:** Evet. Yeni ayların ölçümleri kabul edilir.
- **Regresyon testi:** İleri bir ayın bölümünü sil, worker bakım turunu çalıştır, bölümün açıldığını ve o aya ölçüm yazıldığını doğrula.

### P2 · Claude'un ek bulgusu: süresi dolan idempotency kayıtları silinmiyor

- **Yer:** `sunucu/migrations/0006_denetim_ve_altyapi.sql:97` (`purge_expired_idempotency_keys`); eksik çağrı: `sunucu/crates/worker/src/maintenance.rs`
- **Kanıt:** İşlevi yalnız `crates/db/tests/infra.rs` çağırıyor. API, süresi dolan satırı yalnız aynı anahtar yeniden gelirse siler (`crates/api/src/idempotency.rs`, `claim`). Anahtarlar pratikte tekrar gelmez. Satırlar yanıt gövdesiyle birlikte birikir; tasarımdaki süre 24 saattir.
- **Öneri:** Aynı günlük bakım işine bu çağrıyı ekle.
- **Risk / efor:** Düşük risk. İlk çalışmada çok satır silinebilir; dağıtımdan önce eklenirse sorun olmaz. Efor S.
- **Davranış değişir mi:** Kullanıcı için hayır. Tablo büyümesi durur.
- **Regresyon testi:** Süresi dolmuş ve dolmamış birer satır ekle, bakım turunu çalıştır, yalnız dolmuş satırın silindiğini doğrula.

## Düşük değer

- `sunucu/crates/db/src/library.rs:464` · Kimlik için MD5 (#1): Güvenlik amacı yok, sabit kimlik üretir. Değiştirmek bütün kütüphane kimliklerini değiştirir ve tarif başvurularını bozar. Önerilen `hashtext()` 32 bittir, UUID'ye yetmez.
- `sunucu/crates/db/src/library.rs:497` · `AssertSqlSafe` ile dinamik SQL (#3): Araya giren değerler sabittir. İstenen test zaten var: `crates/db/tests/library_seed.rs` tohumu gerçek veritabanında çalıştırır.
- #4 · Güvenlik adayı: Yer, iddia ve gerekçe özel güvenlik raporunda.
- `sunucu/crates/db/src/audit.rs:399` · Denetim zamanı uygulama saatinden (#5): Doğru, ama sırayı `seq` ve kilitli zincir başı belirler. `now()` işlemin başlangıç zamanıdır; kilit bekleyen işlemde sıra ile zaman ters düşebilir.
- `sunucu/crates/db/src/maintenance.rs:256` · Çalışma alanı başına bir işlem (#11): Doğru ve bilinçli. İşlev RLS bağlamıyla çalışır, günde bir kez koşar. Ölçülmüş bir yavaşlık yok.
- `sunucu/migrations/0258_oauth_denetimler.sql:114` · Yönetici denetimi satır başına çalışabilir (#14): Seyrek bir yönetici işlemidir ve satır sayısı küçüktür. Sonuç doğrudur.
- `sunucu/migrations/0281_alarm_yukseltme.sql:93` · `deleted_at` süzgeci yok (#16): Süzgeç gerçekten yok, ama hiçbir kod `alert_escalations.deleted_at` yazmıyor. Zincir `due_at = NULL` ile durur. İşlev bir gün değişirse süzgeç eklenebilir.
- `sunucu/crates/db/src/support_issues.rs:73` · Eşleşme yoksa NULL döner (#19): Tür doğrudur. Tek çağıran `unwrap_or(item.attempts)` kullanır ve değeri yalnız günlüğe yazar (`crates/worker/src/support_anonymize.rs:81`).
- `sunucu/migrations/0013_kapsam_butunlugu.sql:33` · Tetikleyici çağıranın RLS'i altında (#20): Bilinçli; dosya başında yazılı. Kaptan da kusur bulmadı. Verdiği dosya adı hatalıydı.
- `sunucu/migrations/0210_ice_ve_disa_aktarma.sql:36` · `VOLATILE` yazılmamış (#21): PostgreSQL varsayılanı zaten `VOLATILE`. Yalnız biçim.

## Yanlış veya kanıtsız

- `sunucu/crates/db/src/library.rs:524` · Tohum kullanıcının ikamelerini siler (#2; Kaptan satırı 523): `ingredient_substitutes` tablosunda `workspace_id` yok. Yalnız ortak veridir ve uygulama rollerinin tek hakkı SELECT'tir (`0289:23-39`).
- `sunucu/migrations/0257_oauth.sql:108` · `oauth_clients` bütün rollere açık (#6): Politika tek başına hak vermez. SELECT hakkı yalnız `app_api`'dedir (`0257:118`).
- `sunucu/migrations/0009_parti_ve_demleme_gunu.sql:299` · Bölüm adı tırnaksız (#7): Ad `%I` ile tırnaklanır. Girdi `date` türündedir ve ad yalnız yıl ile aydan oluşur.
- `sunucu/migrations/0008_tarif.sql:324` · Koruma yeni sütunu sessizce atlar (#8): Tersi geçerli. Yeni sütun kendiliğinden korunur; serbest bırakmak için listeye eklemek gerekir. Güvenli varsayılan budur. Güncel işlev `0260:29`'dadır.
- `sunucu/migrations/0009_parti_ve_demleme_gunu.sql:343` · 2026 öncesi ölçüm yazılamaz (#9): `0102:29` bu tarihler için `measurements_legacy` bölümünü ekler.
- `sunucu/migrations/0101_f21_calisma_alani_silme.sql:100` · Hatada bağlam geri yüklenmez (#10): Hata işlemi ya da savepoint'i geri alır. PostgreSQL, `set_config(..., true)` değerini de onunla geri alır.
- `sunucu/migrations/0005_uyelik_ve_yetki.sql:224` · `owner_lookup` gereksiz (#12): Tablolarda `FORCE ROW LEVEL SECURITY` var ve sahibi de bağlar. Politika kalkarsa arama işlevleri satır bulamaz. `app_owner` oturum açamaz.
- `sunucu/migrations/0221_hesap_silme_isci.sql:225` · Silinmiş satırların dosyaları da listelenir (#13): Bu bilinçli olmalıdır. İşlev hesap silmede bütün nesneleri bulur. Önerilen süzgeç, yumuşak silinmiş dosyaları depoda bırakır.
- `sunucu/migrations/0258_oauth_denetimler.sql:144` · Kod tekrarı denetime yazılmaz (#15): Yazılır. `crates/api/src/oauth/server.rs:560` `OauthGrantRevoke` kaydını ekler; `crates/api/tests/oauth.rs:790` bunu denetler.
- `sunucu/migrations/0281_alarm_yukseltme.sql:86` · İki worker aynı bildirimi gönderir (#17): Liste yalnız adaydır. `run_level` satırı `FOR UPDATE SKIP LOCKED` ile kilitler ve koşulu yeniden bakar (`crates/notifier/src/escalation.rs:226`). Bildirimde ayrıca `dedupe_key` var.
- `sunucu/migrations/0291_ortak_ev_alani_silinmez.sql:70` · Yönetici yoksa `last_owner` atlanır (#18): Yönetici yoksa silinen kullanıcı da yönetici değildir; hata gerekmez. Başka etkin üye varsa çalışma alanı silinmez, yalnız üyelik kapanır.
- `sunucu/migrations/0285_abonelik_baska_calisma_alani.sql:28` · Çok satırda hata verir (#22): `UNIQUE (source, external_id)` var (`0012:23`). Ayrıca tek değer dönen SQL işlevi çok satırda hata vermez, ilk satırı döndürür.
- `sunucu/migrations/0290_abonelik_bekleyen_talepler.sql:37` · Sıra saat içinde değişmez (#23): Tek çağıran iş saatte bir çalışır (`crates/worker/src/maintenance.rs`, `JOB_WAITING_SUBSCRIPTIONS`). Her çalışmada sıra yenilenir.
- `sunucu/migrations/0240_destek_otomatik_kapatma.sql:12` · Hatada bağlam geri yüklenmez (#24): #10 ile aynı neden.

## Doğrulama planı

1. Worker bakım işini ekle; iki regresyon testini gerçek PostgreSQL ile çalıştır (`make up`, `cargo test -p worker`).
2. `make kind-test` ile işin worker'da başladığını ve `maintenance_runs` satırını yazdığını doğrula.
3. Dağıtımdan önce bölüm listesine bak: bugünden en az iki ay ilerisi açık olmalı.
4. Kapsam dışı kalan SQL (API, worker, billing) ve sorgu planları için ayrı inceleme yap.
