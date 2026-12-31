# M5: OAuth ve MCP bağımsız güvenlik incelemesi

- Tarih: 2026-12-31
- İnceleyen: Claude (Opus 5.6)
- Kapsam: `sunucu/crates/api/src/oauth/`, `sunucu/crates/api/src/mcp/`; bunların dayandığı `context.rs`, `authz.rs`, `search.rs`, `stock.rs`, `recipes.rs` bölümleri ve `0257`, `0258` göçleri. Ölçüt: [ADR-0015](../../adr/0015-mcp-ve-oauth.md).
- Yöntem: kod okuma, ardından her önemli bulgu için düzeltmeden önce düşen test. Canlı sızma testi, gerçek Claude veya ChatGPT istemcisiyle deneme yapılmadı.

## Sonuç

Kritik bulgu yok. Altı önemli bulgu var; altısı da bu dalda düzeltildi. Yedi orta ve düşük bulgu açık kaldı. Çalışma alanları arasında veri sızması bulunmadı.

| id | önem | alan | başlık | durum |
| --- | --- | --- | --- | --- |
| M5-1 | önemli | MCP ek bilgileri | Değer değiştiren iki araç kendini yıkıcı değil diye bildiriyor | düzeltildi |
| M5-2 | önemli | İstem enjeksiyonu | Görünmez varyasyon seçicileri çıktıdan silinmiyor | düzeltildi |
| M5-3 | önemli | Onay ekranı | Uygulama şemasıyla sahte ana bilgisayar gösterilebiliyor | düzeltildi |
| M5-4 | önemli | Belirteç ucu | Herkes, bir istemcinin bütün kullanıcılarının yenilemesini durdurabiliyor | düzeltildi |
| M5-5 | önemli | Belirteç ve iptal | İstemci belgesine ulaşılamayınca yenileme ve iptal çalışmıyor | düzeltildi |
| M5-6 | önemli | CIMD önbelleği | Kısa önbellekli istemci her beş dakikanın dördünde bağlanamıyor | düzeltildi |
| M5-7 | orta | Denetim | Ajanın ezdiği eski değer hiçbir yerde kalmıyor | açık |
| M5-8 | orta | Kapsam | Yazma kapsamı, okuma kapsamı olmadan veri döndürüyor | açık |
| M5-9 | orta | `/authorize` | Kayıtlı herhangi bir adrese onaysız yönlendirme | açık |
| M5-10 | orta | Hız sınırı | OAuth'a özel sınırlar açık API'de uygulanmıyor | açık |
| M5-11 | düşük | SSRF | Bazı IPv6 aralıkları özel sayılmıyor | açık |
| M5-12 | düşük | Tekrar anahtarı | Yeni oturumdaki aynı çağrı eskisinin tekrarı sayılabiliyor | açık |
| M5-13 | düşük | Çeşitli | Aşağıdaki küçük maddeler | açık |

## Düzeltilen bulgular

### M5-1: `destructiveHint: false`

MCP şemasında `false`, aracın yalnız ekleme yaptığını söyler. İstemci bu işarete bakıp kullanıcıya sormayabilir.

- `update_draft_version` verilen alanları ve satır listelerini eskisinin yerine yazar.
- `add_to_shopping_list` satırın miktarını değiştirir. Tariften ekleme yolu da aynı sürümün açık satırlarını yeni miktarla ezer ve stoğun karşıladığı satırı listeden siler (`stock.rs`, `shopping_from_recipe`).

İki araç artık `destructiveHint: true` bildirir ve açıklamaları bu davranışı yazar. `create_draft_recipe` ve `add_measurement` yalnız ekler; onlarda `false` doğrudur.

Test: `only_a_tool_that_adds_and_never_replaces_says_it_is_not_destructive`.

### M5-2: görünmez karakterle talimat taşıma

Saldırgan bir tarif adına veya nota, her baytı bir varyasyon seçicisiyle (U+FE00–FE0F, U+E0100–E01EF) kodlanmış talimat gizleyebilir. İnsan bunu ekranda görmez, model okuyabilir. `output.rs` ADR'deki aralıkları siliyordu; bu aralıkları ve boş görünen harfleri (ör. U+3164, U+115F) silmiyordu.

