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
