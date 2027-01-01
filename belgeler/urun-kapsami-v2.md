# GRISTORA ürün kapsamı v2

Sahip onayı: Oğuz, 30 Aralık 2026 (yedi grubun tamamı). Aşağıdaki metin sahibin kapsam belgesidir.
Depoya uyarlama (bu notlar belge metnine üstündür):

- Giriş, roller ve işlem kaydı için mevcut yapı kullanılır; ikinci bir yapı kurulmaz.
- İlk yazım dalgası veritabanı, sunucu ve web'dir. iPad ve iPhone ekranları sonraki dalgadır.
- Bölüm 13'teki açık kararlarda varsayılan uygulanır. Abonelik paketi kararı sahiptedir.
- Bir maddenin burada olması bitmiş olduğu anlamına gelmez; canlı durum GitHub'dadır.

---

Kaynak: gristora-kapsam.md (30 Aralık 2026) ve ürün sahibinin onayladığı ekler. Burada yazan hedef kapsamdır; her maddenin bitmiş olduğu anlamına gelmez.

## İşaretler

- **[EK]**: v2 ile yeni eklendi.
- **[DEĞİŞTİ]**: Mevcut madde değiştirildi.
- **[KALDIRILDI]**: Mevcut madde çıkarıldı.
- İşaretsiz maddeler aynen korunur.
- [E] Ev ve İşletme, [İ] yalnız İşletme.
- "Doğrulanacak": mevcut sistemden veya mevzuattan teyit edilmeli.

## Değişiklik özeti

| Bölüm | Tür | Konu |
|---|---|---|
| 0 | DEĞİŞTİ | Metin artık geliştirici ajana yönelik |
| 1 | DEĞİŞTİ | Konumlandırma ve iPhone görevleri |
| 2.5 | DEĞİŞTİ | Fıçıların müşteride takibi ve depozito |
| 2.8 | DEĞİŞTİ | Yeni roller ve onaylar |
| 2.9 | DEĞİŞTİ | Yeni uyarılar |
| 2.11 | DEĞİŞTİ | Ajan ve API yeni verileri kapsar |
| 2.13 - 2.19 | EK | Yedi yeni modül |
| 3 | DEĞİŞTİ | Ev / İşletme farkına yeni satırlar |
| 4 | DEĞİŞTİ | Satış ve fıçı takibi kapsam içine alındı |
| 5 | DEĞİŞTİ | Yeni kısıtlar |
| 6 | DEĞİŞTİ | "Hafif satın alma" modüle dönüştü |
| 7 - 13 | EK | Yetki, entegrasyon, veri, aşama, test, risk, açık karar |

---

## 0. Senden istenen (geliştirici ajan) [DEĞİŞTİ]

1. Bu dosyanın tamamını oku.
2. Kod yazmadan önce mevcut sistemi incele; "doğrulanacak" maddeleri netleştir.
3. Mevcut bir ekran veya kayıt varsa yenisini açma, onu kullan.
4. Bölüm 10'daki sırayla geliştir. Her aşama kabul testlerini geçmeden sonrakine geçme.
5. Bölüm 4'tekileri yapma. Bölüm 13'teki açık kararlarda varsayılanı uygula ve bunu bildir.
6. Rakip veya mevzuat bilgisi kullanırsan kaynağını ver, doğrulayamadığını "doğrulanacak" diye işaretle.

## 1. Ürün özeti

GRISTORA (gristora.com), bira üretimi için tarif ve üretim uygulaması. Tek uygulama, iki mod:

- **Ev modu:** ev biracısı; sade arayüz, tek kullanıcı.
- **İşletme modu:** küçük bira fabrikası (tipik parti 1 hL – 30 bbl); çok kullanıcı, tank, lot, kalite.

Bira yanında mead, cider ve seltzer tarifleri de var. Diller TR ve EN. Ana rakip Brewfather.

**[DEĞİŞTİ]** Tam ERP ile yarışılmaz. İşletme modunda küçük fabrikanın ihtiyacı kadar satış, dağıtım ve satın alma bulunur. Fatura ve muhasebe yapılmaz.

**Platformlar:** iPad (tam), web (tam), iPhone (görüntüleme, demleme günü, saha işleri). Android ve ayrı Mac uygulaması yok. Apple Watch ileride opsiyonel.
**[DEĞİŞTİ]** iPhone "saha işleri" artık teslimat, fıçı tarama, müşteri ziyareti ve servis kaydını da kapsar.

**Temel ilkeler:** bütün hesaplar sunucudaki tek hesap motorunda (Rust); cihazlar yalnız gösterir. İnternetli çalışır; yalnız demleme günü indirilen paketle çevrimdışı sürer.

## 2. Modüller, ekranlar, özellikler

### 2.1 Çekirdek: Tarif

- **Tarif ve parti listesi** [E]: arama, filtre, klasör, etiket, favori, sütun seçimi.
- **Tarif sihirbazı** [E]: boş, şablon, mevcut tarif veya içe aktarmadan başlama; tür, ekipman, stil, hedefler, malt, hop, maya, su, özet adımları.
- **Tarif editörü** [E]: canlı hesap (OG, FG, ABV, IBU, renk); stil uygunluğu; tarif kontrolü ve tek dokunuşla düzeltme; hedefle ayarlama; taslak otomatik kaydı ve sürümler; tarif maliyeti.
- **Kaynatma programı** [E]: hop eklemeleri zaman çizelgesi, sürükleyerek düzenleme.
- **Su ve mash pH** [E]: su profili, tuzlar, asit, hedef profile eşleştirme.
- **Su analiz raporu girişi** [E].
- **Mash adımları ve maya starter** [E].
- **Fermantasyon profili editörü** [E].
- **Mead, cider, seltzer tarifi** [E].
- **Tarif ölçekleme** [E]: hacim, verim, ekipman.
- **Tarif ve sürüm karşılaştırma** [E].
- **Stil kılavuzu karşılaştırması** [E]: BJCP 2021 ve Brewers Association yan yana.
- **İçe aktarma eşleştirme** [E]: BeerXML, BeerJSON, BeerSmith, Brewfather, Brewer's Friend; malzeme, ekipman, stil eşleştirme.
- **Malzeme detayı** ve **kendi malzemeni ekle** [E].
- **"Nasıl hesaplandı"** [E]: her sonucun açıklaması.

