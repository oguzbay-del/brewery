# GRISTORA — Ürün ekranları takip matrisi

Sahip kararı: 29 Kasım 2026. Bu belge Claude, ChatGPT, DeepSeek ve Codex için ortak ekran kapsamı ve kanıt indeksidir. **Canlı görev ve durum kaynağı GitHub issue, PR ve güncel head CI'dır.** Bu tablo ikinci bir görev kuyruğu değildir.

## Kaynaklar ve sayım

- Ürün kapsamı: [plan/demleme-plani.md](../plan/demleme-plani.md), Ekran listesi ve Ekran akışı. Kaynak blob: `0d3bb363c19d30338b55db28d8d1cd0044160951`.
- Görsel/etkileşim referansı: [arayuz/demleme-arayuz-konsepti.html](../arayuz/demleme-arayuz-konsepti.html). Kaynak blob: `3f94ae2302d1cb9a192784e3a9755d3d115ef26d`. Konsept sekmesi `tab-ID`, paneli `pane-ID`.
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

İlk kanıt görünümü: 29 Kasım 2026, önceki canlı incelemenin sınırlı sonuçları. API, ekran testi ve merge kanıtları eksikse `?` bırakılmıştır. Bu ilk görünümden tamamlanma yüzdesi çıkarılmaz. PR/issue referansları güncel durum garantisi değildir.

