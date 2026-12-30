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