### 2.2 Çekirdek: Demleme ve fermantasyon

- **Parti başlatma** [E]: tarih, ekipman, hacim, tank; stoktan ayırma, eksikleri alışveriş listesine yazma.
- **Demleme günü** [E]: adım adım rehber, sayaçlar, gerçek değer girişi, ikame ve sapma işaretleme, Live Activity, çevrimdışı paket, yazdırılabilir brew sheet.
- **Kâğıt, aktarma ve düzeltme** [E]: brew sheet tarama, QR ile partiye bağlama, değer aktarma.
- **Fermantasyon** [E]: SG, sıcaklık, pH grafiği; cihaz ve elle okuma; yorum ve bitiş tahmini.
- **Parti özeti** [E]: planlanan ve gerçekleşen, tadım notu, fotoğraf.
- **Takvim ve geriye planlama** [E]: ambalaj tarihinden demleme, dry hop, soğutma tarihleri.
- **Araçlar** [E]: refraktometre, karbonasyon, seyreltme, birim çevirici ve diğer hesaplar.
- **Kalibrasyon** [E]: geçmiş partilerden ekipman profili önerisi.
- **Ekipman sihirbazı** (4 soru) ve ekipman profilleri [E].
- **Kaplar** [E]: şişe, keg; işletmede kutu ve cask.

### 2.3 Cihazlar

- **Cihaz eşleştirme** [E]: Tilt, iSpindel, RAPT, webhook; tanka veya partiye bağlama. İleride profesyonel tank sensörleri ve ağ geçidi [İ].

### 2.4 Stok

- **Stok ve alışveriş listesi** [E]: miktar, minimum seviye; işletmede lot, rezerve, FIFO, analiz belgesi.
- **Mal kabul ve stok sayımı** [E]: barkod, lot, sayım farkı.

Bu modülün davranışı değişmez. Satın alma bağlantısı için beklentiler Bölüm 8.1'dedir.

### 2.5 Üretim [İ]

- **Üretim panosu:** tank kutucukları, aşama sütunları, uyarılar.
- **Tank planı:** zaman çizelgesinde tank doluluğu ve parti yerleşimi.
- **Bugün:** tüm görevler tek listede; vardiya devri.
- **Pano ve Bugün düzenleme:** kart ekle, sırala, kayıtlı görünüm.
- **Operatör görünümü:** sade alarm odaklı ekran (ISA-101 tarzı).
- **Tank detayı**, **tank hareketi** (transfer, bölme, birleştirme, kayıp) ve **günlük tank turu çıktısı**.
- **Fıçılar:** liste, detay, QR tarama, etiket yazdırma, durum takibi.
- **[DEĞİŞTİ] Fıçılar (genişletme):**
  - Fıçı kartı: seri no, hacim, bağlantı tipi, sahiplik (bizim, kiralık, müşterinin), alım tarihi.
  - Durumlar: Boş kirli > Temiz > Dolu > Sevke ayrıldı > Araçta > Müşteride > İade yolunda > Boş kirli. Yan durumlar: Bakımda, Kayıp, Hurda. Mevcut durumlar korunur, eksikler eklenir.
  - Yıkama kaydı (mevcut CIP kaydıyla ilişki doğrulanacak) ve bakım geçmişi.
  - Temiz olmayan, bakımdaki veya kayıp fıçıya dolum yapılamaz.
  - Müşteride takip: hangi fıçı, hangi müşteride, hangi lotla, kaç gündür.
  - Depozito hareketi: teslimde borç, iadede alacak. Yalnız kayıt tutulur ve muhasebeye aktarılır.
  - Yaşlandırma: 30, 60, 90 gün (ayarlanabilir).
  - Kayıp ve hasar bildirimi, yönetici onayı.
  - Müşteri fıçı mutabakat raporu (PDF, xlsx).
  - Mevcut fıçıların toplu içe aktarımı ve açılış bakiyesi.
- **Saha görünümü (iPhone):** tank, lot, fıçı tarama; seri tarama.

### 2.6 Kalite [İ]

- **Kalite:** spesifikasyon, laboratuvar sonucu, serbest bırakma.
- **CIP kaydı ve ambalaj kaydı.**
- **Sapma kaydı.**
- **Maya yönetimi:** hasat, jenerasyon, canlılık (ileri ev biracısına açılabilir).
- **Lot izlenebilirlik ve geri çağırma raporu.**

### 2.7 Maliyet, raporlar, uyum [İ]

- **Raporlar ve panolar:** verim, attenuasyon, tank kullanımı; xlsx/CSV dışa aktarma.
- **Parti maliyet analizi:** parti ve litre maliyeti, eğilim.
- **Mevzuat raporu:** ABD, İngiltere, Avustralya, Almanya, Türkiye vergi yöntemleri.
- **Etiket bilgisi:** ABV, lot, alerjen, besin değeri.

### 2.8 Ekip [İ]

