---
name: ekran-uyumu
description: "Ürün ekranı (E01–E64) işi açarken, yazarken, incelerken veya tamamlandı derken kullan: matris, beş zorunlu alan, kapsam kararları, tamamlanma ölçütü."
---

# Ürün ekranı uyumu

> Bu metin kök `CLAUDE.md`'den taşındı (20.12.2026). Kural değişmedi; değişiklik Claude'un incelemesiyle yapılır.

## Ürün ekranı uyumu (Oğuz, 29.11.2026; #705, #707)

- **Kaynak:** Ürün ekranı kapsamı ve kanıt indeksi `belgeler/URUN-EKRAN-MATRISI.md`'dir. Matris ikinci bir görev kuyruğu değildir; canlı görev ve durum kaynağı GitHub issue, PR ve güncel head CI'dır. Kapsam plan › Ekran listesi, görsel ve etkileşim referansı `arayuz/demleme-arayuz-konsepti.html`'dir.
- **Her ekran işi beş alanı yazar:** sabit ekran anahtarı (`E01`–`E64`), gerçek konsept panel ID'si (`pane-*`), platform ve mod (Ev/İşletme), API bağımlılığı ve kabul kanıtı. Bir panelde birden çok plan satırı varsa tüm anahtarları yaz.
- **C onaylı issue gövdesi değişmez:** eksik ekran anahtarı yoruma eklenir. Böylece gövdeye bağlı `/c-onay` geçerli kalır.
- **Ekran tamamlandı sayılmaz:** gerekli platformlar (web, iPad, plan kapsamındaki iPhone), API bağlantısı, kabul testleri, gerekli CI/guard/review, `main` merge ve gerçek görsel kanıt doğrulanmadan. Draft, açık PR, yeşil CI veya tek platform merge'i tamamlanma değildir.
- **Kapsam farkını Claude çözer:** ajan kendi başına yeni ekran, farklı gezinme veya hesap mantığı oluşturmaz. 64 plan satırı ürün kapsamı değişikliği onaylanmadan azaltılmaz ve yeniden numaralanmaz.
- **Kapsam kararları (29.11.2026):** Connected Apps E08 alt ekranıdır (`pane-st` › Bağlı uygulamalar), yeni plan satırı değildir. iPhone kapsamı plan › iPhone kapsamı tablosudur: veri görüntüleme ve kısa saha işleri; tasarım, planlama ve yönetim iPad ve web'dedir. Fıçı ve kap takibi iç üretim kaydıdır (QR etiket, durum, lot bağı, yıkama, dolum); müşteride fıçı takibi, depozito ve dağıtım kapsam dışıdır.
- Güvenlik, yetki, inceleme, CI, merge ve production kuralları değişmez.