| Ekran | Plan kapsamı | Konsept paneli | Aşama | API | Web | iPad | iPhone | Test / görsel | Merge / issue kanıtı |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| E01 | Tarif sihirbazı | `pane-wiz` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E02 | Tarif editörü | `pane-ed` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E03 | Kaynatma programı | `pane-tl` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E04 | Demleme günü, Live Activity | `pane-bd` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E05 | Kağıt, aktarma ve düzeltme | `pane-pp` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E06 | Fermantasyon | `pane-fe` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E07 | Stok ve alışveriş listesi | `pane-inv` | Ev MVP (lotlar işletmede) | ? | ? | ? | ? | ? | ? |
| E08 | Ayarlar | `pane-st` | Ev MVP | ? | K | K | K | ? | #326 / #405; modül listesi. Tam Ayarlar kapsamı değil. Bağlı uygulamalar bu ekranın alt akışıdır (#643 / #646). |
| E09 | Üretim panosu | `pane-pr` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E10 | İlk açılış: mod, bölge, ekipman sihirbazı, giriş | `pane-ob` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E11 | Tarif ve parti listesi: arama, filtre, klasör, etiket | `pane-rl` | Ev MVP | ? | PR | ? | ? | ? | #694 / #700; yalnız parti listesi. Tarif listesi ve tüm filtreler doğrulanmadı. |
| E12 | Su ve mash pH: profil, tuzlar, asit, eşleştirme | `pane-wa` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E13 | Mash adımları ve maya starter | `pane-mm` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E14 | İçe aktarma eşleştirme | `pane-im` | Ev MVP | ? | PR | ? | ? | ? | #698 / #702 |
| E15 | Parti özeti: plan–gerçekleşen raporu, tadım notu | `pane-bs` | Ev MVP | ? | PR | ? | ? | ? | #694 / #700 |
| E16 | Araçlar: refraktometre, karbonasyon, seyreltme, birim çevirici | `pane-tools` | Ev MVP | ? | PR | ? | ? | ? | #647 / #661 |
| E17 | Malzeme kütüphanesi detayı | `pane-ing` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E18 | Tarif ve sürüm karşılaştırma | `pane-cmp` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E19 | Bugün (operatör açılış ekranı) | `pane-td` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E20 | Onay kutusu (tarif onayı, serbest bırakma) | `pane-ap` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E21 | Kalite: spesifikasyon, laboratuvar, serbest bırakma | `pane-qa` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E22 | CIP kaydı ve ambalaj kaydı | `pane-cip` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E23 | Fıçılar (liste, fıçı detayı, QR tarama, etiket yazdırma) | `pane-kg` | İşletme 2. sürüm | K | M | ? | ? | ? | #365 / #425; web fıçı listesi, detay, etiket; QR ve tüm platform kapsamı ayrı. |
| E24 | Saha (iPhone): tank, lot ve fıçı tarama; seri tarama | `pane-sh` | İşletme 2. sürüm | K | ? | K | K | ? | #391 / #440, #476; tarama adımı main'de, saha akışı tamamlanmadı. |
| E25 | Maya yönetimi (hasat, jenerasyon) | `pane-ym` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E26 | Raporlar, panolar, mevzuat raporu | `pane-rp` | İşletme 2. sürüm | ? | ? | ? | ? | ? | ? |
| E27 | Fermantasyon profili editörü | `pane-fp` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E28 | Otomatik uyarı kuralları | `pane-ru` | Ev MVP | ? | B | ? | ? | ? | #699 |
| E29 | Ekipman sihirbazı (4 soru) | `pane-eqw` | Ev MVP | ? | PR | ? | ? | ? | #693 / #701 |
| E30 | Cihaz eşleştirme | `pane-dv` | Ev MVP | ? | B | ? | ? | ? | #696 |
| E31 | Mal kabul ve stok sayımı | `pane-rcv` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E32 | Takvim ve geriye planlama | `pane-cal` | Ev MVP | ? | B | ? | ? | ? | #695 |
| E33 | Mead, cider, seltzer tarifi | `pane-mead` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E34 | Boş, bağlantı yok ve hata durumları | `pane-es` | Ev MVP | ? | K | K | K | ? | #392 / #418; modül durumları; tüm hata ve çevrimdışı durumları değil. |
| E35 | Abonelik ve ödeme | `pane-sub` | Ev MVP | ? | K/PR | ? | ? | ? | #427 / #430; kısmi abonelik PR'ı, tamamlanmadı. |
| E36 | Global arama | `pane-se` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E37 | Apple Watch: sayaç listesi, adım onayı (opsiyonel) | `pane-wt` | İleride, opsiyonel | ? | — | — | — | ? | watchOS opsiyonel; 64 plan satırına dahil. |
| E38 | Stil kılavuzu karşılaştırması (BJCP ve BA) | `pane-sg` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E39 | Tank hareketi: transfer, bölme, birleştirme | `pane-mv` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E40 | Ortak cihazda kullanıcı değiştirme | `pane-us` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E41 | Kullanıcı davet akışı | `pane-us` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E42 | Denetim kaydı | `pane-au` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E43 | Sapma kaydı (kalite) | `pane-dvx` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E44 | Etiket bilgisi | `pane-lb` | İşletme 2. sürüm | ? | ? | ? | ? | ? | ? |
| E45 | Günlük tank turu çıktısı | `pane-tt` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E46 | Parti başlatma (tariften partiye) | `pane-pb` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E47 | Tarif ölçekleme | `pane-sc` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E48 | Hesap (hesap silme dahil) | `pane-ac` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E49 | Tank detayı | `pane-tk` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E50 | Lot izlenebilirlik raporu | `pane-lt` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E51 | "Nasıl hesaplandı" sayfası | `pane-hw` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E52 | Kendi malzemesini ekle | `pane-ci` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E53 | Su analiz raporu girişi | `pane-wr` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E54 | Kalibrasyon (ekipman profili önerileri, "bu partiden öğrenilen") | `pane-cl` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E55 | Operatör görünümü (ISA-101 tarzı: Üretim panosu, Bugün, Tank detayı, Demleme günü) | `pane-op` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E56 | Pano ve Bugün düzenleme (kart ekle, sırala, kayıtlı görünüm) | `pane-dz` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |
| E57 | Bildirim yönlendirme (öncelik, sessiz saat, vardiya, yükseltme) | `pane-nt` | Ev MVP (vardiya ve yükseltme İşletme çekirdek) | ? | ? | ? | ? | ? | ? |
| E58 | Mod ayrımı (Ayarlar › Çalışma alanı › Mod; Ev'de açılabilen özellikler, ekran haritası) | `pane-md` | Ev MVP | ? | K | K | K | ? | #326 / #405; #392 / #418; modül görünürlüğü, tam mod ayarı değil. |
| E59 | Kaplar (Ayarlar › Ekipman ve tanklar › Kaplar; şişe, kutu, keg, cask) | `pane-kp` | Ev MVP (kutu ve cask İşletme çekirdek) | K | K | ? | ? | ? | #365 / #425; fıçı/kap API ve web akışı, tüm kap türleri ayarları değil. |
| E60 | Gezinme kalıpları (geri düğmesi, sheet ve silme onayı, "Demlemeye dön" şeridi, derin bağlantı, "Devam et", web iz yolu) | `pane-gz` | Ev MVP | ? | K | K | K | ? | main web/src/shell/routes.tsx ve ios/Demleme/App/ContentView.swift; tüm gezinme kalıpları değil. |
| E61 | Bildirim kutusu (çan): liste, eylemler, geçmiş | `pane-bk` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E62 | Giriş ve hesap bağlama (e-posta bağlantısı, giriş yöntemleri, passkey, aynı e-posta başka hesapta) | `pane-gi` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E63 | Yardım ve destek (yardım arama, talep açma, süreli erişim izni, talep yanıtı) | `pane-yd` | Ev MVP | ? | ? | ? | ? | ? | ? |
| E64 | Davet kabulü (davet edilen taraf, ortak cihaz PIN'i, süresi dolmuş davet) | `pane-dk` | İşletme çekirdek | ? | ? | ? | ? | ? | ? |

## Kapsam farkları / yeni ekranlar

| Konu | Kanıt | Karar / takip |
| --- | --- | --- |
| Connected Apps | Ürün planında Ayarlar › Bağlı uygulamalar; web #643 / #659, iOS #646 / #658 | Karar (2026-11-29, #707): E08 alt ekranı, `pane-st` › "Bağlı uygulamalar". Yeni plan satırı değildir; 64 satır korunur. Konsept alt akışı eklendi. |
| iPhone kapsamı | Planın saha/kısa iş kapsamı, konseptin platform tablosundan daha ayrıntılı | Karar (2026-11-29, #707): konsept platform tablosu plan › iPhone kapsamı ile hizalandı. iPhone veri görüntüler ve kısa saha işlerini yapar; tasarım, planlama ve yönetim iPad ve web'de. Ev modunda tarif sihirbazı, ekipman sihirbazı ve hızlı parti başlatma iPhone'da kalır. |
| Fıçı takibi | Konsept yol haritasında kapsam dışı ifade; plan iç fıçı/kap üretim kayıtlarına izin veriyor | Karar (2026-11-29, #707): konsept metni düzeltildi. İç fıçı ve kap takibi (QR etiket, durum, lot bağı, yıkama, dolum) İşletme 2. sürümde kapsamdadır; müşteride fıçı takibi, depozito ve dağıtım kapsam dışıdır. |
| İç destek paneli | `pane-dp` | Ayrı iç uygulama; müşteri ürünü ekran toplamına girmez. |

## Raporlama

Her platform için ayrı teslim sayısı, açık PR, kısmi ve bloke iş sayısı çıkar. Birden çok PR aynı E anahtarına bağlıysa ekranı bir kez say. Test veya doküman PR'ını ürün ekranı teslimi sayma. Genel 64 ekranın bitiş sayısı yalnız tüm gerekli platform ve kanıtları tamamlanan E anahtarlarının sayısıdır. GitHub canlı kayıtları esas alınır.
