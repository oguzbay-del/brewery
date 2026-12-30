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
