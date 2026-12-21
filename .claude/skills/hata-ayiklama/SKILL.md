---
name: hata-ayiklama
description: "Bir test, derleme, CI veya kind hatasını ayıklarken ve düzeltirken kullan: önce sebep, tek değişken, varsayımı kanıtlama, üç deneme sınırı."
---

# Hata ayıklama

> Bu metin kök `CLAUDE.md`'den taşındı (20.12.2026). Kural değişmedi; değişiklik Claude'un incelemesiyle yapılır.

## Hata ayıklama: sistematik yaklaşım (Oğuz, 06.12.2026)

- **Önce sebebi bul, sonra düzelt:** hatayı tekrar üretmeden kod değiştirilmez. Tekrar üretme komutu, hata çıktısının ilgili satırı ve değişen tek girdi yazılır.
- **Tek değişken:** bir seferde bir şey değiştirilir ve sonuç kaydedilir. Birden çok düzeltme aynı anda denenmez; neden hangisinin çözdüğü belli olmaz.
- **Varsayımı kanıtla:** "muhtemelen" diye geçilmez. Her varsayım bir komut, log satırı veya dosya okuma ile doğrulanır; doğrulanmayan varsayım "to be verified" diye işaretlenir.
- **CI ve kind hatalarında:** önce ilgili job'un log'undaki ilk `error`/`FAILED`/`Diff in` satırı okunur; yerelde aynı komut çalıştırılarak doğrulanır. Ortam kaynaklı hata (proxy, Docker, disk) kod hatasından ayrı raporlanır.
- **Üç deneme sınırı:** üç düzeltme denemesi sebebi bulmadan başarısız olursa dur, ne denendiğini ve ne öğrenildiğini yaz, kullanıcıya veya inceleme ajanına bırak.
- **Bitti denmeden önce:** düzeltmenin çalıştığı, ilgili testin yeniden koşulduğu ve kırmızı kontrolün yeşile döndüğü somut çıktıyla gösterilir.
