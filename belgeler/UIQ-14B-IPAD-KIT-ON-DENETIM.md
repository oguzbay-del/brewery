# UIQ-14B: iPad Kit geçişi ve görsel kabul denetimi hazırlığı

**Tarih:** 1 Aralık 2026 · **Kapsam:** UIQ-14B; yalnızca bu hazırlık raporu. Bu belge UIQ-14 kabul raporu değildir.

## Yöntem ve sınırlar

- `ios/Demleme/` içindeki SwiftUI uygulama, Kit, modül, tarama ve bağlı uygulama görünümleri ile `ios/DemlemeTests/` ve `ios/DemlemeUITests/` incelendi. Ekran envanteri yalnız `ios/` üretim kaynaklarını sayar; plan eşlemesi ana `AppTab` gezinmesiyle karşılaştırılır.
- UIQ kuralları `gelistirme/uiq/README.md` §4–9; ekran anahtarları, modlar ve ilk durumlar `belgeler/URUN-EKRAN-MATRISI.md` kaynaklarından alındı.
- 1 Aralık 2026 tarihinde #821, #803, #777, #447, #809, #810 ve #804 GitHub kayıtları kontrol edildi. Bunlar canlı kayıtlardır; bu rapor daha sonraki durumlarını varsaymaz.
- Üretim kodu, test, ana ekran matrisi, baseline, iş akışı, API sözleşmesi veya başka bir ajanın dalı değiştirilmedi.
- PR head'i `5f25db2`, en son iOS kaynak değişikliği `f56040e`yi tam olarak içerir; `git diff f56040e..5f25db2 -- ios .github/workflows/ios.yml` boştur. Gerçek macOS kanıtı olarak `ios` iş akışının ana dal çalışması `46586601482` ve `ipad-xcresult` artefaktı `15457699807` kullanıldı.
- `ios/CLAUDE.md` Swift derlemesinin Linux'ta yapılamadığını belirtir. Bu oturumda iPad simülatörü, Xcode, `SwiftFormat` veya `SwiftLint` yoktu. macOS CI günlüğü ve ekran görüntüsü artefaktı incelendi; gerçek cihaz incelemesi yapılmadı.

**Kanıt anlamı:** `gerçek kaynak` bir SwiftUI görünümünü veya testini kanıtlar; `CI kanıtı` bir simülatörde çalıştırma günlüğünü veya ekini kanıtlar. Bunların ikisi de tek başına ekran kabulü değildir. Başarısız veya rapor modundaki sonuç, `D` kabulü üretmez.

## iPad ekran kapsamı

Matris ekran adlarının, panellerin, modların ve platform durumlarının tek kaynağıdır. Aşağıdaki 64 satırın her birinde gerçek iPad kaynak kullanımı ayrı yazılır. `?`, `K` ve `—` değerleri matristen aynen aktarılmıştır; bu raporda hiçbir ekran için `D` kabulü verilmez.

`S` = bu E anahtarına ait veya onu karşılayan üretim SwiftUI görünümü bulunmadı. `K1`–`K4`, aşağıdaki kaynak sınıflarıdır. Her durum için eksik kabul, bu tablodan sonra ayrıntılanır.

