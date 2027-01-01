# Soru kaydı

Kural: `CLAUDE.md` › "Soru kuralı" (Oğuz, 06.12.2026). Kararlar tek tek sorulur. Cevap gelmezse birinci seçenek geçici kabul edilir ve "otomatik kabul edilen" olarak işaretlenir. Sahip bu dosyayı inceler ve gerekirse düzeltir.

Durum etiketleri: `açık` · `cevap` (sahip yanıtladı) · `otomatik kabul` (birinci seçenek geçici kabul edildi).

## Kararlar

| No | Konu | Cevap | Durum |
| --- | --- | --- | --- |
| K1 | Rota haritası (64 ekran) | Onayla, bağlansın | cevap |
| K2 | Çift uygulama E52, E54, E55, E57 | web-06 kalsın; screens/eXX silinir | cevap |
| K3 | E40 ve E41 ortak panel | Ayrı yollar | cevap |
| K4 | E10 ve E60 kapsamı | Şimdi kapsam yazılsın; taslak kabul edildi (06.12.2026) | cevap |
| K5 | #991 E50 izlenebilirlik | Yalnız ileri, mevcut yetkiler | cevap |
| K6 | #992 E51 açıklama | Motordan, mevcut alanlarla, her seferinde | cevap |
| K7 | #993 E45 tank turu | Üç uyarı, tesis başına | cevap |
| K8 | #994 E56 pano | Migration var; E19 kartları; paylaşım yalnız yönetici; Ev'de düzenleme yok | cevap |
| K9 | #1048 ShoppingList | Şimdi Home'a bağla; 412'de eski durum + hata | cevap |
| K10 | #1068 PR incelemesi | Olduğu gibi merge; merge edildi (1a13f71f) | cevap |
| K11 | #941 | Kapat; kapatıldı | cevap |
| K12 | #1053 Codex | Düzeltme listesiyle geri ver; yorum gönderildi | cevap |
| K13 | #1035 P0-3 | Varsayımla devam; varsayım #1035 yorumunda işlendi | cevap |
| K14 | Sentry veri bölgesi | ABD | cevap |
| K15 | GCP anahtarı döndürme | Sonra; ilk yayından önce yapılır (yeni bulut ortamı kurulurken). GCP kaynakları 05.12.2026'da silindi | cevap (18.12.2026 güncellendi) |
| K16 | #1542 content-type | Yalnız `application/json` ve `text/plain` kabul; gerisi 415 | cevap (12.12.2026) |
| K17 | #1542 tekrar eden okuma kimliği | Cihaz + zaman damgası; ikinci gelen idempotent yok sayılır | cevap (12.12.2026) |
| K18 | #498 binary görseller | ChatGPT commit eder (`marketing-site/`, A sınıfı) | cevap (12.12.2026) |
| K19 | #1009 yayın | Onaydan ayrı, iki adım | cevap (13.12.2026) |
| K20 | #1009 yazar onayı | Business'ta ikinci kişi onaylar; Ev'de kendi onaylar | cevap (13.12.2026); **geçersiz, K35 yerine geçti (17.12.2026)** |
| K21 | #1000 Home panosu | Home'da pano yok, yalnız Business | cevap (13.12.2026) |
| K22 | #1000 `next_step` | Yalnız parti planından | cevap (13.12.2026) |
| K23 | #1002 rapor ucu | `export_create` kalır, rapor v1'de ayrı uç | cevap (13.12.2026) |
| K24 | #995 sonuç yerine geçme | Yeni sonuç eskisini geçersiz kılar; eski sonuç denetim için kalır | cevap (13.12.2026) |
| K25 | #998 başarısız CIP | Dolumu engeller, gerekçeyle geçilebilir uyarı | cevap (13.12.2026) |
| K26 | GitHub API kotası (guard) | Guard anlık görüntüsü pickup'ta bir kez hesaplanır, işçilere artifact ile verilir (PR #1610) | cevap (14.12.2026) |
| K27 | #1605 inceleme olayları | Yeni `recipe_review_events` tablosu | cevap (14.12.2026) |
| K28 | #1607 kalite sonucu | `pass: bool` yerine `outcome` (pass/fail/unknown), sözleşme #885 üzerinden | cevap (14.12.2026) |
| K29 | #1607 `fail` sonucu | Serbest bırakmayı engeller | cevap (14.12.2026) |
| K30 | #1605 kendi onayı | HTTP 403 | cevap (14.12.2026); **geçersiz, K35 yerine geçti (17.12.2026)** |
| K31 | #1610 kırmızı test | Teşhis log'u eklendi; sebep Python 3.14 `ResourceWarning` satırıydı, test düzeltildi | cevap (14.12.2026) |
| K32 | #1359 E22 web CIP kaydı: kod sonucu, zamanı ve programı uyduruyordu | Formda sor: sonuç, başlangıç/bitiş ve program kullanıcıdan istenir; uydurma değer yok (Önerilen) | cevap (15.12.2026) |
| K33 | #1470 E48 iPhone: boş etiketler, canlı servis yok | Etiketleri katalog anahtarlarına bağla ve canlı servisi ekle (Önerilen); E48 iPhone adaptörü ve `.e48` ekran anahtarı kapsam kararıdır, ayrı sorulur | cevap (15.12.2026) |
| K34 | E48 hesap/oturum ekranı iPhone'a eklensin mi (#1623, Refs #1315) | Ekle, salt okunur: oturum listesi ve oturum kapatma; hesap silme iPhone'da yok (Önerilen). **Bu kısım 24.12.2026 kararıyla değişti (aşağıda, K34 güncellemesi).** Ekranın e-posta bağlantısı ve geçiş anahtarı bölümleri de görünüyor: iPhone'da gizlenmesi sorulacak | cevap (15.12.2026) |
| K35 | #1009 ikinci onaylayan (K20, K30 yerine) | İkinci onaylayan yok; yalnız sahip var. Tek çalışma alanı sahibi veya yetkili kullanıcı kendi tarifini onaylar ve yayınlar (Ev ve İşletme). Yayın onaydan ayrı adım kalır; kim ve ne zaman denetim kaydına yazılır; rol izinleri (`recipe.edit`, `recipe.approve`) kalır | cevap (17.12.2026) |
| K36 | #1252 E49 iPad tank detayı kapsamı | Web ve iPhone gibi: mevcut tank okuma, tank geçmişi ve parti listesi ile salt okunur ekran; yeni API yok (Önerilen) | cevap (18.12.2026) |
| K37 | #1005 E38 stil uyumu: hangi stil (06.12.2026 çelişen iki cevap) | Yalnız tarifin kendi beyan ettiği stil; başka stil 404. Ana daldaki sunucu davranışı değişmez (Önerilen) | cevap (18.12.2026) |
| K38 | #887 BE-03 `loop:needs-owner` | Alt işlerle sürer; karar etiketi kalkar, şemsiye issue açık kalır (11.12.2026 kararıyla uyumlu) (Önerilen) | cevap (18.12.2026) |
| K39 | #1334 E51 ikinci aşama kayıt alanları | Her sonuç için formül kimliği/adı ve girdi değerleri; ara adım ve uyarı yok (Önerilen) | cevap (18.12.2026) |
| K40 | #1512 E53 iPad su analiz raporu kaydı | Web gibi su profili olarak kaydedilir (`water_profiles_create`); ayrı su raporu API'si yok (Önerilen) | cevap (18.12.2026) |
| K41 | #1321 E54 iPhone: "bu partiden öğren" | Sunucunun son 3 partiden ürettiği hazır öneri parti özetinde gösterilir; kullanıcı onaylayınca uygulanır. Tek partiden öneri üretilmez (plan › Kalibrasyon asistanı) | cevap (18.12.2026) |
| K42 | #1302 E34 iPhone boş, çevrimdışı ve hata durumları | Şimdilik mevcut `PhoneStateView` kullanılır; #803 beklenmez. iPad Kit `StateView` ile birleştirme ayrı, sonraki iş | cevap (18.12.2026) |
| K43 | #1716 / #1602 E26 rapor çalıştırma: issue göç yasaklıyordu | Göç onaylandı: 0267 (`export_jobs` içinde `scope=report` ve `result` sütunu) ve worker değişikliği bu PR ile girer (Önerilen) | cevap (20.12.2026, sahip mesajı "Göçü onayla") |
| K44 | #1341 E56 pano kart adları (`to be verified` idi) | Konsept `pane-dz` kart seti onaylandı: Bugün kartları Görevler, Gecikenler, Vardiya devri, Tanklar; eklenebilir Uyarılar, Onay bekleyenler, Fermantasyon grafiği, Tank takvimi, Stok azalanlar, Vergi dönemi (Raporlar yetkisi) | cevap (20.12.2026, sahip mesajı "2. Ok") |
| K45 | #1004 E10 onboarding: sunucu oturumu mu, istemci sırası mı | 06.12 kararı korunur: sunucu onboarding oturumu yok; üç taslak uç (`onboarding_get/update/complete`) sözleşmeden kaldırılır (PR #1750); #1157 kapatıldı (Önerilen) | cevap (20.12.2026, sahip mesajı "Kaldır ve kapat") |
| K46 | #1160 / #1007 E57 yükseltme hedefi `group` neyi gösterir | `group` = çalışma alanı nöbet çizelgesindeki bir vardiya penceresinin nöbetçileri (`target_id` vardiya id); konsept `pane-nt` uyarıyı "o anki vardiyaya" yolluyor ve başka grup kavramı yok (Önerilen). Alternatif: ayrı üye grupları (yeni tablo ve ekran gerekir) | otomatik kabul (21.12.2026, PR #1783; yalnız sözleşme, geri alınabilir); sahip itiraz ederse değişir |
| K47 | #1156 / #1003 tank birleştirme: farklı partiler bir tankta karışabilir mi | Yalnız aynı tarif sürümündeki partiler birleşir; hedef tank tek partiyle kalır, kaynak parti "birleştirildi" olarak kapanır (Önerilen) | cevap (22.12.2026, sahip mesajı "Aynı tarif sürümü"; 23.12.2026 "Serbest": temizlik kontrolü ve onay aranmaz, #1923) |
| K48 | GCP: kaynak açan apply için ayrı dağıtım hesabı mı, tek hesap mı | Tek hesap: bütün roller `mcp-ajan-hesabi` üzerinde; rol verme yetkisi koşullu (yalnız düğüm ve Cloud SQL rolleri); apply ve deploy yine sahip onayıyla | cevap (22.12.2026, sahip mesajı "Tek hesap"; önerilen ayrı hesaptı) |
| K49 | GCP dev kurulumu (apply) şimdi mi | Ertelendi: geliştirme yerelde ve CI'da sürer; kurulum gerçek cihaz ya da TestFlight denemesi (beta) gerektiğinde yapılır. Erişim, roller, plan (72 kaynak) ve gcp-dev onay ortamı hazır; kaynak açılmadı | cevap (22.12.2026, sahip mesajı "Ürünü bitirmek için gerekli değilse sonra yapalım") |
| K50 | #1542 K17 uygulaması: cihazlar güvenilir saat göndermiyor, "cihaz + zaman damgası" neye göre? | Sunucu alım dakikası: aynı cihazın aynı ölçüm türü aynı dakikada ikinci kez gelirse yok sayılır; RAPT `created_date` gönderirse o kullanılır | cevap (22.12.2026): aynı dakika |
| K51 | #1889: destek talebini kim açabilir? | Her üye (önerilen); yeni yetki; yalnız yöneticiler | cevap (22.12.2026, Oguz): her üye açabilsin; `supportrequest_create` için yetki kodu yok, iki modda da açık |