- **Kullanıcı daveti** (süreli davet) ve **davet kabulü**.
- **Roller ve yetkiler:** hazır roller (Yönetici, Brewmaster, Operatör, Kalite, Depo, İzleyici, Saha), özel rol.
- **[DEĞİŞTİ]** Yeni hazır roller: Satış, Saha satış, Şoför, Satın alma, Teknik servis.
- **Onay kutusu:** tarif onayı, serbest bırakma.
- **[DEĞİŞTİ]** Onay kutusuna eklenir: satın alma siparişi, iskonto aşımı, sevke kapalı müşteriye sipariş, fıçı kaybı, müşteri iadesi.
- **Ortak cihazda kullanıcı değiştirme** (PIN).
- **Denetim kaydı.** **[DEĞİŞTİ]** Yeni modüllerdeki tüm oluşturma, onay, iptal ve düzeltmeleri de kapsar.
- Ev modunda yalnız sade paylaşım (düzenleyici / izleyici daveti) var.

### 2.9 Bildirimler

- **Bildirim kutusu** [E]: liste, onayla, sonra hatırlat, yoksay, geçmiş.
- **Otomatik uyarı kuralları** [E]: örneğin SG sabit kaldı, sıcaklık aşıldı, dry hop zamanı.
- **Bildirim yönlendirme** [E]: öncelik, sessiz saat, özet; işletmede vardiya ve yükseltme.
- **[DEĞİŞTİ]** Yeni uyarılar [İ]:

| Uyarı | Alıcı |
|---|---|
| Onay bekleyen belge | Onaylayıcı |
| Tedarikçi teslimatı gecikti | Satın alma |
| Tedarikçi belgesinin süresi doluyor | Satın alma, Kalite |
| Sipariş için stok yetersiz | Satış, Brewmaster |
| Teslimat reddedildi veya eksik | Satış |
| Mamul lotunun son tüketim tarihi yaklaşıyor | Depo, Satış |
| Fıçı müşteride süreyi aştı | Satış, Saha satış |
| Musluk hattı temizliği gecikti | Teknik servis |
| Yeni şikayet | Kalite, Satış |
| Kontrol listesi gecikti | Atanan kişi, Yönetici |

### 2.10 Hesap ve sistem [E]

- **İlk açılış:** mod, bölge, ekipman, giriş.
- **Giriş ve hesap bağlama:** Apple, Google, e-posta bağlantısı, passkey; şifre yok.
- **Hesap ve hesap silme**, veri dışa aktarma, son silinenler.
- **Ayarlar:** çalışma alanı, görünüm, bölge ve birimler, ekipman, hesaplama, stil kılavuzları, güvenlik, yazdırma.
- **[DEĞİŞTİ]** İşletme ayarlarına eklenir: depolar, araçlar, ürün kataloğu, fiyat listeleri, onay limitleri, depozito bedelleri, belge numarası biçimi, muhasebe aktarım eşleştirmesi.
- **Mod ayrımı:** Ev / İşletme geçişi; veri silinmez.
- **Abonelik ve ödeme:** App Store (Ev) ve web ödemesi; deneme sonrası salt okunur.
- **Global arama.** **[DEĞİŞTİ]** Müşteri, tedarikçi, sipariş, sevkiyat ve mamul lotu da aranır; sonuçlar yetkiye göre süzülür.
- **Yardım ve destek:** yardım yazıları, ekran içi ipuçları, destek talebi, özellik önerisi ve görüş, süreli destek erişim izni.
- **Ortak durumlar ve gezinme:** boş, bağlantı yok, hata; "Demlemeye dön", "Devam et", derin bağlantı.

### 2.11 Bağlantılar

- **Bağlı uygulamalar:** kullanıcı kendi yapay zekâ ajanını (MCP) bağlar; ajan okur, hesaplatır, taslak ekler; yayımlayamaz, onaylayamaz, silemez. Ana ekranda "ajanından gelenler" kutusu.
- **[DEĞİŞTİ]** Ajan yetkisi:
  - Okur: müşteri, sipariş, sevkiyat, mamul stok, fıçı bakiyesi, tedarikçi, satın alma, plan, şikayet.
  - Taslak ekler: satış siparişi, satın alma talebi, satın alma siparişi, üretim planı önerisi, ziyaret notu.
  - Yapamaz: onaylama, tedarikçiye veya müşteriye gönderme, stok hareketi, teslim kaydı, silme.
  - Ajan, bağlayan kullanıcının yetkisini aşamaz. İletişim kişisi bilgileri varsayılan olarak ajana kapalıdır.
- **Açık API ve webhook** (işletme, ileri sürüm).
- **[DEĞİŞTİ]** API kapsamı: sipariş okuma ve taslak ekleme, stok okuma. Webhook olayları: sipariş onaylandı, teslim edildi, fıçı iade edildi, satın alma siparişi gönderildi.

### 2.12 İç kullanım (müşteri uygulaması dışında)

- **Destek paneli:** hesap arama, abonelik, oturum, silinen kaydı geri getirme, destek talepleri; müşteri izni olmadan içerik görülmez.

---

### 2.13 Satış ve Dağıtım [İ] [EK]

**Sorun:** Siparişler telefon, mesaj ve Excel'de kalıyor; stok sözü yanlış veriliyor; teslimat ve fıçı kayboluyor.
**Kullanıcı:** Satış, Saha satış, Depo, Şoför, Yönetici.
**Öncelik:** Yüksek. **Bağımlılık:** 2.15 (mamul lot), 2.5 (fıçılar).

#### a) Müşteri
- Tip: bayi, distribütör, bar, restoran, otel, market, etkinlik.
- Unvan, vergi bilgisi, ödeme vadesi (bilgi), satış temsilcisi.
- Birden fazla iletişim kişisi ve teslimat noktası (adres, konum, teslim saat aralığı, giriş notu).
- Alkol satış belgesi no ve geçerlilik (bölgeye göre isteğe bağlı, doğrulanacak).
- Durum: aday, aktif, sevke kapalı (neden zorunlu), pasif.
- Ziyaret planı, ziyaret notu, fotoğraf, takip görevi.
- Özet: siparişler, fıçılar, ekipman, şikayetler.
- CSV/xlsx ile içe aktarma.

