# M5: OAuth ve MCP bağımsız güvenlik incelemesi

- Tarih: 2026-12-31
- İnceleyen: Claude (Opus 5.6)
- Kapsam: `sunucu/crates/api/src/oauth/`, `sunucu/crates/api/src/mcp/`; bunların dayandığı `context.rs`, `authz.rs`, `search.rs`, `stock.rs`, `recipes.rs` bölümleri ve `0257`, `0258` göçleri. Ölçüt: [ADR-0015](../../adr/0015-mcp-ve-oauth.md).
- Yöntem: kod okuma, ardından her önemli bulgu için düzeltmeden önce düşen test. Canlı sızma testi, gerçek Claude veya ChatGPT istemcisiyle deneme yapılmadı.

## Sonuç

Kritik bulgu yok. Altı önemli bulgu var; altısı da bu dalda düzeltildi. Yedi orta ve düşük bulgudan ikisi (M5-10, M5-11) sonraki turda düzeltildi, ikisi (M5-8, M5-13) kısmen düzeltildi, üçü (M5-7, M5-9, M5-12) karar bekliyor. Çalışma alanları arasında veri sızması bulunmadı.

| id | önem | alan | başlık | durum |
| --- | --- | --- | --- | --- |
| M5-1 | önemli | MCP ek bilgileri | Değer değiştiren iki araç kendini yıkıcı değil diye bildiriyor | düzeltildi |
| M5-2 | önemli | İstem enjeksiyonu | Görünmez varyasyon seçicileri çıktıdan silinmiyor | düzeltildi |
| M5-3 | önemli | Onay ekranı | Uygulama şemasıyla sahte ana bilgisayar gösterilebiliyor | düzeltildi |
| M5-4 | önemli | Belirteç ucu | Herkes, bir istemcinin bütün kullanıcılarının yenilemesini durdurabiliyor | düzeltildi |
| M5-5 | önemli | Belirteç ve iptal | İstemci belgesine ulaşılamayınca yenileme ve iptal çalışmıyor | düzeltildi |
| M5-6 | önemli | CIMD önbelleği | Kısa önbellekli istemci her beş dakikanın dördünde bağlanamıyor | düzeltildi |
| M5-7 | orta | Denetim | Ajanın ezdiği eski değer hiçbir yerde kalmıyor | açık (karar) |
| M5-8 | orta | Kapsam | Yazma kapsamı, okuma kapsamı olmadan veri döndürüyor | kısmen düzeltildi (açık API açık) |
| M5-9 | orta | `/authorize` | Kayıtlı herhangi bir adrese onaysız yönlendirme | açık (karar) |
| M5-10 | orta | Hız sınırı | OAuth'a özel sınırlar açık API'de uygulanmıyor | düzeltildi |
| M5-11 | düşük | SSRF | Bazı IPv6 aralıkları özel sayılmıyor | düzeltildi |
| M5-12 | düşük | Tekrar anahtarı | Yeni oturumdaki aynı çağrı eskisinin tekrarı sayılabiliyor | açık (karar) |
| M5-13 | düşük | Çeşitli | Aşağıdaki küçük maddeler | kısmen düzeltildi |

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

### M5-8: yazma yanıtı okuma verisi taşıyordu (MCP)

ADR 4'e göre kapsamlar birbirini içermez. Yalnız `shopping:write` veren belirteç `covered` satırlarında eldeki stok miktarını, yalnız `recipes:draft` veren belirteç taslağın tam içeriğini görüyordu.

- `recipes:read` yoksa sürüm yazan araçlar yalnız `revision` ile sürümün `id`, `recipe_id`, `number` ve `status` alanlarını döndürür.
- `stock:read` yoksa alışveriş aracı yalnız satırların `id` ve `version` alanlarını, bir de `covered_count` ve `unlinked_count` sayılarını döndürür. Sayı, bir malzemenin stokta yettiğini hâlâ belli eder; miktarı ve adı vermez.
- Yeni tarif açma yanıtı değişmedi: içeriğini ajan kendisi göndermiştir.

Test: `a_write_scope_alone_returns_no_stored_data`. `/v1` yanıtı değişmedi (aşağıda, Açık bulgular).

### M5-10: açık API'de OAuth sınırları

ADR 7'deki istemci, günlük yazma, çalışma alanı ve kullanıcı sınırları artık `oauth::limits` içindedir. MCP araç çağrısında ve `/v1`'e OAuth ile gelen istekte aynı sayaçlar çalışır; iki belirteç alan istemci iki kat sınır kazanmaz.

