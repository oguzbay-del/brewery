# 54 · Kendi yapay zekâ ajanını bağla: kullanıcı deneyimi ve sitedeki yeri

**Tarih:** 22 Aralık 2026 · **Durum:** Bölüm 2 (özellik sayfası) onaylandı (Oğuz, 22 Aralık 2026); Bölüm 1.3 karar bekliyor · **Dayanak:** plan › Kendi ajanını bağla (MCP), `adr/0015-mcp-ve-oauth.md`, belge 41 (iddia sınırları)

**Tek cümle:** Kullanıcı zaten kullandığı yapay zekâ asistanına bira kayıtlarını açar; asistan okur ve taslak hazırlar, hesabı GRISTORA yapar, kararı kullanıcı verir.

## Bölüm 1: Uygulamadaki deneyim

### 1.1 Bir kullanıcının ilk günü

Deniz evde bira yapıyor ve her gün bir yapay zekâ asistanı kullanıyor.

1. **Adresi alır.** GRISTORA'da Ayarlar › Bağlı uygulamalar'ı açar. "Yapay zekâ ajanını bağla" kutusundaki adresi kopyalar.
2. **Asistanına yapıştırır.** Asistanının bağlantı ayarlarına adresi ekler.
3. **İzin verir.** Tarayıcıda GRISTORA'nın onay sayfası açılır. Çalışma alanını seçer. Okuma izinleri işaretli gelir; yazma izinlerini ve maliyeti isterse kendisi işaretler.
4. **Sorar.** "Son üç IPA'mda hedef FG'yi neden tutturamadım?" Asistan partileri ve ölçümleri okur, karşılaştırır.
5. **Taslak ister.** "Bunu 40 litreye ölçekle, taslak olarak kaydet." Sayıları hesap motoru üretir. Taslak tarif listesinde görünür; Deniz inceler ve kendisi yayımlar.

### 1.2 Ekranlar

| Ekran | Kullanıcı ne görür | Durum |
|---|---|---|
| Onay sayfası (web) | Ajanın adı ve "doğrulanmamış" işareti, bağlanan adres, çalışma alanı seçimi, okuma ve yazma izinleri, ayrı maliyet satırı, "yayımlayamaz, onaylayamaz, silemez" metni | Yazılıyor (M4) |
| Bağlanma kutusu (web) | MCP adresi, kopyala düğmesi, üç adım | Yazılıyor (M4) |
| Bağlı uygulamalar listesi (web, iOS) | Ajan, çalışma alanı, izinler, son kullanım, kaldır | Kodu var |
| İşletme anahtarı | Yönetici ajan bağlantısını bütün çalışma alanı için kapatır | API var, ekran yok |
| Geçmişte "MCP üzerinden" etiketi | Bu kaydı hangi ajan ekledi | Veri tutuluyor, ekran yok |

### 1.3 Yeni fikirler (planda yok, karar ister)

Öncelik sırasıyla:

1. **"Ajandan gelenler" kutusu.** Ajanın açtığı taslaklar ve eklediği ölçümler tek listede durur; kullanıcı açar, düzeltir veya siler. Güveni en çok bu artırır.
2. **Hazır sorular.** Bağlantıdan sonra kopyalanabilir beş örnek: "Bu hafta hangi partiyi ölçmeliyim?", "Stoktakiyle ne yapabilirim?" gibi. Boş sohbet kutusu sorununu çözer.
3. **Tarif ve parti sayfasında "Asistanına sor".** Hazır soruyu kayıt adıyla panoya kopyalar. GRISTORA içinde sohbet penceresi açmaz; biz model çalıştırmayız.

### 1.4 Metin örnekleri

| Yer | Türkçe | İngilizce |
|---|---|---|
| Kutu başlığı | Yapay zekâ ajanını bağla | Connect your AI agent |
| Kutu açıklaması | Kullandığın asistan tariflerini ve partilerini okuyabilir. Neye erişeceğini sen seçersin. | The assistant you already use can read your recipes and batches. You choose what it can access. |
| Sınır metni | Ajan yayımlayamaz, onaylayamaz ve silemez. | The agent can't publish, approve or delete. |
| Ücret notu | Ajanın ücretini kendi sağlayıcına ödersin. | You pay your own AI provider. |

## Bölüm 2: Pazarlama sitesindeki yeri

### 2.1 Bugün

Konu yalnız Modüller sayfasında, "Connections" satırında bir cümleyle geçiyor. Satırın bağlandığı üç özellik sayfası (cihazlar, içe/dışa aktarma, platform) ajandan söz etmiyor. Arayan kişi bir şey bulamıyor.

### 2.2 Öneri: bir ana sayfa, beş kısa yönlendirme

