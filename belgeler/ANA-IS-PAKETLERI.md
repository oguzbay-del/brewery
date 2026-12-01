# GRISTORA — Ana iş paketleri

İlk kayıt: 1 Aralık 2026. Sahip talebi: ana iş alanlarını tek kalıcı dizinde tutmak, daha sonra canlı GitHub kanıtıyla güncellemek.

Bu dosya bir kapsam, bağımlılık ve kanıt indeksidir. Canlı görev kaynağı GitHub Issues, PR'lar ve CI kayıtlarıdır. Bu dosyadaki tarihli durumlar güncel atama veya çalıştırma kanıtı değildir. Ürün planı, güvenlik, yetki, maliyet, CI, merge ve yayın kuralları değişmez.

## 1. Ana iş paketleri ve kapasite

| Kod | Ana paket | Planlanan ajan | İlk atama / durum (01.12.2026) | Bitiş kanıtı |
| --- | --- | ---: | --- | --- |
| WP-01 | Web uygulaması | 7 | #851–#857; 63 aday plan satırı, E37 hariç | Gerçek navigasyon, API, tüm ilgili işlevler, UIQ ve merge |
| WP-02 | iPad uygulaması | 7 | #858–#864; 63 aday plan satırı, E37 hariç | Native SwiftUI, web paritesi, cihaz/CI ve UIQ kabulü |
| WP-03 | iPhone uygulaması | 5 | #865–#869; 44 aday plan satırı, karma kapsam doğrulanacak | Planın kısa iş/salt okunur kapsamı, gerçek cihaz ve test |
| WP-04 | Backend | 10 | #885–#894; 8 alan geliştiricisi, 1 fixer, 1 entegrasyon/merge koordinatörü | Doğrulanmış API/iş kuralı, migration/RLS, bağımsız inceleme, entegrasyon testleri |
| WP-05 | Ortak frontend fixer ve merge koordinasyonu | 2 | #849, #850 | Tek yazarlı entegrasyon, gerçek CI, yetkili merge ve kanıt kaydı |
| WP-06 | Bulut altyapısı ve DevOps | 5 | Öneri, yeni paket ataması yapılmadı; altyapı kodu mevcut | Test ortamı, IaC, gözlem, güvenlik ve kurtarma kanıtı |
| WP-07 | Security & Compliance | 4 | Öneri, yeni paket ataması yapılmadı; backend güvenlik işleriyle koordinasyon gerekli | Bağımsız güvenlik incelemesi, sızma testi ve doğrulanmış uyum |
| WP-08 | Quality Assurance | 5 | Öneri, yeni paket ataması yapılmadı; #802/#803/#804/#809 ve #893 mevcut | Gerçek E2E, UIQ, performans, cihaz ve parite sonuçları |
| WP-09 | Master Data | 3 | Öneri, yeni paket ataması yapılmadı | Kaynak, lisans, sürüm, güncelleme ve veri kalite kanıtı |
| WP-10 | Support & Admin Portal | 3 | Öneri, yeni paket ataması yapılmadı; müşteri E63 ve backend destek ayrı | Yetkili iç portal, erişim izni, denetim ve GitHub entegrasyonu |
| WP-11 | Brewing Science Validation | 2 | Öneri, yeni paket ataması yapılmadı; altın test şablonu boş | Görüşme kararları, gerçek referans ve ölçüm, kabul toleransları |
| WP-12 | Marketing & Commercial | 2 | Öneri, yeni paket ataması yapılmadı; mevcut marketing PR'ları ayrı devam eder | Doğrulanmış ürün iddiaları, kalite, fiyat/konumlandırma ve yayın hazırlığı |
| WP-13 | Release & Beta Readiness | 2 | Öneri, yeni paket ataması yapılmadı | Beta kabulü, yayın kontrol listesi, sahip onayı |

Toplam: 31 atanmış görev paketi (WP-01–05) + 26 önerilen ajan kapasitesi (WP-06–13) = 57 planlanan kapasite. Bunlar eşzamanlı ajan sayısı, fiili koşu, bütçe onayı veya bitiş yüzdesi değildir. Önerilen paketler mevcut görevlerle çakışma kontrolü yapılarak ayrı dağıtım kararıyla açılır. MAI Code 2 politikası, gerçek sağlayıcı kapasitesi ve üst sınırlar korunur.

## 2. Atanmış paketlerin ayrıntısı

- WP-01: #851–#857 (WEB-01–07).
- WP-02: #858–#864 (IPAD-01–07).
- WP-03: #865–#869 (IPHONE-01–05). iPad ortak SwiftUI işlevini sahiplenir; iPhone yalnız kompakt adaptasyon ve kendi testlerini geliştirir. E24 platform kapsamı ayrıca doğrulanır. E37 Watch opsiyonel ve kapsam dışıdır.
- WP-04: #885 BE-01 API/OpenAPI; #886 BE-02 hesap motoru; #887 BE-03 demleme/üretim; #888 BE-04 DB/RLS/migration; #889 BE-05 kimlik/güvenlik; #890 BE-06 ödeme; #891 BE-07 bildirim/event/worker; #892 BE-08 IoT/storage/entegrasyon; #893 BE-09 test/fixer; #894 BE-10 entegrasyon/merge.
- WP-05: #849 ortak frontend fixer; #850 ortak frontend merge koordinatörü. Backend koordinatörleriyle ortak kayıt, tek yazarlı entegrasyon ve sıralı merge; Copilot/Codex bağımsız merge yetkisi almaz.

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
#802/#805, #803/#806, #809/#810, #804, #735 ve #893 sahipliği korunur. 778 rapor bulgusu benzersiz hata sayısı değildir. #804 nihai VQ Gate koşulları (report mode, onaylı baseline, iki stabil hafta ve sahip aktivasyonu) değişmez. Test/baseline/CI gevşetilmez.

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