| Ekran | Konsept paneli | Plan modu | Matris iPad | Gerçek SwiftUI/Kit kullanımı | Eksik kabul |
|---|---|---|---|---|---|
| E01 | `pane-wiz` | Ev | ? | S; `AppTab.recipes` alanı boş (`ContentView.swift:68-86`) | Ekran, API, durumlar ve görsel kanıt yok |
| E02 | `pane-ed` | Ev | ? | S; tarif sekmesinde görünüm yok | Ekran, API, durumlar ve görsel kanıt yok |
| E03 | `pane-tl` | Ev | ? | S | Ekran, API, durumlar ve görsel kanıt yok |
| E04 | `pane-bd` | Ev | ? | S | Ekran, API, durumlar ve görsel kanıt yok |
| E05 | `pane-pp` | Ev | ? | S | Ekran, API, durumlar ve görsel kanıt yok |
| E06 | `pane-fe` | Ev | ? | S | Ekran, API, durumlar ve görsel kanıt yok |
| E07 | `pane-inv` | Ev; lotlar İşletme | ? | S; ana app'de stok görünümü yok | Ekran, API, iki mod ve görsel kanıt yok |
| E08 | `pane-st` | Ev | K | K1; modül ayarları `ModulesSplitView`, Kit `Callout` ve Kit düğme stili; bağlı uygulamalar gezinmeye bağlı değil | Tam Ayarlar, erişilebilirlik, iki mod ve cihaz/yön kabulü yok |
| E09 | `pane-pr` | İşletme | ? | S | Ekran, API, İşletme durumu ve görsel kanıt yok |
| E10 | `pane-ob` | Ev | ? | S | Ekran, API, giriş akışı ve görsel kanıt yok |
| E11 | `pane-rl` | Ev | ? | S; `AppTab.recipes` ve `AppTab.batches` boş | Liste, arama, filtre, API ve görsel kanıt yok |
| E12 | `pane-wa` | Ev | ? | S | Ekran, API, durumlar ve görsel kanıt yok |
| E13 | `pane-mm` | Ev | ? | S | Ekran, API, durumlar ve görsel kanıt yok |
| E14 | `pane-im` | Ev | ? | S | Ekran, API, durumlar ve görsel kanıt yok |
| E15 | `pane-bs` | Ev | ? | S | Ekran, API, durumlar ve görsel kanıt yok |
| E16 | `pane-tools` | Ev | ? | S | Ekran, API, durumlar ve görsel kanıt yok |
| E17 | `pane-ing` | Ev | ? | S | Ekran, API, durumlar ve görsel kanıt yok |
| E18 | `pane-cmp` | Ev | ? | S | Ekran, API, durumlar ve görsel kanıt yok |
| E19 | `pane-td` | İşletme | ? | S | Ekran, API, İşletme durumu ve görsel kanıt yok |
| E20 | `pane-ap` | İşletme | ? | S | Ekran, API, izinler ve görsel kanıt yok |
| E21 | `pane-qa` | İşletme | ? | S | Ekran, API, kalite durumları ve görsel kanıt yok |
| E22 | `pane-cip` | İşletme | ? | S | Ekran, API, kayıtlar ve görsel kanıt yok |
| E23 | `pane-kg` | İşletme 2. sürüm | ? | K2; fıçı/kap kartı ve toplu tarama yalnız ayrıntılı tarama yüzeyinde Kit düğmeleri kullanır | Liste/detay/QR/etiket, ürün modu ve cihaz/yön kabulü yok |
| E24 | `pane-sh` | İşletme 2. sürüm | K | K2; `ScanView` ve `BatchScanView`, sistem alanları ve Kit düğme stilleri | Tam saha akışı, API izin matrisi, iki mod ve kırmızı CI hataları açık |
| E25 | `pane-ym` | İşletme | ? | S | Ekran, API, İşletme durumu ve görsel kanıt yok |
| E26 | `pane-rp` | İşletme 2. sürüm | ? | S | Ekran, API, rapor durumları ve görsel kanıt yok |
| E27 | `pane-fp` | Ev | ? | S | Ekran, API, durumlar ve görsel kanıt yok |
| E28 | `pane-ru` | Ev | ? | S | Ekran, API, kural durumları ve görsel kanıt yok |
| E29 | `pane-eqw` | Ev | ? | S | Ekran, API, sihirbaz akışı ve görsel kanıt yok |
| E30 | `pane-dv` | Ev | ? | S | Ekran, API, eşleştirme ve görsel kanıt yok |
| E31 | `pane-rcv` | Ev | ? | S | Ekran, API, durumlar ve görsel kanıt yok |
| E32 | `pane-cal` | Ev | ? | S | Ekran, API, zaman planı ve görsel kanıt yok |
| E33 | `pane-mead` | Ev | ? | S | Ekran, API, durumlar ve görsel kanıt yok |
| E34 | `pane-es` | Ev | K | K3; modül yükleniyor/kapalı/salt okunur/hata yüzeyleri; Kit `Callout` | Bağlı tüm ekranlar, çevrimdışı akış ve yeşil cihaz/yön kabulü yok |
| E35 | `pane-sub` | Ev | ? | S | Ekran, API, ödeme durumu ve görsel kanıt yok |
| E36 | `pane-se` | Ev | ? | S | Ekran, API, arama durumu ve görsel kanıt yok |
| E37 | `pane-wt` | Opsiyonel Apple Watch | — | iPad kapsam dışı; Apple Watch görünümü yok | iPad kabulü uygulanmaz |
| E38 | `pane-sg` | Ev | ? | S | Ekran, API, karşılaştırma ve görsel kanıt yok |
| E39 | `pane-mv` | İşletme | ? | S | Ekran, API, hareket doğrulaması ve görsel kanıt yok |
| E40 | `pane-us` | İşletme | ? | S | Ekran, PIN/kullanıcı akışı ve görsel kanıt yok |
| E41 | `pane-us` | İşletme | ? | S | Ekran, API, davet akışı ve görsel kanıt yok |
| E42 | `pane-au` | İşletme | ? | S | Ekran, API, denetim kaydı ve görsel kanıt yok |
| E43 | `pane-dvx` | İşletme | ? | S | Ekran, API, sapma akışı ve görsel kanıt yok |
| E44 | `pane-lb` | İşletme 2. sürüm | ? | S | Ekran, API, etiket bilgisi ve görsel kanıt yok |
| E45 | `pane-tt` | İşletme | ? | S | Ekran, API, tur çıktısı ve görsel kanıt yok |
| E46 | `pane-pb` | Ev | ? | S | Ekran, API, parti başlangıcı ve görsel kanıt yok |
| E47 | `pane-sc` | Ev | ? | S | Ekran, API, ölçekleme ve görsel kanıt yok |
| E48 | `pane-ac` | Ev | ? | S | Ekran, API, hesap silme ve görsel kanıt yok |
| E49 | `pane-tk` | İşletme | ? | S | Ekran, API, tank durumu ve görsel kanıt yok |
| E50 | `pane-lt` | İşletme | ? | S | Ekran, API, izlenebilirlik ve görsel kanıt yok |
| E51 | `pane-hw` | Ev | ? | S | Ekran, API, açıklama ve görsel kanıt yok |
| E52 | `pane-ci` | Ev | ? | S | Ekran, API, malzeme ekleme ve görsel kanıt yok |
| E53 | `pane-wr` | Ev | ? | S | Ekran, API, rapor giriş akışı ve görsel kanıt yok |
| E54 | `pane-cl` | Ev | ? | S | Ekran, API, öneri akışı ve görsel kanıt yok |
| E55 | `pane-op` | İşletme | ? | S | ISA-101 yüzeyi, API ve görsel kanıt yok |
| E56 | `pane-dz` | İşletme | ? | S | Ekran, API, düzenleme kalıcılığı ve görsel kanıt yok |
| E57 | `pane-nt` | Ev; vardiya ve yükseltme İşletme | ? | S | Ekran, API, iki mod ve görsel kanıt yok |
| E58 | `pane-md` | Ev | K | K4; modül erişimi sekmeleri gizler; `ModuleGate` kapalı/salt okunur durumlarını uygular | Tam çalışma alanı modu seçimi, iki mod ve yeşil görsel test yok |
| E59 | `pane-kp` | Ev; kutu ve cask İşletme | ? | K2; Kaplar sekmesinde yalnız `ModuleWriteButton` yer tutucu çağrısı | Kap türleri, liste/detay/API, iki mod ve görsel kabul yok |
| E60 | `pane-gz` | Ev | K | K4; `TabView(.sidebarAdaptable)`, split/inspector, `SceneStorage` ve güvenli alan | Tam gezinme kalıpları ve yeşil 11/13 inç rotasyon testi yok |
| E61 | `pane-bk` | Ev | ? | S | Ekran, API, bildirim akışı ve görsel kanıt yok |
| E62 | `pane-gi` | Ev | ? | S | Ekran, API, giriş ve hesap bağlama kanıtı yok |
| E63 | `pane-yd` | Ev | ? | S | Ekran, API, destek akışı ve görsel kanıt yok |
| E64 | `pane-dk` | İşletme | ? | S | Ekran, API, davet kabulü ve görsel kanıt yok |