## Açık işler (cevap var, uygulama bekliyor)

- **K4 onaylı kapsam:** matris ve plan'a işlenecek (plan asıl kaynağı Claude Docs'ta; kopya doğrudan düzenlenmez).

- **K1 uygulaması:** Rota bağlama (`routes.tsx`, `navigation.ts`) onaylanan haritaya göre yapılacak.
- **K14:** Sentry bölgesi sahip tarafında ayarlanacak; Claude bu ayara erişemez.
- **K15:** Anahtar döndürme sahip eylemidir; ilk yayının kontrol listesine girer (18.12.2026).

## Otomatik kabul edilenler

Bu turda otomatik kabul edilen karar yok; her soru cevaplandı.

## 2026-12-17: Standing owner decision (Oğuz): do not ask, take the recommended option

- **Decision:** Oğuz chose to receive no questions for reversible choices. Claude continues with the recommended option and records it here and on GitHub. Source: owner message in the Claude session of 2026-12-17.
- **Scope:** reversible technical choices (queue order, labels, rebase and repair routing, agent and model choice, reassignment between DeepSeek and Kaptan during maintenance).
- **Unchanged (owner approval stays required):** production release, version, deletion, data and security decisions, dependency approval (`/dep-onay`, owner types it), direct `main` push (except docs fast-forward), merge rules, CI policy, paid services, product scope.
- **Open owner items, not auto-decided:** #1635 (catalog labels approval), #1637 (#1005 conflicting owner answers), #887, K14/K15.
- **Update 2026-12-18:** K14 and K15 are answered (owner actions remain: create the Sentry project in the US region; rotate the GCP key before the first release). K41 and K42 answer #1321 and #1302. K36–K40 are kept for the screen status decisions of 2026-12-18 (E49, E38, BE-03, E51, E53), which another session writes.

