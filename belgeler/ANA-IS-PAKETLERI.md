# GRISTORA — Ana iş paketleri

İlk kayıt: 1 Aralık 2026. Sahip talebi: ana iş alanlarını tek kalıcı dizinde tutmak, daha sonra canlı GitHub kanıtıyla güncellemek.

Bu dosya bir kapsam, bağımlılık ve kanıt indeksidir. Canlı görev kaynağı GitHub Issues, PR'lar ve CI kayıtlarıdır. Bu dosyadaki tarihli durumlar güncel atama veya çalıştırma kanıtı değildir. Ürün planı, güvenlik, yetki, maliyet, CI, merge ve yayın kuralları değişmez.

## 1. Ana iş paketleri ve kapasite

| Kod | Ana paket | Planlanan ajan | İlk atama / durum (01.12.2026) | Bitiş kanıtı | Kanıtlanmış (22.12.2026) |
| --- | --- | ---: | --- | --- | --- |
| WP-01 | Web uygulaması | 7 | #851–#857; 63 aday plan satırı, E37 hariç | Gerçek navigasyon, API, tüm ilgili işlevler, UIQ ve merge | %41 (26/63 ekran `C`); 51/63 bağlı |
| WP-02 | iPad uygulaması | 7 | #858–#864; 63 aday plan satırı, E37 hariç | Native SwiftUI, web paritesi, cihaz/CI ve UIQ kabulü | %0 canlıda; 9/63 `C*` (#1840 bekliyor); 36/63 bağlı |
| WP-03 | iPhone uygulaması | 5 | #865–#869; 44 aday plan satırı, karma kapsam doğrulanacak | Planın kısa iş/salt okunur kapsamı, gerçek cihaz ve test | %0 canlıda; 5/44 `C*` (#1840 bekliyor); 21/44 bağlı |
| WP-04 | Backend | 10 | #885–#894; 8 alan geliştiricisi, 1 fixer, 1 entegrasyon/merge koordinatörü | Doğrulanmış API/iş kuralı, migration/RLS, bağımsız inceleme, entegrasyon testleri | API %98 (304/311 operasyon gerçek); ekran API sütunu 49/63; motor RPC'lerinin %44'ü (21/48) API'den ulaşılır |
| WP-05 | Ortak frontend fixer ve merge koordinasyonu | 2 | #849, #850 | Tek yazarlı entegrasyon, gerçek CI, yetkili merge ve kanıt kaydı | ölçülmedi (koordinasyon paketi) |
| WP-06 | Bulut altyapısı ve DevOps | 5 | #915/#916 Copilot; #917 Claude (karar); 3 kayıt açıldı | Test ortamı, IaC, gözlem, güvenlik ve kurtarma kanıtı | %0 canlı ortam (gcp-apply koşusu yok); IaC ve plan hazır |
| WP-07 | Security & Compliance | 4 | Öneri, yeni paket ataması yapılmadı; backend güvenlik işleriyle koordinasyon gerekli | Bağımsız güvenlik incelemesi, sızma testi ve doğrulanmış uyum | ölçülmedi |
| WP-08 | Quality Assurance | 5 | Öneri, yeni paket ataması yapılmadı; #802/#803/#804/#809 ve #893 mevcut | Gerçek E2E, UIQ, performans, cihaz ve parite sonuçları | görsel kabul %0 (D=0) |
| WP-09 | Master Data | 3 | Öneri, yeni paket ataması yapılmadı | Kaynak, lisans, sürüm, güncelleme ve veri kalite kanıtı | ölçülmedi |
| WP-10 | Support & Admin Portal | 3 | Öneri, yeni paket ataması yapılmadı; müşteri E63 ve backend destek ayrı | Yetkili iç portal, erişim izni, denetim ve GitHub entegrasyonu | ölçülmedi |
| WP-11 | Brewing Science Validation | 2 | Öneri, yeni paket ataması yapılmadı; altın test şablonu boş | Görüşme kararları, gerçek referans ve ölçüm, kabul toleransları | ölçülmedi |
| WP-12 | Marketing & Commercial | 2 | Öneri, yeni paket ataması yapılmadı; mevcut marketing PR'ları ayrı devam eder | Doğrulanmış ürün iddiaları, kalite, fiyat/konumlandırma ve yayın hazırlığı | kapsam dışı (pazarlama kanalı) |
| WP-13 | Release & Beta Readiness | 2 | Öneri, yeni paket ataması yapılmadı | Beta kabulü, yayın kontrol listesi, sahip onayı | %0 (beta kabulü yok) |

Toplam planlanan kapasite 57; WP-01–05 için 31 ve WP-06 için 3 kayıt açıldı (34 ana görev). WP-06 hedefi 5, WP-07–13 hedefi 21; hedef kapasite ile açılmış görev sayısı ayrı ölçülür. Bunlar eşzamanlı ajan sayısı, fiili koşu, bütçe onayı veya bitiş yüzdesi değildir. Önerilen paketler mevcut görevlerle çakışma kontrolü yapılarak ayrı dağıtım kararıyla açılır. Güncel Copilot model politikası, gerçek sağlayıcı kapasitesi ve üst sınırlar korunur.

