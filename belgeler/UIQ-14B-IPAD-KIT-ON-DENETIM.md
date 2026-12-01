# UIQ-14B: iPad Kit geçişi ve görsel kabul denetimi hazırlığı

**Tarih:** 1 Aralık 2026 · **Kapsam:** UIQ-14B; yalnızca bu hazırlık raporu. Bu belge UIQ-14 kabul raporu değildir.

## Yöntem ve sınırlar

- `ios/Demleme/` içindeki SwiftUI uygulama, Kit, modül, tarama ve bağlı uygulama görünümleri ile `ios/DemlemeTests/` ve `ios/DemlemeUITests/` incelendi.
- UIQ kuralları `gelistirme/uiq/README.md` §4–9; ekran anahtarları, modlar ve ilk durumlar `belgeler/URUN-EKRAN-MATRISI.md` kaynaklarından alındı.
- 1 Aralık 2026 tarihinde #821, #803, #777, #447, #809, #810 ve #804 GitHub kayıtları kontrol edildi. Bunlar canlı kayıtlardır; bu rapor daha sonraki durumlarını varsaymaz.
- Üretim kodu, test, ana ekran matrisi, baseline, iş akışı, API sözleşmesi veya başka bir ajanın dalı değiştirilmedi.
- `ios/CLAUDE.md` Swift derlemesinin Linux'ta yapılamadığını belirtir. Bu oturumda iPad simülatörü, Xcode, `SwiftFormat` veya `SwiftLint` yoktu. Simülatör testi, ekran görüntüsü, gerçek cihaz incelemesi ve macOS CI sonucu alınmadı.

## iPad ekran kapsamı

Matris ekran adlarının, panellerin, modların ve platform durumlarının tek kaynağıdır. Aşağıda her plan anahtarı açıkça listelenmiştir. `?`, `K` ve `—` değerleri matristen aynen aktarılmıştır; bu raporda hiçbir ekran için `D` kabulü verilmez.

| Ekran | Konsept paneli | Plan modu | Matris iPad durumu |
|---|---|---|---|
| E01 | `pane-wiz` | Ev | ? |
| E02 | `pane-ed` | Ev | ? |
| E03 | `pane-tl` | Ev | ? |
| E04 | `pane-bd` | Ev | ? |
| E05 | `pane-pp` | Ev | ? |
| E06 | `pane-fe` | Ev | ? |
| E07 | `pane-inv` | Ev; lotlar İşletme | ? |
| E08 | `pane-st` | Ev | K |
| E09 | `pane-pr` | İşletme | ? |
| E10 | `pane-ob` | Ev | ? |
| E11 | `pane-rl` | Ev | ? |
| E12 | `pane-wa` | Ev | ? |
| E13 | `pane-mm` | Ev | ? |
| E14 | `pane-im` | Ev | ? |
| E15 | `pane-bs` | Ev | ? |
| E16 | `pane-tools` | Ev | ? |
| E17 | `pane-ing` | Ev | ? |
| E18 | `pane-cmp` | Ev | ? |
| E19 | `pane-td` | İşletme | ? |
| E20 | `pane-ap` | İşletme | ? |
| E21 | `pane-qa` | İşletme | ? |
| E22 | `pane-cip` | İşletme | ? |
| E23 | `pane-kg` | İşletme 2. sürüm | ? |
| E24 | `pane-sh` | İşletme 2. sürüm | K |
| E25 | `pane-ym` | İşletme | ? |
| E26 | `pane-rp` | İşletme 2. sürüm | ? |
| E27 | `pane-fp` | Ev | ? |
| E28 | `pane-ru` | Ev | ? |
| E29 | `pane-eqw` | Ev | ? |
| E30 | `pane-dv` | Ev | ? |
| E31 | `pane-rcv` | Ev | ? |
| E32 | `pane-cal` | Ev | ? |
| E33 | `pane-mead` | Ev | ? |
| E34 | `pane-es` | Ev | K |
| E35 | `pane-sub` | Ev | ? |
| E36 | `pane-se` | Ev | ? |
| E37 | `pane-wt` | Opsiyonel Apple Watch | — |
| E38 | `pane-sg` | Ev | ? |
| E39 | `pane-mv` | İşletme | ? |
| E40 | `pane-us` | İşletme | ? |
| E41 | `pane-us` | İşletme | ? |
| E42 | `pane-au` | İşletme | ? |
| E43 | `pane-dvx` | İşletme | ? |
| E44 | `pane-lb` | İşletme 2. sürüm | ? |
| E45 | `pane-tt` | İşletme | ? |
| E46 | `pane-pb` | Ev | ? |
| E47 | `pane-sc` | Ev | ? |
| E48 | `pane-ac` | Ev | ? |
| E49 | `pane-tk` | İşletme | ? |
| E50 | `pane-lt` | İşletme | ? |
| E51 | `pane-hw` | Ev | ? |
| E52 | `pane-ci` | Ev | ? |
| E53 | `pane-wr` | Ev | ? |
| E54 | `pane-cl` | Ev | ? |
| E55 | `pane-op` | İşletme | ? |
| E56 | `pane-dz` | İşletme | ? |
| E57 | `pane-nt` | Ev; vardiya ve yükseltme İşletme | ? |
| E58 | `pane-md` | Ev | K |
| E59 | `pane-kp` | Ev; kutu ve cask İşletme | ? |
| E60 | `pane-gz` | Ev | K |
| E61 | `pane-bk` | Ev | ? |
| E62 | `pane-gi` | Ev | ? |
| E63 | `pane-yd` | Ev | ? |
| E64 | `pane-dk` | İşletme | ? |

