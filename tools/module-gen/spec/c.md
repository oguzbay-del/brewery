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