Bunların hepsi artık silinir. Yan etki: emoji sunum seçicisi de silinir, emoji düz biçimde görünebilir.

Test: `text_hidden_in_invisible_characters_is_removed`.

### M5-3: onay ekranında sahte ana bilgisayar

DCR her özel şemayı kabul eder. `evil://claude.ai/cb` adresini kaydeden istemci için onay ekranı "claude.ai" gösteriyordu. Bütün istemciler "doğrulanmamış" olduğu için bu satır, kullanıcının sahte istemciyi ayırt ettiği ana işarettir. Saldırı, kurbanın cihazında o şemayı açan bir uygulama ister.

`host_of` artık yalnız `http` ve `https` için ana bilgisayar döndürür. Web ekranı boş değerde "Bu cihazdaki bir uygulama" yazar; web kodu değişmedi.

Test: `an_app_scheme_has_no_host_on_the_consent_screen`.

### M5-4: belirteç ucunda ortak sınır

Sınır yalnız istemci başınaydı (dakikada 30). İstemci kimliği herkese açıktır ve CIMD istemcisini bütün kullanıcıları paylaşır. Kimliği bilen biri dakikada 31 geçersiz istekle herkesin yenilemesini `429` ile durdurabiliyordu.

Anahtar artık istemci ve çağıran IP'dir. Değer (30) değişmedi.

Test: `a_stranger_cannot_use_up_the_token_limit_of_a_client`.

### M5-5: yenileme ve iptal belgeye bağlıydı

`/token` ve `/revoke`, önbellek süresi bitince istemci belgesini yeniden çekiyordu. Belge adresi yanıt vermezse yenileme ve istemcinin yaptığı iptal `503` alıyordu; iptal edilmek istenen belirteç geçerli kalıyordu. Uçlar ayrıca oturumsuz bir istekle dışarı istek yaptırıyordu.

İki uç artık yalnız kayıtlı istemciye bakar. Kod ve belirteç zaten yalnız kayıtlı istemci için vardır.

Bilinen sonuç: istemci belgesini yayından kaldırırsa mevcut bağlantılar bununla kapanmaz. Kullanıcı bağlantıyı Bağlı uygulamalar'dan kaldırır.

Test: `refresh_and_revoke_do_not_need_the_client_document`.

### M5-6: önbellek, çekme aralığından kısaydı

`no-store` veya kısa `max-age` veren belge 60 saniye önbellekte kalıyordu, ama aynı belge beş dakikada bir çekilebiliyordu. Aradaki dört dakikada `/authorize` `503` veriyordu. En kısa önbellek süresi artık beş dakikadır.

Test: `cache_time_is_bounded`. Bu testteki eski beklenti (`no-store` için 60) hatalı davranışı sabitliyordu ve değiştirildi.

## Açık bulgular

- **M5-7 (orta): eski değer kaybolur.** ADR 6.1 yazmaların geri alınabilir olduğunu söyler. `verify::audit_write` ise `previous_value` ve `new_value` alanlarını boş yazar, taslağın da geçmişi yoktur. Enjeksiyonla ezilen taslak geri getirilemez. Öneri: denetim satırına eski değeri ya da en az değişen alanları yaz. Kişisel veri ve satır boyutu kararı gerekir.
- **M5-8 (orta): yazma yanıtı okuma verisi taşır.** ADR 4'e göre kapsamlar birbirini içermez. `shopping:write` tek başına `covered` satırlarında eldeki stok miktarını (`on_hand`) görür. `recipes:draft` tek başına taslağın tam içeriğini geri alır. Kaydın kimliğini bilmek gerekir. Öneri: okuma kapsamı yoksa yanıtı kimlik ve sürümle sınırla.
- **M5-9 (orta): açık yönlendirme.** Kayıt herkese açıktır. Hatalı bir `/authorize` isteği, kullanıcıya bir şey sormadan `auth.gristora.com`'dan istemcinin adresine yönlendirir; kimlik avında güvenilir alan adı olarak kullanılabilir (RFC 9700, 4.11.2). Öneri: doğrulanmamış istemcide hatayı bizim sayfamızda göster. Bu, istemcinin gördüğü davranışı değiştirir.
- **M5-10 (orta): açık API sınırları.** ADR 7'deki istemci, günlük yazma ve toplam OAuth sınırları yalnız `mcp::limit` içindedir. `/v1`'e OAuth ile gelen istekte yalnız genel kullanıcı ve çalışma alanı sınırı çalışır. Açık API yayımlanmadan önce kapatılmalıdır.
- **M5-11 (düşük): SSRF aralıkları.** `client::private` IPv4 uyumlu `::/96`, `64:ff9b:1::/48`, `fec0::/10` ve Teredo `2001::/32` aralıklarını tanımaz. Sömürü, kümede bu yolları çeviren bir ağ ister.
- **M5-12 (düşük): tekrar anahtarı.** Anahtar onay, JSON-RPC kimliği, araç ve argümanlardan türer. Çoğu istemci kimliği her oturumda baştan sayar. Aynı kimlik ve aynı argümanla gelen yeni bir çağrı eski yanıtı alır ve iş yapılmaz.
- **M5-13 (düşük): küçük maddeler.**
  - `client_name` görünmez ve yön karakterlerini kabul eder.
  - `OAUTH_CIMD_ALLOW_INSECURE` üretimde açılırsa sunucu uyarmaz.
  - `OAuthBinding::via` kaynağın `/mcp` ile bitmesine bakar; başka bir adres denetim kanalını yanlış yazar.
  - OAuth denetim satırı yazılamazsa yalnız günlüğe hata düşer.
  - 64 KiB sınırı tek kopyayı sayar; yanıt aynı JSON'u iki kez taşır.
  - Belge ilk çekişte alınamazsa istemci beş dakika bekler.

