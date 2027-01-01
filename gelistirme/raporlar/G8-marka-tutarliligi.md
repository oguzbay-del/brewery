# G8 — Marka ve ürün tutarlılığı

Son denetim: 31 Aralık 2026 (`main` `d02c4861`, #2309). İlk inceleme: 27–28 Kasım 2026 (#436). Referans: [ADR-0012](../../adr/0012-urun-markasi.md), onaylı logo [#148](https://github.com/oguzbay-del/brewery/pull/148), [G5 #429](https://github.com/oguzbay-del/brewery/pull/429), [G6 #431](https://github.com/oguzbay-del/brewery/pull/431).

**Sonuç:** Ad, logo ve ikon üç yerde de aynı markayı gösteriyor. Site ürünün geliştirme aşamasında olduğunu söylüyor. Kasım'daki dokuz bulgunun altısı kapandı, biri uyumsuzluk değil bilgi kaydı, ikisi açık. İki yeni bulgu eklendi. Açık bulguların hiçbiri ad veya logo uyumsuzluğu değil. §1 ve §2 bu denetimin sonucudur; §3 ve §4 Kasım incelemesinin ayrıntılı kaydıdır, madde bazında yeniden denetlenmedi.

**Yöntem ve sınır:** kaynak dosyalar karşılaştırıldı; canlı sitenin [ana sayfası](https://gristora.com/) ve [gizlilik sayfası](https://gristora.com/privacy/) açıldı. iOS ikonunun yalnız açık sürümünün görseline bakıldı. Uygulamanın ekran görüntüleri ve gerçek cihaz bu denetimde yok; cihaz denetimi #2262'dedir.

## 1. Uyumsuzluklar ve öneriler

### 1.1 Açık

| ID | Bulgu (31.12.2026) | Kaynak | Öncelik | Düzeltme | Sorumlu |
|---|---|---|---|---|---|
| G8-10 | **Yeni.** Site satış, sipariş, dağıtım ve müşterideki fıçının ürün kapsamı dışında olduğunu yazıyor. Kapsam v2 (Oğuz, 30.12.2026) satış-dağıtım ve fıçı takibini kapsama aldı. Modüller henüz tamamlanmadığı için metin bugün yanlış bir özellik vaat etmiyor; ama kalıcı bir sınır gibi okunuyor. | `marketing-site/src/data/features.ts:195,224`, `features.tr.ts:146,175`, `modules.ts:10`, `productTour.ts:289,314`; `belgeler/urun-kapsami-v2.md:36,61` | Yüksek | Modül ekranları `main`'e girince iki dilde birlikte değiştir. O güne kadar satış modülünü mevcut özellik diye yazma. Fatura ve muhasebe kapsam dışı kalır. | Claude (site işi) |
| G8-06 | EN özellik sayfası meta açıklamasına `Planned product direction:` ekliyor, TR sayfası eklemiyor. EN karşılaştırma sayfası etiketlerin mevcut özellik anlamına gelmediğini yazıyor (satır 75); TR sayfasında bu not yok. | `marketing-site/src/pages/{,tr/}features/[slug].astro` (`description`), `{,tr/}compare.astro` | Orta | TR karşılaştırma sayfasına aynı notu ekle; iki dilin meta açıklamasını eşitle. | Claude (site işi) |
| G8-07 | iOS bundle kimliği `app.demleme.Demleme`; hedef `com.gristora.app` (ADR-0012 §4). `GRISTORA_APP_LINK_DOMAIN` da `app.demleme.invalid`. Kullanıcı bu değerleri görmez. | `ios/project.yml:5,74,78,107` | Orta | İlk App Store Connect kaydından önce değiştir; kayıttan sonra değişmez (ADR-0012 §4). | Oğuz (kayıt), Claude (kod) |
| G8-11 | **Yeni.** Sembolün renkleri yere göre farklı: favicon'da halka Stone Beige, yapraklar Amber Gold; iOS ikonunda tamamı Amber Gold; web başlığında tek renk. ADR-0012 §3 yalnız iOS ikonunun rengini tanımlıyor. Çizim aynı. | `web/public/favicon.svg`, `ios/Demleme/Resources/Assets.xcassets/AppIcon.appiconset/icon-light.png`, `web/src/shell/BrandSymbol.tsx` | Düşük | Olduğu gibi kalabilir. Tek görünüm istenirse favicon'u iOS ikonuna eşitle. | Oğuz (tercih) |

### 1.2 Kapanan ve bilgi kaydı

| ID | Kasım bulgusu | Bugün |
|---|---|---|
| G8-01 | Gerçek OG, IBU, ABV yeniden hesabı iddiası | Kapandı (#470). `features.ts` demleme günü maddesi yalnız `Mark deviations` diyor. Sunucuda gerçek ABV hâlâ ölçümden gelir (`batches.rs` TODO). |
| G8-02 | Parti aşamaları sunucuyla farklı | Kapandı (#470). EN (`features.ts:135`) ve TR (`features.tr.ts:86`) yedi aşamayı sunucudaki `STAGES` ile aynı sırada yazıyor. |
| G8-03 | Paket adediyle maya düşümü iddiası | Kapandı. Özellik verisinde otomatik maya düşümü iddiası bulunmadı. Sunucu sınırı sürüyor (`stock.rs` TODO: kg ve L). |
| G8-04 | Ev için Cost & reports "Simplified" | Kapandı (#472). `modules.ts` Ev için `Planned` yazıyor; sunucuda modül Ev'de kapalı. |
| G8-05 | Dönem indirimleri kesin yazılmış | Kapandı (#471). EN "proposed", TR "planlanan indirim" diyor. "Planlanan", "önerilen"den biraz daha kesin; sonraki metin işinde "önerilen" yazılabilir. |
| G8-08 | Ana sayfa derinlik metni iki dilde farklı | Kapandı. İki ana sayfa da işlevleri "planned" ve "planlanan" diye anlatıyor; canlı EN ana sayfa "In development · Concept preview" gösteriyor. |
| G8-09 | Dokuz pazarlama modülü, sekiz sunucu modülü | Uyumsuzluk değil. Fark Connections'tır; site onu ikinci sürüm diye işaretliyor. `/mcp` ucu sunucu kodunda var, ama yayınlanmadı; site metni doğru. |

### 1.3 Marka ve alan adı hukuku: ne biliniyor, kim denetler

Bu bölüm hukuki görüş değildir ve adın serbest olduğunu söylemez.

| Konu | Durum |
|---|---|
| Alan adı | [gristora.com](https://gristora.com/) açılıyor ve GRISTORA sitesini gösteriyor. Sahip alan adını 27.11.2026'da aldığını bildirdi (O7). Kayıt sahibi, bitiş tarihi ve otomatik yenileme bu denetimde görülmedi. |
| Marka işareti | Açılan iki sayfada ™ veya ® yok ve tescil iddiası yok. Marka tescil edilmeden ® kullanma. |
| Sahip kararı | Oğuz 25.11.2026'da ön inceleme sonucunu gördü ve GRISTORA ile devam kararı verdi (#146). Bu bir iş kararıdır; #146'da avukat görüşü kaydı yok. |
| BASF "Gistora" (Hindistan) | [QuickCompany kaydı](https://www.quickcompany.in/trademarks/7525714-36b6-gistora): başvuru 7525714, 12.02.2026, sınıf 1, 5, 31, "Ready for Examination". Üçüncü taraf dizinidir; resmî Hindistan sicilinde doğrulanmadı. |
| C-DAC "GistOra Tools" ve BASF Endonezya | #146'da kayıtlı ipuçları. C-DAC sayfaları bugün açılamadı, Endonezya bülteni açılmadı; bu rapor içeriklerini doğrulamaz. |
| Arama yöntemi | [USPTO](https://www.uspto.gov/trademarks/search/federal-trademark-searching): benzer görünüş, ses ve anlam ile ilişkili mal ve hizmet de aranır; aynı sınıfta olmak şart değildir. [WIPO](https://www.wipo.int/en/web/madrid-system/check-availability): bazı ülkelerde sonuç eksik olabilir; ulusal ofise sorulmalı. |
| Sicil araması | Bu denetimde USPTO, UK IPO, EUIPO, WIPO ve TÜRKPATENT sicillerinde arama yapılmadı. Genel web aramasında GRISTORA adlı başka bir ürün görünmedi; bu bir marka araması yerine geçmez. |

**Yalnız Oğuz yapabilir:** kayıt firması hesabında alan adının sahibini, bitiş tarihini, otomatik yenilemeyi ve transfer kilidini denetlemek; marka başvurusu yapıp yapmayacağına ve hangi ülkelerde yapacağına karar vermek; App Store Connect'te adın alınabildiğini görmek.

**Yalnız marka avukatı söyleyebilir:** ABD ve İngiltere'de (ve gerekirse AB, Türkiye) adın kullanılabilir olup olmadığını; "GistOra" ve "Gistora" adlarının karıştırılma riskini; doğru sınıfları (#146 ön önerisi: 42, koşullu 9, 35, 41); tescilden önce kullanımın riskini.

## 2. Doğrulanmış ortak öğeler (31.12.2026)

| Öğe | Web uygulaması | iOS | Pazarlama |
|---|---|---|---|
| Görünen ad | [index.html](../../web/index.html) başlığı ve [manifest](../../web/public/manifest.webmanifest) `name`, `short_name`: GRISTORA | [project.yml](../../ios/project.yml): `CFBundleDisplayName` GRISTORA | Canlı sitede başlık, üst ve alt bölüm: GRISTORA |
| Eski ad | Web metin dosyalarında ve katalogda ürün adı olarak "Demleme" yok; kalanlar bira demleme anlamındadır ("Demleme günü", "Demleme kâğıdı") | Yalnız iç adlar: hedef, klasör, bundle kimliği (G8-07) | – |
| Favicon ve ikon | [favicon.svg](../../web/public/favicon.svg) | AppIcon: açık, koyu, renklendirilmiş dosya var; açık sürüm Forest Green üstünde Amber Gold sembol | [favicon.svg](../../marketing-site/public/favicon.svg): web dosyasıyla birebir aynı (SHA-256 eşit) |
| Sembol | [BrandSymbol.tsx](../../web/src/shell/BrandSymbol.tsx): onaylı `gristora-symbol.svg` ile aynı dört yol | Aynı çizim; launch ekranı dosyaları var | Üst ve alt bölüm onaylı `gristora-symbol.svg` dosyasını kullanır; `*-draft.svg` sayfada kullanılmaz |
| Vurgu rengi | Amber Gold `#F4A261` (`tasarim-sistemi/tokens.json`) | `tint-fill` renk kümesi | Amber Gold `#F4A261` ([BRAND-ASSETS.md](../../marketing-site/BRAND-ASSETS.md)) |
| Slogan | "Brewing Intelligence" uygulamada yok (ADR-0012 §1 ile uyumlu) | Yok | Yalnız sitede |

## 3. Ürün iddiaları (Kasım 2026 kaydı)

İddiaların rota bazlı envanteri ve her birinin uygulama/API veya ISLER satırı ile eşlemesi henüz tamamlanmadı. Bu taslak ürünün yayınlanabilirliğini veya özelliklerin mevcut olduğunu onaylamaz.

İnceleme devamında EN/TR rotaları, özellik metinleri, ekran görüntüleri, sunucu uçları ve gerçek kullanıcı akışları kontrol edilecek. Pazarlama metni veya uygulama kodu bu rapor kapsamında değiştirilmez.

### 3.1 İlk özellik kataloğu karşılaştırması

Kaynak: [yayındaki özellik sayfalarının veri dosyası](../../marketing-site/src/data/features.ts). Uygulama tarafındaki ilk kanıt: [API modül envanteri](../../sunucu/crates/api/CLAUDE.md). API kanıtı, web veya iOS ekranının tamamlandığı veya ürünün yayında olduğu anlamına gelmez. Aşağıdaki satırlar grup düzeyinde ilk eşlemedir; kalan madde ve rota denetimi açık.

| Özellik rotası | Kodda belgelenen karşılık | Açık iddialar ve öneri |
|---|---|---|
| recipe-design | T2.21: [recipes.rs](../../sunucu/crates/api/src/recipes.rs), [recipe_org.rs](../../sunucu/crates/api/src/recipe_org.rs): sürüm, yayınlama, ölçekleme önizlemesi, karşılaştırma, klasör, etiket, favori ve yumuşak kilit | Başlangıç şablonları, ekstrakt dönüşümü, tüm stil rehberleri, özel alanlar ayrı doğrulanmalı. T2.26 BeerXML/BeerJSON/Brewfather JSON aktarımı var; BSMX örnek dosya bekliyor; diğer formatlara uyumluluk iddiası yok. |
| brewing-calculations | T2.16: [engine.rs](../../sunucu/crates/api/src/engine.rs): sunucu motoruna gRPC, sürüm damgası ve hesap sonucu kaydı | Her özel hesap modeli, yöntem seçimi, sonuç açıklaması ve referans doğrulaması ayrı kontrol edilmeli. |
| water-mash-yeast | Motor bağlantısı T2.16; bu alanın her işlevi için doğrudan kanıt henüz okunmadı | Su raporu, tuz/asit, mayşeleme ve maya hazırlığı maddelerini tek tek doğrula. |
| brew-day | T2.22: [batches.rs](../../sunucu/crates/api/src/batches.rs), [brew_day.rs](../../sunucu/crates/api/src/brew_day.rs): onaylı tariften parti, adımlar, ölçüm, sapma, imzalı paket | Live Activity, zamanlayıcı, baskı, QR, belge tarama ve OCR kullanıcı akışları henüz doğrulanmadı. T2.18 [files.rs](../../sunucu/crates/api/src/files.rs) yalnız belge saklama uçlarının kanıtı. |
| fermentation-monitoring | T2.22 parti aşamaları ve ölçümleri; T2.25 [devices.rs](../../sunucu/crates/api/src/devices.rs); T2.24 [notifications.rs](../../sunucu/crates/api/src/notifications.rs) | Grafikler, kaynak etiketleri, öneriler, widget, vardiya ve tadım akışları ayrı doğrulanmalı. |
| equipment-calibration | T2.37 [trash.rs](../../sunucu/crates/api/src/trash.rs) ekipman geri yükleme desteğini belgeler; profil ve kalibrasyon ayrıntıları henüz doğrulanmadı | Tank basıncı, doluluk, temizlik ve kalibrasyon özellikleri için doğrudan kanıt gerekli. |
| planning-scheduling | T2.22: takvim ve geriye planlama | Isıtma/soğutma tahmini, kapasite optimizasyonu, kişiselleştirilmiş üretim panosu henüz doğrulanmadı. |
| inventory-costing | T2.23 [stock.rs](../../sunucu/crates/api/src/stock.rs): lot, hareket defteri, giriş/tüketim/sayım, eski lottan düşüm, alışveriş listesi | FIFO tüketim tek başına FIFO maliyetleme kanıtı değildir. Barkod, COA, maliyet, rezervasyon ayrı kontrol edilmeli. |
| production-management | T2.22 parti/adım/ölçüm; T2.23 stok hareketleri | Tank transfer/bölme/birleştirme, geri çağırma, temizlik uyarısı ve vardiya panosu ayrı incelenmeli. ERP kapsam dışı ifadesi korunmalı. |
| quality-laboratory | Henüz doğrudan kalite modülü kod kanıtı bu denetimde okunmadı | Kalite limitleri, laboratuvar, serbest bırakma, HACCP ve çift onay için kanıt bulunmadan mevcut özellik olarak tanıtma. |
| packaging-compliance | T2.22 parti aşamaları; paketleme ve CIP ayrıntısı henüz doğrulanmadı | Vergi/ülke uyumu iddiaları için mevzuat ve uygulama kanıtı gerekir. |
| team-notifications | T2.13 rol/üye/davet/Home paylaşımı; T2.12 ortak cihaz/PIN; T2.24 bildirim kutusu, tercihler ve uyarı kuralları | Mod geçişi, rol kapsamı, vardiya ve onay kuyrukları ayrı doğrulanmalı. |
| connected-devices | T2.25 cihaz kaydı, parti eşleme, anahtar yenileme; T2.24 uyarılar | Belirli marka ve protokol bağlantıları doğrulanmadı; salt okunur ve geleceğe dönük ifadeler korunmalı. |
| imports-exports-tools | T2.26 [import_export.rs](../../sunucu/crates/api/src/import_export.rs): üç doğrulanmış aktarım biçimi, aktarımı uygulama, dışa aktarma işi ve indirme bağlantısı | BSMX açık; diğer araç ve biçimler tek tek doğrulanmalı. |

| platform-security-data | T2.11 Apple/Google/e-posta oturumu, T2.12 passkey ve ortak cihaz, T2.13 izinler, T2.16 motor, T2.27 arama, T2.28 [subscription.rs](../../sunucu/crates/api/src/subscription.rs), T2.29–30 destek: [API envanteri](../../sunucu/crates/api/CLAUDE.md) | Tam özellikli iPad/web, offline kuyruk, Siri, widget, yedekleme ve tüm dışa aktarma/silme akışları kullanıcı uçtan uca testleriyle doğrulanmalı. Platform kapsam dışı listesi mevcut özellik iddiası değildir. |
| analytics-reports | T2.22 [batches.rs](../../sunucu/crates/api/src/batches.rs) plan/gerçek ölçüm kaydı; T2.23 [stock.rs](../../sunucu/crates/api/src/stock.rs) maliyet alanları; K2 [containers.rs](../../sunucu/crates/api/src/containers.rs) kap, dolum ve geri çağırma | Trend, verim, litre maliyeti, tank kullanım ve üretim KPI'ları için doğrudan rapor/ekran kanıtı henüz yok. |

### 3.2 Doğrudan kaynak kodundan doğrulanan sınırlar

| Pazarlama iddiası | Kod bulgusu | Öneri |
|---|---|---|
| Brew day: gerçek OG, IBU ve ABV yeniden hesaplanır | [batches.rs](../../sunucu/crates/api/src/batches.rs) başındaki TODO: gerçek ABV şu an ölçümden gelir; OG/FG ile motor hesabı bekliyor. | Otomatik gerçek ABV hesabını mevcut özellik olarak sunma. OG ve IBU için ayrıca kanıt gerekli. |
| Fermentasyon: paketlemeye hazır, paketlendi ve kapandı ayrı aşamalar | Aynı dosyada STAGES: planned, brewing, fermenting, conditioning, packaging, completed, cancelled. | Pazarlama aşamalarını gerçek geçişlerle hizala; UI eşlemesini ayrıca kontrol et. |
| Stok: tüm maya stok birimleri otomatik düşülür | [stock.rs](../../sunucu/crates/api/src/stock.rs) TODO: kg/L desteklenir; paket adedi için gerçek parti kaydında miktar gerekli. | Adet bazında otomatik düşüm iddiasını doğrulamadan kullanma. |
| Paketleme: şişe, kutu, keg, cask ve lot izleme | [containers.rs](../../sunucu/crates/api/src/containers.rs) dört paket türü, dolum lotu, durum, QR, etiket ve geri çağırma API'sini doğrular. PDF etiket metni ASCII ile sınırlı; SSE istemci işi açık. | Özelliği bu kapsamla sınırla; tüm dillerde etiket ve canlı senkronizasyon vaat etme. |
| Abonelik yönetimi | [subscription.rs](../../sunucu/crates/api/src/subscription.rs) erişim kaynağı, plan, koltuk, dönem ve deneme sonunu döndürür; ücretli yazma engeli var, okuma ve export açık kalır. | API ile ödeme ekranını ayrı değerlendir; #427 henüz açık. |

16 özellik grubunun tamamı ilk eşlemede yer aldı. Her alt iddia için ayrıntılı kanıt ve EN/TR rota karşılaştırması halen açık.

**Öncelikli metin riski:** hesap motoru, reçete ve üretim sayfalarındaki kesin şimdiki zaman ifadeleri, bir API modülünün varlığıyla tüm alt özelliklerin çalıştığı izlenimini verebilir. Mevcut işlevi yalnız doğrulanan maddeye bağla; doğrulanmayan iddiaları yayın kapsamından çıkar. Bu rapor henüz tüm özellik maddelerini kapsamıyor.

### 3.3 İngilizce ve Türkçe özellik sayfaları

Kaynak: [EN veri](../../marketing-site/src/data/features.ts), [TR veri](../../marketing-site/src/data/features.tr.ts), [EN şablon](../../marketing-site/src/pages/features/[slug].astro), [TR şablon](../../marketing-site/src/pages/tr/features/[slug].astro). İki veri dosyasının 16 slug'ı ve bölüm sırası eşleşiyor. Bu yapısal denetim çeviri doğruluğu veya ürün işlevi kanıtı değildir.

**Yüksek öncelikli tutarsızlık:** EN detay şablonu özetin önüne `Planned scope:` koyuyor, açıklama metnini `Planned product direction:` ile başlatıyor ve `Roadmap stages` etiketini gösteriyor. TR şablon özeti ve meta açıklamayı doğrudan gösteriyor, eşdeğer aşama etiketini göstermiyor. Dil değiştiğinde aynı ürün iddiasının olgunluğu farklı anlaşılabilir. Her iki dilde de doğrulanmamış iddiaları yayın kapsamından çıkararak tutarlılık sağla; kaldırılmış olgunluk etiketlerini kullanıcı kararı olmadan geri getirme.

| Rota | EN bölüm/madde | TR bölüm/madde |
|---|---:|---:|
| recipe-design | 4/19 | 4/19 |
| brewing-calculations | 4/19 | 4/19 |
| water-mash-yeast | 3/15 | 3/15 |
| brew-day | 3/17 | 3/17 |
| fermentation-monitoring | 4/19 | 4/19 |
| equipment-calibration | 2/9 | 2/9 |
| planning-scheduling | 3/14 | 3/14 |
| inventory-costing | 3/14 | 3/14 |
| production-management | 3/17 | 3/17 |
| quality-laboratory | 3/11 | 3/11 |
| packaging-compliance | 3/15 | 3/15 |
| team-notifications | 3/14 | 3/14 |
| connected-devices | 3/16 | 3/16 |
| imports-exports-tools | 3/18 | 3/18 |
| platform-security-data | 6/31 | 6/31 |
| analytics-reports | 2/8 | 2/8 |
| Toplam | 52/256 | 52/256 |

Madde envanteri (TR, kaynak yukarıdaki veri dosyasıdır). Her madde için grup düzeyindeki ilk kanıt §3.1 ve doğrudan doğrulanan sınırlar §3.2 geçerlidir. Aşağıdaki liste tek başına hiçbir maddenin tamamlandığını göstermez. Tamamlanma durumu ve ISLER satırı tek tek doğrulanacak.

#### recipe-design

**Size uygun yoldan başlayın**

- Stil ve hedef odaklı malzeme önerileriyle boş bir reçeteden başlayın
- Stil tabanlı başlangıç şablonlarını kullanın ve ekipmanınıza ve parti hacminize uyarlayın
- Mevcut bir reçeteyi kopyalayın ya da bilinçli olarak yeni bir sürüm oluşturun
- BeerXML, BeerJSON, BeerSmith .bsmx, Brewfather ve Brewer's Friend için olası içe aktarma yolları; biçim doğrulaması ve malzeme, ekipman, stil ve birim eşleştirmesi sonrasında değerlendirilebilir.

**Yinelemeye uygun bir reçete düzenleyicisi**

- Fermente edilebilir malzemeleri, şerbetçiotunu, mayayı, çeşitli malzemeleri, mayşeyi, kaynatmayı ve fermantasyon ayrıntılarını düzenleyin
- Seçili değerleri dengede tutarak tahıl yüzdelerini ve hedef OG, IBU ya da rengi ayarlayın
- Tam tahıl reçetelerini ekstrakta, ekstrakt reçetelerini tekrar tam tahıla çevirin; malzemeleri ikame edin ve miktarları yuvarlayın
- Kayıpları yeniden hesaplayarak parti hacmine, demhane verimine ya da ekipmana göre ölçekleyin
- Reçete kontrollerini, uyarıları ve tek adımlık düzeltme önerilerini inceleyin

**Stiller, sürümler ve iş birliği**

- BJCP 2021, BJCP bal likörü/elma şarabı ve Brewers Association stil rehberleri; özel rehber desteğiyle
- Stil aralıklarını karşılaştırın ve bir reçeteyi rehberler arasında eşleştirin
- İki reçeteyi ya da sürümü yan yana karşılaştırın
- Yayımlanmış sürümleri değiştirilemez biçimde saklayın; işletme reçeteleri taslak, inceleme ve onay aşamalarından geçer
- Reçeteyi yanlışlıkla yapılan düzenlemelere karşı kilitleyin ve her partinin kullandığı sürümü koruyun

**Reçete kütüphanesi ve desteklenen üretim türleri**

- Reçeteleri ve partileri arama, filtre, klasör ve etiketlerle düzenleyin
- Favorileri sabitleyin ve reçete listelerinde hangi sütunların görüneceğini seçin
- Tam tahıl, ekstrakt, kısmi mayşe ve BIAB yaklaşımları dahil bira, bal likörü, elma şarabı ve seltzer reçetelerini destekleyin
- Reçete notlarını, renk seçimlerini, görselleri ve özel alanları saklayın
- Yayımlanmış sürümlerin üzerine sessizce yazmadan reçete geçmişini arşivleyin ve geri yükleyin

#### brewing-calculations

**Temel reçete hesaplamaları**

- Başlangıç ve son yoğunluk (OG / FG), görünür attenuasyon ve hacimce alkol (ABV)
- Varsayılan olarak Tinseth ile acılık (IBU); geç eklemeler, whirlpool ve hop-stand davranışı dahil
- Seçilebilir hesaplama yaklaşımıyla renk tahminleri
- Fermantasyon tahminlerinde mayşe sıcaklığı ve maya toleransı düzeltmeleri
- Parti, kazan, tortu ve hacim zinciri hesaplamaları

**Gelişmiş üretim modelleri**

- Sağlanan girdilerle şerbetçiotu yaşlanması ve alfa asit düzeltmeleri
- Starter büyümesi ve maya aşılama hesaplamaları
- Şişeler ve kegler için karbonasyon ve priming; keg üst boşluğu ve basınç sınırları dahil
- Düzeltilmiş YAN yönetimiyle bal likörü ve şarap fermantasyonu hesaplamaları
- Ekstrakt, kısmi kaynatma, seyreltme ve no-chill hesaplama araçları

**Açıklanabilir sonuçlar**

- Temel sonuçlar için “Nasıl hesaplandı” görünümü
- Kaydedilen her sonuçla birlikte saklanan hesap motoru sürümü
- Bölgesel gösterim ve birim dönüşümüyle tutarlı, SI tabanlı iç değerler
- Her motor sürümü için referans test vektörleri ve altın reçete doğrulaması

**Uzman yöntemler**

- No-chill IBU, şerbetçiotu yağı oranları, BU:GU ile alternatif IBU ve renk yöntemleri
- Elma şarabı ve şarap için meyve eklemeleri, pH sıcaklık düzeltmesi ve toplam asitlik ayarı
- Ekşi ve karma fermantasyon hedefleri ile fıçıda olgunlaştırma hesaplamaları
- Hortum çapı, uzunluğu ve servis basıncı için keg hat dengesi araçları
- Hesaplama ayarlarında yöntem seçimi ve gelişmiş varsayılanlar

#### water-mash-yeast

**Su profilleri**

- Kaynak su ve hedef su profillerini kaydedin
- Laboratuvar su raporunu girin ve iyon konsantrasyonlarını yönetin
- Tuz eklemelerini ve asit ayarlarını hesaplayın
- İyon dengesini, sertliği ve bölgesel sertlik birimlerini inceleyin
- Su profillerini karşılaştırın ve bir reçetede kullanılan raporu saklayın

**Mayşe planlaması**

- Dinlenmeleri, sıcaklıkları, süreleri ve infüzyon adımlarını içeren mayşe programı
- Seçilen modelle mayşe pH tahmini
- Mayşe hacmi ve sıcaklık adımları için dekoksiyon hesaplayıcısı
- Mayşe suyu, yıkama suyu ve hacim hesaplamaları
- BIAB'a özgü ekipman ve emilim yönetimi

**Maya hazırlığı**

- Maya seçimi ve yaş bilgileri
- İki aşamalı starterlar dahil starter planlaması
- İşletme modunda hektolitre başına kuru maya aşılama rehberliği
- Fermantasyon profilleri ve hedef koşullar
- İşletme çekirdeğinde hasat ve nesil takibi; gelişmiş ev modunda maya yönetimi etkinleştirilebilir

#### brew-day

**Rehberli demleme günü zaman çizelgesi**

- Tam ekran adım adım iPhone akışı ve ayrıntılı iPad/web adım listesi
- İsteğe bağlı zamanlayıcılar, başlat/bitir denetimleri ve düzenlenebilir gerçek zamanlar
- Sonraki adım rehberliği, hedef değerler ve ölçüm girişi
- Desteklenen cihazlarda Apple Live Activity, Dynamic Island ve zamana duyarlı bildirimler
- Birden fazla parti aynı anda yürütülebilir

**Plan ve gerçekleşen**

- Gerçek miktarları, zamanı, sıcaklığı ve hacmi kaydedin
- Adım ekleyin, atlayın, yeniden sıralayın ya da düzeltin; malzeme ikamelerini ve eklemelerini kaydedin
- Sapmaları işaretleyin ve çevrimiçiyken gerçek OG, IBU ve ABV değerlerini yeniden hesaplayın
- Ölçülen değerleri hedeflerle karşılaştırın ve bağlama uygun yorum alın
- İsteğe bağlı olarak gerçekleşen sonucu yeni bir reçete taslağına dönüştürün

**Kâğıtla uyumlu akış**

- Planlanan ve gerçekleşen alanları içeren, yazdırılabilir A4 veya US Letter üretim formları
- QR kodu basılı formu partisine bağlar
- Kâğıt üzerindeki ölçümleri aynı numaralı sırayla girin
- Üretim formlarını Apple belge tarama ile tarayın ve çıkarılan değerleri yan yana inceleyin
- İşletme çalışma alanları taranmış kayıtları zorunlu kılabilir ve saklama kuralları uygulayabilir
- Ev modunda üretim formu bölümlerini ve alanlarını özelleştirin
- Hatırlatıcılardan ve desteklenen sistem kısayollarından hızlı ölçüm girişi kullanın

#### fermentation-monitoring

**Eksiksiz bir parti zaman çizelgesi**

- Planlanan, üretilen, fermente olan, olgunlaşan, paketlemeye hazır, paketlenmiş ve kapatılmış aşamalarını izleyin
- Birden fazla partiyi ve fermantörü eş zamanlı yürütün
- Ölçümleri, notları, fotoğrafları ve olayları parti zaman çizelgesinde tutun
- Parti özetinde plan ve gerçek değerleri karşılaştırın
- Tadım notlarını kaydedin ve gelecekteki reçete çalışmalarına yön vermek için kullanın

**Ölçümler ve içgörüler**

- Cihazlardan ya da elle girişle alınan yoğunluk, sıcaklık ve pH okumaları
- Cihaz, elle ve kâğıt okumaları için ölçüm kaynağı etiketli grafikler
- Fermantasyon ilerleme vurguları
- Kuru şerbetçiotu ekleme, soğuk çöktürme ve paketleme zamanlaması önerileri
- Sensör bağlı olmadığında elle okuma hatırlatıcıları

**Kurallar ve uyarılar**

- Yoğunluğun birkaç gün sabit kalması ya da sıcaklığın hedef dışına çıkması gibi kurallar
- Üç öncelik düzeyi, sessiz saatler, gruplanmış uyarılar ve günlük özetler
- Onaylama, erteleme, yok sayma ve geçmiş içeren tek bir bildirim gelen kutusu
- İşletmede vardiya yönlendirmesi ve bir sonraki sorumlu kişiye yükseltme
- Elle okuma hatırlatıcısından doğrudan hızlı SG ve sıcaklık girişi
- Fermantasyon durumunu bir bakışta göstermek için ev ve tank odaklı widget'lar

**Parti karşılaştırması ve olgunlaştırma**

- Aynı reçeteden yapılan partileri OG, FG, verim ve tadım puanına göre karşılaştırın
- Ev modunda şişe ve keg olgunlaştırmasının hedef karbonasyona doğru ilerlemesini izleyin
- Ev modunda tadım geri bildirimini bir reçete taslağına dönüştürün

#### equipment-calibration

**Ekipman profilleri**

- İlk profil için rehberli ekipman kurulumu
- Mayşe tankı, kazan, fermantör ve paketleme kabı ayrıntıları
- Hacim kayıpları, tahıl emilimi, buharlaşma, ölü hacim ve soğutma büzülmesi
- İşletme çalışma alanları için birden fazla demhane ve kap profili
- Ekipmana özgü reçete ölçekleme ve verim varsayımları

**Kap hazırlığı**

- Tank kapasitesi, basınç sınırı ve mevcut doluluk
- Temizlik durumu ve son temizlik kaydı
- Üretim takvimindeki kap kullanılabilirliği
- Ekipman kalibrasyon kayıtları

#### planning-scheduling

**Takvim ve geriye dönük planlama**

- Demleme günü, fermantasyon adımları, kuru şerbetçiotu ekleme, soğutma ve paketleme tarihlerini planlayın
- Fermantasyon profillerinden hatırlatıcılar zamanlayın
- Isıtma ve soğutma süresini güç, hacim ve soğutma ekipmanından tahmin edin
- Zamanlama tahminlerini iyileştirmek için geçmiş ekipman performansını kullanın
- Kapasite ve doluluk çakışması uyarılarıyla işletme tank takvimi

**Paralel partiler**

- Partileri aşamaya ve yaklaşan göreve göre görün
- Tüm etkin partilerdeki görevleri içeren tek bir “Bugün” listesi
- Haftalık tank takvimi ve günlük tank turu çıktısı
- Bir partiyi atamadan önce tank çakışmalarını belirleyin
- İşletmede tank boşaltma önerileri ve kapasite optimizasyonu

**Esnek görünümler**

- Düzenlenebilir pano kartları ve sıralaması
- Role özgü varsayılan görünümler
- Yalnızca etkin fermantasyonlar gibi kayıtlı görünümler
- Operatör odaklı Bugün görünümü ve duvara monte ekran modu

#### inventory-costing

**Malzeme kütüphanesi**

- Malt, fermente edilebilir malzemeler, şerbetçiotu, maya, su ve çeşitli malzemeler
- Ayrıntılı malzeme özellikleri ve özel malzemeler
- Malzeme ikameleri ve stoğa duyarlı reçete planlaması
- Malzemeye özgü birimler ve bölgesel gösterim
- İşletme modunda özel malt analizi ve analiz sertifikası (COA)

**Stok ve mal kabul**

- Ev stok miktarları, asgari seviyeler ve alışveriş listesi
- İşletmede stok lotları, tedarikçi bilgileri, rezervasyonlar ve FIFO değerlemesi
- Mal kabul, barkod desteği ve stok sayımları
- Girişler, kullanım, transferler ve düzeltmeler için hareket defteri
- Üretim için lot kullanılabilirliği

**Reçete ve parti maliyetleri**

- Ev biracıları için isteğe bağlı reçete maliyeti
- FIFO lot fiyatlarıyla işletmede parti ve litre başına maliyet
- Ambalaj boyutuna göre şişe ve servis maliyeti
- FIFO lot fiyatlarına ve kaydedilen miktarlara dayanan maliyet tahminleri

#### production-management

**Üretim panosu ve operatör görünümü**

- Parti aşamasına ve tanka göre düzenlenmiş üretim panosu
- Operatörler için Bugün görev listesi
- Role dayalı pano ve kayıtlı görünümler
- Üretim sahasındaki iPad'ler için operatör ekranı
- Günlük tank turları ve yazdırılabilir haftalık tank takvimi

**Tank ve parti hareketleri**

- Doluluğu, durumu, basınç sınırını ve temizlik durumunu içeren tank ayrıntısı
- Hacim ve kayıp kayıtlarıyla kaplar arası transfer
- Bir partiyi birden fazla tanka bölme
- Hesaplanan harman özellikleriyle partileri birleştirme
- Kapasite çakışması kontrolleri ve tank çizelgeleme

**Üretim kayıtları**

- Operatör kimliği, adım tamamlama ve gerçek ölçümler
- Sapma kayıtları ve düzeltici kararlar
- Malzemelerden paketlemeye partinin izlenebilirliği; lottan partiye geri çağırma raporlarıyla
- Birden fazla operatör ve eş zamanlı etkin partiler
- Kapatılmış üretim kayıtlarındaki değişiklikler için denetim izi
- Geçerli temizlik kaydı olmayan bir tank atandığında uyarılar
- Açık uyarıların ve üretim notlarının vardiya devri

#### quality-laboratory

**Ürün spesifikasyonları**

- ABV, OG, FG, IBU, renk ve pH için reçeteye bağlı spesifikasyonlar
- Çözünmüş oksijen, bulanıklık, diasetil ve mikrobiyoloji parametreleri
- Aralık dışı uyarılar ve sapma kayıtları
- Partiye ve reçete sürümüne bağlı kalite incelemesi

**Laboratuvar ve duyusal kayıtlar**

- pH, çözünmüş oksijen, CO₂, ABV ve mikrobiyoloji için laboratuvar sonuçları
- Tadım notları, duyusal puan ve tanımlayıcı nitelikler
- Geçmiş sonuçların sessizce düzenlenmesi yerine düzeltme kayıtları
- Duyusal panel ve üçgen test akışları

**Serbest bırakma ve süreç kontrolü**

- Gerekçeleriyle kalite bekletme, ret ve serbest bırakma kararları
- İşletme akışlarında paketlemeden önce serbest bırakma onayı
- HACCP kontrol noktaları ve çift imza

#### packaging-compliance

**Paketleme çalışmaları ve kaplar**

- Yapılandırılabilir boyutlarla şişe, kutu, keg ve UK cask kap türleri
- Paketleme miktarları, litreler, kayıplar, paketleme verimi ve lot kodları
- Tek bir parti içinde birden fazla kap türü
- Şişe priming, keg basınçlı karbonasyon, BBT'den kutulama ve cask olgunlaştırma rehberliği
- Paketleme raporlaması için ambalaj malzemesi ve boş ağırlık

**Temizlik ve mahzen süreci**

- CIP kimyasalı, konsantrasyon, sıcaklık, süre ve doğrulama
- Tank temizlik durumu ve son temizlenme kaydı
- Geçerli temizlik kaydı olmayan bir tank atandığında uyarılar
- Spunding ve zorlamalı karbonasyon planlaması
- UK pazarı için cask olgunlaştırma ve durultucu (finings) hesaplamaları

**Etiketler ve mevzuat raporları**

- Ülkeye özgü vergi hesaplama yöntemleri ve raporlama şablonları
- ABD TTB, Birleşik Krallık HMRC, Avustralya ATO, Almanya Zoll ve Türkiye raporlama kapsamı
- Yargı bölgesine göre ABV veya Plato tabanlı vergi hesaplamaları
- Gereklilikler doğrulandığında ABV, lot kodu, alerjenler ve besin değerleri gibi etiket bilgileri
- Depozito iadesi ve ambalaj/EPR raporları

#### team-notifications

**Ev ve işletme çalışma alanları**

- İlk kurulumda bir mod seçin ve daha sonra çalışma alanı ayarlarından değiştirin
- Ev modu gelişmiş işletme alanlarını görünümden uzak tutar
- Ev modunda bir reçete veya parti üzerinde iş birliği için isteğe bağlı davetler
- Mod değiştirmek reçeteleri ve geçmişi korur; gizlenen işletme kayıtları silinmez

**Ekip, roller ve paylaşılan cihazlar**

- Süreli davetlerle kullanıcıları davet edin ve bir ya da daha fazla rol atayın
- Sahip, usta demci, operatör, kalite, depo ve salt okunur denetçi rolleri
- Özel roller, kopyalanan roller, izin grupları ve isteğe bağlı kap/alan kapsamı
- Kişi bazında izin özeti ve role özgü açılış ekranları
- Kişisel PIN, hızlı kullanıcı geçişi ve otomatik kilitle paylaşılan üretim iPad'i

**Bildirimler ve onaylar**

- Uygulama içi gelen kutusu, anlık bildirimler ve isteğe bağlı günlük e-posta özeti
- Üç öncelik düzeyi, sessiz saatler, gruplanmış uyarılar ve bildirim geçmişi
- Bildirimleri bir olay kaydıyla onaylayın, erteleyin, yok sayın ya da çözün
- İşletmede vardiya yönlendirmesi, yükseltme ve vardiya devri
- Reçete onayı, kalite serbest bırakma ve diğer role dayalı onay kuyrukları

#### connected-devices

**Evde bira yapım cihazları**

- Olası adaptör adayları arasında Tilt hidrometreler, iSpindel ve RAPT bulunabilir; her biri uygulama ve doğrulama gerektirir.
- TiltBridge veya Pitch gibi köprüler için webhook tabanlı veri yolu, uç nokta uygulaması ve güvenlik incelemesinden sonra değerlendirilebilir.
- Tasarlanan yaklaşım, yenilenebilir ve cihaza özgü anahtarlar içerebilir.
- Planlanan cihaz-parti eşleştirmesi ve kalibrasyon kayıtları.
- Tasarlanan akış, bağlantı ve okuma durumunu gösterebilir.

**Profesyonel sensörler**

- Planlanan ölçüm bağlamı yoğunluk, pH, çözünmüş oksijen ve basınç verilerini içerebilir.
- Planlanan tank ataması ve bağlantı durumu bağlamı.
- Profesyonel sensörler için API veya CSV ile veri alımı, bağlayıcının uygulanması ve doğrulanmasına bağlı olası bir yol olarak ele alınır.
- Modbus TCP, OPC UA ve MQTT gibi protokoller için salt okunur endüstriyel ağ geçidi bağlantısı, uygulama ve güvenlik incelemesine bağlı planlanan bir yöndür.
- Ekipmana kontrol komutu göndermek ürün kapsamının dışındadır.

**Veri kullanımı ve güvenilirlik**

- Cihaz veya ağ geçidinde okumaların tamponlanıp bağlantı kurulunca iletilmesi planlanan bir davranıştır.
- Planlanan kayıtlar, ölçümlerin yanında kaynak etiketlerini ve kalibrasyon bağlamını gösterebilir.
- Cihaz adaptörlerinin tek bir üreticiden bağımsız tasarlanması hedeflenir.
- Okumalar, fermantasyon eğilimleri ve yapılandırılmış eşik uyarıları için kullanılabilir.
- İşletme yol haritasında API ve üretim verisi webhook'ları değerlendirilebilir; ev biracılığı cihaz webhook'ları ayrı bir tasarım yoludur. Herkese açık bir uç nokta için uygulama, güvenlik incelemesi ve yayın onayı gerekir.
- Planlanan endüstriyel ağ geçidi yaklaşımı salt okunurdur; ekipman komutu ve kontrolü kapsam dışındadır.

#### imports-exports-tools

**Reçete taşınabilirliği**

- Biçim doğrulamasına bağlı olası BeerXML ve BeerJSON içe/dışa aktarma yolları.
- Biçim doğrulamasına bağlı olası BeerSmith .bsmx içe aktarma yolu.
- Brewfather ve Brewer's Friend reçete dışa aktarımları, doğrulanacak olası yollar olarak değerlendirilebilir.
- Planlanan içe aktarma eşleştirmesi malzeme, ekipman, stil ve birimlerin değerlendirilmesini kapsayabilir.
- Planlanan inceleme adımı, kaydetmeden önce kaynak ile GRISTORA hesaplama farklarını gösterebilir.

**Odaklı bira yapım araçları**

- Refraktometre düzeltmesi ve yoğunluk araçları
- Şişeler, kegler ve caskler için karbonasyon ve priming hesaplayıcıları
- Seyreltme, hacim ve birim dönüşümü
- Kısmi kaynatma, tamamlama suyu ve LME/DME/bal dönüşümleri için ekstrakt bira yapım araçları
- Dekoksiyon ve parti-gyle araçları; parti-gyle Ev modunda kullanılabilir
- Ev modunda no-chill IBU ayarı ve şişe/keg karbonasyon takibi
- Ev modunda seçili bira kontrol cihazlarına reçete aktarımı, uygulama ve doğrulamaya bağlı olası bir yol olarak değerlendirilebilir.

**Raporlar ve özel kayıtlar**

- Üretim formları, tank turları, fermantasyon ve paketleme formları
- Ev modunda özel üretim formu alanları ve yerleşimleri
- Planlanan dışa aktarma kapsamı reçete, parti, ekipman, su profili, malzeme, cihaz ve destek verilerini içerebilir.
- CSV ve JSON dışa aktarımları ile taranmış belge ve fotoğrafların indirilebilir arşivlerde sunulması, uygulama ve doğrulamaya bağlı olası bir kapsamdır.
- Ev modunda yarışma formu çıktısı ve özel reçete/parti alanları
- Ev modunda laboratuvar su raporlarının içe aktarılması, biçim doğrulamasına bağlı olası bir yol olarak değerlendirilebilir.

#### platform-security-data

**GRISTORA nerede çalışır**

- iPad: tam özellikli yerel SwiftUI uygulaması
- iPhone: demleme günü, ölçüm, fermantasyon, stok ve alışveriş akışları; reçeteler salt okunur görünür, reçete tasarımı ve planlama iPad ve web'de
- Web: Mac ve PC tarayıcıları için tam özellikli React ve TypeScript deneyimi
- Apple Watch desteklenmez
- Android ve ayrı Mac/Windows masaüstü uygulamaları kapsam dışındadır

**Tek motor, tek doğruluk kaynağı**

- Rust hesap motoru sunucu tarafında çalışır; hesaplama kodu istemcilere gönderilmez
- Web ve Apple uygulamaları arasında ortak API ve veri modeli
- Önce çevrimiçi çalışma; çevrimdışı zamanlayıcılar ve ölçüm girişi için sınırlı, indirilen bir demleme günü paketi
- Genel çevrimdışı senkronizasyon yoktur; kuyruğa alınan demleme günü ölçümleri bağlantı geri geldiğinde yüklenir
- Sürümlü hesaplama sonuçları ve değiştirilemez reçete/parti referansları

**Güvenlik ve veri sahipliği**

- Apple veya Google ile giriş; yedek olarak tek kullanımlık e-posta bağlantıları; şifre tabanlı kayıt yoktur
- İşletme yöneticileri için passkey'ler, oturum yönetimi ve uzaktan oturum kapatma
- Çalışma alanı ayrımı, sunucu tarafı izinler ve yalnızca eklemeli denetim kayıtları
- Şifreli depolama, korumalı dosya erişimi ve müşteri onayıyla süreli destek erişimi
- Planlanan veri taşınabilirliği kapsamı reçete, parti, ölçüm, stok, ekipman ve dosyaların dışa aktarılmasını ve hesap silme talebi akışını içerebilir.

**Destek ve hizmet**

- Aranabilir yardım ve destek talebi gelen kutusu
- Müşterinin görebildiği talep geçmişi ve yanıtlar
- Gerekçe ve denetim geçmişiyle isteğe bağlı, süreli destek erişimi
- Müşteri uygulamasından ayrılmış dahili destek çalışma alanı
- Sistem durumu ve destek tanılamaları

**Çalışma alanı kurulumu, tercihler ve abonelik**

- Rehberli ilk açılış: Ev ya da İşletme modunu, veri bölgesini ve ekipman profilini seçin
- Reçeteler, partiler, malzemeler ve stok genelinde genel arama
- Bölgesel ön ayarlar, kategoriye özgü birimler, yerel sayı/tarih biçimleri ve İngilizce/Türkçe dil desteği
- Tema, görünüm, bildirim, ekipman, hesaplama ve stil rehberi ayarları
- Abonelik ve hak yönetimi
- Hesap bağlama, oturum yönetimi, uzaktan oturum kapatma ve planlanan hesap dışa aktarma/silme akışları

**Apple ve web deneyimi**

- iOS Live Activities, Dynamic Island, widget'lar, zamana duyarlı bildirimler ve belge tarama
- Apple deneyiminin parçası olarak Siri ve Kısayollar entegrasyonu
- Apple Watch desteklenmez; Android ve ayrı masaüstü uygulamaları kapsam dışındadır
- Face ID veya PIN ile uygulama kilidi, paylaşılan cihaz PIN'i ve yönetici passkey'leri
- Şifreli yedeklemeler, veri taşınabilirliği ve müşterinin görebildiği destek erişim geçmişi

#### analytics-reports

**Parti ve reçeteden öğrenme**

- Plan ve gerçekleşen parti özeti ile tadım notları
- Aynı reçeteden yapılan partileri karşılaştırın
- Ev modunda yoğunluk, verim ve tadım puanı eğilimleri

**Bira üretimi raporlaması**

- Demhane, dönüşüm ve süzme verimi
- Demleme gününden paketlemeye hacim kaybı
- FIFO malzeme maliyeti ve litre başına maliyet
- Tank kullanımı, parti çıktısı ve üretim panosu metrikleri
- Malzeme lotundan paketleme çalışmasına lot izlenebilirliği ve geri çağırma raporu

### 3.4 Madde bazında kanıt — recipe-design

Sıra §3.3 envanterindeki dört bölüm ve 19 madde ile aynıdır. Durum: **Var (API)** = belirtilen kapsamın sunucu kodu mevcut; **Kısmi** = iddianın yalnız bir kısmı doğrulandı; **Sonra** = açık geliştirme kapsamı; **Belirsiz** = yeterli kanıt bulunmadı, mevcut özellik olarak kullanılmamalı. Kaynaklar: [recipes.rs](../../sunucu/crates/api/src/recipes.rs) (R), [recipe_org.rs](../../sunucu/crates/api/src/recipe_org.rs) (O), [API envanteri](../../sunucu/crates/api/CLAUDE.md) (A), [ISLER](../ISLER.md) (I; yol haritası kanıtıdır, canlı görev durumu değildir).

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. Boş reçete ve malzeme önerisi | Kısmi | R: recipe_create, NewRecipe, VersionInput; öneri algoritması kanıtlanmadı. I: T2.21. |
| 2. Stil şablonları | Belirsiz | I: T2.19 stil kılavuzu ve örnek veri; gerçek başlangıç şablonu ve uyarlama akışı kanıtlanmadı. |
| 3. Kopyalama/yeni sürüm | Kısmi | R: NewDraft.from_version_id ve recipe_version_create yeni sürüm sağlar; ayrı reçeteye kopyalama akışı doğrulanmadı. |
| 4. İçe aktarma biçimleri | Kısmi | A: T2.26, BeerXML, BeerJSON ve Brewfather JSON; .bsmx örnek bekliyor, Brewer's Friend uyumluluğu doğrulanmadı. |
| 5. Malzeme ve proses düzenleme | Var (API) | R: VersionInput, FermentableLine, HopLine, YeastLine, MiscLine, mash_snapshot, fermentation_snapshot, boil_time_min. İstemci ekranı ayrıca doğrulanmalı. |
| 6. Yüzdeler ve hedefleri dengede tutma | Kısmi | R: VersionInput hedef OG, IBU, SRM alanlarını içerir; otomatik dengeleme kanıtlanmadı. |
| 7. All-grain/ekstrakt dönüşümü, ikame, yuvarlama | Kısmi | R: VersionInput.kind; scale işlevindeki TODO küçük miktar yuvarlamasını Aşama 3'e bırakır. Otomatik dönüşüm ve ikame doğrulanmadı. |
| 8. Hacim/verim/ekipmana göre ölçekleme | Kısmi | R: ScaleBody.factor, batch_volume_l, calculate ve recipe_version_scale; verim ve ekipman bazlı ölçekleme ayrı doğrulanmalı. |
| 9. Uyarı ve tek adım düzeltme | Kısmi | R: constraint_error ve recipe_version_calculate; tek adım düzeltme önerisi kanıtlanmadı. |
| 10. BJCP/BA ve özel kılavuz | Kısmi | I: T2.19 stil kılavuzları; gerçek kılavuz verisi örnek seed'den ayrı karardır. Tam veri setleri doğrulanmadı. |
| 11. Stil aralığı karşılaştırma/eşleme | Kısmi | I: T2.19 eşleme uçları; aralık karşılaştırma ekranı doğrulanmadı. |
| 12. Reçete/sürüm karşılaştırma | Var (API) | R: recipe_version_compare, /recipe-versions/{id}/compare/{other_id}. Yan yana ekran ayrıca doğrulanmalı. |
| 13. Değişmez sürüm ve İşletme onayı | Kısmi / Sonra | R: recipe_version_publish, version_immutable; TODO: submit/review/reject Aşama 6. I: T2.21. |
| 14. Kilit ve parti sürümü | Var (API) | R: RecipePatch.is_locked, O: edit-session; batches.rs: immutable recipe_version_id. |
| 15. Arama/filtre/klasör/etiket | Var (API) | R: RecipeFilter, O: folders/tags, A: T2.27 global search. Parti organizasyonunun tümü ayrıca doğrulanmalı. |
| 16. Favoriler ve sütun seçimi | Kısmi | O: recipefavorite_put/delete; sütun kişiselleştirme doğrulanmadı. |
| 17. Üretim türleri ve yöntemler | Kısmi | R: VersionInput.kind extract, partial_mash, all_grain, cider, mead, wine, seltzer; mash_snapshot içinde `biab`. Tüm istemci akışları doğrulanmadı. |
| 18. Not, renk, görsel, özel alan | Kısmi | R: NewRecipe.notes ve RecipePatch.notes; A: T2.18 attachments. Renk ve özel alanlar doğrulanmadı. |
| 19. Arşiv ve geri yükleme | Kısmi | A: T2.37 trash, 30 gün; R: version_immutable. Ayrı arşiv davranışı doğrulanmadı. |

**Öneri:** reçete sayfasında sürüm, temel düzenleme ve organizasyon için kanıtlı kapsamı koru; şablon, otomatik dengeleme, tam biçim uyumluluğu ve İşletme onay sürecini mevcut özellik olarak sunma. Bu bölüm 19/256 katalog maddesinin ayrıntılı sınıflandırmasıdır.


### 3.5 Madde bazında kanıt — brew-day ve inventory-costing

Sıra §3.3 ile aynıdır. Kaynaklar: [API envanteri](../../sunucu/crates/api/CLAUDE.md) (A), [batches.rs](../../sunucu/crates/api/src/batches.rs) (B), [brew_day.rs](../../sunucu/crates/api/src/brew_day.rs) (D), [stock.rs](../../sunucu/crates/api/src/stock.rs) (S), [files.rs](../../sunucu/crates/api/src/files.rs) (F). Bu incelemede A yeniden okundu; B ve S için §3.2'deki doğrudan kod bulguları esas alındı. Belirsiz durum yokluk kanıtı değildir.

#### brew-day (17 madde)

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. iPhone tam ekran ve iPad/web adım listesi | Kısmi | A T2.22: adım API'si; cihaz ve ekran akışları doğrulanmadı. |
| 2. Zamanlayıcı, başlat/bitir, gerçek zamanlar | Kısmi | A T2.22: adım ve gerçekleşen değerler; zamanlayıcı ve tüm zaman düzenleme davranışı doğrulanmadı. |
| 3. Sonraki adım, hedef, ölçüm | Kısmi | A T2.22: adım, ölçüm ve özet; otomatik rehberlik doğrulanmadı. |
| 4. Live Activity, Dynamic Island, zamana duyarlı bildirimler | Belirsiz | A T2.24: bildirim modülü; Apple sistem entegrasyonları için ayrı iOS kanıtı gerekli. |
| 5. Eş zamanlı partiler | Kısmi | A T2.22: parti uçları; paralel kullanıcı akışı doğrulanmadı. |
| 6. Gerçek miktar, zaman, sıcaklık ve hacim | Kısmi | A T2.22: gerçek miktar ve ölçüm; tüm alanların bir arada kaydı doğrulanmadı. |
| 7. Adım düzenleme ve malzeme ikamesi | Kısmi | A T2.22: adım ve sapma kayıtları; ekleme/atlama/sıralama ve ikame kapsamı doğrulanmadı. |
| 8. Sapma ve gerçek OG/IBU/ABV yeniden hesabı | Kısmi / Sonra | B: §3.2, gerçek ABV ölçümden gelir, motor hesabı açık TODO; A T2.22 sapma. |
| 9. Hedef karşılaştırması ve yorum | Kısmi | A T2.22: özet ve sapma; bağlamsal yorum kanıtlanmadı. |
| 10. Gerçekleşenden yeni reçete taslağı | Belirsiz | A T2.21 taslak ve T2.22 gerçekleşen değer ayrı işlevler; birleşik akış doğrulanmadı. |
| 11. A4/US Letter üretim formu | Belirsiz | A T2.22: imzalı demleme paketi; basılabilir form ve sayfa ölçüsü kanıtlanmadı. |
| 12. Basılı form QR bağlantısı | Belirsiz | A T2.22 paket; §3.2 kap QR kodu farklı işlevdir. |
| 13. Numaralı sırada kâğıt ölçümü | Kısmi | A T2.22: istemci UUID ile tekrar güvenli ölçüm; kâğıt sırası akışı doğrulanmadı. |
| 14. Apple tarama ve çıkarılan değer karşılaştırması | Kısmi | A T2.18/F: taranmış belge uçları; OCR ve Apple ekranı doğrulanmadı. |
| 15. Zorunlu tarama ve saklama politikası | Belirsiz | A T2.18: belge saklama uçları; zorunluluk ve saklama kuralı kanıtlanmadı. |
| 16. Ev modunda form özelleştirme | Belirsiz | A T2.22 paket; özel alan ve yerleşim kanıtı yok. |
| 17. Hatırlatıcıdan hızlı ölçüm | Kısmi | A T2.22 ölçüm ve T2.24 bildirim; sistem kısayolu ve birleşik akış doğrulanmadı. |

#### inventory-costing (14 madde)

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. Altı malzeme grubu | Kısmi | A T2.21 reçete ve T2.27 kütüphane malzemesi araması; tüm alt türler doğrulanmadı. |
| 2. Ayrıntılı özellikler ve özel malzeme | Kısmi | A T2.27 malzeme araması ve T2.37 geri yükleme; ayrıntılı alanlar doğrulanmadı. |
| 3. İkame ve stoğa duyarlı planlama | Kısmi | A T2.23 reçeteden stok düşülerek alışveriş listesi; otomatik ikame kanıtlanmadı. |
| 4. Malzemeye özgü birim ve bölgesel gösterim | Kısmi | S: kg/L ve paket adedi sınırı (§3.2); bölgesel UI doğrulanmadı. |
| 5. Özel malt analizi ve COA | Belirsiz | A T2.18 belge uçları; COA ve malt analizi iş akışı kanıtlanmadı. |
| 6. Ev stoku, minimum seviye, alışveriş | Kısmi | A T2.23 stok toplamı ve alışveriş listesi; minimum seviye doğrulanmadı. |
| 7. Lot, tedarikçi, rezervasyon ve FIFO değerleme | Kısmi | A T2.23 lot ve en eski lottan düşüm; rezervasyon ve FIFO değerleme doğrulanmadı. |
| 8. Mal kabul, barkod ve sayım | Kısmi | A T2.23 receive/count; barkod ekranı doğrulanmadı. |
| 9. Hareket defteri | Kısmi | A T2.23 receive/consume/adjust/count; transfer işlemi doğrulanmadı. |
| 10. Üretim lot kullanılabilirliği | Kısmi | A T2.23 stok toplamı ve parti düşümü; önceden lot kullanılabilirlik ekranı doğrulanmadı. |
| 11. Ev reçete maliyeti | Belirsiz | S maliyet alanları (§3.1); hesap ve ekran kanıtı gerekli. |
| 12. İşletme FIFO parti/litre maliyeti | Belirsiz | A T2.23 FIFO tüketim, FIFO maliyetleme sonucu değildir. |
| 13. Şişe ve servis maliyeti | Belirsiz | A T2.23 stok ve §3.2 kap türleri; paket başına maliyet hesabı doğrulanmadı. |
| 14. FIFO fiyatı ve miktarından tahmin | Belirsiz | A T2.23 en eski lottan düşüm; fiyat bazlı tahmin ayrıca kanıtlanmalı. |

**Öneri:** üretim adımları, gerçek ölçümler, stok hareketleri ve alışveriş listesi için kanıtlı API kapsamını ayır. Otomatik hesap, Apple entegrasyonu, basılı/optik form ve FIFO maliyetleme iddialarını bağımsız kanıt olmadan mevcut özellik diye sunma. Toplam 50/256 katalog maddesi madde bazında sınıflandırıldı; kalan 206 açık.


### 3.6 Madde bazında kanıt — fermentation-monitoring, team-notifications, connected-devices, imports-exports-tools

Sıra §3.3 ile aynıdır. Kaynaklar: [API envanteri](../../sunucu/crates/api/CLAUDE.md) (A), [notifications.rs](../../sunucu/crates/api/src/notifications.rs) (N), [devices.rs](../../sunucu/crates/api/src/devices.rs) (D), [import_export.rs](../../sunucu/crates/api/src/import_export.rs) (I). N, D ve I ilk tip tanımları ve modül açıklamaları doğrudan okundu. API kanıtı cihaz testi veya yayımlanmış hizmet kanıtı değildir.

#### fermentation-monitoring (19 madde)

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. Yedi aşamalı zaman çizelgesi | Kısmi | A T2.22, §3.2 STAGES: gerçek yedi değer pazarlama listesinden farklı; cancelled var, ayrı paketlemeye hazır aşaması yok. |
| 2. Eş zamanlı parti ve fermantör | Kısmi | A T2.22 parti API; fermantör eş zamanlı atama kanıtlanmadı. D tank eşlemesi TODO. |
| 3. Ölçüm, not, fotoğraf, olay | Kısmi | A T2.22 ölçüm, T2.18 ek dosya ve T2.15 SSE; birleşik zaman çizelgesi doğrulanmadı. |
| 4. Plan ve gerçek özet | Var (API) | A T2.22 summary, adım ve sapma; ekran ayrıca doğrulanmalı. |
| 5. Tadım notu ve reçeteye geri besleme | Belirsiz | A T2.21 reçete ve T2.22 parti modülleri; tadım ve geri besleme kanıtı yok. |
| 6. Elle ve cihazla SG/sıcaklık/pH | Kısmi | D modül başlığı cihaz okumalarını parti ölçümüne dönüştürür; A T2.22 elle ölçüm; üç ölçümün tüm adaptörlerde desteği doğrulanmadı. |
| 7. Kaynak etiketli grafik | Belirsiz | D cihaz eşleme ve A T2.22 ölçüm; grafik, kâğıt kaynağı ve etiket doğrulanmadı. |
| 8. Fermantasyon ilerleme vurguları | Belirsiz | A T2.22 aşama/özet; otomatik ilerleme vurgusu kanıtı yok. |
| 9. Kuru şerbetçiotu/soğuk çöktürme/paketleme önerisi | Belirsiz | A T2.22 takvim ve geriye planlama; öneri algoritması doğrulanmadı. |
| 10. Sensörsüz elle ölçüm hatırlatıcıları | Kısmi | N Notification.kind reminder, D eşleme; sensörsüz durum tetikleyicisi doğrulanmadı. |
| 11. Sabit SG ve hedef dışı sıcaklık kuralı | Kısmi | N AlertRule.condition ölçüm, op, value, cooldown; birkaç günlük sabitlik hesabı kanıtlanmadı. |
| 12. Üç öncelik, sessiz saat, gruplama, günlük özet | Kısmi | N Notification.priority 1..3, Preferences quiet_start/end, daily_summary; gruplama doğrulanmadı. |
| 13. Onay, ertele, yok say, geçmiş | Var (API) | N ActionBody approve/postpone/ignore; InboxFilter ve durumlar; UI doğrulanmadı. |
| 14. Vardiya yönlendirme/yükseltme | Belirsiz | N caller inbox; vardiya devri ve sonraki sorumlu algoritması kanıtlanmadı. |
| 15. Hatırlatıcıdan hızlı SG/sıcaklık girişi | Kısmi | N reminder ve A T2.22 ölçüm; doğrudan giriş ekranı doğrulanmadı. |
| 16. Ev ve tank widget | Belirsiz | D last_data_at; Apple widget kanıtı yok. |
| 17. Aynı reçeteden parti karşılaştırması | Belirsiz | A T2.21 sürüm karşılaştırması ve T2.22 parti özeti; parti karşılaştırma ve tadım puanı kanıtı yok. |
| 18. Şişe/keg olgunlaşma ve karbonasyon | Belirsiz | §3.2 containers.rs kap türü; karbonasyon ilerlemesi kanıtlanmadı. |
| 19. Tadım sonucundan taslak | Belirsiz | A T2.21 taslak; tadım verisinden taslak oluşturma kanıtlanmadı. |

#### team-notifications (14 madde)

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. Kurulumda mod ve sonradan değiştirme | Belirsiz | A T2.11 workspace create; mod değiştirme ve kurulum ekranı doğrulanmadı. |
| 2. Ev modunda İşletme alanlarının gizlenmesi | Belirsiz | A T2.13 izin; mod bazlı görünüm kanıtı değil. |
| 3. Ev reçete/parti iş birliği | Kısmi | A T2.13 Home sharing/davet; her iki kayıt türünün ekranı doğrulanmadı. |
| 4. Mod değişiminde kayıtları koruma | Belirsiz | A T2.11/T2.13; mod geçişinde veri koruma testi gerekli. |
| 5. Süreli davet ve çoklu rol | Kısmi | A T2.13 invitations, roles, assignments; davet süresi ve çoklu rol UI doğrulanmadı. |
| 6. Altı hazır rol | Kısmi | A T2.13 role endpoints; altı rolün seed ve izinleri doğrulanmadı. |
| 7. Özel/kopyalanan rol, izin grubu, kap kapsamı | Kısmi | A T2.13 roles ve assignments; kopyalama, gruplama ve kap/alan kapsamı doğrulanmadı. |
| 8. Kişi bazında izin özeti ve açılış ekranı | Kısmi | A T2.13 izin API; birleşik izin özeti ve role özgü ekran doğrulanmadı. |
| 9. Paylaşılan iPad PIN/geçiş/kilit | Kısmi | A T2.12 auth/shared_device.rs, auth/pin.rs, members/switch/lock; otomatik kilit ve iPad akışı doğrulanmadı. |
| 10. Gelen kutusu, push ve e-posta özeti | Var (API) | N Notification, Preferences push_enabled/email_enabled/daily_summary; teslim testi ve UI açık. |
| 11. Öncelik, sessiz saat, gruplama, geçmiş | Kısmi | N priority, Preferences, InboxFilter; gruplama kanıtı yok. |
| 12. Onayla, ertele, yok say, çöz ve olay kaydı | Kısmi | N ActionBody üç işlem; resolved durum alanı var, kullanıcı çözme işlemi ve olay kaydı ayrıca doğrulanmalı. |
| 13. Vardiya yönlendirme ve devir | Belirsiz | N caller inbox; vardiya akışı kanıtlanmadı. |
| 14. Reçete ve kalite onay kuyruğu | Kısmi / Sonra | A T2.21 publish; §3.4 reçete inceleme TODO Aşama 6; kalite onay kuyruğu doğrulanmadı. |

#### connected-devices (16 madde)

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. Tilt/iSpindel/RAPT adaptör adayları | Kısmi | D KINDS ispindel, rapt, tilt, other; gerçek donanım uyumluluk testi açık. Metin koşullu. |
| 2. TiltBridge/Pitch webhook | Kısmi | D ingest/{key} ve Tilt bridge modül açıklaması; Pitch ve gerçek bağlantı doğrulanmadı. |
| 3. Yenilenebilir cihaz anahtarı | Var (API) | D DeviceWithKey, rotate; yalnız SHA-256 özeti saklanır. |
| 4. Cihaz-parti eşleme ve kalibrasyon | Var (API) | D Device.batch_id/calibration, NewDevice; istemci doğrulanmadı. |
| 5. Bağlantı ve okuma durumu | Kısmi | D last_data_at; bağlantı göstergesi UI doğrulanmadı. |
| 6. Yoğunluk/pH/DO/basınç | Belirsiz | D cihaz okumalarını parti ölçümüne dönüştürür; tüm dört veri türü kanıtlanmadı. |
| 7. Tank ataması ve bağlantı durumu | Sonra / Kısmi | D başlık TODO vessel_id; last_data_at mevcut. |
| 8. Profesyonel API/CSV alımı | Belirsiz | D ingest veri yolu; profesyonel CSV bağlayıcı kanıtı yok. |
| 9. Modbus TCP/OPC UA/MQTT | Belirsiz | D HTTP ingest; üç protokol ve endüstriyel ağ geçidi kanıtlanmadı. |
| 10. Kontrol komutları kapsam dışı | Kapsam dışı | §3.3 ürün sınırı, D kayıt/eşleme/okuma yolu; kontrol işlevi iddiası değildir. |
| 11. Cihaz tamponlama ve yeniden gönderme | Belirsiz | D son okuma zamanı ve A T2.22 tekrar güvenli istemci UUID; cihaz tamponu kanıtlanmadı. |
| 12. Kaynak etiketi ve kalibrasyon bağlamı | Kısmi | D calibration ve batch_id; ölçüm ekranındaki kaynak etiketi doğrulanmadı. |
| 13. Üreticiden bağımsız adaptör | Kısmi | D KINDS içinde other ve ortak ingest adresi; her adaptörün tasarımı doğrulanmadı. |
| 14. Eğilim ve eşik uyarıları | Kısmi | D okumaları parti ölçümü, N AlertRule condition; trend ekranı doğrulanmadı. |
| 15. İşletme API ve webhook yol haritası | Belirsiz | D özel cihaz ingest; genel üretim webhook'u, yayın ve güvenlik onayı kanıtlanmadı. |
| 16. Salt okunur ağ geçidi ve kontrol dışı | Kapsam dışı / Belirsiz | §3.3 kontrol ürün kapsamı dışında; D salt veri toplama yolu; endüstriyel ağ geçidi henüz kanıtlanmadı. |

#### imports-exports-tools (18 madde)

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. BeerXML ve BeerJSON içe/dışa aktarım | Kısmi | I modül başlığı iki içe aktarım biçimi; dışa aktarımın bu biçimleri doğrulanmadı. |
| 2. BeerSmith .bsmx | Sonra | I TODO T2.26 örnek dosya gerekli. |
| 3. Brewfather/Brewer's Friend | Kısmi | I Brewfather JSON backup içe aktarımı; Brewer's Friend ve diğer dışa aktarım biçimleri doğrulanmadı. |
| 4. Malzeme/ekipman/stil/birim eşleme | Kısmi | I apply ekipman oluşturur/eşler, malzemeyi adla eşler, mapping_decisions saklar; stil/birim kapsamı ayrıca doğrulanmalı. |
| 5. Kaydetmeden önce hesap farkı inceleme | Kısmi | I preview kaynak değerlerini verir, apply taslak yaratır ve kaynak/motor değerlerini yan yana döndürür; farkların kayıttan önce sunulması doğrulanmadı. |
| 6. Refraktometre ve yoğunluk araçları | Belirsiz | A T2.16 motor bağlantısı; özel araç uçları ve UI doğrulanmadı. |
| 7. Şişe/keg/cask karbonasyon ve priming | Belirsiz | A T2.16 ve §3.2 kap türleri; hesaplayıcı kanıtı açık. |
| 8. Seyreltme, hacim, birim dönüşümü | Belirsiz | A T2.16 motor bağlantısı; özel yöntem ve ekran doğrulanmadı. |
| 9. Ekstrakt, kısmi kaynatma ve dönüşüm | Belirsiz | A T2.21 reçete ve T2.16 motor; özel araç kanıtı açık. |
| 10. Dekoksiyon/parti-gyle ve Ev modu | Belirsiz | A T2.16 motor; özel araç ve hak kapsamı doğrulanmadı. |
| 11. Ev no-chill ve karbonasyon takibi | Belirsiz | A T2.16 ve §3.2 kap türleri; hesap ve takip ekranı açık. |
| 12. Kontrol cihazına reçete aktarımı | Belirsiz | D ingest veri toplama içindir; kontrol cihazı reçete aktarımı doğrulanmadı. |
| 13. Üretim/tank/fermantasyon/paketleme formu | Belirsiz | A T2.22 imzalı paket ve takvim; dört basılı form kanıtlanmadı. |
| 14. Ev özel form alanı ve yerleşim | Belirsiz | A T2.22; özel form yapılandırması doğrulanmadı. |
| 15. Reçete/parti/ekipman/su/malzeme/cihaz/destek export | Kısmi | I recipe, batch, workspace export job; tüm veri türlerinin worker çıktısı doğrulanmadı. |
| 16. CSV/JSON ve dosyaları arşivde indirme | Kısmi | I export job ve presigned link; A T2.18 dosya uçları; arşiv içeriği ve biçimleri doğrulanmadı. |
| 17. Yarışma formu ve özel alanlar | Belirsiz | A T2.21 reçete ve T2.22 parti; form/özel alanlar kanıtlanmadı. |
| 18. Su raporu içe aktarımı | Belirsiz | I reçete biçimleri; laboratuvar su raporu ayrıştırıcısı doğrulanmadı. |

**Öncelikli öneriler:** cihaz sayfası için gerçek donanım testlerini aday listesinden ayır; tank eşlemesini mevcut özellik sayma. İçe aktarma farklarının apply sonrasında döndüğü kaynak kodla uyumlu ifadeler kullan. Vardiya, Apple widget ve otomatik önerileri kanıt olmadan mevcut kapsamda sunma. Toplam 117/256 katalog maddesi madde bazında sınıflandırıldı; kalan 139 açık.


### 3.7 Madde bazında kanıt — hesaplar, su, ekipman ve planlama

Sıra §3.3 ile aynıdır. Kaynak: [ISLER](../ISLER.md) (Y), [sunucu çalışma alanı](../../sunucu/CLAUDE.md), [engine.rs](../../sunucu/crates/api/src/engine.rs) (E), [API envanteri](../../sunucu/crates/api/CLAUDE.md) (A). Y, uygulama kodunu bulmaya yarayan tarihsel teknik kayıt; canlı görev durumu veya üretim yayını kanıtı değildir. Y'nin bitmiş motor satırı yalnız motor kapsamını destekler; istemci akışı için ayrı kod/test gereklidir.

#### brewing-calculations (19)

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. OG/FG, attenuasyon, ABV | Kısmi | Y T1.11 tarif özeti ve T1.16 ortak tarif modeli; E motor bağlantısı. Bütün çıktı alanları ve ekran doğrulanmadı. |
| 2. Tinseth, geç ekleme, whirlpool, hop-stand | Kısmi | Y T1.14 §02 tarif IBU ve acılık; varsayılan yöntem ve tüm ekleme davranışları doğrulanmadı. |
| 3. Seçilebilir renk modeli | Belirsiz | Y T1.11/T2.20 hesap ayarları; renk yöntemi seçimi ve UI kanıtı açık. |
| 4. Mayşe sıcaklığı ve maya toleransı | Belirsiz | Y T1.4 maya ve T1.11 mash; düzeltmenin birleşik tahminde kullanımı doğrulanmadı. |
| 5. Parti/kazan/tortu/hacim zinciri | Kısmi | Y T1.11 mash hacimleri, T1.14 §05 hacim/su; tüm kayıp zinciri UI doğrulanmadı. |
| 6. Şerbetçiotu yaşlanması ve alfa asit | Belirsiz | Y T1.14 §02 acılık ayarı; yaşlanma yöntemi ayrı kanıt gerektirir. |
| 7. Starter ve aşılama | Kısmi | Y T1.4 maya ve T1.11 maya servisi; starter seçeneklerinin istemci desteği açık. |
| 8. Karbonasyon, priming, üst boşluk/basınç | Kısmi | Y T1.4/T1.11 karbonasyon ve T1.8 spunding; üst boşluk ve sınır UI doğrulanmadı. |
| 9. Mead/şarap YAN | Kısmi | Y T1.4 mead/maya; YAN düzeltmesinin şarap kapsamı doğrulanmadı. |
| 10. Ekstrakt/kısmi kaynatma/seyreltme/no-chill | Belirsiz | Y T1.14 §02, §05 ve T2.21 reçete türleri; özel araçlar tek tek doğrulanmadı. |
| 11. Nasıl hesaplandı görünümü | Kısmi | Y T2.16 ara değerler; E Calculated.output; görünümün kendisi doğrulanmadı. |
| 12. Motor sürüm damgası | Var (API) | E Calculated.engine_version, CalcResult; Y T2.16. |
| 13. SI değerleri, birim ve bölgesel gösterim | Kısmi | Y T1.16, T2.17 ve T2.38 ortak birim kataloğu; tüm UI gösterimleri doğrulanmadı. |
| 14. Referans vektörleri ve altın reçete | Kısmi | Y T1.14/T1.17 parite ve uç testleri; her sürüm için altın reçete CI sonucu ayrıca gerekli. |
| 15. No-chill, yağ oranları, BU:GU, alternatif yöntemler | Kısmi | Y T1.14 §02 hop oranı ve IBU; diğer yöntemlerin tek tek kanıtı açık. |
| 16. Meyve, pH sıcaklık, toplam asitlik | Belirsiz | Y T1.17 su pH eksikleri ve T2.21 cider; üç araç doğrulanmadı. |
| 17. Ekşi/karma fermentasyon ve fıçı olgunlaştırma | Belirsiz | Y T1.11 maya ve T2.20 fermentasyon profili; özel modeller doğrulanmadı. |
| 18. Keg hat dengesi | Belirsiz | Y T1.4 karbonasyon; hat dengesi ayrı hesap. |
| 19. Yöntem seçimi ve gelişmiş varsayılanlar | Kısmi | Y T2.20 workspace/user calculation options; tüm seçenekler ve ekran açık. |

#### water-mash-yeast (15)

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. Kaynak ve hedef su profili | Kısmi | Y T2.20 su profili; kaynak/hedef ayrımı ve ekran doğrulanmadı. |
| 2. Su analizi ve iyonlar | Kısmi | Y T2.20 water analysis report, T1.14 §03 SO₄/Cl; tüm iyon alanları doğrulanmadı. |
| 3. Tuz ve asit hesabı | Kısmi | Y T1.11 su servisi, T1.17 çok asitli pH; tuz önerisi ve UI ayrıca gerekli. |
| 4. İyon dengesi, sertlik ve birimler | Kısmi | Y T1.14 §03, T2.17 birim kataloğu; sertlik yöntemleri doğrulanmadı. |
| 5. Profil karşılaştırma ve reçete raporu | Belirsiz | Y T2.20 profil/rapor ve T2.21 reçete; karşılaştırma ve snapshot akışı açık. |
| 6. Dinlenme/süre/sıcaklık/infüzyon | Kısmi | Y T2.20 mash profile, T1.11 mash; alan ve UI kapsamı açık. |
| 7. Seçilen modelle mash pH | Kısmi | Y T1.17 çok asitli pH, T1.14 §03; model seçimi doğrulanmadı. |
| 8. Dekoksiyon | Belirsiz | Y T1.11 mash hacimleri; dekoksiyon hesabı ayrıca doğrulanmalı. |
| 9. Mayşe/yıkama suyu/hacim | Kısmi | Y T1.14 §05 toplam su ve hacim, T1.11 mash; istemci akışı açık. |
| 10. BIAB ekipman/emilim | Kısmi | Y T1.14 §05 BIAB/emilim, T2.20 equipment; özel UI doğrulanmadı. |
| 11. Maya seçimi/yaşı | Kısmi | Y T2.19 malzeme, T1.4 maya; yaş girişinin etkisi doğrulanmadı. |
| 12. İki aşamalı starter | Belirsiz | Y T1.4/T1.11 maya; iki aşamalı davranış kanıtı açık. |
| 13. İşletme kuru maya hl rehberliği | Belirsiz | Y T1.4 maya; işletme doz rehberi doğrulanmadı. |
| 14. Fermantasyon profili/hedef | Kısmi | Y T2.20 fermentation profile, T2.22 timers/targets; ekran doğrulanmadı. |
| 15. Hasat/nesil ve Ev modülü | Sonra / Belirsiz | Y T2.7 YeastGeneration tablosu, uçlar Aşama 6; Ev modülü ve akış kanıtı yok. |

#### equipment-calibration (9)

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. Rehberli ilk ekipman | Kısmi | Y T2.20 Equipment wizard; istemci ekranı doğrulanmadı. |
| 2. Mayşe tankı/kazan/fermantör/paket kabı | Kısmi | Y T2.20 equipment/vessels, K2 ve T2.59 package types; tüm profil alanları açık. |
| 3. Kayıp/emilim/buharlaşma/ölü hacim/büzülme | Kısmi | Y T1.14 §05 kayıplar ve hacim, T2.20 equipment; her alanın UI desteği açık. |
| 4. Çoklu demhane/kap profilleri | Kısmi | Y T2.20 equipment/vessels; İşletme sınırları ve çoklu akış açık. |
| 5. Ekipmana göre ölçek ve verim | Kısmi | Y T2.40 verim alanları, T2.21 scaling; tüm ölçekleme davranışı doğrulanmadı. |
| 6. Tank kapasite/basınç/doluluk | Kısmi / Sonra | Y T2.20 vessels ve T2.7 VesselOccupancy (Aşama 6); basınç/doluluk akışı açık. |
| 7. Tank temizliği ve son kayıt | Sonra | Y T2.7 CleaningRecord, Aşama 6 uçları; K2 kap statüsü tank temizliği değildir. |
| 8. Takvimde kap kullanılabilirliği | Belirsiz | Y T2.22 calendar, T2.7 occupancy; birleşik görünüm doğrulanmadı. |
| 9. Kalibrasyon kayıtları | Kısmi | Y T2.20 calibration proposal ve ayar geçmişi; özel kayıt ve ekran doğrulanmadı. |

#### planning-scheduling (14)

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. Demleme/fermantasyon/dry-hop/soğutma/paket tarihleri | Kısmi | Y T2.22 calendar/backward planning; tüm olay türleri doğrulanmadı. |
| 2. Profilden hatırlatıcı | Kısmi | Y T2.20 fermentation profile, T2.24 Reminder; otomatik bağ doğrulanmadı. |
| 3. Güç/hacim/ekipmandan ısıtma/soğutma süresi | Belirsiz | Y T1.14 §05 soğuma ve T2.20 equipment; süre tahmini kanıtı açık. |
| 4. Geçmiş ekipman performansından tahmin | Belirsiz | Y T2.20 ayar geçmişi ve T2.22 gerçek değer; öğrenme algoritması doğrulanmadı. |
| 5. Tank kapasite/çakışma uyarısı | Sonra / Belirsiz | Y T2.7 VesselOccupancy ve T2.22 calendar; Aşama 6 uçları, uyarı kanıtı yok. |
| 6. Aşama ve yaklaşan göreve göre parti | Kısmi | Y T2.22 stage/steps/calendar; filtreli ekran doğrulanmadı. |
| 7. Tüm etkin parti Bugün listesi | Belirsiz | Y T2.22 steps/calendar; birleştirilmiş görev UI açık. |
| 8. Haftalık tank takvimi/günlük tur çıktısı | Belirsiz | Y T2.22 calendar, T2.7 occupancy; çıktı kanıtı yok. |
| 9. Atama öncesi tank çakışması | Sonra / Belirsiz | Y T2.7 occupancy Aşama 6; kontrol kanıtlanmadı. |
| 10. Tank boşaltma önerisi/optimizasyon | Belirsiz | Y T2.7 occupancy; optimizasyon algoritması kanıtı yok. |
| 11. Düzenlenebilir pano kartları | Belirsiz | Y T2.20 user settings; pano düzeni doğrulanmadı. |
| 12. Role özgü varsayılan görünüm | Belirsiz | Y T2.13 roles; varsayılan UI ayrı kanıt. |
| 13. Kayıtlı görünümler | Belirsiz | Y T2.20 settings ve T2.22 batches; kayıtlı filtre doğrulanmadı. |
| 14. Operatör Bugün/duvar ekranı | Belirsiz | Y T2.12 paylaşılan cihaz, T2.22 steps; ekran kanıtı yok. |

### 3.8 Madde bazında kanıt — production, quality, packaging ve analytics

Kaynak: Y, A ve [containers.rs](../../sunucu/crates/api/src/containers.rs) (C, modül başlığı ve veri tipleri okundu). T2.7 veri modeli tamamlanmış olsa da satır açıkça İşletme uçlarını Aşama 6'ya bırakır; tablo varlığı kullanılabilir ürün özelliği değildir. K2 kap uçları bunun belirli bir alt kümesidir.

#### production-management (17)

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. Aşama/tank üretim panosu | Kısmi | Y T2.22 stage; T2.7 occupancy Aşama 6; pano doğrulanmadı. |
| 2. Operatör Bugün listesi | Belirsiz | Y T2.22 steps; birleşik ekran açık. |
| 3. Role dayalı pano/kayıtlı görünüm | Belirsiz | Y T2.13 roles, T2.20 settings; UI kanıtı yok. |
| 4. Üretim iPad operatör ekranı | Belirsiz | Y T2.12 shared device; operatör ekranı doğrulanmadı. |
| 5. Tank turu/haftalık çıktı | Belirsiz | Y T2.22 calendar; çıktı ve tur iş akışı açık. |
| 6. Tank doluluk/durum/basınç/temizlik | Sonra / Kısmi | Y T2.7 occupancy/cleaning, T2.20 vessels; tamamı için Aşama 6 iş akışı gerekli. |
| 7. Kap transferi/hacim/kayıp | Sonra | Y T2.7 Transfer, uçlar Aşama 6. |
| 8. Partiyi tanklara bölme | Sonra / Belirsiz | Y T2.7 Transfer/Occupancy; bölme uçları doğrulanmadı. |
| 9. Partileri harman hesabıyla birleştirme | Sonra / Belirsiz | Y T2.7 Transfer; harman uygulama akışı doğrulanmadı. |
| 10. Kapasite çakışma ve tank çizelgesi | Sonra / Belirsiz | Y T2.7 Occupancy ve T2.22 calendar; birleşik kontrol açık. |
| 11. Operatör, adım, ölçüm | Kısmi | Y T2.22 steps/measurement; operatör alanı ve ekran ayrıca doğrulanmalı. |
| 12. Sapma ve düzeltici karar | Kısmi | Y T2.22 Deviation; karar akışı doğrulanmadı. |
| 13. Malzemeden pakete izlenebilirlik/recall | Kısmi | C last_lot_id ve last_fill_line_id, Y K2 recall, T2.23 lot; bütün zincir doğrulanmadı. |
| 14. Çoklu operatör ve aktif parti | Kısmi | Y T2.13 roles, T2.22 batches; eş zamanlı operasyon ekranı açık. |
| 15. Kapalı kayıt değişikliklerinde audit | Kısmi | Y T2.5 AuditLog; C ContainerEvent append-only ve audit; kapalı üretim kaydının tamamı doğrulanmadı. |
| 16. Temizlik kaydı olmayan tank uyarısı | Sonra | Y T2.7 CleaningRecord Aşama 6; uyarı akışı açık. |
| 17. Vardiya devri | Belirsiz | Y T2.24 notifications; vardiya devri kanıtı yok. |

#### quality-laboratory (11)

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. ABV/OG/FG/IBU/renk/pH spesifikasyonu | Sonra | Y T2.7 QualitySpec, Aşama 6 uçları; tüm alanlar ve UI açık. |
| 2. DO/bulanıklık/diasetil/mikrobiyoloji | Sonra / Belirsiz | Y T2.7 QualitySpec/LabResult; parametre seti doğrulanmadı. |
| 3. Aralık dışı uyarı/sapma | Kısmi / Sonra | Y T2.24 AlertRule ve T2.22 Deviation; kalite modülüne bağ Aşama 6. |
| 4. Parti/reçete sürümü kalite inceleme | Sonra | Y T2.7 QualitySpec/Release; inceleme uçları açık. |
| 5. pH/DO/CO₂/ABV/mikrobiyoloji sonuçları | Sonra | Y T2.7 LabResult; tam ölçüm seti ve UI açık. |
| 6. Tadım/duyusal puan | Belirsiz | Y T2.7 LabResult; tadım kayıt işlevi doğrulanmadı. |
| 7. Geçmiş sonucu düzeltme kaydı | Belirsiz | Y T2.5 AuditLog ve T2.7 LabResult; değişmez düzeltme akışı açık. |
| 8. Duyusal panel/üçgen testi | Belirsiz | Y T2.7 kalite veri modeli; özel panel/üçgen akışı doğrulanmadı. |
| 9. Bekletme/ret/serbest bırakma ve gerekçe | Sonra | Y T2.7 Release, Aşama 6; karar uçları açık. |
| 10. Paketlemeden önce release | Sonra | Y T2.7 PackagingRun/Release; zorunlu iş akışı doğrulanmadı. |
| 11. HACCP/çift imza | Belirsiz | Y T2.7 kalite/temizlik modeli; HACCP/çift imza kanıtı yok. |

#### packaging-compliance (15)

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. Şişe/kutu/keg/cask, özel boyut | Var (API) | C Container.package_kind/volume_l; Y T2.59 paket tipi GET/POST. |
| 2. Miktar/litre/kayıp/verim/lot | Kısmi / Sonra | C volume_l, last_lot_id, last_fill_line_id; Y T2.7 PackagingRun Aşama 6; tam verim/kayıp akışı açık. |
| 3. Partide birden fazla kap türü | Kısmi | C kap türleri ve fill line; tek partide birleşik paketleme ekranı doğrulanmadı. |
| 4. Priming/keg/BBT/cask rehberi | Kısmi | Y T1.4 karbonasyon, T1.8 spunding; BBT/cask rehber akışı açık. |
| 5. Ambalaj malzemesi/dara ağırlığı | Belirsiz | C package type ve volume; rapor alanları doğrulanmadı. |
| 6. CIP kimyasalı/konsantrasyon/sıcaklık/süre/doğrulama | Sonra | Y T2.7 CleaningRecord Aşama 6; alan ve akış açık. |
| 7. Tank temizlik durumu ve son kayıt | Sonra | Y T2.7 CleaningRecord; C kap status clean/dirty ayrı kapsam. |
| 8. Temiz olmayan tank atama uyarısı | Sonra | Y T2.7 CleaningRecord/Occupancy; uyarı doğrulanmadı. |
| 9. Spunding/zorlamalı karbonasyon planı | Kısmi | Y T1.8/T1.17 spunding, T1.4 karbonasyon; planlama ekranı açık. |
| 10. UK cask/finings hesabı | Belirsiz | C cask kap türü; Y T1.4 karbonasyon; finings ve UK özel yöntem doğrulanmadı. |
| 11. Ülkeye özgü vergi/rapor şablonu | Kısmi | Y T1.8/T2.8 vergi yöntemi, T2.7 veri tabloları; ülke şablonları doğrulanmadı. |
| 12. TTB/HMRC/ATO/Zoll/TR rapor kapsamı | Belirsiz | Y T2.8 genel yöntem; beş yargı alanı için güncel veri ve rapor onayı gerekli. |
| 13. ABV/Plato vergi | Kısmi | Y T2.8 yöntem zinciri ve T1.17 LPA; her ülke için Plato/ABV girdisi ve oran doğrulanmadı. |
| 14. ABV/lot/alerjen/besin etiketi | Kısmi | C QR/seri/ölçü etiketi, ASCII sınırı; Y T1.8 etiket enerjisi; zorunlu mevzuat alanları doğrulanmadı. |
| 15. Depozito/EPR | Belirsiz | Y T2.7 PackagingRun/vergi tabloları; EPR/depozito raporu kanıtı yok. |

#### analytics-reports (8)

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. Plan/gerçek ve tadım notu | Kısmi | Y T2.22 summary; tadım notu açık. |
| 2. Aynı reçeteden partileri karşılaştırma | Belirsiz | Y T2.21 recipe/version compare, T2.22 summary; batch compare ayrı. |
| 3. Yoğunluk/verim/tadım eğilimi | Belirsiz | Y T2.22 measurement ve T2.40 efficiency; trend ekranı açık. |
| 4. Demhane/dönüşüm/süzme verimi | Kısmi | Y T2.38/T2.40 verim ayrımı ve T1.17 süzme hesabı; rapor ekranı açık. |
| 5. Demlemeden paketlemeye hacim kaybı | Belirsiz | Y T2.22 actual, T2.7 PackagingRun Aşama 6; zincir raporu açık. |
| 6. FIFO maliyet/litre | Belirsiz | Y T2.23 lot/movement; FIFO tüketim maliyet raporu değildir. |
| 7. Tank kullanım/çıktı/pano KPI | Sonra / Belirsiz | Y T2.7 Occupancy/PackagingRun, Aşama 6; KPI raporu açık. |
| 8. Malzeme lotu–paketleme/recall | Kısmi | C last_lot_id/last_fill_line_id; Y K2 recall, T2.23 stock; bütün malzeme zinciri açık. |

**Öneri:** İşletme kalite, tank, CIP ve paketleme raporlaması için veri modelini işleyen API ve ekran kanıtı ile ayır. Vergi hesap motorunun bulunması, hiçbir ülke için mevzuat uyumluluğunun onayı değildir. Pazarlamada mevzuat raporu veya HACCP uyumluluğu vaat etme.

Bu iki bölüm 108 yeni maddeyi sınıflandırır. Toplam 225/256 katalog maddesi incelendi. Kalan 31 madde platform-security-data; ayrıca özellik dışı sayfalar, doğrudan motor/istemci kanıtı ve raporun sonuç bölümü açık.


### 3.9 Madde bazında kanıt — platform-security-data (31)

Kaynak: Y ve A (§3.7), [web index](../../web/index.html), [iOS project](../../ios/project.yml), [engine.rs](../../sunucu/crates/api/src/engine.rs). Güvenlik için test veya kodun varlığı üretim ortamının güvenlik onayı değildir. Y'nin 4 iOS aşaması cihaz testini ayrıca gerektirir.

| Madde | Durum | Kanıt / eksik kapsam |
|---|---|---|
| 1. Tam özellikli iPad SwiftUI | Kısmi / Sonra | Y T0.6 SwiftUI iskeleti ve Aşama 4 cihaz testi; tam özellik kapsamı doğrulanmadı. |
| 2. iPhone seçili akışlar, iPad/web tasarım | Kısmi / Sonra | Y Aşama 4 iPhone ekran sınırı, T2.22/23/24 API; tüm istemci akışları açık. |
| 3. Tam özellikli React/TypeScript web | Kısmi | web/index.html ve G5 markalama; tüm özelliklerin tarayıcı testi doğrulanmadı. |
| 4. Apple Watch desteklenmez | Kapsam dışı | §3.3 ürün sınırı; destek iddiası değil. |
| 5. Android ve ayrı masaüstü uygulamaları yok | Kapsam dışı | §3.3 ürün sınırı; destek iddiası değil. |
| 6. Rust motoru sunucuda, istemcide formül yok | Var (mimari) | E gRPC istemcisi, sunucu/CLAUDE.md engine/engine-service ve AGENTS.md istemci yasağı; tüm istemci kaynakları ayrıca taranmalı. |
| 7. Web/Apple ortak API ve model | Kısmi | Y T2.10 OpenAPI, T2.17 ortak katalog üretimi TS/Swift; iki istemcinin tüm uçları doğrulanmadı. |
| 8. Sınırlı çevrimdışı demleme paketi | Var (API) / Kısmi | A T2.22 imzalı paket, Y T2.22 süre/hedef/zamanlayıcı; çevrimdışı cihaz testi açık. |
| 9. Genel offline yok, ölçüm kuyruğu | Kısmi | Y T2.22 tekrar güvenli UUID ve paket ID, A T2.22; bağlantı sonrası istemci kuyruğu doğrulanmadı. |
| 10. Sürümlü sonuçlar ve değişmez tarif/parti referansı | Var (API) | E engine_version, A T2.21 immutable publish, T2.22 onaylı sürümden parti. |
| 11. Apple/Google/e-posta giriş, parola yok | Kısmi | Y T2.11 tek kullanımlık e-posta, JWKS; A auth; tüm istemci seçenekleri ve parola yolu yokluğu ayrıca doğrulanmalı. |
| 12. Passkey, oturum ve uzaktan kapatma | Var (API) | A T2.11/12 /me/sessions ve /me/passkeys; Y T2.11 her yerden çıkış. |
| 13. İzolasyon, izin, yalnız eklemeli audit | Var (tasarım/API) | Y T2.5 RLS, T2.13 matris, T2.14 audit; A db transaction. Üretim konfigürasyonu doğrulanmadı. |
| 14. Şifreli depolama, dosya, süreli destek | Kısmi | A T2.18 signed links ve T2.30 72h grant; depolama şifrelemesi üretim kanıtı yok. |
| 15. Veri taşınabilirliği ve hesap silme | Kısmi | Y T2.26 export, T2.31 silme/ZIP; tüm veri kapsamı ve gerçek kullanıcı akışı açık. |
| 16. Aranabilir yardım ve destek kutusu | Kısmi | A T2.29 support.rs; yardım araması doğrulanmadı. |
| 17. Müşteriye açık talep geçmişi ve yanıt | Var (API) | A support.rs, yalnız customer görünür mesajlar ve kendi talepleri. |
| 18. Gerekçeli süreli destek erişimi/audit | Var (API) | A support_access.rs, internal.rs, 72h grant, reason/audit. |
| 19. Ayrı dahili destek çalışma alanı | Var (API) / Kısmi | A internal.rs, public gateway dışında; Y T2.32 ağ testi. Dahili UI doğrulanmadı. |
| 20. Sistem durumu ve destek tanılaması | Kısmi | A /healthz, /readyz, /v1/version; müşteriye açık durum ve tanılama ekranı kanıtı yok. |
| 21. Rehberli kurulum, mod/bölge/ekipman | Kısmi | Y T2.11 mod/bölge, T2.20 equipment wizard; birleşik UI doğrulanmadı. |
| 22. Genel arama dört kayıt türü | Var (API) | A search.rs /search, recipes/batches/ingredients/stock lots, T2.27. |
| 23. Bölgesel birimler/sayı/tarih/EN/TR | Kısmi | Y T2.17 ortak katalog, T2.38 birim sabitleri; tüm yerel biçimler ve UI doğrulanmadı. |
| 24. Tema/görünüm/bildirim/ekipman/hesap/stil ayarı | Kısmi | Y T2.20 settings, T2.24 preferences, T2.19 style guides; tema ve tüm ekranlar açık. |
| 25. Abonelik ve hak | Var (API) / Sonra | A subscription.rs, Y P1/B2/B3; B5 web ve B6 iOS akışları ayrıca doğrulanmalı. |
| 26. Hesap bağlama, oturum, export/silme | Var (API) / Kısmi | A T2.11 identities/sessions; Y T2.31 export/silme; tüm istemci akışı açık. |
| 27. Live Activity, Dynamic Island, widget, bildirim, tarama | Kısmi / Sonra | Y Aşama 4 Live Activity, T2.18 tarama uçları, T2.24 fake APNs; iOS cihaz akışları açık. |
| 28. Siri/Kısayollar | Sonra / Belirsiz | Y K4 App Intents kapsamı; tüm Siri işlevleri doğrulanmadı. |
| 29. Watch/Android/ayrı masaüstü kapsam dışı | Kapsam dışı | §3.3 ürün sınırı, 4 ve 5 ile aynı; mevcut özellik iddiası değildir. |
| 30. Face ID/PIN, paylaşılan PIN, yönetici passkey | Kısmi | A T2.12 shared_device.rs, pin.rs, passkey.rs; yerel Face ID ve uygulama kilidi doğrulanmadı. |
| 31. Şifreli yedekleme, taşınabilirlik, destek geçmişi | Kısmi | Y T2.26/T2.31 export, A T2.30 support history; üretim yedekleme/şifreleme kanıtı açık. |

### 3.10 Katalog denetimi özeti ve kaynak sınırları

16 rota, her dilde 52 bölüm ve 256 madde: tüm 256 karşılıklı katalog maddesi ilk kez madde bazında sınıflandırıldı. EN/TR bölüm sırası eşleşmesi çeviri doğruluğu kanıtı değildir. Şimdilik yalnız API, mimari ve tarihsel iş kayıtları düzeyinde kanıt var; doğrudan kodu okunmayan alanlar kısmi veya belirsiz bırakıldı. Belirsiz bir işlevi yok saymak veya sonraya kesin atamak doğru değildir. T2.7 gibi açık sonraki aşama kaydı olanlarda Sonra etiketi kullanıldı. Kapsam dışı satırları (Watch/Android/masaüstü ve cihaz kontrolü) özellik vaadi değildir.

Y T2.26, BeerXML/BeerJSON/CSV/JSON/ZIP dışa aktarma kapsamını ayrıca belgeler; §3.6 madde 1 ve 16 için bu ek tarihsel kanıt mevcut, gerçek worker çıktısı ve istemci henüz incelenmedi. T2.28 eski tek aylık deneme kaydı güncel ürün kuralı değildir; API envanteri Ev 3 ay, İşletme 1 ay der. Fiyat ve ödeme akışının yayınlanabilirliği bu raporla onaylanmaz.

**Kalan doğrulama:** özellik dışı sayfalar (ana sayfa, segmentler, fiyatlandırma, güvenlik, teknik yaklaşım, yardım/SSS ve diğer yayımlanan rotalar), logo ve iOS cihaz kanıtı, gerekli yerlerde doğrudan istemci/motor kaynakları ve sonuç tablosu. Taslak henüz kapanış ölçütünü karşılamıyor.


## 4. Özellik kataloğu dışındaki sayfalar (Kasım 2026 kaydı)

### 4.1 Hedef kitle, fiyatlandırma ve plan seçimi (EN)

| Rota ve kaynak | İddia / kanıt | Öneri |
|---|---|---|
| [Homebrewers](../../marketing-site/src/pages/homebrewers.astro) — reçete, malzeme, su, hesap, demleme ve fermentasyon | Kısmi: T2.21 reçete, T2.16 motor, T2.22 parti, T2.25 cihaz API'si; §3.4–3.9. Altı adımın istemci akışı ve tadım notları doğrulanmadı. | Yalnız doğrulanmış akışları yayınla; planlanan işlevi mevcut özellik gibi gösterme. |
| Homebrewers — import/export SSS | Metin her ikisini roadmap olarak gösteriyor. T2.26 API üç içe aktarma biçimini ve export işini belgeliyor; istemci ve BSMX doğrulaması açık. | API'de mevcut olanla kullanıcıya sunulan akışı ayır; desteklenmeyen biçimleri listeleme. |
| [Breweries](../../marketing-site/src/pages/breweries.astro) — reçete, plan, gerçek üretim kaydı | Kısmi: T2.21 ve T2.22 sürüm, takvim, ölçüm ve sapma; ekip UI ve tank çizelgesi tam doğrulanmadı. | Kanıtı reçete sürümü ve parti kaydı ile sınırla. |
| Breweries — lot, tank transferi, kalite/release | Kısmi / sonra: T2.23 stok, K2 kap/lot API; §3.8 üretim, kalite ve paketleme tabloları. Tam malzeme zinciri ve laboratuvar serbest bırakma doğrulanmadı. | Uçtan uca izlenebilirlik veya kalite onayı vaat etme. |
| Breweries — roller, izinler, onay, API/webhook, ERP sınırı | T2.13 izin API'si var; onay kuyruğu kısmi. Sayfa kamu API/webhook'un mevcut olmadığını açıkça söyler. ERP, satış, dağıtım, CRM ve muhasebe kapsam dışı. | İç API ile kamu API'sini karıştırma; kapsam dışı sınırları koru. |
| [Pricing](../../marketing-site/src/pages/pricing.astro) — 1 ev kullanıcısı; 5/10/15/20 işletme kullanıcısı; 3 ay/1 ay deneme | T2.28 abonelik API'si ve §3.9 madde 25; fiyat sayfası denemelerin aktif olmadığını belirtir. Koltuk satış akışı doğrulanmadı. | Aktif abonelik veya deneme başlatma iddiası kullanma; yayın şartlarını ticari onaya bağla. |
| Pricing — %0/15/25/35 indirim, 20+ özel teklif | Metinde öneri olarak geçiyor; ticari onay, para birimi, vergi ve ödeme koşulları açık. | Onaysız indirimleri ve teklif vaatlerini yayın kapsamından çıkar. |
| [Get started](../../marketing-site/src/pages/get-started.astro) — dört adımlı plan seçici | Kaynakta audience/seats/term için tarayıcı içi state, özet, radio ve geri/ileri düğmeleri var. Sayfa hesap, deneme, ödeme veya teklif talebi oluşturmadığını açıkça belirtir. | Bu akışı satın alma veya kayıt değil, plan önizlemesi olarak tanımla; seçici metnindeki kesin indirim ifadesini onaylanmamış koşullarla eşleştir. |

Bu bölüm EN kaynaklarından ilk denetimdir. TR karşılıkları, ana sayfa, karşılaştırma, teknik ilkeler, modüller ve SSS ayrıca incelenecek. Gerçek tarayıcı/cihaz testi yapılmadı.


### 4.2 Türkçe hedef kitle, fiyatlandırma ve plan seçimi

| Rota ve kaynak | İddia / kanıt | Öneri |
|---|---|---|
| [Ev biracıları](../../marketing-site/src/pages/tr/homebrewers.astro) — altı adım ve kayıt döngüsü | T2.21 reçete sürümü, T2.16 motor, T2.22 ölçüm ve T2.25 cihaz API'si; §3.4–3.9. Tadım, cihaz ve bütün istemci akışı açık. SSS hesapların kullanıma sunulmadığını belirtir; örnek zaman çizelgesi gerçek kullanıcı kaydı değildir. | Doğrulanmış hesap ve kayıt işlevleri ile örnek çizimleri ayır. |
| Ev biracıları — Tilt, iSpindel, RAPT, TiltBridge, Pitch | §3.6: T2.25 cihaz altyapısı; marka/protokol uyumluluğu ve dış webhook doğrulanmadı. | Marka bağlantısı vaat etme; yalnız test edilmiş bağlantı yollarını göster. |
| Ev biracıları — BeerXML, BeerJSON, BSMX, Brewfather, Brewer's Friend | §3.6: T2.26 üç içe aktarma biçimi ve export işi; bütün yönler ve diğer biçimler doğrulanmadı. | Her biçim için doğrulanmış yönü belirt; yol haritasını mevcut işlev listesine dönüştürme. |
| [Bira üreticileri](../../marketing-site/src/pages/tr/breweries.astro) — reçete, plan, fiili değer, fermentasyon, kalite | T2.21/22 sürüm, takvim ve parti API'si; T2.23 stok, K2 kap/lot; §3.8. Tank çizelgesi, laboratuvar ve serbest bırakma akışları açık. | Üretim kaydı ile tam kalite ve tank akışlarını ayır. |
| Bira üreticileri — baş biracı, operatör, kalite rolü; onay kuyrukları | T2.13 izinler mevcut; üç rolün tam ekran akışları ve onay kuyruğu doğrulanmadı. SSS bunları planlanan tasarım olarak niteler. | Rol erişimini test edilmiş izinlerle sınırla. |
| Bira üreticileri — API/webhook ve ERP sınırı | SSS kamu API'si ve webhook'un kullanıma sunulmadığını açıkça belirtir. ERP, CRM, muhasebe, satış, dağıtım ve müşterideki fıçı/depozito kapsam dışı. | İç API varlığını kamu entegrasyonu olarak sunma; kapsam sınırını koru. |
| [Planlar ve fiyatlandırma](../../marketing-site/src/pages/tr/pricing.astro) — kullanıcı sayısı, deneme, dönemler | T2.28 abonelik API'si; Ev 1, İşletme 5/10/15/20; 3/1 ay deneme önizlemede etkin değil. %0/15/25/35 öneri; para birimi, KDV ve çok yıllı koşullar onaylanmamış. | Ticari onay olmadan kesin indirim veya aktif ödeme/deneme iddiası kullanma. |
| [Plan yapılandırma](../../marketing-site/src/pages/tr/get-started.astro) — dört adım, kullanıcı, dönem, özet | Kaynakta radio ve tarayıcı içi state var. Hesap, abonelik ve teklif oluşturmaz; kart verisi toplanmaz. Adım 3 indirimleri kesin ifade ederken fiyat sayfası bunları öneri olarak tanımlar. | Her iki dilde aynı koşullu indirim metnini kullan; akışı satın alma değil plan önizlemesi olarak tanımla. |

EN ve TR bu dört rota için işlev ve ticari sınırlar açısından büyük ölçüde eşleşiyor. Her iki dilde de doğrulanmamış özellikleri kullanıcıya yönelik emir cümleleriyle anlatma ve önerilen indirimleri kesin değer gibi gösterme riski var. Metin değişikliği bu raporun kapsamı dışındadır. Gerçek tarayıcı veya cihaz testi yapılmadı.


### 4.3 Ana sayfa (EN ve TR)

Kaynaklar: [EN ana sayfa](../../marketing-site/src/pages/index.astro), [TR ana sayfa](../../marketing-site/src/pages/tr/index.astro). İki rota aynı dört adımlı örneği ve aynı özellik grubu seçim mantığını kullanır.

| İddia veya anlatım | Durum ve kanıt | Öneri |
|---|---|---|
| Reçete hedefi, demleme ölçümü ve parti kaydı birlikte izlenir | Kısmi: T2.21 reçete sürümü, T2.22 [batches.rs](../../sunucu/crates/api/src/batches.rs) ve [brew_day.rs](../../sunucu/crates/api/src/brew_day.rs); §3.1. İstemcide tek akış doğrulanmadı. | Kanıtlanmış kayıtları anlat; uçtan uca hazır iş akışı iddiası kullanma. |
| Örnek 500 L hedef, 490 L aktarım, ikinci gün 19 °C ve parti karşılaştırması | T2.22 hedef ve ölçüm verisi; dört adım örnektir, gerçek müşteri verisi değildir. | Örnek niteliğini koru; otomatik karşılaştırma ekranı doğrulanmadan vaat etme. |
| Hesapların net terminolojisi, tutarlı birimler ve sonuç açıklaması | T2.16 [engine.rs](../../sunucu/crates/api/src/engine.rs), §3.5 hesap kataloğu. Tüm hesapların açıklama arayüzü doğrulanmadı. | Motor ve açıklama ekranı kanıtını ayır. |
| İşletme üretim, kalite, malzeme ve paketleme alanları | T2.22 parti, T2.23 stok ve K2 kap API'si; §3.8. Kalite ve tam istemci zinciri açık. | Katalogdaki doğrulanmış maddelerle sınırla. |
| Ev biracısı reçete, hesaplama ve günlük akışı | T2.21, T2.16, T2.22; §3.4–3.6. Tam istemci akışı açık. | Mevcut ve belirsiz işlevleri ayır. |
| Planları inceleme ve karşılaştırma | Ana sayfa yalnız pricing/compare bağlantıları verir; §4.1–4.2. Aktif ödeme kanıtı değil. | Bağlantıyı plan karşılaştırması olarak tut. |

**Metin uyumsuzluğu:** iki ana sayfanın meta açıklaması ve hero metni doğrudan geliştirme sürecini belirtir; örnek, ürün derinliği ve plan CTA bölümlerinde de planlanan kapsam anlatılır. TR ürün derinliği metni EN'deki planlanan nitelemesini kaldırmıştır. Sahip kararındaki mevcut işlev odaklı yayın yaklaşımıyla hizalanmalı; yalnız planlanan veya belirsiz işlevler çıkarılmalı, geliştirme durumunu gizlemek için mevcut olmayan işlevler kesin ifadeyle sunulmamalı. ProductScreens bileşenindeki görseller ayrı kaynak denetimi gerektirir.



### 4.4 Karşılaştırma ve nasıl çalışır (EN/TR)

Kaynaklar: [EN karşılaştırma](../../marketing-site/src/pages/compare.astro), [TR karşılaştırma](../../marketing-site/src/pages/tr/compare.astro), [EN iş akışı](../../marketing-site/src/pages/how-it-works.astro), [TR iş akışı](../../marketing-site/src/pages/tr/how-it-works.astro).

| İddia | Durum ve kanıt | Öneri |
|---|---|---|
| Ev 1 kullanıcı, işletme 5+ kullanıcı | T2.13 üyelik/izin; T2.28 abonelik API'si; §4.1–4.2. Satış ve koltuk satın alma akışı doğrulanmadı. | Plan kapsamı ile aktif satın alma olanağını ayır. |
| Özellik karşılaştırmasında modül aşamalarına göre kapsam | Her iki sayfada stageFor, features ve modules veri dosyalarına dayanır. Bu mantık sunucudan canlı hak veya özellik durumu okumaz. EN açıklaması etiketlerin mevcut kullanılabilirlik anlamına gelmediğini belirtir; TR eşdeğer açıklama göstermez. | Modül etiketlerini gerçek haklarla eşleştir; yalnız doğrulanmış kapsamı yayınla. |
| Ev iş akışı: reçete, stil, malzeme, ekipman ve parti büyüklüğü | T2.21 recipes.rs, recipe_org.rs; §3.4. Her girdinin UI doğrulaması açık. | Reçete sürümü ve hedef verisiyle sınırla. |
| Ev: su, mayşe, maya ve yöntem/varsayımlarla hesaplama | T2.16 engine.rs; §3.5 ve §3.7. Açıklamalı hesap arayüzü tam doğrulanmadı. | Motor sonuçlarıyla istemci açıklama işlevini ayır. |
| Ev: plan/fiili süre, miktar, sıcaklık, gözlem ve sonraki reçete için tadım | T2.22 batches.rs ve brew_day.rs; §3.2. Tadım ve bütün parti inceleme UI'si açık. | Doğrulanmış kayıtları anlat, tadım/analiz vaat etme. |
| Ev: salt okunur cihaz girdisi, kaynak, birim, zaman damgası | T2.25 devices.rs, §3.6; iki dilde de cihaz özelliği doğrulamaya bağlı olarak ifade edilir. Marka ve uçtan uca akış açık. | Test edilmiş cihaz ve protokolü ayır; uzaktan kontrol kapsam dışı. |
| İşletme: reçete sürümü, görev ve ekipman planı | T2.21, T2.22 takvim ve geriye planlama; §3.1. Kapasite ve ekipman çizelgelemesinin bütün UI akışı doğrulanmadı. | Takvim ve sürüm kaydıyla sınırlı ifade. |
| İşletme: fiili ölçüm, operatör notu, tank gözlemi ve sapma | T2.22 batches.rs, brew_day.rs; §3.2. Tank olaylarının bütün istemci akışı açık. | Kayıt API'si ile tam operasyon iş akışını ayır. |
| İşletme: kalite/laboratuvar, lot ilişkisi, yöntem, kaynak ve operatör | T2.23 stock.rs, K2 containers.rs, T2.22 ölçümler; §3.8. Kalite sonuçları ve tam lot zinciri doğrulanmadı. | Uçtan uca kalite ve izlenebilirlik iddiası kullanma. |
| ERP, satış, CRM, muhasebe, sevkiyat, müşteri fıçısı ve depozito kapsam dışı | EN/TR how-it-works metninde açık ürün sınırı; §4.1–4.2 ile uyumlu. | Sınırı koru; tesis içi kap/lot takibini müşteri fıçısı takibiyle karıştırma. |

**Dil tutarsızlığı:** EN compare sayfası planlanan sürüm sırasını ve mevcut olmayan kapsamı açıklar; TR sayfası bu uyarıyı göstermez. EN how-it-works başlıklarında ve girişinde planlanan iş akışı belirtilir; TR giriş ve bölüm başlıkları doğrudan ürün akışını anlatır (cihaz istisnası iki dilde de koşulludur). Her iki dilde aynı doğrulanmış kapsamı kullan; yol haritası etiketlerini kaldırırken mevcut olmayan işlevi kesin iddiaya dönüştürme. Modül verisinin tek tek doğrulanması ayrı bölüme bırakılmıştır.



### 4.5 Teknik ilkeler ve SSS (EN/TR)

Kaynaklar: [EN teknik ilkeler](../../marketing-site/src/pages/technical-principles.astro), [TR teknik ilkeler](../../marketing-site/src/pages/tr/technical-principles.astro), [EN SSS](../../marketing-site/src/pages/faq.astro), [TR SSS](../../marketing-site/src/pages/tr/faq.astro).

| İddia veya ilke | Durum ve kanıt | Öneri |
|---|---|---|
| Yöntem, girdi, birim, varsayım, örnek ve sınırlama görünür olmalı | Tasarım ilkesi; T2.16 engine.rs motor sürümü ve sonuç kaydını belgeler. §3.5. Her hesap için açıklama UI kanıtı açık. | İlkeyi mevcut ekran özelliği olarak sunma; yöntem bazında kanıt göster. |
| Metrik, US customary, Imperial ve bölgesel gösterim | Tasarım ilkesi; §3.5 birim ve dönüşüm maddeleri. İki istemcinin tüm birim dönüşümleri henüz doğrulanmadı. | Doğrulanmış birimler ile desteklenmeyen birimleri ayır. |
| Hedef ve fiili ölçüm ayrımı | T2.21 recipes.rs ve T2.22 batches.rs, brew_day.rs; §3.2. | Kaynak kayıtları belirt; UI doğrulaması ayrı. |
| Elle, kağıttan ve cihazdan ölçüm, kaynak ve bağlam | T2.18 files.rs, T2.22 ölçüm ve T2.25 devices.rs. OCR ve bağlı cihaz UI akışları açık. | Desteklenen giriş ve kaynak alanlarını tek tek doğrula. |
| Referans vaka, gerçek veri, tolerans, yöntem sürümü ve inceleyen kişi | Teknik sayfanın yayın öncesi kontrol listesi, test veya sertifikasyon sonucu değildir. T2.16 motor sürümü; formül test vektörleri ve gerçek veri kapsamı ayrıca incelenmeli. | Doğrulama kaydı olmayan hesaplama için doğrulanmış sonuç iddiası kullanma. |
| Tahminler reçete, ekipman veya süreç ayarını sessizce değiştirmez | Tasarım ilkesi; T2.21 reçete sürümü ve ölçek önizlemesi, §3.4; cihaz kontrolü ürün kapsamı dışında. Tüm yazma yolları bu incelemede test edilmedi. | Mimari niyet ile doğrulanmış davranışı ayır. |
| SSS: mevcut gelişim aşaması ve ev/işletme ayrımı | İki dilde SSS yanıtları planlanan kapsamı açıklar. TR'de ek GRISTORA nedir sorusu var. §4.1–4.4 kanıtları geçerli. | Kullanıcı kararı doğrultusunda yalnız doğrulanmış özellikleri yayımla; gerçek olmayan kullanılabilirlik iddiası oluşturma. |
| SSS: plan önizlemesi hesap, deneme, ödeme oluşturmaz | §4.1–4.2: get-started kaynak kodu ve metni. | Plan seçiciyi aktif satış/abonelik akışından ayır. |
| SSS: ERP, satış, sipariş, sevkiyat, müşterideki fıçı ve depozito, CRM, muhasebe | Açık kapsam dışı; iki dil eşleşiyor. §4.4. | Kapsam sınırını koru. |
| SSS: Business açık API/webhook; Tilt, iSpindel, RAPT ve köprüler | İki dilde henüz kamuya açık olmadıkları belirtilir. T2.25 cihaz API'si; §3.6. Kamu API ve marka entegrasyonu kanıtı yok. | İç API ile müşteriye açık API'yi ayır; doğrulanmamış cihaz/marka iddialarını çıkar. |
| SSS: Ev tek kullanıcı, Business beşerli gruplar 20'ye kadar, 3/1 ay deneme ve indirim | §4.1–4.2; T2.28 abonelik API'si, #427 açık. Fiyat, ticari onay ve aktif deneme/ödeme ayrı konular. | Kesin fiyat, aktif ücretsiz plan veya deneme iddiası kullanma. |

Teknik ilkelerin altı maddesi iki dilde eşleşiyor; bunlar uygulama sertifikası değil, tasarım ve yayın standardıdır. EN SSS sekiz, TR dokuz soru içerir; ek TR sorusu ürün tanımıdır. SSS yanıtları FAQPage yapılandırılmış verisine de taşınır. Dolayısıyla metin güncellemesi yapılırsa meta açıklamalar ve yapılandırılmış veri de aynı doğrulanmış kapsamı yansıtmalıdır. Uygulama ve pazarlama koduna bu rapor kapsamında müdahale edilmedi.

### 4.6 Dokuz pazarlama modülü ve gerçek erişim modeli (28 Kasım 2026)

Kaynaklar: [pazarlama modül verisi](../../marketing-site/src/data/modules.ts) (blob `05c1e0b`), [TR modül adları](../../marketing-site/src/data/modules.tr.ts) (`46e7b18`), [API modül kaydı](../../sunucu/crates/api/src/modules.rs) (`ce549fe`). `PRODUCT_MODULES`, `MODULE_KEY_MAP` ve `module_access_for_plan` doğrudan incelendi. Kaynakta sekiz ürün modülü var; pazarlama dokuz modül gösteriyor. Bir modülün erişim kaydında bulunması, bütün tanıtım maddelerinin tamamlandığını göstermez.

| Pazarlama modülü | Sunucu erişim tanımı (Ev / İşletme) | Kanıt ve sınır | Düzeltme önerisi |
|---|---|---|---|
| Core | Full / Full, ücretsiz | recipes, recipe_org, batches, brew_day, tools, notifications, import-export Core'a eşlenir. §3.1–3.3. | Tamamlanmış alt işlevleri ayrı doğrula; bütün içe aktarma formatlarını kapsama alma. |
| Devices | Full / Full, ücretsiz | devices API kaydı mevcut. §3.6. | Marka uyumluluğunu ve sensör kapsamını doğrulama olmadan ilan etme. |
| Stock | Full / Full, ücretsiz | stock API kaydı; kod yorumunda işlem düzeyinde Ev/İşletme ayrımı henüz uygulanmadığı açık. | Pazarlamadaki basitleştirilmiş Ev / tam İşletme ayrımını aktif yetki kontrolü sanma. |
| Production | Disabled / ücretli Full, aksi halde ReadOnly | containers ve vessels yolları Production'a eşlenir; batches ve brew_day Core'dadır. | Parti kaydıyla ücretli tank ve kap işlevlerini ayır; tam transfer/çizelgeleme işlevi ayrı kanıt ister. |
| Quality | Disabled / ücretli Full, aksi halde ReadOnly | Erişim tanımı var; MODULE_KEY_MAP'te Quality'ye eşlenen ayrı API modülü yok. | Laboratuvar, CIP, serbest bırakma ve geri çağırma kapsamının her birini ayrı kaynakla doğrula. |
| Cost & reports | Disabled / ücretli Full, aksi halde ReadOnly | Sunucu kimliği cost_reports; pazarlama Ev için Simplified gösteriyor. Ayrı API modülü eşlemesi yok. | **Uyumsuzluk:** Ev maliyetini etkin Cost & reports modülü gibi sunma. Reçete maliyetinin Core içindeki kanıtını ayrı doğrula. |
| Tax & compliance | Disabled / ücretli Full, aksi halde ReadOnly | Sunucu kimliği tax_compliance; ayrı API modülü eşlemesi yok. | TTB/HMRC, beyan, saklama ve mevzuat uyumu için doğrudan işlev ve mevzuat kanıtı gerekir. |
| Team | Disabled / ücretli Full, aksi halde ReadOnly | access ve shared-devices API kayıtları; davet kabulü Core istisnasıdır. | Yetki, ortak cihaz ve onay akışlarının kapsamını ayrı belirt. |
| Connections | Ürün modülü kaydında yok | Pazarlamada ikinci sürüm; MCP ve açık API. | Katalog ile erişim kaydı farklıdır; kaynak ikinci sürüm olarak açıkça niteler. Etkin modül veya kullanılabilir MCP/açık API olarak tanıtma. |

Erişim durumu çalışma alanı modu, ücretli hak ve plan ile belirlenir. Plan Business modülünü kapsamıyorsa ücretli hak tek başına yazmayı açmaz. Export işlemleri ayrı istisna taşır. Bu tablo sunucu kodu denetimidir; gerçek kullanıcı abonelik durumu, çalışan ödeme akışı veya dağıtım kanıtı değildir.

**Yayın sınırı:** [41 — claims guardrails](../../web-stratejisi/41-gristora-public-marketing-claims-guardrails.md) başındaki 16 Kasım sahip kararı eski olgunluk uyarısı kuralından üstündür. Uyarı kaldırmak için doğrulanmamış maddeyi şimdiki zamana çevirmek yerine yayın kapsamından çıkar. Modül sayısı ve Ev maliyet kapsamı için ürün kanıtına göre metin düzeltmesi önerilir; bu rapor uygulama veya pazarlama kodunu değiştirmez.
