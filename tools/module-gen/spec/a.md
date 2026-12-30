### 2.11 Bağlantılar

- **Bağlı uygulamalar:** kullanıcı kendi yapay zekâ ajanını (MCP) bağlar; ajan okur, hesaplatır, taslak ekler; yayımlayamaz, onaylayamaz, silemez. Ana ekranda "ajanından gelenler" kutusu.
- **[DEĞİŞTİ]** Ajan yetkisi:
  - Okur: müşteri, sipariş, sevkiyat, mamul stok, fıçı bakiyesi, tedarikçi, satın alma, plan, şikayet.
  - Taslak ekler: satış siparişi, satın alma talebi, satın alma siparişi, üretim planı önerisi, ziyaret notu.
  - Yapamaz: onaylama, tedarikçiye veya müşteriye gönderme, stok hareketi, teslim kaydı, silme.
  - Ajan, bağlayan kullanıcının yetkisini aşamaz. İletişim kişisi bilgileri varsayılan olarak ajana kapalıdır.
- **Açık API ve webhook** (işletme, ileri sürüm).
- **[DEĞİŞTİ]** API kapsamı: sipariş okuma ve taslak ekleme, stok okuma. Webhook olayları: sipariş onaylandı, teslim edildi, fıçı iade edildi, satın alma siparişi gönderildi.

### 7. Yetki matrisi [EK]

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

### 5. Uyulacak kısıtlar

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