#### b) Fiyat listesi
- Müşteri tipi veya müşteriye özel; geçerlilik tarihleri; miktar kademesi.
- İskonto yetki limiti; aşımı onaya düşer.
- Fiyat listesini yalnız yönetici yazar; satış ofisi okur (01.01.2027).
- Onaylanan siparişin fiyatı sonradan değişmez.
- Bedelsiz ve numune satırı neden ister.

#### c) Satış siparişi
**Akış:** Taslak > Onay bekliyor > Onaylandı > Toplanıyor > Yüklendi > Yolda > Teslim edildi > Kapatıldı. Yan: Kısmi teslim, Reddedildi, İptal.

**Başlık:** numara, müşteri, teslimat noktası, istenen tarih, fiyat listesi, para birimi, not.
**Satır:** ürün, miktar, fiyat, iskonto, vergi oranı, depozito, rezerve, teslim edilen, kalan.

**Kurallar:**
- SAT-01: Onayda kontrol: müşteri durumu, satış belgesi, iskonto yetkisi, kullanılabilir stok, fıçı limiti.
- SAT-02: Kullanılabilir = eldeki - rezerve. Hesap sunucuda yapılır.
- SAT-03: Aynı stok iki siparişe rezerve edilemez.
- SAT-04: İptal rezervasyonu açar.
- SAT-05: Stok yetmezse kullanıcı seçer: kısmi sevk, bekleyen sipariş veya gelecek üretime bağlama (2.16).
- SAT-06: Onaylı siparişte değişiklik yeni sürüm yaratır ve gerekirse yeniden onaya döner.
- SAT-07: Sık sipariş şablonu ve "son siparişi tekrarla".

#### d) Mamul stok ve sevke hazırlık
- Ürün, lot, depo bazında eldeki, rezerve, kullanılabilir.
- Hareketler: dolumdan giriş, sevk, iade, transfer, fire, numune, sayım farkı. Stok elle değiştirilmez.
- İlk biten ilk çıkar önerisi; müşteri tipine göre minimum kalan raf ömrü uyarısı.
- Lotun kalite durumu bilgi olarak gösterilir.
- Mamul sayımı.
- Toplama listesi; fıçılar tek tek okutulur; yanlış ürün reddedilir.

#### e) Sevkiyat planı (web, iPad)
- Güne ve bölgeye göre bekleyen siparişler.
- Araç ve şoför atama, durak sıralama (sürükle bırak; klavye ve dokunma alternatifi zorunlu).
- Kapasite uyarısı (ağırlık, hacim, fıçı adedi); hesap sunucuda.
- Sefer: Planlandı > Yükleniyor > Yolda > Döndü > Kapatıldı.

#### f) Teslimat (iPad, iPhone)
- Bugünkü duraklar, haritada yol tarifi, arama.
- Fıçı okutma, teslim edilen miktar, kısmi teslim veya ret (neden zorunlu).
- Teslim alan adı, imza, fotoğraf, zaman, konum (yalnız izinle).
- Aynı durakta boş fıçı toplama.
- Teslim fişi (PDF, e-posta). Bu belge resmi irsaliye veya fatura değildir.
- **Sefer sonu:** yüklenen = teslim edilen + geri dönen. Fark varsa neden ve onay.

**Bağlantı yoksa (yalnız internetli çalışma):**
- "Bağlantı yok" durumu gösterilir; kayıt tamamlanmış sayılmaz.
- Açık ekrandaki girişler ve imza, ekran kapanmadıkça korunur; "Tekrar dene" bulunur.
- Aynı gönderim iki kez işlenmez.
- Yedek: sefer öncesi yazdırılabilir teslim listesi; bilgiler sonradan yetkili tarafından girilir ve "kâğıttan girildi" işaretlenir.

#### g) Muhasebeye aktarım
- Teslimatlar, iadeler, depozito hareketleri: xlsx/CSV.
- Sütun eşleştirme ayarı; dönem ve müşteri filtresi.
- Aktarılan kayıt işaretlenir; sonradan düzeltilirse düzeltme satırı üretilir.
- Fatura, irsaliye, tahsilat ve cari bakiye tutulmaz.

#### h) Ekranlar

| Ekran | Web | iPad | iPhone |
|---|---|---|---|
| Müşteri listesi ve kartı | Tam | Tam | Görüntüleme, not |
| Fiyat listeleri | Tam | Görüntüleme | - |
| Satış siparişi | Tam | Hızlı sipariş | Görüntüleme, hızlı sipariş |
| Mamul stok | Tam | Tam | Görüntüleme |
| Toplama ve yükleme | Liste | Okutma | Okutma |
| Sevkiyat planı | Tam | Tam | - |
| Teslimat | İzleme | Tam | Tam |
| Sefer sonu | Tam | Tam | Tam |

#### i) Raporlar
Müşteri, ürün, temsilci bazında satış (litre ve tutar); sipariş karşılama; zamanında ve eksiksiz teslim; ret nedenleri; müşterideki fıçılar; uzun süredir sipariş vermeyenler.

#### j) Riskler
Stok ile fiziksel depo farkı; kapsama alanı dışında teslimat; bölgeye göre alkol satış kuralları; kişisel veri.

---

### 2.14 Satın Alma [İ] [EK]

**Sorun:** Malt, hop ve ambalaj geç sipariş ediliyor; ne geleceği ve ne geldiği izlenemiyor.
**Kullanıcı:** Satın alma, Yönetici, Depo.
**Öncelik:** Yüksek. **Bağımlılık:** 2.4 (stok, mal kabul).