Bilinen eksik: `/v1`'deki `429` yanıtında `Retry-After` doğrudur, ama `RateLimit` başlığı genel sınırlardan birini gösterir. Düzeltmek `context.rs` değişikliği ister; o dosya bu işin dışındaydı.

Testler: `the_open_api_has_the_limits_of_oauth_clients`, `each_scope_has_the_limit_of_its_kind`.

### M5-11: SSRF aralıkları

`client::private` artık `::/96`, `64:ff9b:1::/48`, `fec0::/10` ve `2001::/32` aralıklarını da reddeder.

Test: `private_and_local_addresses_are_refused`.

### M5-13: düzeltilen küçük maddeler

- `client_name` içindeki görünmez ve yön karakterleri silinir (araç çıktısıyla aynı liste). Önceden kaydedilmiş DCR adları değişmez. Test: `a_client_name_has_no_hidden_characters`.
- `OAUTH_CIMD_ALLOW_INSECURE` açıksa sunucu açılışta uyarı yazar. Test: `from_lookup_allow_insecure_one_gives_true` uyarı metnini denetler; günlüğe yazıldığını denetlemez.
- Denetim kanalı kaynağın adresine değil, belirteci kabul eden sunucuya bakar. Test: `the_audit_channel_does_not_depend_on_the_address`.

### Ek: E42 geçmişi yenileme tekrarını göstermiyordu

`oauth.refresh_reuse` satırı yazılıyordu ama E42 listesinde yoktu; yönetici, bağlantının çalınmış olabilecek bir belirteç yüzünden kapandığını göremiyordu. Olay listeye eklendi. Web metni (TR ve EN) zaten vardı.

Test: `audit_shows_channel_and_client_of_connected_apps`.

## Açık bulgular

Her maddede önerilen seçenek yazılıdır; karar verilmeden kod değiştirilmedi.

- **M5-7 (orta): eski değer kaybolur.** ADR 6.1 yazmaların geri alınabilir olduğunu söyler. `verify::audit_write` ise `previous_value` ve `new_value` alanlarını boş yazar, taslağın da geçmişi yoktur. Enjeksiyonla ezilen taslak geri getirilemez. Karar: denetim zinciri silinmez, bu yüzden kişisel veri ve satır boyutu önemlidir. **Öneri:** ajanın ilk ezişinden önce taslağın kopyasını, süreli ve silinebilir ayrı bir tabloya yaz; denetim satırına yalnız değişen alanların adını koy. Yeni göç ister.
- **M5-8 (orta), kalan bölüm: açık API.** `/v1` yazma yanıtları okuma kapsamı olmadan da tam kaydı döndürür. Karar: yayımlanmış yanıt şemasını değiştirir. **Öneri:** açık API yayımlanmadan önce, okuma kapsamı yoksa `/v1` de yalnız kimlik ve sürüm döndürsün; şema buna göre ayrılsın.
- **M5-9 (orta): açık yönlendirme.** Kayıt herkese açıktır. Hatalı bir `/authorize` isteği, kullanıcıya bir şey sormadan `auth.gristora.com`'dan istemcinin adresine yönlendirir; kimlik avında güvenilir alan adı olarak kullanılabilir (RFC 9700, 4.11.2). Karar: düzeltme, istemcinin RFC 6749'a göre beklediği hata dönüşünü değiştirir. **Öneri:** doğrulanmamış istemcide hatayı kendi sayfamızda göster, istemciye dönüş için kullanıcının bir düğmeye basmasını iste.
- **M5-12 (düşük): tekrar anahtarı.** Anahtar onay, JSON-RPC kimliği, araç ve argümanlardan türer. Çoğu istemci kimliği her oturumda baştan sayar. Aynı kimlik ve aynı argümanla gelen yeni bir çağrı eski yanıtı alır ve iş yapılmaz. Karar: sunucu oturumsuzdur, yeni çağrıyı ağ tekrarından kesin ayıramaz; ADR 4 ise tekrarda ikinci kayıt oluşmayacağını söyler. **Öneri:** şimdilik böyle kalsın (kayıp iş, çift kayıttan daha az zararlıdır); beta'da gerçek istemcilerin kimlik düzenine bakılıp anahtara kısa bir zaman penceresi eklensin.
- **M5-13 (düşük): kalan küçük maddeler.**
  - OAuth denetim satırı yazılamazsa yalnız günlüğe hata düşer. **Öneri:** iptal yine geçerli kalsın, bu günlük hatasına alarm bağlansın.
  - 64 KiB sınırı tek kopyayı sayar; yanıt aynı JSON'u iki kez taşır. İki kopyayı saymak, sayfası olmayan araçların sınırını yarıya indirir. **Öneri:** ADR 6.3'e sınırın tek kopya için olduğu yazılsın.
  - Belge ilk çekişte alınamazsa istemci beş dakika bekler. ADR 7'deki "5 dakikada 1" değeri bunu ister. **Öneri:** yalnız ağ hatasında bekleme 30 saniyeye insin; IP başına saatte 30 çekme sınırı kalsın.