**Ana yer:** yeni özellik sayfası `/features/connect-your-ai-agent/` ve Türkçesi `/tr/features/connect-your-ai-agent/`. Üst menüye eklenmez; menüde zaten sekiz bağlantı var ve bu özellik ürünün ana vaadi değil.

| Yer | Ne konur | Açı |
|---|---|---|
| Ana sayfa | Parti kaydı akışından sonra tek bant: bir soru, bir cevap, bir bağlantı | Kayıtlarına soru sor |
| Homebrewers | Orta bölümde bir kart | Merak ve öğrenme: "Bu parti neden farklı çıktı?" |
| Breweries | Ekip ve yetki bölümünde bir kart | Kontrol: yetkiler, kayıt izi, yöneticinin kapatma anahtarı |
| Modüller | "Connections" satırı yeni sayfaya bağlanır | Kapsam |
| SSS | Üç soru (2.4) | İtirazları karşılar |
| Fiyatlandırma | Ev planı satırı: ücretli planda. Yalnız fiyat sayfası planları yayımladığında | Dürüst kapsam |

Bira üreticileri sitenin birincil hedefi olduğundan onların sayfasında yapay zekâ heyecanı değil denetim öne çıkar.

### 2.3 Özellik sayfasının akışı

1. **Başlık:** "Ask your own AI about your beer" · "Biran hakkında kendi yapay zekâna sor"
   **Alt metin:** "Connect the assistant you already use to your recipes, batches and stock. It reads and drafts. GRISTORA calculates. You decide."
2. **Örnek konuşma:** bir soru, okunan üç parti, sade bir cevap. Rakamlar "örnek" diye işaretlenir.
3. **Neler yapabilir:** okur ve arar; hesaplatır ve ölçekler; taslak, ölçüm ve alışveriş satırı ekler.
4. **Neler yapamaz:** yayımlayamaz, onaylayamaz, silemez, stok hareketi yapamaz. Bu bölüm küçük yazıya itilmez; güveni o kurar.
5. **Nasıl bağlanır:** üç adım ve onay sayfasının gerçek görüntüsü.
6. **İşletmeler için:** role göre yetki, ayrı maliyet izni, kayıt izi, tek anahtarla kapatma.
7. **Çağrı:** Ev ve İşletme sayfalarına iki bağlantı.

### 2.4 SSS

- **GRISTORA'nın kendi yapay zekâsı var mı?** Hayır. Kendi asistanını bağlarsın ve ücretini kendi sağlayıcına ödersin.
- **Ajan tarifimi bozabilir mi?** Yayımlanmış tarifi değiştiremez ve hiçbir şeyi silemez. Yazma izni verirsen taslak ve ölçüm ekleyebilir.
- **Verim nereye gider?** Ajanın okuduğu kayıtlar kendi yapay zekâ sağlayıcına gider ve orada o sağlayıcının koşulları geçerlidir. Bağlantıyı istediğin an kaldırırsın; bu, daha önce okunan veriyi geri almaz.

### 2.5 Yazılmayacaklar

- "Yapay zekâ destekli bira yazılımı", "AI-powered" veya tahmin iddiası. Belge 41 yasaklar; ayrıca doğru değil, modeli biz çalıştırmıyoruz.
- "Claude ve ChatGPT ile çalışır". Gerçek istemcilerle denenmedi. Denenene kadar "MCP destekleyen asistanlar" denir; logo kullanılmaz.
- "Güvenli" veya "onaylı" gibi genel sıfatlar. Bağımsız güvenlik incelemesi (M5) yapılmadı.
- "Şimdi kullanılabilir". Yayın Ev ve İşletme 2. sürümündedir.

### 2.6 Ne zaman

| Adım | Koşul |
|---|---|
| Sayfa taslağı, Modüller bağlantısı ve SSS; "ikinci sürüm için planlandı" diliyle | Bu belgenin onayı |
| Onay sayfasının gerçek görüntüsü | M4 `main`'de |
| Asistan adlarının yazılması | Her adla gerçek bağlantı denemesi |
| "Kullanılabilir" dili ve ana sayfa bandı | M5 kapandı, özellik yayında |

## Kararlar

1. **Özellik sayfası açılır** (Oğuz, 22 Aralık 2026), üst menüye eklenmeden. İşi ChatGPT değil Claude yapar ve birleştirir.
2. **"Ajandan gelenler" kutusu yapılır** (Oğuz, 22 Aralık 2026; iş M6). Ana sayfada durur, yalnız kullanıcının kendi ajanının son 30 günde eklediği taslakları ve ölçümleri gösterir, kayıt yoksa görünmez.