#### a) Tedarikçi
- Unvan, vergi bilgisi, adresler, iletişim kişileri, vade, para birimi, teslim süresi, minimum sipariş.
- Tedarikçi ürün kodu, fiyat, geçerlilik, ambalaj katı. Mevcut malzeme kartına bağlanır; ikinci kart açılmaz.
- Fiyat geçmişi ve karşılaştırma.
- Belgeler (sözleşme, gıda güvenliği, analiz) ve süre uyarısı.
- Durum: aday, onaylı, askıda, pasif. Askıdakine yeni sipariş açılamaz.
- Performans: zamanında teslim, eksiksiz teslim, fiyat sapması.

#### b) Satın alma talebi
- Elle talep (fotoğraf eklenebilir).
- Otomatik öneri kaynakları: minimum seviye altı, mevcut alışveriş listesi, parti eksikleri.
- Öneri = ihtiyaç + minimum seviye - eldeki serbest stok - açık sipariş. Sunucuda hesaplanır.
- Tedarikçiye göre gruplayıp siparişe dönüştürme.

#### c) Satın alma siparişi
**Akış:** Taslak > Onay bekliyor > Onaylandı > Gönderildi > Teyit edildi > Kısmi kabul > Tamamlandı > Kapatıldı. Yan: Reddedildi, İptal.

**Başlık:** numara, tedarikçi, teslim yeri, istenen ve teyit edilen tarih, para birimi, not, ekler.
**Satır:** malzeme, miktar, birim, fiyat, iskonto, vergi oranı, kabul edilen, kalan.

**Kurallar:**
- SA-01: Onay limitleri ayarlanabilir. Varsayılan: limit altı otomatik, üstü yönetici.
- SA-02: Kimse kendi siparişini onaylayamaz (tek yöneticili işletmede kayıt altına alınarak izin verilir).
- SA-03: Onaylı siparişte değişiklik yeni sürüm yaratır.
- SA-04: Kabul görmüş satır silinemez.
- SA-05: Kalan miktar neden yazılarak kapatılabilir.
- SA-06: PDF üretilir, e-posta ile gönderilir (TR veya EN).
- SA-07: Yıllık anlaşma ve parça çağrı (hop sözleşmesi gibi): toplam, çağrılan, kalan.

#### d) Mal kabul bağlantısı
Bölüm 8.1.

#### e) Muhasebeye aktarım
Kabul edilen sipariş satırları xlsx/CSV. Tedarikçi faturası ve ödeme tutulmaz.

#### f) Ekranlar

| Ekran | Web | iPad | iPhone |
|---|---|---|---|
| Tedarikçiler | Tam | Tam | Görüntüleme |
| Talepler ve öneriler | Tam | Tam | Talep açma |
| Satın alma siparişi | Tam | Tam | Görüntüleme |
| Beklenen teslimatlar | Tam | Tam | Görüntüleme |
| Onay | Onay kutusu | Onay kutusu | Onay kutusu |

#### g) Riskler
Birim dönüşüm hatası; mal kabulle uyumsuzluk; dövizli fiyatta güncel olmayan kur.

---

### 2.15 Paketleme ve Mamul Lot [İ] [EK]

**Sorun:** Tankta kaç litre olduğu belli, satılabilecek kaç fıçı ve şişe olduğu belli değil.
**Kullanıcı:** Operatör, Brewmaster, Depo.
**Öncelik:** Yüksek (satıştan önce). **Bağımlılık:** 2.5, 2.6 (mevcut ambalaj kaydı), 2.4.

- **Ürün kataloğu:** bira (tarife bağlı) x ambalaj (fıçı, şişe, kutu, cask, koli); hacim, barkod, raf ömrü, depozito, vergi grubu.
- **Paketleme iş emri:** kaynak tank, ürün, planlanan adet, tarih, gerekli ambalaj malzemesi.
- **Dolum kaydı:** mevcut ambalaj kaydı kullanılır; ikinci bir dolum ekranı açılmaz.
- **Mamul lot:** dolum kaydından oluşur; lot no, parti, tank, dolum tarihi, son tüketim tarihi, adet.
- Fıçı dolumunda her fıçı okutulur ve lota bağlanır.
- Ambalaj malzemesi mevcut stoktan düşülür.
- Gerçek adet, hacim ve fire; tanktaki hacimle mutabakat.
- Hatalı dolum silinmez, ters kayıtla düzeltilir.
- Koli ve lot etiketi yazdırma.

**Ekranlar:** iş emri listesi (web, iPad); dolum ve okutma (iPad, iPhone); mamul lot detayı (hepsi).
**Riskler:** hacim ve adet uyumsuzluğu; mevcut ambalaj kaydında eksik alan (doğrulanacak).

---

### 2.16 Talep ve Üretim Planlama [İ] [EK]

**Sorun:** Siparişe göre ne zaman ne demlenmesi gerektiği tahminle belirleniyor.
**Kullanıcı:** Brewmaster, Yönetici, Satış.
**Öncelik:** Orta. **Bağımlılık:** 2.13, 2.15, tank planı, takvim.

- **Vaat edilebilir stok:** bugünkü kullanılabilir mamul + planlanan dolum - gelecek rezervasyonlar; hafta bazında.
- Satış ekranında "en erken teslim tarihi". Veri yetersizse tarih uydurulmaz, "hesaplanamadı" gösterilir.
- **İhtiyaç listesi:** açık sipariş, sabit haftalık sipariş, ürün başına minimum mamul stok.
- **Demleme önerisi:** ürün, hacim, önerilen tarih, uygun tank. Mevcut geriye planlama kullanılır.
- Öneri kabul edilirse taslak parti oluşur; otomatik başlatılmaz.
- Plana göre eksik malzeme satın alma talebine gider.
- Fermantasyon gecikirse etkilenen siparişler listelenir.
- Geçmiş satış tahmini yalnız yeterli veri varsa, yöntemi açıklanarak gösterilir.