## Denetlenen ve sorun bulunmayan konular

- **Belirteçler:** 32 rastgele bayt, yalnız SHA-256 özeti saklanır, her istekte veritabanına bakılır. PKCE yalnız `S256`. Kod tek kullanımlıktır; kod veya yenileme belirteci tekrar gelirse onay kapanır.
- **Kaynak bağı:** MCP belirteci `/v1`'de, API belirteci `/mcp`'de `401` alır. Belirteç iletilmez.
- **Kapsam:** her işlem listeden kapsam ister. Rol ile kapsam kesişir. Yayımlama, onay, stok hareketi ve silme uçları listede yoktur.
- **Çalışma alanı ayrımı:** araçlarda çalışma alanı parametresi yoktur, RLS ikinci katmandır. Yeni test `no_id_argument_reaches_another_workspace` karşılaştırma, ölçekleme, taslak açma ve değiştirme, malzeme başvurusu ve alışveriş satırını başka çalışma alanının kimlikleriyle dener. Düzeltmeden önce de geçti. `folder_id`, `style_id`, `equipment_id` bu testte yoktur.
- **Enjeksiyon:** kullanıcı metni işaretlidir, bağlantı ve görsel kaçışlanır, araç metinleri sabittir, dışarı gönderen araç yoktur.
- **Maliyet:** alanlar hem `costs:read` hem `cost.view` ister.

## ADR-0015 için öneri

Kabul edilmiş karar kaydı bu işte değiştirilmedi. Üç madde artık koddan farklıdır:

1. Madde 6.4: "yazma araçları `destructiveHint: false`" yerine "yalnız ekleyen yazma araçları `false`, değer değiştirenler `true`".
2. Madde 7: "Belirteç ucu, istemci" yerine "Belirteç ucu, istemci ve IP". Barındırılan bir ajan bütün kullanıcılarını az sayıda IP'den yenilerse dakikada 30 yine dar gelebilir; değer beta öncesi gözden geçirilmelidir.
3. Madde 4 notu: "Taslak sürüm hesap motorundan geçer; yanıt motorun ürettiği değerleri döndürür" cümlesine "sürüm yazan araçlarda `recipes:read` varsa" eklensin (M5-8).

## Doğrulama

`origin/main` birleştirildikten sonra, PostgreSQL 17 ve Redis ile:

- `cargo fmt --all -- --check` ve `cargo clippy -p api --all-targets -- -D warnings`: temiz.
- `api` birim testleri (181) ve `oauth` (20), `mcp` (11), `adr0008` (25), `recipes` (28), `stock` (9), `modules` (11), `search` (2) uçtan uca testleri: 287 test geçti.
- Düzeltmeden önce, düzeltmelere ait altı test beklenen nedenle düştü.
- `gen-openapi` sözleşmede fark üretmedi.

Çalıştırılmadı: `api` crate'inin öteki uçtan uca testleri, öteki crate'ler, web ve iOS testleri, kind duman testi. Testler PostgreSQL 17 ister; göçler 16'da çalışmaz.

İkinci tur (M5-8, M5-10, M5-11, M5-13 ve E42), `origin/main` yeniden birleştirildikten sonra:

- `cargo fmt --all -- --check` ve `cargo clippy -p api --all-targets -- -D warnings`: temiz.
- `api` birim testleri (185) ve `mcp` (13), `oauth` (21), `authz` (20), `audit_read` (8): 247 test geçti.
- Yeni testlerin düzeltmeden önce düştüğü ayrıca denenmedi.
- `gen-openapi` sözleşmede fark üretmedi. Öteki testler, web, iOS ve kind bu turda çalıştırılmadı.
