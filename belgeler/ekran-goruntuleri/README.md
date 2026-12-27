# Ekran görüntüleri

Uygulamanın 26-27 Aralık 2026 tarihli gerçek ekranları. Veriler uydurma örnek veridir; gerçek kullanıcı verisi yoktur.

| Klasör | Cihaz | Ekran sayısı (her dil) |
| --- | --- | --- |
| `web/tr`, `web/en` | Web, 1440×900 | 10 |
| `iphone/tr`, `iphone/en` | iPhone simülatörü | 10 |
| `ipad/tr`, `ipad/en` | iPad Pro 13 inç simülatörü, yatay | 10 |

iPad görüntüleri 27 Aralık'ta, #2157 düzeltmelerinden sonra yeniden çekildi.

## Yeniden üretmek

GitHub › Actions › `screenshots` › Run workflow, `main` dışında bir dal seçin. İş görüntüleri o dalın bu klasörüne yazar. Araçlar: `tools/ekran/`, `ios/DemlemeUITests/ShowcaseScreenshotUITests.swift`.

## Görüntülerde kalan sorunlar

1. iPhone'da parti › menü › Fermantasyon simülatörde açılmadı. iPhone fermantasyon görüntüsü tank kodu taratma yolundan alındı.
2. Türkçe iPhone ve iPad ekranlarında İngilizce kalan yazılar var ("Production", "Day in stage", "task"; iPhone takviminde "brewing").
3. iPhone "Bugün" ekranında "Tamamla" düğmesi "Demlemeye dön" şeridiyle üst üste biniyor.
