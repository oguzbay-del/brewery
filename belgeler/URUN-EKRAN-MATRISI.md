# GRISTORA — Ürün ekranları takip matrisi

Sahip kararı: 29 Kasım 2026. Bu belge Claude, ChatGPT, DeepSeek ve Codex için ortak ekran kapsamı ve kanıt indeksidir. **Canlı görev ve durum kaynağı GitHub issue, PR ve güncel head CI'dır.** Bu tablo ikinci bir görev kuyruğu değildir.

## Kaynaklar ve sayım

- Ürün kapsamı: [plan/demleme-plani.md](../plan/demleme-plani.md), Ekran listesi ve Ekran akışı. Kaynak blob: `0d3bb363c19d30338b55db28d8d1cd0044160951`.
- Görsel/etkileşim referansı: [arayuz/demleme-arayuz-konsepti.html](../arayuz/demleme-arayuz-konsepti.html). Kaynak blob: `64e2ea2ec310eb731e2641dcc3fffa9c90437980`. Konsept sekmesi `tab-ID`, paneli `pane-ID`.
- 64 ayrı ürün planı satırı: 42 Ev MVP, 17 İşletme çekirdek, 4 İşletme 2. sürüm, 1 opsiyonel Apple Watch. 63 benzersiz ürün paneli, çünkü kullanıcı değiştirme ve davet aynı `pane-us` panelinde; `pane-dp` iç destek panelidir ve 64 satıra dahil değildir. Toplam 64 konsept sekmesi. Her plan satırına sabit `E01`–`E64` anahtarı verilmiştir. Satır sırası değişse bile anahtar tekrar kullanılmaz.
- Connected Apps plan metninde Ayarlar altında yer alıyor. Karar (2026-11-29, #707): E08 alt ekranıdır (`pane-st` › Bağlı uygulamalar); yeni plan satırı değildir. Toplam sayı 64 kalır.

## Ortak uygulama kuralı

1. Yeni ekran veya ekran değişikliği issue'su ve PR'ı ekran anahtarını, plan bölümünü, gerçek konsept panel ID'sini, hedef platformları ve modu (Ev/İşletme) yazmalıdır. Mevcut görevlerde referansı yorumla ekle; gövdeye bağlı C onayı geçersiz olmasın. Bir panelde birden çok plan satırı varsa ilgili anahtarların hepsini belirt.
2. Konsept görsel ve etkileşim referansıdır; ürün planı kapsamın kaynağıdır. Çelişkide Claude mimari/ürün kararıyla kaynakları uyumlu hale getirir. Ajan kendi başına yeni ekran, farklı navigasyon veya hesap mantığı oluşturmaz. Mevcut tasarım sistemi ve izin sınırları korunur.
3. Web ve iPad hedef özellik eşitliği sağlar; web React, iPad/iPhone native SwiftUI. iPhone kapsamı plandaki saha ve hızlı işlere göre ayrı değerlendirilir. Apple Watch opsiyoneldir. Marketing UI Kit ürün UI'ından ayrıdır. Ortak API ve sunucu hesap motoru kullanılır. Konseptteki demonstrasyon hesapları istemciye taşınmaz.
4. Her ekran için API/iş kuralları, gerçek navigasyon, işlev, yükleniyor/boş/hata/izin durumları, TR/EN, erişilebilirlik, responsive yerleşim ve görsel kanıt ayrı kontrol edilir. Web HD+ ve ilgili responsive boyutlar; iPad portrait/landscape ve plan kapsamındaki iPhone cihazları. Apple HIG ve WCAG 2.2 AA; gerçek tarayıcı/cihaz kanıtı olmadan görsel uyum onaylanmaz.
5. Tamamlandı ancak gerekli platformlar, API bağlantısı, kabul testleri, gerekli CI/guard/review, main merge ve görsel kanıt doğrulanırsa yazılır. Sadece tasarlandı, kodlandı, draft, açık PR, yeşil CI veya tek platform merge'i ekranın tamamlandığı anlamına gelmez. C ve diğer koruma kuralları aynen geçerli. İşlem sonunda issue/PR'da kanıt ve ekran anahtarı yaz; matrisi uygun izinli doküman PR'ında güncelle. Durum raporu öncesi canlı kayıtları yeniden sorgula.

## UIQ — ekran tesliminin sürekli kalite standardı

Kaynak: [UIQ programı](../gelistirme/uiq/README.md), ADR-0016. Ürün planı ne yapılacağını, konsept nasıl görüneceğini, UIQ nasıl uygulanıp doğrulanacağını belirler.

| UIQ | Ekran matrisi ile bağlantı |
| --- | --- |
| UIQ-01–03 | Konsept ve Apple desenleri, ortak tokenlar ve görsel denetim; ilgili tüm ekranlar. |
| UIQ-04–05 | React ve SwiftUI Kit; her yeni ekran mevcut ortak bileşenleri kullanır. |
| UIQ-06–07 | Adaptif web/iPad yerleşimi; ekran bazında navigasyon, portrait/landscape ve inspector kanıtı. |
| UIQ-08–09 | Onaylı React Aria pilotu ve bileşen geçişi; yeni bağımlılık yetkisi verilmez. |
| UIQ-10–12 | Ekran anahtarına bağlı geometri, screenshot, axe ve iPad erişilebilirlik kanıtı; mevcut CI ve baseline kuralları korunur. |
| UIQ-13 | Mevcut ekranların Kit'e geçişi ve tüm yeni ekranlarda sürekli Kit uyumu. Her ekranın ilgili platformu için ayrı kanıt; mevcut geçiş görevleri ve bağımlılıkları korunur. |
| UIQ-14–16 | Tema, dil, erişilebilirlik, kusur düzeltme ve son kalite/performance incelemesi; teslim edilen ekran anahtarlarına bağlanır. |

- Her web/iPad ekran issue/PR'ında E anahtarı ve ilgili UIQ maddeleri belirtilir; kullanılan Kit bileşenleri, eksik bileşen bağımlılığı, test ve görsel kanıt kaydedilir. Kit eksiği varsa ayrı bağımsız iş açılır; paralel ekran geliştirmesi mevcut bileşenlerle devam eder. Geçici bileşen varsa UIQ-13 dönüşüm işi bağlanır, tam teslim sayılmaz.
- UIQ'nun 7 viewport, 4 tema, 2 dil, zoom/reflow, Chromium/WebKit ve iPad 11/13 inch portrait/landscape test kapsamı uygulanır. Geometri, axe, screenshot ve manuel Claude incelemesi UIQ §7–8'e göre kaydedilir. ISA-101 operatör görünümleri korunur. Görsel kanıt bulunmuyorsa test/görsel hücresinde tamamlandı yazılmaz.
- UIQ-13 sürekli uygulama kuralıdır; 64 plan satırının yalnız ilgili web/iPad yüzeylerine uygulanır. iPhone optimizasyonu ayrı kapsamda kalır, mevcut iPhone kod/testleri korunur; Apple Watch opsiyoneldir. Marketing MQ ve marketing UI Kit bağımsızdır.
- UIQ-12 report mode ve zorunlu gate'e geçiş kararı değişmez. Baseline yalnız onaylı CI job, mevcut inceleme ve yetkiyle üretilir. CI branch protection, C izinleri ve merge kuralları değiştirilmez.
- DeepSeek ve ChatGPT ekranları paralel geliştirir; ChatGPT Kit, entegrasyon ve görsel doğrulamayı da yürütür; Claude mimari, kritik inceleme ve zorunlu onayları yönetir. Ortak dosya sahipliği ve bağımlılıklar korunur.

## Durum kodları

- `?`: kapsam veya teslim kanıtı henüz ekran bazında doğrulanmadı (başlanmadı anlamına gelmez).
- `K`: kısmi kanıt veya main'de temel işlev; tam ekran değil.
- `PR`: açık geliştirme PR'ı, tamamlanmadı; `K/PR`: kısmi geliştirme PR'ı.
- `B`: ilgili iş bloke; güncel etiketleri GitHub'dan doğrula.
- `M`: ilgili platform geliştirme işi merge edildi; ekranın tüm kabul kriterleri ayrıca doğrulanmalı.
- `D`: ekranın gerekli tüm kabul kriterleri ve platformları kanıtlandı; kanıt linkleri olmadan kullanma.
- `—`: kapsam dışı platform; `?` yerine yalnız plan açıkça kapsam dışı diyorsa kullan.

Güncel kanıt görünümü: **1 Aralık 2026**, main `5c35e21e4c00a35147a71e7ddc03521719c9795c`. Kaynak: [web ön denetimi](UIQ-14A-WEB-KIT-ON-DENETIM.md), [iPad ön denetimi](UIQ-14B-IPAD-KIT-ON-DENETIM.md), güncel main dosya ağacı ve `web/src/shell/routes.tsx`, GitHub açık/merge edilmiş PR kayıtları. Önceki raporlardaki snapshot sonrasında merge edilen ekran paketleri dahil edildi. `K` bağımsız bileşen veya alt akış da olabilir; rota veya tüm kabul şartları anlamına gelmez. `K/PR` main'de kısmi kaynak ve açık PR; `B/PR` açık ama bloke. API sütunundaki K kısmi sözleşme/uygulama kanıtıdır; ? sunucuda API yok demek değildir. Test/görsel ? tam ekran kabul kanıtının doğrulanmadığını belirtir; mevcut birim testlerini yok saymaz. PR referansları bu snapshot'a aittir.

| Platform | Main'de kısmi kaynak (K/K-PR/M) | Yalnız açık PR (PR/B-PR) | Kanıt yok (?) | Kapsam dışı (—) | Tam kabul (D) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Web | 28 | 9 | 26 | 1 | 0 |
| iPad | 6 | 1 | 56 | 1 | 0 |
| iPhone | 5 | 0 | 39 | 20 | 0 |

Web'de doğrulanmış gerçek feature rotaları yalnız `/batches` (E11/E15), `/containers` (E23/E59) ve `/settings` (E08 modül listesi); E34/E58/E60 ortak kabuk/durum katmanlarıdır. `/recipes` ve `/` için tam feature entegrasyonu doğrulanmadı. Diğer main bileşenler standalone. iPad E11 #777 açık, ana gezinmeye bağlı değil; iPad E23 tarama kartı, E59 yalnız yer tutucu olduğundan E59 ? bırakıldı. iPhone kapsam dışı işaretleri plan › iPhone kapsamı ve ortak cihaz iPad kararı ile sınırlıdır; karışık/alt akışlı satırlarda ? veya K korunur. E58 K ortak mod görünürlüğüdür, iPhone çalışma alanı yönetimi değildir. E24 web uygulanabilirliği belirsiz; ? bırakıldı. iPhone için ayrı güncel cihaz ekran kabulü doğrulanmadı; sayımlar tüm 64 satırın kanıt dağılımıdır, kesin platform hedef kapsamı değildir.

UIQ: #805'te E11/E15 için 219 Chromium report-mode test, 480 geometri + 298 axe target-size bulgusu raporlandı; WebKit yok. #806 iPad kalite PR'ı açık; #804 zorunlu VQ Gate bloke. Report mode veya yeşil standart CI, ekran kabulü değildir. **D=0**; 63 Watch dışı plan satırının hiçbiri bütün platform/kanıt koşullarıyla tam kabul edilmiş olarak doğrulanmadı. Bu, işlev geliştirmelerinin sıfır olduğu anlamına gelmez.

| Ekran | Plan kapsamı | Konsept paneli | Aşama | API | Web | iPad | iPhone | Test / görsel | Merge / issue kanıtı |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| E01 | Tarif sihirbazı | `pane-wiz` | Ev MVP | K | K | ? | ? | ? | Sihirbazın ilk dilimi main #768; RecipeWizard bağımsız. |
| E02 | Tarif editörü | `pane-ed` | Ev MVP | K | K/PR | ? | — | ? | Taslak editörü main #765; sürüm okuyucu açık #761; route yok. |
| E03 | Kaynatma programı | `pane-tl` | Ev MVP | ? | ? | ? | ? | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E04 | Demleme günü, Live Activity | `pane-bd` | Ev MVP | K | K/PR | ? | ? | ? | Adım kaydı main #771; batch entegrasyonu açık #783; Live Activity yok. |
| E05 | Kağıt, aktarma ve düzeltme | `pane-pp` | Ev MVP | ? | ? | ? | ? | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E06 | Fermantasyon | `pane-fe` | Ev MVP | K | K | ? | ? | ? | Ölçüm/izleme bileşeni main #773; route yok. |
| E07 | Stok ve alışveriş listesi | `pane-inv` | Ev MVP (lotlar işletmede) | K | K | ? | ? | ? | Stok okuma main #775; alışveriş ve route eksik. |
| E08 | Ayarlar | `pane-st` | Ev MVP | K | K | K | K | K: iPad #806 açık; rapor modu kabul değil | Modül ayarları bağlı; ConnectedApps bileşeni ayrı (#659, #844); iOS #658; tam ayarlar değil. iPad #806 açık, mevcut kısmi kaynak. |
| E09 | Üretim panosu | `pane-pr` | İşletme çekirdek | ? | PR | ? | ? | ? | Açık #776, bağımsız read-only üretim panosu; ISA-101/tank eşlemesi eksik. |
| E10 | İlk açılış: mod, bölge, ekipman sihirbazı, giriş | `pane-ob` | Ev MVP | ? | K | ? | ? | ? | EquipmentWizard kaynak var; birleşik onboarding/giriş yok. |
| E11 | Tarif ve parti listesi: arama, filtre, klasör, etiket | `pane-rl` | Ev MVP | K | K | PR | ? | K: #805 Chromium report, 778 toplam bulgu; WebKit eksik | Batch route #759, tarif listesi #760, pagination #781; tarif route yok; iPad #777 açık. #805 görsel test PR'ı; tam kabul yok. |
| E12 | Su ve mash pH: profil, tuzlar, asit, eşleştirme | `pane-wa` | Ev MVP | ? | PR | ? | ? | ? | Açık #791; su profili; mash/tuz hesap sözleşmesi ve route eksik. |
| E13 | Mash adımları ve maya starter | `pane-mm` | Ev MVP | ? | ? | ? | ? | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E14 | İçe aktarma eşleştirme | `pane-im` | Ev MVP | K | K | ? | — | ? | ImportScreen main #702; route yok; #820 CSS. |
| E15 | Parti özeti: plan–gerçekleşen raporu, tadım notu | `pane-bs` | Ev MVP | K | K/PR | ? | ? | K: #805 Chromium report, 778 toplam bulgu; WebKit eksik | Batch summary main #759/#779; #783 açık; tadım ve plan-gerçekleşen kapsamı eksik. |
| E16 | Araçlar: refraktometre, karbonasyon, seyreltme, birim çevirici | `pane-tools` | Ev MVP | K | K | ? | ? | ? | ToolsScreen main #661; #822 CSS; route yok. |
| E17 | Malzeme kütüphanesi detayı | `pane-ing` | Ev MVP | K | K | ? | ? | ? | Malzeme okuma #775; bağımsız InventoryReadView. |
| E18 | Tarif ve sürüm karşılaştırma | `pane-cmp` | Ev MVP | ? | PR | ? | — | ? | Açık #789; bağımsız karşılaştırma. |
| E19 | Bugün (operatör açılış ekranı) | `pane-td` | İşletme çekirdek | ? | ? | ? | ? | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E20 | Onay kutusu (tarif onayı, serbest bırakma) | `pane-ap` | İşletme çekirdek | ? | ? | ? | ? | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E21 | Kalite: spesifikasyon, laboratuvar, serbest bırakma | `pane-qa` | İşletme çekirdek | ? | ? | ? | — | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E22 | CIP kaydı ve ambalaj kaydı | `pane-cip` | İşletme çekirdek | ? | ? | ? | ? | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E23 | Fıçılar (liste, fıçı detayı, QR tarama, etiket yazdırma) | `pane-kg` | İşletme 2. sürüm | K | M | K | — | ? | Web fıçı liste/detay/etiket #425 bağlı; iOS tarama kartı kısmi. |
| E24 | Saha (iPhone): tank, lot ve fıçı tarama; seri tarama | `pane-sh` | İşletme 2. sürüm | K | ? | K | K | K: tarama testleri; #391 bloke | iOS ScanView/BatchScanView ve #440/#476; tam saha akışı değil; web kapsamı belirsiz. #391 bloke. |
| E25 | Maya yönetimi (hasat, jenerasyon) | `pane-ym` | İşletme çekirdek | ? | ? | ? | ? | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E26 | Raporlar, panolar, mevzuat raporu | `pane-rp` | İşletme 2. sürüm | ? | ? | ? | ? | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E27 | Fermantasyon profili editörü | `pane-fp` | Ev MVP | ? | PR | ? | ? | ? | Açık #793; bağımsız fermantasyon profili. |
| E28 | Otomatik uyarı kuralları | `pane-ru` | Ev MVP | K | K | ? | — | ? | AlertRulesScreen main; #833 regresyon testi; route yok. |
| E29 | Ekipman sihirbazı (4 soru) | `pane-eqw` | Ev MVP | K | K | ? | ? | ? | EquipmentScreen/Wizard main; #818 CSS; route yok. |
| E30 | Cihaz eşleştirme | `pane-dv` | Ev MVP | K | K | ? | ? | ? | DevicesScreen main; #834 regresyon testi; route yok. |
| E31 | Mal kabul ve stok sayımı | `pane-rcv` | Ev MVP | K | K | ? | ? | ? | StockReceiving main #797; bağımsız, route yok. |
| E32 | Takvim ve geriye planlama | `pane-cal` | Ev MVP | K | K | ? | ? | ? | CalendarScreen/BackwardPlanForm main; #836 regresyon; route yok. |
| E33 | Mead, cider, seltzer tarifi | `pane-mead` | Ev MVP | ? | K | ? | ? | ? | RecipeList tarif türü filtresi; ayrı tarif oluşturma kapsamı doğrulanmadı. |
| E34 | Boş, bağlantı yok ve hata durumları | `pane-es` | Ev MVP | ? | K | K | K | K: iPad #806 açık; rapor modu kabul değil | ModuleGate ve RootErrorBoundary #748; tüm offline/izin durumları değil. iPad #806 açık, mevcut kısmi kaynak. |
| E35 | Abonelik ve ödeme | `pane-sub` | Ev MVP | K | K | ? | ? | ? | SubscriptionDetails main #430/#502; #840 test; route yok. |
| E36 | Global arama | `pane-se` | Ev MVP | K | K | ? | ? | ? | SearchScreen main #795; bağımsız, route yok. |
| E37 | Apple Watch: sayaç listesi, adım onayı (opsiyonel) | `pane-wt` | İleride, opsiyonel | ? | — | — | — | — | Opsiyonel watchOS; web/iPad/iPhone kapsam dışı. |
| E38 | Stil kılavuzu karşılaştırması (BJCP ve BA) | `pane-sg` | Ev MVP | ? | PR | ? | ? | ? | Açık #798; sunucu stil aralıkları, fit API yok. |
| E39 | Tank hareketi: transfer, bölme, birleştirme | `pane-mv` | İşletme çekirdek | ? | ? | ? | — | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E40 | Ortak cihazda kullanıcı değiştirme | `pane-us` | İşletme çekirdek | ? | ? | ? | — | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E41 | Kullanıcı davet akışı | `pane-us` | İşletme çekirdek | ? | ? | ? | — | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E42 | Denetim kaydı | `pane-au` | İşletme çekirdek | ? | ? | ? | — | ? | #906 açık/bloke: #885 onaylı audit read/filter/export sözleşmesi gerekir. Mevcut audit şeması API teslimi değildir. |
| E43 | Sapma kaydı (kalite) | `pane-dvx` | İşletme çekirdek | ? | ? | ? | — | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E44 | Etiket bilgisi | `pane-lb` | İşletme 2. sürüm | ? | ? | ? | — | ? | #907 açık/bloke: scan/resolve ve labels PDF alt kapsamı vardır; metadata/preview sözleşmesi yok. PDF çağrısı yeni kod üretir; salt okunur önizleme değildir. |
| E45 | Günlük tank turu çıktısı | `pane-tt` | İşletme çekirdek | ? | ? | ? | — | ? | #908 açık/bloke: #887/#885 onaylı tank turu sözleşmesi gerekir. Açık #899 production/today tank turu teslimi değildir. |
| E46 | Parti başlatma (tariften partiye) | `pane-pb` | Ev MVP | K | K | ? | ? | ? | StartBatchForm main #769; #838 test; route yok. |
| E47 | Tarif ölçekleme | `pane-sc` | Ev MVP | ? | PR | ? | — | ? | Açık #787; bağımsız ölçekleme önizlemesi. |
| E48 | Hesap (hesap silme dahil) | `pane-ac` | Ev MVP | ? | K | ? | ? | ? | SecurityScreen kaynak var; hesap silme ve route doğrulanmadı. |
| E49 | Tank detayı | `pane-tk` | İşletme çekirdek | ? | PR | ? | ? | ? | Açık #776; bağımsız vessel/batch listesi, tank detay tamamlanmadı. |
| E50 | Lot izlenebilirlik raporu | `pane-lt` | İşletme çekirdek | ? | ? | ? | ? | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E51 | "Nasıl hesaplandı" sayfası | `pane-hw` | Ev MVP | ? | ? | ? | ? | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E52 | Kendi malzemesini ekle | `pane-ci` | Ev MVP | ? | ? | ? | — | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E53 | Su analiz raporu girişi | `pane-wr` | Ev MVP | ? | PR | ? | — | ? | Açık #791; su profil bileşeni, rapor tam değil. |
| E54 | Kalibrasyon (ekipman profili önerileri, "bu partiden öğrenilen") | `pane-cl` | Ev MVP | ? | ? | ? | ? | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E55 | Operatör görünümü (ISA-101 tarzı: Üretim panosu, Bugün, Tank detayı, Demleme günü) | `pane-op` | İşletme çekirdek | ? | ? | ? | — | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E56 | Pano ve Bugün düzenleme (kart ekle, sırala, kayıtlı görünüm) | `pane-dz` | İşletme çekirdek | ? | ? | ? | — | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E57 | Bildirim yönlendirme (öncelik, sessiz saat, vardiya, yükseltme) | `pane-nt` | Ev MVP (vardiya ve yükseltme İşletme çekirdek) | ? | ? | ? | ? | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E58 | Mod ayrımı (Ayarlar › Çalışma alanı › Mod; Ev'de açılabilen özellikler, ekran haritası) | `pane-md` | Ev MVP | ? | K | K | K | ? | ModuleGate ve ROUTE_MODULES, tam mod yönetimi değil. |
| E59 | Kaplar (Ayarlar › Ekipman ve tanklar › Kaplar; şişe, kutu, keg, cask) | `pane-kp` | Ev MVP (kutu ve cask İşletme çekirdek) | K | K | ? | — | ? | ContainersScreen main #425/#816; iPad Kaplar sekmesi yalnız yer tutucu. |
| E60 | Gezinme kalıpları (geri düğmesi, sheet ve silme onayı, "Demlemeye dön" şeridi, derin bağlantı, "Devam et", web iz yolu) | `pane-gz` | Ev MVP | ? | K | K | K | K: iPad #806 açık; rapor modu kabul değil | Web shell/routes, #826; SwiftUI ContentView; tam gezinme kalıpları değil. iPad #806 açık, mevcut kısmi kaynak. |
| E61 | Bildirim kutusu (çan): liste, eylemler, geçmiş | `pane-bk` | Ev MVP | ? | B/PR | ? | ? | ? | Açık #799; issue #796 bloke; route/görsel ve API kabulü eksik. |
| E62 | Giriş ve hesap bağlama (e-posta bağlantısı, giriş yöntemleri, passkey, aynı e-posta başka hesapta) | `pane-gi` | Ev MVP | ? | K | ? | ? | ? | SecurityScreen kimlik/passkey alt akışı; tam giriş/hesap bağlama yok. |
| E63 | Yardım ve destek (yardım arama, talep açma, süreli erişim izni, talep yanıtı) | `pane-yd` | Ev MVP | ? | ? | ? | ? | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |
| E64 | Davet kabulü (davet edilen taraf, ortak cihaz PIN'i, süresi dolmuş davet) | `pane-dk` | İşletme çekirdek | ? | ? | ? | ? | ? | Ekran bazlı üretim kaynağı veya açık ekran PR kanıtı bu taramada doğrulanmadı. |

## Kapsam farkları / yeni ekranlar

| Konu | Kanıt | Karar / takip |
| --- | --- | --- |
| Connected Apps | Ürün planında Ayarlar › Bağlı uygulamalar; web #643 / #659, iOS #646 / #658 | Karar (2026-11-29, #707): E08 alt ekranı, `pane-st` › "Bağlı uygulamalar". Yeni plan satırı değildir; 64 satır korunur. Konsept alt akışı eklendi. |
| iPhone kapsamı | Planın saha/kısa iş kapsamı, konseptin platform tablosundan daha ayrıntılı | Karar (2026-11-29, #707): konsept platform tablosu plan › iPhone kapsamı ile hizalandı. iPhone veri görüntüler ve kısa saha işlerini yapar; tasarım, planlama ve yönetim iPad ve web'de. Ev modunda tarif sihirbazı, ekipman sihirbazı ve hızlı parti başlatma iPhone'da kalır. |
| Fıçı takibi | Konsept yol haritasında kapsam dışı ifade; plan iç fıçı/kap üretim kayıtlarına izin veriyor | Karar (2026-11-29, #707): konsept metni düzeltildi. İç fıçı ve kap takibi (QR etiket, durum, lot bağı, yıkama, dolum) İşletme 2. sürümde kapsamdadır; müşteride fıçı takibi, depozito ve dağıtım kapsam dışıdır. |
| İç destek paneli | `pane-dp` | Ayrı iç uygulama; müşteri ürünü ekran toplamına girmez. |

## Raporlama

Her platform için ayrı teslim sayısı, açık PR, kısmi ve bloke iş sayısı çıkar. Birden çok PR aynı E anahtarına bağlıysa ekranı bir kez say. Test veya doküman PR'ını ürün ekranı teslimi sayma. Genel 64 ekranın bitiş sayısı yalnız tüm gerekli platform ve kanıtları tamamlanan E anahtarlarının sayısıdır. GitHub canlı kayıtları esas alınır.

### 3 Aralık 2026 hedefli kanıt düzeltmesi

Main `3029f00` üzerinde E42/E44/E45 kayıtları [#906](https://github.com/oguzbay-del/brewery/issues/906), [#907](https://github.com/oguzbay-del/brewery/issues/907), [#908](https://github.com/oguzbay-del/brewery/issues/908) ile eşlendi. Platform sayımları önceki tam taramaya aittir; bu hedefli kontrol yeni D kabulü veya tam platform taraması değildir. #783 merge edilmiştir ve #805 dalında bulunur; eski entegrasyon bekleme gerekçesi kalkmıştır. #805 `fc75a55` için güncel WebKit, geometri, axe ve gerçek görsel kabul kanıtı halen gerekir. UIQ-08 pilotu #728, `45ff085` ile merge edilmiştir; bu dört Kit wrapper'ının teslimidir, ekran geçişi veya UIQ-12 aktivasyonu değildir.

UIQ-08 ek kabul kanıtı: merge head `e3397e6` üzerinde 5/5 galeri Playwright testi; dört temada sıfır axe ihlali ve klavye testi başarılı. Node 22 temiz build karşılaştırması: `2febd467` 84,55 kB gzip → `e3397e6` 103,09 kB; artış 18,54 kB (<60 kB). Bu kanıt Kit pilotuna aittir; D sayısını artırmaz.

Merge sonrası ek kanıt (main `0eaca9f`): #935 PageHeader `0eaca9f`, #933 audit `69b8965`, #934 indeksler `f3d13aa` ile main'e alındı. #899 production_today `91eaf59` ile route/registry/OpenAPI/generated TS birlikte merge edildi. Bunlar E42 audit veya E45 tank turu sözleşmesi ya da tam platform/ekran kabulü değildir. #906/#908 bloke kayıtları ve D sayımı korunur; tarih sınırı ve foreign-workspace negatif kabul kanıtı açık kalır.
