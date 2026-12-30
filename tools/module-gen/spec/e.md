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
