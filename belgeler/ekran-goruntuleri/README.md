# Ekran görüntüleri

Uygulamanın 26-27 Aralık 2026 tarihli gerçek ekranları. Veriler uydurma örnek veridir; gerçek kullanıcı verisi yoktur.

| Klasör | Cihaz | Ekran sayısı (her dil) |
| --- | --- | --- |
| `web/tr`, `web/en` | Web, 1440×900 | 10 |
| `iphone/tr`, `iphone/en` | iPhone simülatörü | 10 |
| `ipad/tr` | iPad Pro 13 inç simülatörü, yatay | 9 (su ekranı yok) |
| `ipad/en` | iPad Pro 13 inç simülatörü, yatay | 8 (su ekranı yok; demleme günü bildirim izni penceresiyle çıktığı için kaldırıldı) |

## Yeniden üretmek

GitHub › Actions › `screenshots` › Run workflow, `main` dışında bir dal seçin. İş görüntüleri o dalın bu klasörüne yazar. Araçlar: `tools/ekran/`, `ios/DemlemeUITests/ShowcaseScreenshotUITests.swift`.

## Çekim sırasında görülen sorunlar (düzeltilmedi)

1. iPad "Su profilleri" ekranı, su profili varsa uygulamayı kapatıyor: `IPadText.state` içinde `water` ve `mash` anahtarları yok.
2. iPad "Bugün" ve "Takvim" ham veri gösteriyor (kimlik numaraları, İngilizce kodlar).
3. iPhone'da parti › menü › Fermantasyon simülatörde açılmadı. iPhone fermantasyon görüntüsü tank kodu taratma yolundan alındı.
4. Türkçe iPhone ve iPad ekranlarında İngilizce kalan yazılar var ("Production", "Day in stage", "brewing", "Task").
5. iPhone "Bugün" ekranında "Tamamla" düğmesi "Demlemeye dön" şeridiyle üst üste biniyor.
