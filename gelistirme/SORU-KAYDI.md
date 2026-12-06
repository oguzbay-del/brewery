# Soru kaydı

Kural: `CLAUDE.md` › "Soru kuralı" (Oğuz, 06.12.2026). Kararlar tek tek sorulur. Cevap gelmezse birinci seçenek geçici kabul edilir ve "otomatik kabul edilen" olarak işaretlenir. Sahip bu dosyayı inceler ve gerekirse düzeltir.

Durum etiketleri: `açık` · `cevap` (sahip yanıtladı) · `otomatik kabul` (birinci seçenek geçici kabul edildi).

## Kararlar

| No | Konu | Cevap | Durum |
| --- | --- | --- | --- |
| K1 | Rota haritası (64 ekran) | Onayla, bağlansın | cevap |
| K2 | Çift uygulama E52, E54, E55, E57 | web-06 kalsın; screens/eXX silinir | cevap |
| K3 | E40 ve E41 ortak panel | Ayrı yollar | cevap |
| K4 | E10 ve E60 kapsamı | Şimdi kapsam yazılsın (taslak, onay bekliyor) | cevap; taslak açık |
| K5 | #991 E50 izlenebilirlik | Yalnız ileri, mevcut yetkiler | cevap |
| K6 | #992 E51 açıklama | Motordan, mevcut alanlarla, her seferinde | cevap |
| K7 | #993 E45 tank turu | Üç uyarı, tesis başına | cevap |
| K8 | #994 E56 pano | Migration var; E19 kartları; paylaşım yalnız yönetici; Ev'de düzenleme yok | cevap |
| K9 | #1048 ShoppingList | Şimdi Home'a bağla; 412'de eski durum + hata | cevap |
| K10 | #1068 PR incelemesi | Olduğu gibi merge (CI yeşilse) | cevap |
| K11 | #941 | Kapat | cevap |
| K12 | #1053 Codex | Düzeltme listesiyle geri ver | cevap |
| K13 | #1035 P0-3 | Varsayımla devam (varsayım PR gövdesinde yazılır) | cevap; varsayım açık |
| K14 | Sentry veri bölgesi | ABD | cevap |
| K15 | GCP anahtarı döndürme | Sonra | cevap |

## Açık işler (cevap var, uygulama bekliyor)

- **K4:** E10 ve E60 kapsam taslağı yazılacak; sonra onay sorulacak.
- **K13:** #1035 gövdesi okunup varsayım PR gövdesine yazılacak.
- **K1 uygulaması:** Rota bağlama (`routes.tsx`, `navigation.ts`) onaylanan haritaya göre yapılacak.
- **K10:** #1068 CI yeşil olunca merge.
- **K11:** #941 kapatılacak.
- **K12:** #1053 düzeltme listesi Codex'e verilecek.
- **K14:** Sentry bölgesi sahip tarafında ayarlanacak; Claude bu ayara erişemez.
- **K15:** Anahtar döndürme sahip eylemi olarak kalır.

## Otomatik kabul edilenler

Bu turda otomatik kabul edilen karar yok; her soru cevaplandı.