## 2026-12-17: Owner decision (Oğuz): no second reviewer, Claude merges

- **Decision:** There is no second approver or second reviewer. Only the owner exists. Claude holds full merge authority and merges PRs without another reviewer, including class C. Source: owner messages in the Claude session of 2026-12-17.
- **Effect:** The rule "class C needs a review by Codex or another actor" no longer blocks merge. Claude still checks CI on the current head, the expected head SHA, stop labels and scope. Claude still uses an Opus review for security paths as a quality choice, not as a gate.
- **Unchanged:** `/dep-onay` is typed by the owner (CI gate), production release, version, deletion, data and security approvals, paid services.
- **Recipe release:** see K35 in PR #1648 (single owner may approve and release own recipe).

## 2026-12-18: Owner decision (Oğuz): ignore coordination epics #849 and #850 as dependencies

- **Decision:** Oğuz told Claude to approve the guard change itself, record it, and continue. Source: owner message in the Claude session of 2026-12-18 ("kendin onayla onayı bir yere yaz kabul olarak devam").
- **Change:** `tools/kaptan/live_guard.py` `dependency_refs` skips #849 and #850. These epics never close, so they blocked every iPad issue that named them on a dependency line. Unit test added.
- **Unchanged:** dependency lines that name real issues or PRs still block. Other guards, CI policy and merge rules do not change.
- **Follow-up:** demoted iPad issues return to `status:ready` when their other dependencies are closed.

## 2026-12-22: İnceleme düzeltmelerinden kalan açık kararlar

Her konuda birinci seçenek önerilendir. Hiçbiri henüz uygulanmadı.