E37 iPad kapsamı dışındadır. E08, E24, E34, E58 ve E60 için `K` matrisin genel platform kaydıdır; bu, iPad'de her ekran alt akışının veya kabul ölçütünün doğrulandığı anlamına gelmez. Diğer uygulanabilir ekranların iPad durumu `?` olarak kalır.

Kaynak sınıfları:

- `K1`: `ModulesSplitView` ve modül görünümleri; kit kaynağı `Callout` ve `.gristoraPrimary` düğme stilidir. Ayrı `ConnectedAppsView`, ana gezinmeye bağlı olmadığı için erişilebilir üretim kanıtı değildir (`ios/Demleme/App/ContentView.swift`; `ios/Demleme/Modules/ModulesSplitView.swift`; `ios/Demleme/Modules/ModuleViews.swift`; `ios/Demleme/ConnectedApps/ConnectedAppsView.swift`).
- `K2`: tarama, toplu tarama ve Kaplar yer tutucusu; Kit düğme stilleri kullanılır. Kart, `SummaryCard` değildir; alanlar, picker ve kamera kontrolleri sistem bileşenidir (`ios/Demleme/Scan/ScanView.swift`; `ios/Demleme/Scan/BatchScanView.swift`; `ios/Demleme/App/ContentView.swift:77-84`).
- `K3`: `ModuleGate`, `ProgressView`, `ModuleUpgradeMessage`, `ModuleReadOnlyBanner` ve `ModuleNoticeView`; yüklüyor, hata ve izin durumlarının her ekran için karşılığı değildir (`ios/Demleme/Modules/ModuleViews.swift`).
- `K4`: `TabView(.sidebarAdaptable)`, `NavigationSplitView`, `.inspector`, `@SceneStorage` ve `ModuleGate`; yapısal kabuğu ve modül kapısını kanıtlar, ekran işlevini kanıtlamaz (`ios/Demleme/App/ContentView.swift`; `ios/Demleme/Modules/ModulesSplitView.swift`).

