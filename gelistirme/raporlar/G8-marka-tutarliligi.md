# G8 — Marka Tutarlılık Raporu

Tarih: 2026-11-30

Kaynak dalı: `main`

## Özet

- Pazarlama sitesinde marka adı `GRISTORA`; kabul edilmiş sembol ve favicon dosyaları kaynakla bağlanmıştır.
- Web uygulamasının testte beklenen marka adı `GRISTORA`; ancak çalışma oturumu için gerçek iOS adı hâlâ `Demleme` biçimindedir.
- iOS kodunun görünür ana ekran metni `Demleme`dir.
- Pazarlama sitesi özellikleri çoğunlukla planlanan veya sonraki aşama kapsamını açıkça gösterir.

## Logo, simge ve ad

| Yüzey | Bulgu | Kaynak | Durum |
|---|---|---|---|
| Web app | Testler marka adını `GRISTORA` bekler | `web/src/App.test.tsx:18`, `web/src/App.test.tsx:30` | Uyumlu |
| Web app | Shell marka adı veriyle gelir | `web/src/App.tsx:11`, `web/src/shell/AppShell.tsx:57` | Birincil kaynak kataloğu doğrulanmalı |
| iOS app | Xcode proje adı `Demleme` | `ios/project.yml:3` | Uyumsuz |
| iOS app | Kullanıcıya görünen iOS adı `Demleme` | `ios/project.yml:55`, `ios/Demleme/App/ContentView.swift:7`, `ios/DemlemeUITests/DemlemeUITests.swift:14` | Uyumsuz |
| iOS app | AppIcon varlık dosyaları mevcut, marka adı alanı değil | `ios/Demleme/Assets.xcassets/AppIcon.appiconset/Contents.json` | Görsel inceleme gerekli |
| Marketing | Ana sayfa adı `GRISTORA` | `marketing-site/src/pages/index.astro:20-25` | Uyumlu |
| Marketing | Seçilen sembol dosyası marka açıklaması içerir | `marketing-site/public/brand/gristora-symbol.svg:2-3` | Kaynak var |
| Marketing | Favicon `title=GRISTORA` ve GRISTORA sembolü kullanır | `marketing-site/public/favicon.svg:1` | Uyumlu |
| Marketing | Footer ve header `GRISTORA` gösterir | `marketing-site/src/components/SiteHeader.astro:38`, `marketing-site/src/pages/index.astro:201-206` | Uyumlu |

## Ürün özellikleri

| Pazarlama iddiası | Uygulamadaki kanıt | Sınıf |
|---|---|---|
| Web iPad, iPhone ve Mac/PC deneyimi | Yolla birlikte route, SwiftUI ve React kodu | Doğru/var |
| Tarif tasarımı, sürümleri ve tarif listesi | Web route ve sunucu API kapsamı | Kısmen mevcut |
| Demleme günü ölçüm ve parti kayıtları | iOS ve sunucu batch/measurement dosyaları | Kısmen mevcut |
| Fermentasyon izleme | İlgili iOS/module view ve sunucu endpointleri | Kısmen mevcut |
| Stok ve malzeme yönetimi | Sunucu ve web container/stock kodu | Kısmen mevcut |
| Import/export ve araçlar | Marketing sayfası bunları planlanan veya değerlendirme kapsamı olarak ifade eder | Plan/later |
| Connected apps / MCP / OAuth | ISLER M2-M5 satırlarında gelecekteki ürün aşaması | Later |
| Apple Watch | Marketing açıkça desteklenmediğini söyler | Not supported |
| Android ve ayrı Mac/Windows uygulamaları | Marketing açıkça kapsam dışı olduğunu söyler | Not in scope |

## Öncelikli düzeltmeler

1. iOS Xcode proje adını, display name alanını ve görünür iOS başlığını GRISTORA ile eşleştir.
2. Geriye kalan `Demleme` test ve UI adlarını ürün adından çıkarmadan, yalnız G6 kapsamıyla birlikte düzelt.
3. iOS AppIcon ve launch screen görsellerini kabul edilen sembolle karşılaştır; yalnız dosya taraması görsel incelemeyi değiştirmez.
4. Pazarlama metinlerinde planlanan/gelecek/gerçekleşen kapsam ayrımını koru. Özellikle import/export, cihaz, export ve MCP claims.

## Sınırlamalar

- Bu rapor kaynak dosyaları ve mevcut testleri inceler.
- Gerçek cihaz, App Store ekranı ve yayımlanmış görseller doğrulanmadı.
- Görsel dosya farkları ürün adı hatası olarak varsayılmadı.
- Pazarlama claim’i sunucu endpoint veya uygulama ekranı kanıtı yoksa “later” veya “planned” olarak sınıflandı.