E37 iPad kapsamı dışındadır. E08, E24, E34, E58 ve E60 için `K` matrisin genel platform kaydıdır; bu, iPad'de her ekran alt akışının veya kabul ölçütünün doğrulandığı anlamına gelmez. Diğer uygulanabilir ekranların iPad durumu `?` olarak kalır.

E11 için #777 açık PR'ı bu checkout'a dahil değildir. PR açıklaması iPad görsel denetiminde uyarılar bulunduğunu bildirir; bu denetimde PR dalı veya bağlı CI artefaktı ayrıca doğrulanmadı. Açık PR, matris durumunu veya iPad ekran kabulünü `D` yapmaz.

UIQ §7.2'nin gerektirdiği iPad Pro 11 ve 13 inç cihazlarındaki dikey ve yatay yönlerin her biri için Ev ve İşletme modunda kanıt gerekir. Mevcut test kaynağı yönleri dolaşır, ancak cihaz boyutunu veya Ev/İşletme modunu seçen bir test matrisi tanımlamaz. Aşağıdaki birleşimlerin hiçbiri bu oturumda çalıştırılmadı veya görsel olarak doğrulanmadı:

| Simülatör | Dikey | Yatay |
|---|---|---|
| iPad Pro 11 inç · Ev | Kanıt yok | Kanıt yok |
| iPad Pro 11 inç · İşletme | Kanıt yok | Kanıt yok |
| iPad Pro 13 inç · Ev | Kanıt yok | Kanıt yok |
| iPad Pro 13 inç · İşletme | Kanıt yok | Kanıt yok |

## Mevcut uygulama ve Kit envanteri

- `ios/Demleme/App/ContentView.swift:4-6,23-35` kökte `.sidebarAdaptable` kullanır ve sekme ile seçili modülü `@SceneStorage` içinde tutar. Ayarlar `ModulesSplitView` üzerinden `NavigationSplitView` ve `.inspector` kullanır (`ios/Demleme/Modules/ModulesSplitView.swift:8-38`). Bu kod yapısal kanıttır; tüm ekranların adaptif kabulü değildir.
- Kit bileşenlerinden `Callout` modül salt okunur bandında ve API bildiriminde kullanılır; her sekme içeriğinde `ModuleNoticeView` modül kapısının üstündedir (`ios/Demleme/Modules/ModuleViews.swift:48-57,87-102`; `ios/Demleme/App/ContentView.swift:68-72`). Bu denetimde eşzamanlı iki görünür modül bildirimi örneği bulunmadı.
- `ModuleWriteButton`, Kit birincil düğme stilini ve engelleme nedenini kullanır (`ios/Demleme/Modules/ModuleViews.swift:61-84`). Üretim ağacında yalnız Kaplar sekmesindeki yer tutucu çağırır (`ios/Demleme/App/ContentView.swift:77-84`).
- Tarama ve toplu tarama da birincil/ikincil Kit düğme stillerini kullanır (`ios/Demleme/Scan/ScanView.swift:71-78,149-154`; `ios/Demleme/Scan/BatchScanView.swift:67-77`).
- Tarama ve toplu tarama `blocksWrites` denetimini ve engelleme nedenini ayrı ayrı uygular (`ios/Demleme/Scan/ScanView.swift:128-161`; `BatchScanView.swift:67-86`). Bu, görünür düğme kopyası değil; ortaklaştırılabilir yazma-kapısı mantığıdır.
- `SummaryCard`, `StatusBadge` ve `AlarmMark` için üretim ekranı kullanımı bulunmadı; arama sonuçları Kit tanımları, galerisi ve preview'larıyla sınırlı kaldı (`ios/Demleme/Kit/KitGallery.swift:35-79`). Kullanılmayan bileşenler ekran teslim kanıtı sayılmaz.
- `ConnectedAppsView` mevcut `ContentView` gezinmesine bağlı değildir. Kapsam çipleri yerel `Text` biçimidir; hata görünümü yerel `errorBox` olup Kit `StatusBadge` veya `Callout` değildir (`ios/Demleme/ConnectedApps/ConnectedAppsView.swift:8-11,90-108,186-207`). Bağlı uygulamalar E08 alt akışıdır; yeni bir ekran veya gezinme kararı bu raporun kapsamında değildir.
- UIQ §4'teki modül kopyaları ayrı görsel uygulamalar olarak kalmıyor: `ModuleReadOnlyBanner` ve `ModuleNoticeView`, `Callout` kullanıyor; `ModuleWriteButton`, Kit stilli `Button` ve devre dışı nedeni sağlıyor. Geçişte bu davranışların korunup korunmadığı ayrıca incelenmelidir.