E11 için #777 açık PR'ı bu checkout'a dahil değildir. PR açıklaması iPad görsel denetiminde uyarılar bulunduğunu bildirir; bu denetimde PR dalı veya bağlı CI artefaktı ayrıca doğrulanmadı. Açık PR, matris durumunu veya iPad ekran kabulünü `D` yapmaz.

UIQ §7.2, iPad Pro 11 ve 13 inç cihazlarında dikey ve yatay yönlerin her biri için Ev ve İşletme modunda kanıt ister. İş akışı cihaz boyutlarını seçer ve test yönleri dolaşır. Ancak test başlatma ortamı Ev/İşletme seçmez; yalnız `core:on,production:on` ve izinleri ayarlar.

| Simülatör | Dikey | Yatay |
|---|---|---|
| iPad Pro 11 inç (M5) | Ekran eki var; `IPadVisualUITests` başarısız | Ekran eki var; adaptif/görsel test başarısız |
| iPad Pro 13 inç (M5) | Ekran eki var; `IPadVisualUITests` başarısız | Ekran eki var; adaptif/görsel test başarısız |

| CI kaydı | Doğrulanmış sonuç |
|---|---|
| Ana dal `f56040e`, iş `46586601482`, macOS-15, Xcode 26.3 | Çalışmanın `ios` kaynakları PR head'i `5f25db2` ile aynıdır; iş genel sonucu yeşildir. |
| iPhone `xcodebuild test` | Test hedefi başarılıdır. UI test günlüğü 18 testi, 3 iPad-atlanan testi ve 0 beklenmeyen hatayı gösterir. |
| iPad 11 inç `IPadAdaptiveUITests` | `testSelectionAndTabSurviveRotation` başarısız; seçim/rotasyon korunması kabul edilmedi. |
| iPad 11 inç `IPadVisualUITests` | Kit galerisi kontrast hataları; ana ekranda pencere dışı öğe, kare/kontrol hatası ve Settings tab bulunamaması. |
| iPad 13 inç `IPadAdaptiveUITests` | Aynı rotasyon testinde başarısız. |
| iPad 13 inç `IPadVisualUITests` | Aynı kontrast, pencere dışı öğe ve Settings tab erişimi hataları. |
| `ipad-xcresult` artefaktı `15457699807` | Her boyut için yüklenmiş `.xcresult` vardır; 11 inçte `2420×1668`/`1668×2420`, 13 inçte `2752×2064`/`2064×2752` PNG ekleri bulunur. |