**Ekranlar:** haftalık plan panosu (web, iPad); ürün bazında arz ve talep (web, iPad); etkilenen siparişler (hepsi).
**Riskler:** az veri; fermantasyon süresinde sapma; planın gerçek sanılması.

---

### 2.17 Müşteri Ekipmanı ve Musluk Servisi [İ] [EK]

**Sorun:** Barlara verilen soğutucu ve muslukların nerede olduğu ve ne zaman temizlendiği bilinmiyor.
**Kullanıcı:** Teknik servis, Saha satış, Yönetici.
**Öncelik:** Orta. **Bağımlılık:** 2.13 (müşteri).

- Ekipman kartı: tür (soğutucu, kule, musluk, CO2 tüpü, regülatör), seri no, QR, durum.
- Müşteriye zimmet ve iade; imzalı teslim tutanağı; fotoğraf.
- Hat temizliği planı (aralık ayarlanabilir), geciken liste.
- Servis talebi: Açık > Atandı > Ziyaret edildi > Çözüldü > Kapatıldı.
- Ziyaret kaydı: yapılan iş, kullanılan parça, fotoğraf, müşteri imzası.
- Müşteri bazında servis geçmişi.

**Ekranlar:** ekipman envanteri (web, iPad); servis takvimi (web, iPad); ziyaret kaydı (iPad, iPhone).
**Riskler:** etiket hasarı; eski ekipmanın ilk envanteri.

---

### 2.18 İade ve Şikayet [İ] [EK]

**Sorun:** Şikayetler sözlü kalıyor; lotla ilişkilendirilemiyor.
**Kullanıcı:** Satış, Saha satış, Şoför, Kalite, Depo.
**Öncelik:** Orta. **Bağımlılık:** 2.13, 2.15, sapma kaydı.

- Şikayet: müşteri, ürün, lot veya fıçı (okutarak), tür (tat, gaz, bulanıklık, kaçak, hasar, teslimat), fotoğraf, önem.
- **Akış:** Yeni > İnceleniyor > Karar > Uygulanıyor > Kapatıldı.
- Mevcut sapma kaydı buradan açılabilir ve şikayete bağlanır.
- Aynı lottan birden fazla şikayette uyarı.
- İade: beklenen iade > depoya giriş (ayrı bekleme stoğu) > karar (satılabilir, imha, yeniden işleme).
- Karar verilmeden iade ürün satılabilir stoğa girmez.
- Telafi: değişim siparişi veya alacak bilgisi (muhasebeye aktarılır).
- Rapor: tür, ürün, lot, müşteri, çözüm süresi.

**Ekranlar:** şikayet listesi ve detayı (web, iPad); hızlı şikayet (iPhone); iade girişi (iPad).
**Riskler:** lotun bilinememesi; fotoğraflarda kişisel veri.

---

### 2.19 Talimat ve Kontrol Listeleri [İ] [EK]

**Sorun:** İş yapış bilgisi kişilerde; adımlar atlanıyor.
**Kullanıcı:** tüm işletme rolleri.
**Öncelik:** Düşük. **Bağımlılık:** Bugün ekranı, denetim kaydı.

- Sürümlü talimat (metin, fotoğraf); taslak > onaylı > arşiv.
- Kontrol listesi şablonu: onay kutusu, sayı, seçim, fotoğraf, imza adımı.
- Tetikleyici: tekrar eden zaman veya olay (dolum öncesi, araç çıkışı, fıçı yıkama, servis ziyareti).
- Görevler mevcut "Bugün" listesinde görünür.
- Zorunlu adım boşsa tamamlanamaz.
- Tamamlanan kayıt kullanıldığı talimat sürümünü saklar, değiştirilemez.
- Sınır dışı değer sapma kaydı önerir.
- Demleme günü rehberinin yerini almaz.

**Ekranlar:** şablon editörü (web, iPad); doldurma (iPad, iPhone); geçmiş (web).
**Riskler:** fazla listenin kullanımı düşürmesi.

---

## 3. Ev ve İşletme farkı (özet)

| Konu | Ev | İşletme |
| --- | --- | --- |
| Açılış ekranı | Tarif listesi, aktif parti | Role göre: Bugün, Üretim panosu, Onaylar |
| Tarif | Sihirbaz önde | Editör önde, onay zorunlu |
| Stok | Basit miktar | Lot ve izlenebilirlik |
| Maliyet | Tarif maliyeti (isteğe bağlı) | Parti ve litre maliyeti |
| Kullanıcı | Tek kişi | Roller, denetim kaydı |
| Kalite, üretim, mevzuat | Yok | Var |
| **[EK]** Satış, dağıtım, satın alma | Yok | Var |
| **[EK]** Paketleme, planlama | Yok | Var |
| **[EK]** Servis, şikayet, kontrol listesi | Yok | Var |

**[EK]** Açılış ekranı: Şoför için "Bugünkü seferim", Saha satış için "Ziyaretlerim", Satış için "Siparişler", Satın alma için "Beklenen teslimatlar".

## 4. Kapsam dışı (yapma)

- **[DEĞİŞTİ]** Tam ERP: fatura, resmi e-belge, muhasebe, cari bakiye, tahsilat, ödeme, e-ticaret, taproom kasası. (Satış, sipariş, müşteri yönetimi ve sevkiyat bu listeden çıkarıldı.)
- **[KALDIRILDI]** Fıçının müşteride takibi ve depozitosu (artık kapsamda).
- **[EK]** Müşterinin kendi sipariş girdiği bayi portalı, araçtan sıcak satış, otomatik rota optimizasyonu.
- Topluluk ve herkese açık tarif paylaşımı.
- Android, ayrı masaüstü uygulaması.
- Çevrimdışı senkron (demleme günü paketi dışında). Teslimat da buna dahildir.
- Cihazlara komut gönderme (şimdilik yalnız okuma).