### Kabul taraması: katman bazında kanıtlanmış durum (22.12.2026, main `82865829`)

Sayım yöntemi: ekranlar [ekran matrisindeki](URUN-EKRAN-MATRISI.md) `C`/`C*` tanımıyla sayıldı (bağlı, gezinmeyle ulaşılıyor, canlı API, gerçek handler, TR/EN, birim testi, açık eksik-işlev issue'su yok). Operasyonlar `sozlesme/openapi/openapi.json` ile `sunucu/crates/api/src` handler'larının route bağı ve gövdesi karşılaştırılarak sayıldı. Yüzde, kanıtlanan sayının kapsam toplamına bölümüdür; görsel ve cihaz kanıtı içermez.

| Katman | Kanıtlanmış | Nasıl sayıldı / eksik |
| --- | --- | --- |
| Backend / API | %98 (304/311) | Sözleşmedeki 311 operasyonun 304'ü route'a bağlı gerçek handler. Eksik: `dashboardview_*` (4, route yok ve 503, tablo yok; #994), `notificationshift_list/put` (503, tablo yok; #1161), `yeast_harvest_create` (503; #1770). Ekran bazında: 63 ekranın 49'unda API tam. |
| Hesap motoru | RPC %100 (48/48), API'den ulaşılan %44 (21/48) | `sozlesme/proto/engine/v1/*.proto` RPC'lerinin hepsi `engine-service`'te uygulanmış. 27 RPC'yi hiçbir API/worker kodu çağırmıyor: maliyet ve fiyat (`BatchCost`, `LandedPrice`), harman (`Blend`, `BlendToTarget`), maya yeniden kullanım, malt analizi, diastatik kontrol, etiket enerjisi, vergi raporu, `Spunding`, profil araçları, `SpargePlan`, `MashSchedule`, `DecoctionVolume`, `TotalWater`, fermantasyon izleme ve programı, iSpindel/Tilt kalibrasyon ve dönüşümü, cask, no-chill IBU, mead/şarap araçları. API tasarımı gerekir. |
| Veritabanı | %98 (305/311 operasyonun saklama alanı var) | 62 migration, 118 tablo. Pano görünümleri ve bildirim vardiyası için tablo yok. Maya jenerasyonu `yeast_generations` tablosunda. |
| Web | %41 (26/63 ekran `C`) | 51/63 ekran bağlı ve ulaşılabilir. Bağlı değil: E22, E25, E35, E40, E49, E56, E59 kap tipi ekranı; bağlantısız rota: E03, E05, E13, E43 (#1808). |
| iPad | %0 canlıda (9/63 `C*`) | 36/63 ekran bağlı. iOS kimlik token'ı saklanmıyor (#1799, PR #1840). Kodu olup bağlı olmayan ekranlar: E08 bağlı uygulamalar, E14, E17, E18, E21, E38, E40, E42, E44, E45, E47, E50, E51, E52, E54, E55, E57, E59. |
| iPhone | %0 canlıda (5/44 `C*`) | 21/44 ekran bağlı. Kodu olup bağlı olmayan: E01, E16, E29, E30, E46, E49, E50, E51, E62 ayrı giriş görünümü, E63, E64. |
| Kimlik ve güvenlik | Operasyon %100 (auth 8, me 14, oauth 14, erişim 16, ortak cihaz 9, hesap silme 3; hepsi gerçek); uçtan uca: web var, iOS yok | iOS token ve `Authorization` başlığı yok (#1799); iOS'ta Google girişi yok; Gateway'de OAuth yolları yok (mimari çapraz kontrol B04). |
| IoT | 4/7 madde | Var: cihaz CRUD (6/6 operasyon), `POST /v1/ingest/{key}[/{format}]`, cihaz hız sınırı (yerel k8s'te Redis politikası B02), aynı dakika tekrar okuma tekilleştirme. Yok: cihaz-tank eşleştirme (#1540, PR #1765), iSpindel/Tilt kalibrasyonu API'de, okuma tabanlı tam uçtan uca kabul testi. |
| Bildirim ve worker | Operasyon %80 (8/10) | `notifier` (APNs, SMTP, uyarı kuralı, sessiz saat, tick) ve `worker` işleri (dışa aktarma, rapor, hesap silme, saklama, denetim çapası) kodda var. Vardiya/yükseltme 503 (#1161). Canlı push teslimi doğrulanmadı (sağlayıcı anahtarı yok). |

## 2. Atanmış paketlerin ayrıntısı

- WP-01: #851–#857 (WEB-01–07).
- WP-02: #858–#864 (IPAD-01–07).
- WP-03: #865–#869 (IPHONE-01–05). iPad ortak SwiftUI işlevini sahiplenir; iPhone yalnız kompakt adaptasyon ve kendi testlerini geliştirir. E24 platform kapsamı ayrıca doğrulanır. E37 Watch opsiyonel ve kapsam dışıdır.
- WP-04: #885 BE-01 API/OpenAPI; #886 BE-02 hesap motoru; #887 BE-03 demleme/üretim; #888 BE-04 DB/RLS/migration; #889 BE-05 kimlik/güvenlik; #890 BE-06 ödeme; #891 BE-07 bildirim/event/worker; #892 BE-08 IoT/storage/entegrasyon; #893 BE-09 test/fixer; #894 BE-10 entegrasyon/merge.
- WP-05: #849 ortak frontend fixer; #850 ortak frontend merge koordinatörü. Backend koordinatörleriyle ortak kayıt, tek yazarlı entegrasyon ve sıralı merge; Copilot/Codex bağımsız merge yetkisi almaz.
- WP-06: #915 monitoring (PR #918), #916 operasyon/DR runbook (PR #919), #917 GitOps/canary mimari kararı. #921 ChatGPT inceleme ve engel kuyruğu olup ana paket sayısına eklenmez.

### İlk canlı durum görünümü (01.12.2026)

Main snapshot: `9a416cb6bc4d35e54e1f9ce3bd97547412201b0e`. GitHub açık issue kayıtlarından, paket başına bir kez sayıldı.

| Paket | Ready | In progress | Review | Toplam |
| --- | ---: | ---: | ---: | ---: |
| WP-01 Web | 0 | 6 | 1 | 7 |
| WP-02 iPad | 0 | 4 | 3 | 7 |
| WP-03 iPhone | 0 | 0 | 5 | 5 |
| WP-04 Backend | 3 | 7 | 0 | 10 |
| WP-05 Koordinasyon | 0 | 2 | 0 | 2 |
| Toplam | 3 | 19 | 9 | 31 |

Etiket, fiili model veya eşzamanlı çalışma kanıtı değildir. Ana iş paketi tamamlanmış sayılmaz; bağlı alt işlerin kabulü gerekir. Tam ekran teslim sayısı için [ekran matrisi](URUN-EKRAN-MATRISI.md) kullanılır. İlk güncel matriste D=0, kısmi main kaynak Web 28, iPad 6, iPhone 5; yeni PR'lar bu sayılara otomatik eklenmez.

## 3. Önerilen yeni paketler: kapsam ve bağımlılıklar

### WP-06 — Bulut altyapısı ve DevOps (5)
1. Google Cloud/Terraform, ortam ayrımı ve ağ.
2. Kubernetes/Kustomize, servis ağı, GitOps ve canary.
3. PostgreSQL, Redis, NATS, nesne deposu işletimi; kapasite ve maliyet.
4. OpenTelemetry, alarm ve Sentry; PII filtreleme.
5. Yedekleme, geri yükleme, DR ve operasyon runbook.
Kaynak: `altyapi/`, [ürün planı](../plan/demleme-plani.md) ortamlar ve veri katmanı. #461 ve #744 ile çakışma önlenir. Gerçek ortam/hesap kurulumu, maliyet, DNS, secret ve production aktivasyonu sahip onayına bağlıdır; altyapı kodu varlığı canlı kurulum kanıtı değildir.

### WP-07 — Security & Compliance (4)
1. Bağımsız auth/session/passkey/rol ve tenant izolasyonu incelemesi.
2. API, bağımlılık, imaj ve altyapı güvenliği; izinli test ortamı.
3. Gizlilik, silme/dışa aktarma, veri bölgesi ve saklama gereksinimleri.
4. Destek personeli erişimi, denetim izi, olay müdahalesi ve bağımsız kabul.
BE-04/05/07 ile çakışmayan inceleme/test işleri; bulunan kusur ilgili mevcut sahibine gider. Hukuki gereksinimler güncel yetkili kaynak ve uzmanla doğrulanır. Sızma testi izinli ortamda, bağımsız kabul gerçek kanıtla; dış hizmet/maliyet sahip onayına bağlıdır.

### WP-08 — Quality Assurance (5)
1. Web E2E ve UIQ gerçek rota/viewport/tema/dil/axe.
2. iPad 11/13 inç, portrait/landscape, erişilebilirlik ve görsel kabul.
3. iPhone kısa iş akışları, erişilebilirlik ve gerçek cihaz.
4. API/istemci sözleşme ve platform paritesi, E2E regresyon.
5. Performans, yük, hata/kurtarma ve yayın kabul raporu.
#802/#805, #803/#806, #809/#810, #804, #735 ve #893 sahipliği korunur. 778 rapor bulgusu benzersiz hata sayısı değildir. #804 nihai VQ Gate koşulları (report mode, onaylı baseline, 1 gün stabilite ve sahip aktivasyonu) değişmez. Sahip kararı (Oğuz, 2026-12-05): kalıcı; kaynak #804 yorumu. Test/baseline/CI gevşetilmez.

### WP-09 — Master Data (3)
1. Malt, şerbetçiotu, maya, diğer malzemeler; üretici teknik föyü ve kaynak kimliği.
2. Su profili, BJCP/BA stil referansları; lisans ve sürüm doğrulaması.
3. Veri içe aktarma/güncelleme, normalizasyon, kalite ve tekrar üretilebilirlik.
BE-02/04/08 uygulama sahipliği korunur. Kaynak/izin doğrulanmadan veri uydurulmaz veya lisanslı içerik dağıtılmaz. Gerçek veri seti ve provenance, kabul kriteridir.

### WP-10 — Support & Admin Portal (3)
1. Ayrı iç React uygulaması (konsept `pane-dp`), hesap/çalışma alanı arama.
2. Destek talebi/mesaj ve özel GitHub destek deposu entegrasyonu.
3. Yetki, süreli müşteri izni, denetim, abonelik/oturum/silme işlemleri.
Müşteri ekran matrisi dışında; E63 ile ortak kayıt, BE-05/08 ile ortak API. `/internal` genel ağ geçidinde yayımlanmaz, müşteri adına giriş veya içerik değiştirme yok. Yeni güvenlik semantiği uydurulmaz; belirsiz erişim süresi gibi plan kararları doğrulanır. Özel depo, OIDC, Google Workspace, passkey ve secret kurulumu sahip yetkisiyle.

### WP-11 — Brewing Science Validation (2)
1. Kullanıcı görüşme sonuçlarından kabul senaryosu, 16 altın test şablonu ve referans değerler.
2. BeerSmith 4 karşılaştırmaları ve gerçek kalibre hidrometre/pH ölçümleri; MPH/BW değerlendirmesi.
[Altın test şablonu](../formuller/ALTIN-TEST.md), [görüşme planı](../plan/gorusme.md). Yazılım vektörleri gerçek altın test yerine geçmez. Görüşme, referans ölçüm ve gerçek demleme dış kanıt gerektirir. BE-02 hesap değişikliklerini yalnız doğrulanmış farkla yapar; tolerans gevşetilerek geçilmez.

### WP-12 — Marketing & Commercial (2)
1. Marketing sitesi/MQ, SEO, lokalizasyon, doğrulanmış ekran/ürün iddiaları.
2. Fiyatlandırma, konumlandırma, ürün dokümanı, pazar ve ticari hazırlık.
`marketing-site/` ve `web-stratejisi/`; mevcut #498/#750/#751/#754 işleri tekrar açılmaz. Ürün uygulaması tasarımı ve marketing tasarımı ayrı. Fiyat, mevzuat, rakip verileri güncel kaynakla doğrulanır; ticari karar ve canlı yayın sahip onayıyla.

### WP-13 — Release & Beta Readiness (2)
1. Beta hazırlığı, kullanıcı kabulü, sorun takibi, yayın kriterleri ve geri dönüş planı.
2. Apple Developer/imzalama, TestFlight/App Store, web sürümü, dış sağlayıcı kayıtları.
Plan: 5–10 ev biracısı ve 2–3 işletme görüşmesi; beta 20–50 ev biracısı. Görüşmeler ve gerçek altın test beta kapısıdır. WP-06/07/08/11 kanıtı, WP-01–04 ilgili MVP kapsamı ve sahip yayın onayı gerekir. Üretime dağıtım, imzalama, hesap açma veya maliyet yetkisi verilmiş sayılmaz.

## 4. Ortak çalışma ve güncelleme kuralı

- Her yeni paket/alt görev mevcut açık/kapalı issue ve PR'larla eşleştirilir. Yeni iş yalnız gerçek eksik ve bağımsız kapsam için açılır; tek sahip, tek status, tek dal yazarı, ortak dosya ve migration koordinasyonu korunur.
- Bağımlılık önceliği: backend sözleşme ve veri modeli → ilgili ekran entegrasyonu; altyapı test ortamı → gerçek entegrasyon ve kalite; güvenlik/veri/altın test kanıtı → beta; beta ve yetkili onay → yayın. Bağımsız işler paralel devam eder.
- Ana paketler arası örtüşme birincil sahibin işiyle çözülür; QA bağımsız kanıt üretir, fixer mevcut yazara iletir, merge koordinatörü yetkili inceleme ve merge sırasını düzenler. Korunan alanlara yeni yetki verilmez.
- Ana paket durum özeti istendiğinde bu dosyayı oku; GitHub canlı issue/PR/CI kayıtlarını yeniden sorgula. Tarih, main SHA, ready/in-progress/review/blocked/closed dağılımı, gerçek teslim, blocker, bağımlılık, sonraki adım ve kanıt linklerini güncelle. Yeni görevleri ilgili WP koduna bağla. Ekran kabulü ayrı matriste tutulur. Tekrarlı bulgu veya çoklu PR aynı teslimi birden çok saymaz.
- Atandı, claim alındı, gerçek commit/PR, bağımsız review, merge ve kabul ayrı aşamalardır. Oran yalnız tanımı ve paydasıyla verilir. Fiili paralellik, model ve test çalışması doğrulanamıyorsa açıkça belirtilir.
- Bu dizin düzenli raporlama ve sonraki planlama için kalıcı referanstır; canlı görev listesi, otomatik tetikleyici veya yeni proje yetkisi değildir. #344 stop ve mevcut proje kuralları her zaman geçerlidir.

## 5. WP-01–WP-06 sıralı çalışma protokolü (sahip kararı, 2 Aralık 2026)

Copilot ana çalışma oturumu bu bölümü main dalından okur. Yeni ana paketlerin aktivasyon sırası WP-01 → WP-02 → WP-03 → WP-04 → WP-05 → WP-06. Bir ana paketi işlenebilir durumda görev kalmayana kadar önceliklendir; kendi içinde dosya ve bağımlılık açısından bağımsız görevleri paralel alt ajanlara dağıt. Önceden başlatılmış diğer paketlerin geçerli claim'lerini iptal etme, dallarına müdahale etme veya aynı işi yeniden atama.

| Sıra | Paket | İşlerin canlı başlangıç noktası | Hedef paralel kapasite |
| --- | --- | --- | ---: |
| 1 | WP-01 Web | #851–#857, bağlı alt issue/PR'lar ve ekran matrisi | 7 |
| 2 | WP-02 iPad | #858–#864, bağlı alt issue/PR'lar ve ekran matrisi | 7 |
| 3 | WP-03 iPhone | #865–#869, bağlı alt issue/PR'lar ve planın iPhone kapsamı | 5 |
| 4 | WP-04 Backend | #885–#894, bağlı alt issue/PR'lar ve API sözleşmeleri | 10 |
| 5 | WP-05 Fixer/Merge | #849, #850; tüm ilgili aktif PR'lar | 2 |
| 6 | WP-06 Altyapı/DevOps | #915–#917, PR #918/#919, §3 ve mevcut ilgili issue/PR'lar | 5 |

1. Her oturumda önce proje talimatları, CHATGPT-SCOPE.md, AGENTS.md, gelistirme/dongu/README.md ve ilgili teknik kuralları oku. #344 stop kontrolü yap. WP indeksindeki numaralar başlangıç noktasıdır; GitHub'da tüm bağlı alt issue, PR, gerçek etiket ve CI kayıtlarını canlı sorgula. Kapalı işleri tekrar açma.
2. En erken işlenebilir WP'den başla. Kırmızı CI, düzeltme istekleri, yarım ve draft PR'lar, inceleme/izinli merge koordinasyonu, bağımlılık açan işler, hazır geliştirmeler sırasıyla ele alınır. `.github/copilot-instructions.md` model politikası ve fiili runtime kapasitesi dahilinde her bağımsız alt ajana bir iş paketi/dal ve çakışmayan dosya kapsamı ver. Yeni Copilot alt ajanlarında Claude Haiku tercih edilir; MAI ailesi yeni işler için kapalıdır. Hedef kapasite tablosu eşzamanlı başlatma zorunluluğu değildir: en fazla üç bağımsız yeni ajanlık partilerle ilerle, disk alanını kontrol et, gerekirse paralelliği azalt. Haiku kullanılamazsa güncel model politikasına göre izinli uygun modeli seç. Mevcut çalışan ajanları durdurma. Teslim edilen işlerin güvenli geçici çıktılarını temizle; aktif dosyalara ve zorunlu testlere dokunma. Bir alt ajan işi bitirince aynı WP'den sıradaki işi alır.
3. Mevcut PR'ları sonuçlandır; eksik iş gerçekten doğrulanmışsa yalnız gerekli küçük/büyük dosya kapsamlı GitHub issue aç, WP kodu ve ana issue bağlantısını ekle. Tek sahip, tek status ve geçerli claim kuralı korunur. İşler GitHub issue gövdesinden, kapsam dosyalarından ve güncel CI/loglardan okunur; bu indeks canlı görev listesi değildir.
4. Bir WP'de yapılabilir iş kalmadığında sonraki WP'ye geç. Sadece gerçek harici bağımlılık, C sınıfı inceleme/izin, erişim veya kullanıcı kararı bekleyen iş varsa, engeli ve yeniden başlatma koşulunu kaydet; WP'yi tamamlanmış sayma. Bekleyen bağımlılık açıldığında en erken uygun WP'ye dön. Boş bekleme veya aynı bloke işi tekrar tekrar tetikleme yok.
5. Bağımlılık istisnası: örneğin Web bir backend API'sine bağlıysa, ilgili WP-04 sahibinden yalnız gerekli bağımlılık işini iste; mevcut çalışan iş veya dalı kopyalama. WP-05 fixer ve merge koordinatörü tüm sıra boyunca ortak hizmet verebilir. WP-04 fixer/entegrasyon koordinatörleri ile görev sahipliği çakışmaz. Bu istisna diğer ana paketlerin toplu erken aktivasyonu değildir.
6. WP-06 sırası geldiğinde §3'teki beş altyapı alanını mevcut repo, ADR, issue ve PR kanıtlarıyla denetle. Sadece doğrulanan eksikler için mevcut görevi kullan veya bağımsız kapsamlı alt issue aç; önceki görevleri tekrar açma. Beş bağımsız ajan hedefi doğrulanmış runtime kapasitesiyle sınırlıdır. Hazırlık, kod ve test yapılabilir; cloud hesap kurulumu, yeni maliyet, production dağıtımı, sırlar, DNS ve korumalı yol izinleri mevcut yetki kurallarına bağlıdır.
7. Tüm uygulanabilir işlerin teslimi, gerçek test ve yetkili review/merge kanıtı olmadan WP tamamlandı sayılmaz. Copilot/Codex kendi PR'ını merge etmez; koordinatör yetkili aktöre iletir. Her turda hangi WP, çalışan alt görevler, yeni commit/PR, CI, merge, gerçek engel ve sıradaki iş GitHub'da kaydedilir. Ekran kanıtı matrise işlenir. WP-06 sonunda durumu raporla; WP-07–13 için yeni atama kararı beklenir.

### 5.1 Sistem kontrolü ve sorumluluk ayrımı (02.12.2026)

- Her oturum başında main üzerindeki bu bölümü, .github/copilot-instructions.md, AGENTS.md, gelistirme/dongu/README.md, marketing-site/CHATGPT-SCOPE.md ve ilgili alan talimatlarını oku. #344 stop, canlı issue/PR/head/CI ve claim kontrolü yap. Eski issue gövdelerindeki MAI talimatları #914 ile geçersizdir.
- Copilot kod ve test geliştirir; mevcut dal/PR üzerinden yarım işleri ve ChatGPT review bulgularını tamamlar. Haiku tercih edilir; en fazla üç yeni bağımsız alt ajanlık parti, disk kontrolü, güvenli çıktı temizliği ve tek yazarlı çalışma. Aktif ajanları durdurma.
- ChatGPT bağımsız review, CI teşhisi, bloke çözümü ve yetkili entegrasyon/merge koordinasyonu yapar. Canlı kuyruk #921, Copilot devam kaydı #850. Claude/sahip zorunlu C sınıfı ve mimari kararları mevcut yetki kurallarıyla verir. Kodun hazırlanması, review, izin, merge ve ekran kabulü ayrı kalır.
- Yeşil CI veya gap index tek başına WP teslimi değildir. Onay bekleyen görevi yeni modelle yeniden başlatma; gerçek bağımlılığı kaydet ve bağımsız işe geç. Sonraki WP'ye yalnız yapılabilir önceki işler tüketildiğinde veya belgelenmiş bağımlılık istisnasıyla geç. WP-07–13 yeni karar bekler.

### Güncel canlı görünüm (02.12.2026, 10:01 Türkiye saati)

Main snapshot: `92fa8d2daf7e9b37859996dd76716dacf3260445` (#914 merge). 34 ana görev tek tek canlı GitHub kayıtlarından sayıldı. Alt işler, #921 review kuyruğu ve PR'lar bu sayıya dahil değildir.

| Paket | Ready | In progress | Review | Blocked | Closed | Toplam |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| WP-01 Web | 0 | 3 | 3 | 1 | 0 | 7 |
| WP-02 iPad | 0 | 1 | 6 | 0 | 0 | 7 |
| WP-03 iPhone | 0 | 0 | 5 | 0 | 0 | 5 |
| WP-04 Backend | 0 | 7 | 2 | 1 | 0 | 10 |
| WP-05 Koordinasyon | 0 | 1 | 1 | 0 | 0 | 2 |
| WP-06 DevOps | 1 | 2 | 0 | 0 | 0 | 3 |
| Toplam | 1 | 14 | 17 | 2 | 0 | 34 |

Sahiplik: 33 ana görev assigned-copilot; 1 assigned-claude (#917). #921 assigned-chatgpt ayrı review/bloker kaydıdır. #905/#906–#909 beş bağlı Copilot alt görevi bloke; ana sayı tekrar artırılmaz. İşlem durumu ile etiket farklı olabilir.

| Paket | Açık teslim PR | Başarılı listelenen workflow / kırmızı | Sıradaki iş |
| --- | ---: | --- | --- |
| WP-01 | 7 | 7 / 0 | #902 bbcd30a review düzeltmesi ve CI başarılı; #895/#896 inceleme, #849/#880 ortak rota ve gerçek ready-state/UIQ | %41 (26/63 ekran `C`); 51/63 bağlı |
| WP-02 | 7 | 7 / 0 | #877 3a39f5e, #897 e5f1600, #879 ccea7c9, #884 2f443d6 yeni iOS CI başarılı; #878/#881/#883 de yeşil. C review, host entegrasyonu ve 11/13 inç kanıt | %0 canlıda; 9/63 `C*` (#1840 bekliyor); 36/63 bağlı |
| WP-03 | 5 | 5 / 0 | #871–#875 iOS CI ve guard yeşil; C review, ortak servis/navigasyon ve gerçek telefon kabulü | %0 canlıda; 5/44 `C*` (#1840 bekliyor); 21/44 bağlı |
| WP-04 | 4 | 3 / 1 | #898/#899 yeşil ancak review açık; #900 gap index (guard/OpenAPI yeşil), endpoint sözleşmesi henüz tamamlanmadı; #901 protected-path kırmızı | API %98 (304/311 operasyon gerçek); ekran API sütunu 49/63; motor RPC'lerinin %44'ü (21/48) API'den ulaşılır |
| WP-05 | 1 | 1 / 0 | #880 b66f4cb yeşil, kapsam C; tek yazarlı bütünleşme ve yetkili inceleme/merge | ölçülmedi (koordinasyon paketi) |
| WP-06 | 2 | 1 / 1 | #919 runbook yeşil; #918 Terraform yeşil, protected-path kırmızı; #917 mimari karar | %0 canlı ortam (gcp-apply koşusu yok); IaC ve plan hazır |
| Toplam | 26 | 24 / 2 | Bu turda WP teslim merge'i doğrulanmadı |

CI sayısı yalnız sorgulanan güncel PR head'lerinde dönen workflow sonuçlarını gösterir; bütün zorunlu kontrollerin ve kabulün geçtiği anlamına gelmez. #920, #877 dalında aynı iki satır bulunduğu için merge edilmeden kapatıldı. #902 düzeltmesinin bağımsız yeniden incelemesi #921'de izlenir.

- #890 billing: Copilot yeni salt okunur denetim yaptı; dalda main dışı commit yok, PR yok. İdempotency (önceki bulgu), downgrade/module testleri ve kalıcı hata kurtarma kapsamını yetkili tasarımla doğrula; C uygulama onayı bekliyor.
- #892 IoT/storage: yeni salt okunur denetim; PR yok. Import POST idempotency, stok olayları ve support workspace kapsamı bulguları var; C tasarım/onayı bekliyor. #889 auth workspace bağlama ve session rotation tasarım kararı bekliyor. Bu üç görevin mevcut in-progress etiketleri uygulamanın çalıştığı kanıtı değildir.
- #885/#900, #886/#901 gap index'leri runtime teslimi değil. #899 production_today route + OpenAPI/registry/generated client tek gözden geçirilmiş teslim olmalı. #898 multi-workspace negatif test düzeltmesi bekliyor. #893/#894 mevcut PR'lara koordine destek verir.
- #906/#908 mevcut DB şemasıyla audit ve tank raporu API tasarımı; #907 mevcut scan_resolve/label_print ile kısmi kapsam, düzenleyici metadata halen bloke; #909 korumalı hesap silme; #888/#905 doğrulanmış schema ihtiyacı yokken migration açma.
- Copilot önceliği: #849/#880 gerçek route/host entegrasyonu, #898/#899 review düzeltmeleri ve #885 sözleşme eşleştirmesi; #890/#892 yalnız doğrulanmış gerekli C yetkisiyle uygulama. ChatGPT #921 re-review ve blocker çözümü, #918/#901 zorunlu C incelemesi, #917 Claude kararı. #461/#744 ayrı bloke kayıtları korunur.

Bu görünüm fiili çalışan ajan sayısını, bütçeyi, ekran D kabulünü veya gerçek cihaz kanıtını doğrulamaz. GitHub canlı kayıtları her zaman üstündür.

## 3 Aralık 2026 hedefli operasyon kanıtı

Main kontrolü: `3029f00`. Bu bölüm önceki tarihli sayımları yeniden saymaz. Canlı issue/PR kayıtları esas alınır.

- WP-01/05: #921 bağımsız inceleme kuyruğudur. #927, #880 yerine önerilen entegrasyon dalıdır; tek yazarlı koordinasyon ve güncel review/CI gerekir. #880 ve #927 birlikte teslim sayılmaz.
- WP-04: #900 gap indeksi `c87a106`, #901 engine gap indeksi `3029f00` ile merge edilmiştir. İndeksler eksik API uygulaması değildir. #899 açık; onaylı tarih semantiği, workspace izolasyonu ve atomik OpenAPI/client teslimi gerekir. #906/#907/#908 API engelleri sürer; spekülatif migration başlatılmaz.
- WP-06: #918 monitoring kodu `7377a7d` ile merge edilmiştir. Bu kayıt canlı altyapı kurulumu veya alarm tatbikatı kanıtı değildir.
- WP-08: #783 merge ve #805 ancestry doğrulandı. #805 `fc75a55` draft; standart yeşil CI gerçek ekran görsel kabulü değildir. WebKit ve güncel rapor/görsel kanıtları eksiktir. #804 report-mode, baseline, 1 gün stabilite ve sahip aktivasyonu koşullarını korur. Sahip kararı (Oğuz, 2026-12-05): kalıcı; kaynak #804 yorumu.
- Ortak Kit: #728 `45ff085` ile merge edildi; React Aria 1.22.1 için Claude mimari onayı #445 yorumunda vardır. Eski bağımlılık engeli bu pilotun merge durumunu artık açıklamaz. #447 için gerçek kalan AppShell işi, ortak entegrasyon sahipliğiyle çakışma kontrolünden sonra yürütülür.

Kaynaklar: [inceleme kuyruğu #921](https://github.com/oguzbay-del/brewery/issues/921), [pilot #728](https://github.com/oguzbay-del/brewery/pull/728), [görsel kapsam #805](https://github.com/oguzbay-del/brewery/pull/805), [üretim API #899](https://github.com/oguzbay-del/brewery/pull/899). Ekran kabulü [matris](URUN-EKRAN-MATRISI.md) ile ayrı izlenir. Codex merge veya C onayı vermez.

### Hedeflenen 13 ChatGPT işi

Canlı etiket kontrolünde tümünün sahibi `assigned-chatgpt`; bu kayıt fiili çalışan ajan iddiası değildir. 3 Aralık kontrolü sonrası tek durum aşağıdadır.

| Issue | Durum | Doğrulanan teslim / kalan kabul |
| --- | --- | --- |
| #921 | in-progress | Bağımsız review ve koordinasyon; #927/#880 alternatiflerinin seçimi, #899 sözleşme düzeltmesi açık. |
| #735 | in-progress | #933 salt okunur audit aracı; CI guard ve tam tarihsel denetim tamamlanmadı. |
| #744 | blocked | loop:needs-owner; #807 kapalı/merge edilmemiş. Pilot merge, genel kapı tasarımını çözmez. |
| #804 | blocked | Zorunlu VQ aktivasyonu ve kabul koşulları açık. |
| #802 | blocked | #805 fc75a55 draft; #783 bağımlılığı merge, güncel WebKit/görsel kabul eksik. |
| #445 | done | #728 merge 45ff085; e3397e6 üzerinde 5/5 galeri testi, dört temada sıfır axe ihlali ve klavye kabulü; aynı Node 22 ile gzip 84,55 → 103,09 kB (+18,54 kB, 60 kB altında). |
| #447 | in-progress | #462/#728 merge; bağımsız PageHeader geliştirmesi #935 ile başladı. AppShell/grid/sheet/Toolbar ve görsel kabul henüz tamamlanmadı; route entegrasyon yazarı korunur. |
| #906 | blocked | E42 audit sözleşmesi yok; mevcut şema API kabulü değildir. |
| #907 | blocked | E44 scan/PDF alt kapsamı var, metadata/preview sözleşmesi eksik. |
| #908 | blocked | E45 tank turu sözleşmesi eksik; production/today eşdeğer değil. |
| #461 | blocked | #492 08bf55c, #493 f4a44d1, #506 738e329 ve #748 f0c7750 merge. Çocukları bekleme gerekçesi eskidi; main'de SDK bağımlılığı/başlatma ve source-map entegrasyonu halen eksik. |
| #391 | blocked | #440 d95715a, #443 0e55b2c, #476 05c3993 merge. #476 ilk permission dilimi; rol tabları/App Intents ve cihaz kabulü teslimi sayılmaz. |
| #498 | blocked | #749 merge; orijinal görsel odak, tracked manifest ve gerçek görsel kabul eksik. |

Özet: #445 pilot kabulü tamamlandı; kalan 12 açık iş için 3 in-progress, 0 ready, 9 blocked. Tam ekran veya ana iş paketi kabulü yapılmadı. Sentry ve iPhone PR aramaları kapalı/merge edilmiş alt işleri kapsar; alt PR merge'ü parent kabulünü otomatik sağlamaz. #933/#934 kısmi PR'lardır ve yalnız Refs bağlantısı taşır.

### 3 Aralık 2026 merge sonrası doğrulama

Main `0eaca9f`: aşağıdaki güncel kanıtlar önceki tarihli açık PR/engel kayıtlarını değiştirir. Tarihli eski sayımlar yeni canlı durum değildir.

| İş | Merge kanıtı | Gerçek teslim ve kalan kapsam |
| --- | --- | --- |
| #735 / #933 | `69b8965`; son head `86fd0b4`, tüm dönen kontroller başarılı | Salt okunur boş dosya audit ve karşılaştırma testleri main'de. Agent kök nedeni, korumalı CI guard ve yeni testlerin CI'da çalışması hâlâ açık. |
| #921 / #934 | `f3d13aa`; son head `a36c3f8`, tüm dönen kontroller başarılı | Paket/matris indeks düzeltmeleri main'de. İnceleme kuyruğu tamamlanmadı. |
| #447 / #935 | `0eaca9f`; son head `2e946b0`, tüm dönen kontroller başarılı | PageHeader main'de. Adaptif shell, sidebar/inspector sheet, Toolbar, route entegrasyonu ve viewport/görsel kabul ayrı kalan iş. |
| #887 / #899 | `91eaf59`; son head `abaf3a8`, dokuz dönen kontrol başarılı | production_today route, OperationSpec, OAuth scope, OpenAPI ve generated TS sözleşmesi birlikte merge. Eski atomik sözleşme engeli kalktı. Gün/UTC sınırı ve foreign-workspace negatif test kabul kanıtı halen açık; RLS varlığı gerçek tenant sızıntısı bulgusu değildir. |

#899 için bağımsız inceleme tam beş dosyalık son diff üzerinde yapıldı; P0/P1 kusur doğrulanmadı. Gün semantiği batch planned_date; UTC step zamanı sıralama içindir. Bu endpoint audit veya tank turu değildir: #906/#908 tasarım/API engelleri sürer. Claude inceleme/merge kaydı [#885 yorumu](https://github.com/oguzbay-del/brewery/issues/885#issuecomment-7392488044) üzerindedir; son head için ayrı PR review marker kanıtı bu kontrolde bulunmadı.