Bu sonuçlar yapısal cihaz/yön kanıtıdır; yeşil görsel kabul değildir. `.github/workflows/ios.yml` iPad adımına `continue-on-error: true` verir ve her başarısız `xcodebuild test` komutunu `warning` ile yutar. Bu nedenle işin genel yeşil sonucu iPad testlerinin geçtiği anlamına gelmez.

## Mevcut uygulama ve Kit envanteri

- `ios/Demleme/App/ContentView.swift:4-6,23-35` kökte `.sidebarAdaptable` kullanır ve sekme ile seçili modülü `@SceneStorage` içinde tutar. Ayarlar `ModulesSplitView` üzerinden `NavigationSplitView` ve `.inspector` kullanır (`ios/Demleme/Modules/ModulesSplitView.swift:8-38`). Bu kod yapısal kanıttır; tüm ekranların adaptif kabulü değildir.
- Kit bileşenlerinden `Callout` modül salt okunur bandında ve API bildiriminde kullanılır; her sekme içeriğinde `ModuleNoticeView` modül kapısının üstündedir (`ios/Demleme/Modules/ModuleViews.swift:48-57,87-102`; `ios/Demleme/App/ContentView.swift:68-72`). Bu denetimde eşzamanlı iki görünür modül bildirimi örneği bulunmadı.
- `ModuleWriteButton`, Kit birincil düğme stilini ve engelleme nedenini kullanır (`ios/Demleme/Modules/ModuleViews.swift:61-84`). Üretim ağacında yalnız Kaplar sekmesindeki yer tutucu çağırır (`ios/Demleme/App/ContentView.swift:77-84`).
- Tarama çözme ve tarama kartı eylemleri birincil/ikincil Kit düğme stillerini kullanır (`ios/Demleme/Scan/ScanView.swift:71-78,149-154`). Toplu taramada yalnız gönder düğmesi Kit stilini kullanır; kamera, ekle, sil ve temizle düğmeleri sistem varsayılan stilinde kalır (`ios/Demleme/Scan/BatchScanView.swift:14-44,58-79`).
- Tarama ve toplu tarama `blocksWrites` denetimini ve engelleme nedenini ayrı ayrı uygular (`ios/Demleme/Scan/ScanView.swift:128-161`; `BatchScanView.swift:67-86`). Bu, görünür düğme kopyası değil; ortaklaştırılabilir yazma-kapısı mantığıdır.
- `SummaryCard`, `StatusBadge` ve `AlarmMark` için üretim ekranı kullanımı bulunmadı; arama sonuçları Kit tanımları, galerisi ve preview'larıyla sınırlı kaldı (`ios/Demleme/Kit/KitGallery.swift:35-79`). Kullanılmayan bileşenler ekran teslim kanıtı sayılmaz.
- `ConnectedAppsView` mevcut `ContentView` gezinmesine bağlı değildir. Kapsam çipleri yerel `Text` biçimidir; hata görünümü yerel `errorBox` olup Kit `StatusBadge` veya `Callout` değildir (`ios/Demleme/ConnectedApps/ConnectedAppsView.swift:8-11,90-108,186-207`). Bağlı uygulamalar E08 alt akışıdır; yeni bir ekran veya gezinme kararı bu raporun kapsamında değildir.
- UIQ §4'teki modül kopyaları ayrı görsel uygulamalar olarak kalmıyor: `ModuleReadOnlyBanner` ve `ModuleNoticeView`, `Callout` kullanıyor; `ModuleWriteButton`, Kit stilli `Button` ve devre dışı nedeni sağlıyor. Geçişte bu davranışların korunup korunmadığı ayrıca incelenmelidir.