## 5. Uyulacak kısıtlar

- Sayıları hesap motoru üretir; yapay zekâ sayı uydurmaz.
- İş kuralı ve hesap yalnız sunucuda; istemcide tekrar yazılmaz.
- Veri az (yılda 10–100 parti): modeller açıklanabilir olmalı, veri yetersizse susmalı.
- Erişilebilirlik hedefi WCAG 2.2 AA; tasarım Apple ilkelerine uyar.
- **[EK]** Para ondalık hata üretmeyen tipte, para birimiyle saklanır.
- **[EK]** Stok, fıçı ve depozito yalnız hareket kaydıyla değişir; kayıt silinmez.
- **[EK]** Okutma, onay ve teslim istekleri tekrar güvenlidir.
- **[EK]** Zaman UTC saklanır, kullanıcının saat diliminde gösterilir. Metinler TR ve EN.
- **[EK]** Her yetki sunucuda kontrol edilir; işletme verisi diğer işletmelerden ayrıdır.
- **[EK]** Uzun listeler sayfalanır, filtrelenir ve aranır.

## 6. Zaten düşünülmüş fikirler (henüz kapsam sözü değil)

- Fermantasyon bitiş tahmini, takılan fermantasyon uyarısı, kişisel attenuasyon, demleme süresi tahmini.
- İstatistiksel süreç kontrolü, tadım ve süreç ilişkisi, verim kaybı ve maliyet sapması analizi.
- **[DEĞİŞTİ]** Hammadde sipariş zamanı (2.14 temel öneriyi kapsar; ileri tahmin fikir olarak kalır), son kullanma riski, tank kapasitesi optimizasyonu.
- Hop ikamesi, benzer tarifler, stoktan ne demlenir, hedeften tarif ve klonlama, stil istatistikleri.
- Dil modeliyle tarif taslağı, doğal dille soru sorma.
- **[DEĞİŞTİ]** Ekipman bakımı (üretim ekipmanı; müşteri ekipmanı 2.17'de), sözleşmeli ambalaj. "Hafif satın alma" 2.14 oldu.
- Duyusal değerlendirme paneli, HACCP ve çift imza, sürdürülebilirlik göstergeleri.
- Demleme kontrolcülerine tarif gönderme, laboratuvar cihazı entegrasyonu.
- Parti-gyle, özel alanlar, brew sheet özelleştirme, yarışma formu çıktısı.
- Tank ve ana ekran widget'ları, Apple Watch.

---

## 7. Yetki matrisi [EK]

T: tam, G: görüntüleme, K: yalnız kendi kayıtları, -: yok

| Alan | Yönetici | Satış | Saha satış | Şoför | Depo | Satın alma | Brewmaster | Operatör | Kalite | Teknik servis | İzleyici |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Müşteri | T | T | K | G (durak) | G | - | - | - | G | G | G |
| Fiyat | T | T | G | - | - | - | - | - | - | - | - |
| Satış siparişi | T | T | K | G (durak) | G | - | G | - | G | - | G |
| Sevkiyat | T | T | G | K | T | - | - | - | - | - | G |
| Mamul stok | T | G | G | - | T | - | G | G | G | - | G |
| Fıçı | T | G | G | K | T | - | G | T | G | G | G |
| Satın alma | T | - | - | - | G (beklenen) | T | G, talep | Talep | G | Talep | - |
| Paketleme | T | G | - | - | T | - | T | T | G | - | G |
| Planlama | T | G | - | - | - | G | T | G | - | - | G |
| Servis | T | G | T | - | - | - | - | - | - | T | G |
| Şikayet | T | T | K | Açma | G, iade | - | G | - | T | G | G |
| Kontrol listesi | T | K | K | K | K | K | T | K | T | K | G |

- Şoför, Depo ve Operatör maliyet ve alış fiyatı görmez.
- Özel rol bu alanlardan oluşturulabilir.

## 8. Modüller arası beklentiler [EK]

### 8.1 Mevcut Mal Kabul modülünden beklenen

Mal kabulün işleyişi değişmez. Yalnız satın alma bağlantısı için aşağıdakiler gerekir. Mevcut alanlar doğrulanacak.

**Satın alma sunar:** açık siparişler (Gönderildi, Teyit edildi, Kısmi kabul): sipariş no, tedarikçi, beklenen tarih, satır, malzeme, sipariş, kabul ve kalan miktar, birim.

**Mal kabulden beklenen:**
1. Kabulde isteğe bağlı açık sipariş satırı seçimi.
2. Her kabul için: benzersiz kabul no, sipariş satırı (varsa), tedarikçi, malzeme, miktar, birim, lot, son kullanma tarihi, zaman, kullanıcı, tedarikçi irsaliye no (varsa).
3. Düzeltme veya iptal satın almaya bildirilir.
4. Stoğu yalnız mal kabul artırır; satın alma stok yazmaz.

**Kurallar:**
- Aynı kabul no bir kez işlenir.
- Siparişsiz kabul, satın alma ekranından sonradan siparişe eşleştirilebilir.
- Fazla teslim toleransı aşılırsa (varsayılan %5) satın alma uyarılır; kabul kaydı engellenmez.
- İptal veya kapalı siparişe bağlama reddedilir.

### 8.2 Diğer mevcut modüller

| Modül | Beklenen |
|---|---|
| Stok | Malzeme kartı ve birimler ortak; serbest ve rezerve miktar okunur; ambalaj tüketimi yazılabilir |
| Ambalaj kaydı | Parti, tank, tarih, ambalaj türü, adet, fire; mamul lot oluşturmayı tetikler |
| Kalite | Parti serbest bırakma durumu okunur (yalnız gösterim) |
| Tank planı ve takvim | Tank doluluğu ve planlanan dolum tarihi okunur; taslak parti eklenebilir |
| Bugün | Dış modüllerden görev eklenebilir |
| Onay kutusu | Yeni onay türleri |
| Denetim kaydı | Yeni modüllerin olayları |

## 9. Ana veri nesneleri [EK]

| Modül | Nesneler |
|---|---|
| Satış | Customer, Contact, DeliveryPoint, PriceList, PriceItem, SalesOrder, SalesOrderLine, Reservation, Shipment, ShipmentStop, DeliveryProof, Visit |
| Mamul | Product, PackagingOrder, FinishedLot, FinishedStockMovement |
| Fıçı | Keg, KegEvent, DepositMovement |
| Satın alma | Supplier, SupplierItem, PurchaseRequest, PurchaseOrder, PurchaseOrderLine, PurchaseOrderVersion, ReceiptLink, Contract |
| Planlama | DemandItem, BrewSuggestion |
| Servis | Equipment, EquipmentAssignment, ServiceTicket, ServiceVisit |
| Şikayet | Complaint, CustomerReturn |
| Kontrol listesi | Instruction, ChecklistTemplate, ChecklistRun |
| Aktarım | ExportBatch, ExportMapping |

Her nesnede: işletme kimliği, oluşturan, zaman damgaları, durum. Mevcut Batch, Tank, Ingredient ve User nesneleri yeniden tanımlanmaz (adlar doğrulanacak).

## 10. Geliştirme aşamaları [EK]

| Aşama | İçerik | Bittiğinde test |
|---|---|---|
| 1 | Roller, yetkiler, ayarlar | Her rol yalnız izinli ekranı görür |
| 2 | Tedarikçi ve satın alma siparişi | Talepten siparişe, onay, PDF |
| 3 | Mal kabul bağlantısı | Kısmi, tam, düzeltme, tekrar |
| 4 | Paketleme ve mamul lot | Tanktan fıçıya dolum, lot oluşur |
| 5 | Müşteri, fiyat, sipariş, rezervasyon | Web, iPad, iPhone siparişi |
| 6 | Sevkiyat ve teslimat | Yükle, teslim et, sefer kapat |
| 7 | Fıçı müşteri takibi ve depozito | Gönder, topla, bakiye, aktarım |
| 8 | Şikayet ve iade | Lota bağlı şikayet, iade kararı |
| 9 | Planlama | Siparişten demleme önerisi |
| 10 | Müşteri ekipmanı ve servis | Zimmet, temizlik, ziyaret |
| 11 | Talimat ve kontrol listeleri | Şablon, görev, imza |
| 12 | Ajan ve API genişletmesi | Taslak eklenir, onay reddedilir |

Aşama 12 yetkileri, ilgili her modülde baştan dikkate alınır.

## 11. Kabul testleri [EK]

- 100 birim siparişe 60 kabul: Kısmi kabul, kalan 40. 40 daha: Tamamlandı.
- Aynı kabul iki kez gelirse miktar bir kez düşer.
- Son 10 fıçıya iki kullanıcı aynı anda 10'ar sipariş onaylarsa yalnız biri rezerve eder.
- İptal edilen siparişin rezervasyonu açılır.
- Yanlış ürün fıçısı yüklemede reddedilir.
- Sefer sonunda yüklenen = teslim + dönen değilse sefer nedensiz kapanmaz.
- Teslim gönderimi iki kez basılırsa tek teslim ve tek depozito hareketi oluşur.
- Bağlantı yokken teslim tamamlanmış görünmez.
- Kayıp fıçıya dolum yapılamaz.
- İade ürün karar verilmeden satılamaz.
- Şoför fiyat ve maliyet verisine sunucudan da erişemez.
- Ajan onaylama denemesinde reddedilir.
- Ev modunda yeni modüller görünmez; mod değişiminde veri silinmez.

## 12. Riskler [EK]

| Risk | Önlem |
|---|---|
| Kapsamın ERP'ye dönüşmesi | Bölüm 4'e uy |
| Ürünün ev kullanıcısına ağır gelmesi | Yeni modüller Ev modunda tamamen gizli |
| Kapsama dışında teslimat | Yazdırılabilir liste, sonradan giriş |
| Fıçı etiketinin okunmaması | Elle seri no, etiket yenileme |
| Saha ekibinin benimsememesi | Az adımlı ekran, tek rota ile pilot |
| Mevcut modüllerle çift kayıt | Aşama başında mevcut yapıyı incele |
| Kişisel veri (müşteri, imza, konum) | Açık izin, saklama süresi, silme süreci (doğrulanacak) |

## 13. Açık kararlar [EK]

| Konu | Varsayılan |
|---|---|
| Kalitede serbest bırakılmamış lot sevk edilebilir mi? | Engel yok, yalnız gösterilir. Gıda güvenliği için yeniden değerlendirilmeli. Sunucu kuralı: yalnız satılabilir mamul lotu sevk edilir; başarısız test sonucu partinin satılabilir lotlarını bloke eder (#2325) |
| Geri çağırma raporu müşteriye kadar uzansın mı? | Mevcut rapor değişmez; lot bilgisi sevk kaydında tutulur |
| Sevk hareketleri mevzuat raporuna girsin mi? | Girmez; vergi açısından doğrulanacak |
| Paketleme maliyeti litre maliyetine eklensin mi? | Eklenmez |
| Teslimatta resmi irsaliye nerede kesilir? | Uygulama dışında, doğrulanacak |
| Kredi limiti kontrolü? | Yok; müşteri elle "sevke kapalı" yapılır |
| Yeni modüller hangi abonelik paketinde? | Ürün sahibi belirleyecek |
| Fıçıların üzerinde mevcut barkod var mı? | Yeni QR etiket basılır |