## Erişilebilirlik, Dynamic Type ve test kanıtı

- `AlarmMark` çağırandan erişilebilir metin ister; `StatusBadge`, `Callout` ve `SummaryCard` çocuklarını birleştirir veya ikonları gizler (`ios/Demleme/Kit/AlarmMark.swift:5-7,36-37`; `StatusBadge.swift:24-41`; `Callout.swift:39-60`; `SummaryCard.swift:44`).
- Tekli ve toplu taramanın kod alanlarında açık erişilebilir ad ve kararlı tanımlayıcı vardır (`ios/Demleme/Scan/ScanView.swift:63-70`; `BatchScanView.swift:23-32`). Toplu taramada not, kamera, ekle, sil ve temizle kontrollerinin tümünde kararlı tanımlayıcı yoktur (`BatchScanView.swift:14-44,58-79`).
- Toplu taramadaki silme regresyon testi devre dışıdır; test bunu eksik tanımlayıcıya bağlar (`ios/DemlemeUITests/BatchScanUITests.swift:91-99`). Bu nedenle silme etkileşiminin test kanıtı yoktur.
- `ScanAction.isWrite`, `view` eylemini yazma dışı tanımlar (`ios/Demleme/Scan/ScanCard.swift:20-24`). Buna karşın `ScanCardView` bütün sunucu tarafından sunulan eylemleri `writesBlocked` durumunda devre dışı bırakır (`ios/Demleme/Scan/ScanView.swift:149-153`). Salt okunur modda `view` eyleminin de devre dışı kalması, incelenen kodda görülen bağımsız davranış kusurudur; bu işte düzeltilmedi.
- `IPadVisualUITests` iki yön için ekran görüntüsü eki üretir, galeride metin kırpılma denetimini açıkça dışlar, ana ekranlarda erişilebilirlik denetimi ve pencere içi etkileşimli öğe sınırı denetimi yapar (`ios/DemlemeUITests/IPadVisualUITests.swift:5-12,22-44,54-82`). Test kaynağı 11/13 inç seçimini veya Ev/İşletme varyantını belirlemez; test çalıştırma eki bu oturumda mevcut değildir.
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
- Bu oturumda format, lint, Swift derleme, birim testi, UI testi, erişilebilirlik denetimi, görsel karşılaştırma veya gerçek cihaz testi çalıştırılmadı. macOS CI sonucu ve CI ekran görüntüsü eki incelenmedi.
- Eksik kanıtlar: 11/13 inç × dikey/yatay × uygulanabilir Ev/İşletme görsel kayıtları; gerçek cihaz/CI erişilebilirlik sonuçları; TR/EN tüm ekran metinlerinin taşma doğrulaması; en büyük Dynamic Type; pixel-compare/baseline sonucu; tüm E01–E64 ekranlarının API ve durum kabulü.
- Eşleşen aktif takipler: #803 iPad adaptif gezinme/görsel test kusurları içindir; #447 UIQ-06, #444 ve UIQ-08 bağımlılıkları nedeniyle bloke edilmiştir; #809/#810 web CSS tanılamasıdır ve iPad kanıtı sağlamaz; #804 tam ekran kapısı ve rollout bağımlılıkları tamamlanana kadar aktifleştirilmez.
- UIQ-14B burada biter. Sonraki adım, aday takipleri ilgili açık işlerle çakıştırmadan ayırmak ve UIQ-13/iPad test bağımlılıkları tamamlandığında görsel kanıtı macOS CI'dan almaktır.