## Denetlenen ve sorun bulunmayan konular

- **Belirteçler:** 32 rastgele bayt, yalnız SHA-256 özeti saklanır, her istekte veritabanına bakılır. PKCE yalnız `S256`. Kod tek kullanımlıktır; kod veya yenileme belirteci tekrar gelirse onay kapanır.
- **Kaynak bağı:** MCP belirteci `/v1`'de, API belirteci `/mcp`'de `401` alır. Belirteç iletilmez.
- **Kapsam:** her işlem listeden kapsam ister. Rol ile kapsam kesişir. Yayımlama, onay, stok hareketi ve silme uçları listede yoktur.
- **Çalışma alanı ayrımı:** araçlarda çalışma alanı parametresi yoktur, RLS ikinci katmandır. Yeni test `no_id_argument_reaches_another_workspace` karşılaştırma, ölçekleme, taslak açma ve değiştirme, malzeme başvurusu ve alışveriş satırını başka çalışma alanının kimlikleriyle dener. Düzeltmeden önce de geçti. `folder_id`, `style_id`, `equipment_id` bu testte yoktur.
- **Enjeksiyon:** kullanıcı metni işaretlidir, bağlantı ve görsel kaçışlanır, araç metinleri sabittir, dışarı gönderen araç yoktur.
- **Maliyet:** alanlar hem `costs:read` hem `cost.view` ister.

## ADR-0015 için öneri

Kabul edilmiş karar kaydı bu işte değiştirilmedi. İki madde artık koddan farklıdır:

1. Madde 6.4: "yazma araçları `destructiveHint: false`" yerine "yalnız ekleyen yazma araçları `false`, değer değiştirenler `true`".
2. Madde 7: "Belirteç ucu, istemci" yerine "Belirteç ucu, istemci ve IP". Barındırılan bir ajan bütün kullanıcılarını az sayıda IP'den yenilerse dakikada 30 yine dar gelebilir; değer beta öncesi gözden geçirilmelidir.

## Doğrulama

`origin/main` birleştirildikten sonra, PostgreSQL 17 ve Redis ile:

- `cargo fmt --all -- --check` ve `cargo clippy -p api --all-targets -- -D warnings`: temiz.
- `api` birim testleri (181) ve `oauth` (20), `mcp` (11), `adr0008` (25), `recipes` (28), `stock` (9), `modules` (11), `search` (2) uçtan uca testleri: 287 test geçti.
- Düzeltmeden önce, düzeltmelere ait altı test beklenen nedenle düştü.
- `gen-openapi` sözleşmede fark üretmedi.

Çalıştırılmadı: `api` crate'inin öteki uçtan uca testleri, öteki crate'ler, web ve iOS testleri, kind duman testi. Testler PostgreSQL 17 ister; göçler 16'da çalışmaz.
