### a) Tedarikçi
- Unvan, vergi bilgisi, adresler, iletişim kişileri, vade, para birimi, teslim süresi, minimum sipariş.
- Tedarikçi ürün kodu, fiyat, geçerlilik, ambalaj katı. Mevcut malzeme kartına bağlanır; ikinci kart açılmaz.
- Fiyat geçmişi ve karşılaştırma.
- Belgeler (sözleşme, gıda güvenliği, analiz) ve süre uyarısı.
- Durum: aday, onaylı, askıda, pasif. Askıdakine yeni sipariş açılamaz.
- Performans: zamanında teslim, eksiksiz teslim, fiyat sapması.

### c) Satın alma siparişi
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

### a) Müşteri
- Tip: bayi, distribütör, bar, restoran, otel, market, etkinlik.
- Unvan, vergi bilgisi, ödeme vadesi (bilgi), satış temsilcisi.
- Birden fazla iletişim kişisi ve teslimat noktası (adres, konum, teslim saat aralığı, giriş notu).
- Alkol satış belgesi no ve geçerlilik (bölgeye göre isteğe bağlı, doğrulanacak).
- Durum: aday, aktif, sevke kapalı (neden zorunlu), pasif.
- Ziyaret planı, ziyaret notu, fotoğraf, takip görevi.
- Özet: siparişler, fıçılar, ekipman, şikayetler.
- CSV/xlsx ile içe aktarma.

### b) Fiyat listesi
- Müşteri tipi veya müşteriye özel; geçerlilik tarihleri; miktar kademesi.
- İskonto yetki limiti; aşımı onaya düşer.
- Onaylanan siparişin fiyatı sonradan değişmez.
- Bedelsiz ve numune satırı neden ister.

Kredi limiti kontrolü yoktur.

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