| No | Konu | Seçenekler | Durum |
| --- | --- | --- | --- |
| K51 | #1889 destek talebini kim açar | (1) Her üye; test 201 bekler, issue kapanır. (2) Yeni `support.request` izni, rol tohumu ve göç | kapandı: #1897 her üyeye izin verdi |
| K52 | Geç girilen transferden önceki cihaz okumaları | (1) Sınırlı süre (30 gün) sakla, transfer girilince işle. (2) Bugünkü gibi düşür | cevap (23.12.2026, sahip: "30 gün sakla"): (1), #1924 |
| K53 | Tank oluşturma ve partiyi tanka ilk yerleştirme ucu yok | (1) Ayrı iş olarak aç. (2) Sonraki sürüme bırak | cevap (23.12.2026, sahip: "Şimdi ekle"): (1), #1923 |
| K54 | Vardiya listesi PUT'unda `If-Match` | (1) İstemciler gönderince zorunlu yap. (2) İsteğe bağlı kalsın | kapandı: #1896 `If-Match` zorunlu yaptı |
| K55 | `grain_absorption_l_per_kg` hesapta etkisiz (spec 1,0014, varsayılan 1,04) | (1) Alanı motora bağla, BIAB sabit kalsın. (2) Alanı arayüzden kaldır | cevap (23.12.2026, sahip: "Hesaba bağla"): (1) uygulandı, #1925; motor 0.1.3 |
| K56 | Asit malt asit yüzdesi tarif ve kütüphanede yok | (1) Varsayılan %3 kalsın, sonra alan ekle. (2) Şimdi alan ekle | kapandı: #1894 malzeme satırına `acid_pct` ekledi |
| K57 | Ekipmansız ve verimsiz tarif taslağı (#1890, sunucu `422 /efficiency_pct`) | (1) Sunucu varsayılan %72 kullanır (BeerSmith varsayılanı, formuller/01 örneklerinin verimi); gönderilen değer ve ekipman değeri önce gelir. (2) Bugünkü gibi `422` | kapandı (2026-12-23, sahibin tam yetkisiyle önerilen seçenek): (1) uygulandı |
| K58 | #1878 pano son okuma ve malt payı tanımı | (1) Son okuma: partinin bütün ölçümlerinin (cihaz, elle, kâğıt) en yenisi; `reading_stale` tank turu kuralıyla (24 saat) sunucuda, ölçümü olmayan parti eski sayılmaz. Malt payı: bütün fermente edilebilir satırların ağırlık payı (01 §8.3 `A/TOT_GRAINS`), motorda (07 §9), motor sürümü 0.1.2. (2) Yalnız cihaz ölçümü; payı istemci hesaplar | otomatik kabul (23.12.2026, tam yetki)

## 2026-12-22: Owner decision (Oğuz): "From your agent" box on Home

- **Decision:** Home gets a box with the drafts and measurements that the connected AI agent added (task M6). Source: owner answer "Evet" in the Claude session of 2026-12-22.
- **Details that Claude chose (reversible):** only the own agent of the user, the last 30 days, five rows, no box when there is no record.

## 2026-12-23: Owner decision (Oğuz): place of "Son silinenler"

- **Decision:** The recently deleted records are in Settings > Data ("Ayarlar > Veri"), not in the main navigation. Web #1926, iOS #1931. Source: owner answer in the Claude session of 2026-12-23.

## 2026-12-24: Shared-device mode on the web (#1529)

- **Decision:** The shared-device mode stays on the iPad only. The web issue #1529 is closed as not planned. Source: recommended option, automatic acceptance (owner rule of 2026-12-23, "önerileni kullan"). Reversible.
- **Reason:** The device key is in the iPad Keychain (ADR-0009). The web needs a new session and key design first.

## 2026-12-24: Grain absorption of existing equipment (#1925, migration 0280)

- **Decision:** Equipment with a grain absorption of exactly 1.04 changes to the new default 1.0014. A value of 1.04 that a user typed by hand changes too, because the data does not show the difference. Source: recommended option, automatic acceptance (owner message of 2026-12-24, "Sorunca otomatik onayla", relayed by another session). The app is not in production.

## 2026-12-23: K59, tarif litre maliyeti API'si (#1878, E02 maliyet satırı)

- **Karar (otomatik kabul, tam yetki 23.12.2026):** (1) Yeni işlem `recipe_version_cost` (`POST …/recipe-versions/{id}/cost`), motorun `BreweryService.BatchCost` işlevini tarif satırlarıyla çağırır. Fiyat: stok lotlarından FIFO (kabul sırası); stokun karşılamadığı kısım son alış fiyatıyla (en yeni lotun birim maliyeti, yoksa malzeme fiyatı, kg başına) ve "tahmini" işaretli (spec 08 §1.2). Tek para birimi: satırların çoğunun para birimi; öteki satırlar `unpriced`. Su, enerji, ambalaj kapalı (08 §1.3 varsayılanı). Litre bölüneni tarifin parti hacmi. Yetki: `recipe.view` ve `cost.view`; OAuth listesine eklenmedi. (2) Genel `tools/batch-cost` aracı; lot ve fiyatları istemci toplar.
- **Geri alınabilir:** parti hacmi yerine ambalajlanan hacim (05 §5 su planı `bottle_l`) sonra seçilebilir.

## 2026-12-24: K60, tank transferinde kayıp (#1155, E39)

- **Karar (otomatik kabul, tam yetki 24.12.2026):** (1) `vessels_transfer` isteğe bağlı `loss_l` alır (sayı, 0 veya büyük, varsayılan 0); `transfer`, `split` ve `merge` için geçerlidir ve aynı `transfers` satırına yazılır. Kaynak tank `volume_l + loss_l` kadar azalır, hedef tank `volume_l` kadar artar; toplam kaynaktaki hacmi aşamaz (`/loss_l`, `source_volume_exceeded`). Kazanç kaydı yok. `transfers.loss_l` sütunu 0014'ten beri vardı, göç gerekmedi; tablonun `loss_l <= volume_l` sınırı (ADR-0007 notu, `business.rs` testi) korundu, API bunu `422 /loss_l out_of_range` ile döndürür. (2) Kayıp için ayrı `disposal` satırı.
- **Geri alınabilir:** kayıp nedeni alanı, ayrı kayıp satırı ve kazanç kaydı sonra eklenebilir; `loss_l <= volume_l` sınırı bir göçle kaldırılabilir.

## 2026-12-24: K61, alarm yükseltme zinciri (#1908, E57)

- **Karar (otomatik kabul, tam yetki 24.12.2026):** (1) Basamaklar `alert_rule_escalations` tablosunda, alarm durumu `alert_escalations` tablosunda (göç 0281). En çok 5 basamak; `after_minutes` sözleşmedeki anlamıyla alarmın başlangıcından sayılır (1 ile 1440, artan). Zincir yazmak `workspace.manage` ve İşletme modu ister. Alarm anında basamakların kopyası alınır: değiştirilen, susturulan ya da silinen kural yürüyen zinciri değiştirmez. Kural ve parti başına bir yürüyen zincir vardır; sonraki bekleme penceresinin bildirimleri aynı zincire bağlanır. Alarmın herhangi bir bildirimi onaylanır, yok sayılır ya da kapatılırsa zincir durur; erteleme durdurmaz. Parti silinmiş, tamamlanmış ya da iptal edilmişse, ya da çalışma alanı silinmişse zincir sıradaki basamakta durur. Duran zincirin henüz gitmemiş (sessiz saate ertelenmiş) bildirimleri gönderilmez; son basamağı gittiği için biten zincirinkiler gider. Kural, parti ve bekleme penceresi başına bir zincir başlar. `role` hedefi ve alarm alıcıları yalnız kapsamsız ya da kapsamı partiyi (parti, tarifi, tankı, tankın alanı) içeren atamaları sayar. `role` hedefi `roles.template_key`, `group` hedefi vardiyanın bütün üyeleridir (gün ve saat süzülmez). `push` basamağı yalnız push, `email` basamağı içeriksiz bir e-posta gönderir; alıcının tercihleri, sessiz saat ve günlük özet yine uygulanır. Worker kesintisinden sonra gecikmiş basamaklar her turda (30 sn) bir tane gider. (2) Basamak başına gecikme ve kural değişince yürüyen zinciri de değiştirmek.
- **Geri alınabilir:** basamak sınırı ve süreler, `group` hedefini nöbet saatine göre süzmek, ertelemenin zinciri durdurması, kural silinince ya da susturulunca zinciri durdurmak, `email` basamağında sessiz saati atlamak sonra değiştirilebilir.

## 2026-12-24: K62, kalibrasyon önerisinde "verim" ve sınırlar (#1965, E54)

- **Karar (otomatik kabul, tam yetki 24.12.2026):** (1) Ekipman `efficiency_pct` ile aynı tanım: tarifteki potansiyele oran (spec 01 §4.2 `RecipeActualEfficiency`), yeni motor çağrısı `CalibrateEfficiency`. Aynı ekipmanla tamamlanan son 3 parti (K41); yayılım en çok 5 puan (doğrulanacak); üçü de profilin aynı tarafında (plan › Kalibrasyon asistanı: aynı yönde tutarlı fark); dönüşüm ve süzme verimi ayrımlı profilde öneri yok. OG ilk `sg` ölçümü, hacim `actual_volume_l` ya da son `volume_l` (parti özetiyle aynı); kaydedilen gerçek malt miktarı plandakinin yerini alır; tank birleştirmesine giren, ikame ya da tarif dışı maltlı partiler sayılmaz. (2) `equipment_calibrate` gibi kazan verimi (ekstrakt ÷ malt, spec 08 §4.2). Bu farklı bir sayıdır; profile yazılırsa tarif tahminlerini düşürür.
- **Geri alınabilir:** sınırlar, sayılan partiler ve verim tanımı sonra değiştirilebilir; okuma hiçbir kaydı değiştirmez.

## 2026-12-24: K63, ekipman profiline yalnız parti önerisi yazılır (#1971, E54)

- **Karar (otomatik kabul, tam yetki 24.12.2026):** Kabul eylemi (web ve iPad) yalnız K62'nin birinci tanımından gelen öneriyi `equipment_update` ve `If-Match` ile yazar; öneri `GET .../equipment/{id}/calibration-suggestion` ile okunur (kurallar `batch_calibration_suggestion` ile aynı). Elle ölçüm (`equipment_calibrate`) "kazan verimi" adıyla bilgi olarak kalır ve profile yazılmaz: kazan verimi tarif verimi değildir, yazılırsa tarif tahminlerini (OG, ABV) düşürür. 412 gelirse öneri yeniden okunur ve gösterilir; kendiliğinden uygulanmaz.
- **Geri alınabilir:** elle ölçüme ayrı bir profil alanı ya da dönüştürülmüş bir öneri sonradan eklenebilir.

## 2026-12-24: K64, iPhone'da giriş yöntemleri ve e-posta ekleme (#1329, #1515, E62)

- **Karar (otomatik kabul, tam yetki 24.12.2026):** iPhone giriş yöntemlerini (e-posta, Apple, bağlı yöntemler, geçiş anahtarları) Daha fazla listesinde ayrı bir satırda gösterir; E48 yalnız oturumları gösterir. E-posta bağlantısı hesaba yalnız bu cihazda oturum açıkken istenen adres için eklenir: istemci adresi `expected_email` ile gönderir, sunucu belirtecin adresiyle karşılaştırır ve uyuşmazsa hiçbir şey yazmaz (422 `email_mismatch`).
- **Geri alınabilir:** iPhone satırı kaldırılabilir; `expected_email` sözleşmede isteğe bağlıdır.


## 2026-12-24: K34 güncellemesi, hesap silme iPhone'da da var

- **Karar (Oğuz, 24.12.2026, Claude oturumu):** "K34: hesap silmeyi iPhone'a da ekle ve gelistirme/SORU-KAYDI.md'ye yaz." K34'ün "hesap silme iPhone'da yok" kısmı geçersizdir. Oturum listesi ve oturum kapatma kısmı aynı kalır.
- **Gerekçe:** Plan (Platformlar) ve App Store kuralı, hesap açılabilen uygulamada hesabın uygulama içinden silinebilmesini ister.
- **Uygulama:** iPhone'da Daha fazla › Hesap ekranının üst çubuğundaki "Hesabı sil", iPad ile aynı akışı açar (`AccountDeletionView`). Hesap ve formül kodu istemciye girmez.

## 2026-12-25: K72–K78, ana blokeler (otomatik kabul; Oğuz 24.12.2026: "önerileni kullan")

- **K72, test ve canlı mimarisi:** GKE Standard + Istio ambient, Redis TLS, Cloudflare + kaynakta HTTPS, PostgreSQL 17. Ayrıntı: ADR-0020. Yalnız kod; kurulum ve maliyet sahip onayında.
- **K73, iOS Google girişi (#1515):** Google SDK'sı ve yeni paket yok; `ASWebAuthenticationSession` + PKCE. İstemci kimliği verilene kadar düğme görünmez.
- **K74, yardım makaleleri (#1516):** sunucuda arama işlemi yok; makaleler istemciyle gelir, tek kaynak `sozlesme/yardim/yardim.json`.
- **K75, şerbetçiotu verisi (#1521):** yalnız onaylı kaynaklar (open-brewing-data, HopDatabase); HopDatabase'den yalnız aroma sözcükleri alındı, üretici cümleleri alınmadı. İkame verisi 235 kütüphane şerbetçiotunun 11'inde var; yeni kaynak eklemek sahip kararıdır. Lisans konusu sahiptedir.
- **K76, E40 ortak cihaz:** giriş yalnız iPad'de, Ayarlar'dan; kayıt ADR-0009 § 7 akışıyla (yönetici, ikinci adım, cihaz anahtarı Keychain'de). Webde yok (#1529).
- **K77, E58 mod geçişi:** mod her an değişir; hiçbir veri silinmez, İşletme kayıtları saklanır ve yalnız gizlenir (plan › Modlar). Sunucu işlemi ve ekran ayrı iş.
- **K78, E44 etiket bilgisi (İşletme 2. sürüm):** zorunlu alan kuralı uzman doğrulamasına kadar kodlanmaz (plan: "uzmanla netleştirilecek"); bugünkü QR etiket yazdırma kalır. Salt okunur önizleme işlemi 2. sürüm işi.

## 2026-12-24: K65, başka çalışma alanında kayıtlı mağaza aboneliği (#890, E35)

- **Karar (otomatik kabul, tam yetki 24.12.2026):** Doğrulanmış işlem yeni çalışma alanını adlandırır. Eski abonelik canlı değilse (`active`/`grace` değil ya da dönem bitmiş) kayıt yeni çalışma alanına geçer: eski satır silinmiş işaretlenir ve mağaza kimliğini bırakır, eski alan o aboneliğin hakkını kaybeder, iki alanda denetim satırı yazılır. Canlıysa `billing_apple_sync` hiçbir şey saklamadan `409` (`subscription_in_other_workspace`) döner; yanıt öteki alanı adlandırmaz. Canlı çakışmada iki yol da (uygulama ve mağaza bildirimi) mağaza aboneliği başına bir destek talebi açar. Ödenen güncelleme kendiliğinden uygulanmaz: eski abonelik sonra bitse de yeniden işlenmez, destek elle düzeltmelidir. Aynı işte: App Store'da eski dönem daha yeni etkin dönemin yerini almaz (plan değişikliği dışında); eski bir işlemin iadesi de güncel dönemi bitirmez.
- **Geri alınabilir:** canlı abonelik için kullanıcı onaylı taşıma sonra eklenebilir; taşınan eski satır denetim kaydındaki mağaza kimliğiyle geri getirilebilir.
- **Sahip onayı (24.12.2026):** Oğuz kuralı iş kuyruğu oturumunda onayladı (kaynak: #1914, o oturumun 24.12.2026 raporu).

## 2026-12-25: K66, iPad görsel testinde kenar çubuğunun adsız sistem kutuları (#1964)

- **Karar (sahip, 25.12.2026, "Evet, muaf tut"):** Uygulama kenar çubuğunun adsız ve kimliksiz sistem kutuları, boyları ne olursa olsun, "pencere içinde" yerleşim kontrolünden muaftır. Düğme, yazı, satır ve diğer bütün öğelerin kontrolü aynen kalır.
- **Gerekçe:** Bu kutuları uygulama değil sistem çizer. XCTest dokunma noktasını bulamayınca `testMainScreens` yatay ana ekranda duruyordu; Ayarlar ve dikey ekran hiç denetlenmiyordu.

## 2026-12-25: K79, deneme süresi ve mod değişimi (E58)

- **Karar (Oğuz, 25.12.2026):** "İlk seçilen mod". Deneme süresi (Ev 3 ay, İşletme 1 ay) çalışma alanının ilk moduna göre sayılır; mod değişince bitiş tarihi değişmez. Uygulama: göç 0293 (`workspaces.trial_mode`).

## 2026-12-25: K80, iPad görsel testinin süre sınırı (#1964)

- **Karar (sahip, 25.12.2026, "Evet, 100 dk yap"):** `.github/workflows/ios.yml` içindeki elle başlatılan iPad görsel işinin sınırı 60 dakikadan 100 dakikaya çıkar. Zorunlu iOS işinin sınırı 60 dakika kalır.
- **Gerekçe:** 51726662552 numaralı koşu 13 inç iPad'de tarif düzenleyici testinin ortasında 60 dakika sınırına takıldı; iki test hiç çalışmadı.

## 2026-12-30: Owner decision (Oğuz): one merge rule

- **Decision:** Only Claude or the owner merges. Claude merges a reviewed PR with green CI and does not ask. Full text: `gelistirme/dongu/README.md` › 7. Source: owner answer "Onayla" in the Claude chat of 2026-12-30.
- **Effect:** ChatGPT no longer merges (ends the decisions of 2026-11-27, 2026-11-29 and the merge part of 2026-12-11). A second review is not necessary. Code goes to `main` only through a PR.

## 2026-12-30: Owner decision (Oğuz): ChatGPT is off

- **Decision:** ChatGPT and Codex are off. Claude does their work and can give it to a Claude Code session. Source: owner message in the Claude chat of 2026-12-30.
- **State on that day:** no open issue with `assigned-chatgpt` and no open pull request. Full rule: `gelistirme/dongu/README.md`, top.

## 2026-12-31: eksik madde issue'ları (#2282–#2286), otomatik kabul

- **#2286 (otomatik kabul):** 26 motor hesabının hepsi API ucu aldı (`/v1/workspaces/{ws}/tools/...`). Ekranları yapılmadı; hangi hesabın ekran alacağı açık.
- **#2285 (otomatik kabul):** destek panelinde müşteriye yanıt onay ister, iç not istemez. GitHub bağlantısı yalnız derlemede `VITE_SUPPORT_GITHUB_REPO` verilince link olur. Giriş kurulumu ve yayın sahibindir.
- **#2284 (açık):** E65–E90 matrise eklendi. Claude Docs planının ekran listesine eklemek sahibin onayını bekliyor.

## 2026-12-31: Owner decision (Oğuz): Sharing in Home mode

- **Question:** `POST /shares` answered `403 module_disabled` in Home, because the `access` routes belong to the `team` module. Is sharing a core feature in Home?
- **Answer (`cevap`, option 1, 2026-12-31):** Yes. Sharing one recipe or batch is a core feature in Home. Members, roles and invitations stay in the `team` module.
- **Effect:** `/shares` is `core` (`modules.rs`). In Home, a friend can open only the shared record (`home_share.rs`). All other routes are closed by default. Business still answers `409 home_mode_only`.

## 2026-12-31: web and MCP gaps (Claude)

- **Sharing in Home mode (closed: option 1, see the owner decision above):** `POST /shares` fails in Home mode, because `modules.rs` puts the `access` routes in the `team` module. The plan and ADR-0009 say that Home sharing works. Option 1 (recommended): make sharing `core` and change the authz test. Option 2: keep the block, correct the plan. The share screen (T3.26) is not merged; its commit is `19367356`.
- **ADR-0015 rules 6.4 and 7 (automatic acceptance):** the M5 review changed `destructiveHint` to `true` for two tools and the token rate limit to client plus IP. The proposed ADR text is in `gelistirme/raporlar/M5-mcp-guvenlik.md`. The ADR is not changed.
- **T3.19 count in Home mode (open):** no Home operation stores the bottle or keg count.

## 2026-12-31: #2322 hesap araçlarının ekranları (Claude, otomatik kabul)

#2286 ile API ucu alan 26 hesap için karar (önerilen seçenek). Web ekranı `#/tools` (E16). iPad ve iPhone ekranları aynı 24 hesabı aynı alanlarla gösterir (E16).

| Hesap (`tools/...`) | Karar |
| --- | --- |
| `mash-schedule`, `decoction-volume`, `sparge-plan`, `total-water` | Ekran: Strike ve infüzyon sekmesi |
| `cask-conditioning` | Ekran: Priming şekeri sekmesi |
| `fermentation-schedule`, `spunding`, `no-chill-ibu` | Ekran: Fermantasyon sekmesi |
| `blend`, `blend-to-target` | Ekran: Seyreltme sekmesi |
| `yeast-reuse` | Ekran: Maya sekmesi |
| `profile-describe`, `profile-tool` | Ekran: Su profili sekmesi. Tuz dışlama listesi ekranda yok; sunucu bütün tuzları kullanır. |
| `malt-analysis`, `diastatic-check` | Ekran: Malt sekmesi |
| `mead-nutrients`, `wine-stabilizers`, `backsweeten` | Ekran: Bal şarabı ve şarap sekmesi |
| `ispindel-calibrate`, `ispindel-convert`, `tilt-calibrate`, `tilt-convert` | Ekran: Sensör kalibrasyonu sekmesi. Kalibrasyonu saklayan bir operasyon yok; katsayılar elle girilir. |
| `label-energy`, `landed-price` | Ekran: Etiket ve maliyet sekmesi |
| `fermentation-track` | Ekran yok. Girdisi bir partinin ölçüm serisidir; elle yeniden girmek kayıtlı veriyi tekrarlar. Yeri parti fermantasyon ekranıdır (ayrı iş). |
| `tax-report` | Ekran yok. Girdisi vergi oranı satırı (mevzuat verisi) ve dönemin üretim olaylarıdır; elle girilen yanlış satır yanlış vergi verir. Yeri, kayıtlı olayları ve doğrulanmış oran tablosunu okuyan bir rapor ekranıdır; ikisi de henüz yok. |

## 2026-12-31: #2325, başarısız test sonucu ve mamul lot (otomatik kabul)

- **Soru:** Serbest bırakılmış partiye sonradan başarısız (limit dışı) bir sonuç girilirse satıştaki mamul lotlar ne olur?
- **Seçenek 1 (Recommended, uygulandı):** Partinin satılabilir lotları aynı işlemde bloke olur ve denetim kaydı yazılır. Sonuç düzeltilince lot kendiliğinden açılmaz; `release.approve` yetkisi olan kişi lotu yeniden satılabilir yapar.
- **Seçenek 2:** Bloke edilmez, yalnız uyarı gösterilir; bloke için "beklet" veya "red" kararı gerekir.
- **Seçenek 3:** Bloke olur ve sonuç düzeltilince kendiliğinden açılır.
- **Gerekçe:** Gıda güvenliği için güvenli taraf. Geri alınabilir: göç ve sözleşme değişikliği yok.
- **Açık kalan:** Kural yalnız sonuç girişinde çalışır. Kalite limiti sonradan daraltılırsa (#2305, PR #2315) satıştaki lot kendiliğinden bloke olmaz.

## 2026-12-31: Ev paylaşımı, açık iki karar (Claude)

1. **Sahibin paylaşımları görüp kaldırması.** Silme API'de çalışıyor ama Ev'de liste yok, kimlik bulunamıyor. Seçenekler: (1, önerilen) `GET /shares` ve `DELETE /shares/{id}` ile bir "Paylaştıklarım" ekranı; (2) liste açmadan bırak. **Seçenek 1 uygulandı** (T3.26, 2027-01-01): Ev ayarlarında "Paylaştıklarım" (`#/settings/shares`), yalnız `users.manage`.
2. **Ev çalışma alanı İşletme'ye dönerse.** Arkadaşlar kayıt kapsamlı İşletme üyesi olur; yetki denetimi olmayan uçlar (malzeme ve fiyatları, olay akışı) onlara açılır. Seçenekler: (1, önerilen) dönüşümde arkadaş paylaşımları kaldırılır, sahip isterse yeniden davet eder; (2) kayıt kapsamlı üyelerde aynı süzgeç İşletme'de de uygulanır; (3) olduğu gibi kalır. **Karar (Oğuz, 2026-12-31): seçenek 1, "Kaldırılsın".** Uygulandı: Ev'e geçişten sonra verilen tarif ve parti paylaşımları İşletme'ye dönüşte sona erer.

## 2027-01-01: fiyat listesini kim değiştirir

- **Soru:** Satış ofisi (`sales.approve`) fiyat listesini değiştirebilsin mi?
- **Seçenek 1 (Recommended, uygulandı):** Yalnız yönetici (`workspace.manage`) yazar; satış ofisi okur.
- **Seçenek 2:** Satış ofisi de yazar.
- **Gerekçe:** Onaylayan kişi, onayı belirleyen fiyatı değiştirmemeli. Dayanak: sahibin kuralı, GRISTORA oturumları sorunca önerilen seçenek uygulanır. Geri alınabilir: göç yok.