## Erişilebilirlik, Dynamic Type ve test kanıtı

- `AlarmMark` çağırandan erişilebilir metin ister; `StatusBadge`, `Callout` ve `SummaryCard` çocuklarını birleştirir veya ikonları gizler (`ios/Demleme/Kit/AlarmMark.swift:5-7,36-37`; `StatusBadge.swift:24-41`; `Callout.swift:39-60`; `SummaryCard.swift:44`).
- Tekli ve toplu taramanın kod alanlarında açık erişilebilir ad ve kararlı tanımlayıcı vardır (`ios/Demleme/Scan/ScanView.swift:63-70`; `BatchScanView.swift:23-32`). Ekleme kontrolünde tanımlayıcı vardır; toplu taramanın kamera, not, sil ve temizle kontrollerinde kararlı tanımlayıcı yoktur (`BatchScanView.swift:14-44,58-79`).
- Toplu taramadaki silme regresyon testi devre dışıdır; test bunu eksik tanımlayıcıya bağlar (`ios/DemlemeUITests/BatchScanUITests.swift:91-99`). Bu nedenle silme etkileşiminin test kanıtı yoktur.
- `ScanAction.isWrite`, `view` eylemini yazma dışı tanımlar (`ios/Demleme/Scan/ScanCard.swift:20-24`). Buna karşın `ScanCardView` bütün sunucu tarafından sunulan eylemleri `writesBlocked` durumunda devre dışı bırakır (`ios/Demleme/Scan/ScanView.swift:149-153`). Salt okunur modda `view` eyleminin de devre dışı kalması, incelenen kodda görülen bağımsız davranış kusurudur; bu işte düzeltilmedi.
- `IPadVisualUITests` iki yön için ekran görüntüsü eki üretir, galeride metin kırpılma denetimini açıkça dışlar, ana ekranlarda erişilebilirlik denetimi ve pencere içi etkileşimli öğe sınırı denetimi yapar (`ios/DemlemeUITests/IPadVisualUITests.swift:5-12,22-44,54-82`). Cihaz boyutunu `ios.yml`, Ev/İşletme modunu ise hiçbir test başlatıcısı seçmez.
- Test kaynağında pixel-compare/baseline doğrulaması bulunmadı ve `ios/DemlemeUITests/Baselines/` altında izlenen baseline dosyası yoktu. Dolayısıyla UIQ §7.2 karşılaştırma ölçütü için burada kanıt yoktur.
- Dynamic Type için `ButtonStyles` içinde `@ScaledMetric` vardır (`ios/Demleme/Kit/ButtonStyles.swift:9-17`); uygulama ve galeri preview'ları `.accessibility3` ile sınırlıdır (`ios/Demleme/App/ContentViewPreviews.swift:55-63`; `ios/Demleme/Kit/KitGallery.swift:98-100`). Test kaynağı Dynamic Type boyutunu değiştirmez. Bu, UIQ §6'daki en büyük Dynamic Type ve uzun metin şartını kanıtlamaz.
- `KitTests` renk eşlemesi ve alarm önceliğini; `ModuleViewsTests` modül durum metnini; uygulama UI testleri sekme, modül ve tarama davranışlarını sınar. Bunlar gerçek iPad boyutlarında görünüm, tüm ekranların erişilebilirliği veya Dynamic Type kanıtı değildir (`ios/DemlemeTests/KitTests.swift:6-29`; `ModuleViewsTests.swift:12-72`; `ios/DemlemeUITests/DemlemeUITests.swift:43-132`).

## Bağımsız, dosya kapsamı belirli takip işleri

Bu maddeler aday takip işleridir; bu rapor bunları atamaz veya uygulamaz. Ekran işi başlamadan önce güncel issue sahipliği, UIQ bağımlılıkları ve #803'ün açık kapsamı yeniden kontrol edilmelidir.

| Öncelik | Dosya kapsamı | Kanıt ve önerilen kabul |
|---|---|---|
| Yüksek | `ios/Demleme/Scan/ScanView.swift`, `ios/DemlemeTests/ScanTests.swift` | Salt okunur erişimde `view` eylemi kullanılabilir kalmalı; yazma eylemleri engellenmeli. Her iki durumu sınayan birim/arayüz testi eklenmeli. |
| Yüksek | `ios/Demleme/Scan/BatchScanView.swift`, `ios/DemlemeUITests/BatchScanUITests.swift` | Silme kontrolüne kararlı erişilebilirlik tanımlayıcısı eklenmeli ve devre dışı silme testi gerçek kontrolle etkinleştirilmeli. Not, kamera ve temizle kontrolü için erişilebilir ad/tanımlayıcı matrisi de tamamlanmalı. |
| Orta | `ios/Demleme/ConnectedApps/ConnectedAppsView.swift` | E08 alt akışında Kit'e uygun durum bileşenleri değerlendirilmeli; büyük metin ve erişilebilirlik testi eklenmeli. Görünümün ana gezinmeye bağlanması bu bağımsız düzeltmenin kapsamı değildir. #646'nın kabul kriteri `Callout` ve `StatusBadge` diyordu; mevcut görünümde bunlar kullanılmıyor. |
| Orta | `ios/Demleme/Modules/ModulesSplitViewPreviews.swift` | E08'in hazır, boş ve hata preview'larına en büyük Dynamic Type ve uzun Türkçe metin koşulu eklenmeli. Gerçek simülatör/UI testi yerine geçmemeli. |
| Sonraki ekran teslimleri | E01–E64 için ilgili ekran dosyaları ve platform testleri | Matrisin `?` durumları kod veya preview varlığıyla yükseltilmemeli. Her uygulanabilir E anahtarı için API, boş/yükleniyor/hata/izin durumu, Ev/İşletme modu ve belirtilen cihaz/yön kanıtı bağlanmalı. E37 iPad dışıdır. |

`ios/Demleme/App/ContentView.swift`, `ios/Demleme/Kit/**`, `ios/DemlemeUITests/IPadAdaptiveUITests.swift` ve `IPadVisualUITests.swift` bu raporda değiştirilmedi. #803'ün canlı kaydı bu iPad gezinme, Kit ve UI test dosyalarında çalışma tanımlar; çakışma olmaması için bu dosyalara yeni bir onarım atanmadı.

## Sonuç ve açık kanıtlar

- Bu çalışma iPad kaynak envanteri ve takip hazırlığıdır; UIQ-14 tema/dil/erişilebilirlik denetimi değildir ve ekran teslimini tamamlamaz.
- Bu oturumda `python3 -I ios/scripts/validate.py`, SwiftFormat/SwiftLint, Swift derleme veya test yerel çalıştırılmadı. Mevcut macOS çalışması `46586601482`te SwiftLint, `xcodebuild test`, iki iPad boyutu, erişilebilirlik denetimi ve ekran eki üretimi çalıştırıldı; iPad testleri başarısızdı.
- Eksik kanıtlar: yeşil 11/13 inç × dikey/yatay × Ev/İşletme kabul kaydı; gerçek cihaz sonucu; TR/EN tüm ekranların taşma doğrulaması; testle çalışan en büyük Dynamic Type; pixel-compare/baseline sonucu; tüm E01–E64 ekranlarının API, durum, izin ve görsel kabulü.
- Eşleşen aktif takipler: #803 iPad adaptif gezinme/görsel test kusurları içindir; #447 UIQ-06, #444 ve UIQ-08 bağımlılıkları nedeniyle bloke edilmiştir; #809/#810 web CSS tanılamasıdır ve iPad kanıtı sağlamaz; #804 tam ekran kapısı ve rollout bağımlılıkları tamamlanana kadar aktifleştirilmez.
- UIQ-14B burada biter. Sonraki adım, aday takipleri ilgili açık işlerle çakıştırmadan ayırmak ve UIQ-13/iPad test bağımlılıkları tamamlandığında görsel kanıtı macOS CI'dan almaktır.
