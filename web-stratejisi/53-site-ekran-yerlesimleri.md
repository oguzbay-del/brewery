# Siteye yerleştirilen ürün ekranları

[Plan ve ilk envanter](https://github.com/oguzbay-del/brewery/pull/349) · [Görsel dosyaları](../marketing-site/public/images/product/) · [Yerleşimler ve iki dilde altyazılar](../marketing-site/src/data/productScreens.ts)

Kaynak türü HTML arayüz konseptidir. Kaynak dosya `arayuz/demleme-arayuz-konsepti.html`, referans fa00a4e03b9b5d7dd25c0ae42b6d59fb994e482f. Tablodaki sekmeyi açıp ilk .ipad .scr alanını yakalayın. Aynı görsel iki dilde kullanılır. Güncellerken dosyanın adını koruyun, boyutları ve iki altyazıyı kontrol edin. Her sayfadaki bölüm kimliği product-screens. İstisna /how-it-works/: ekranlar ürün turundadır ([ProductTour.astro](../marketing-site/src/components/ProductTour.astro), metinler [productTour.ts](../marketing-site/src/data/productTour.ts)); profesyonel yol `business-workflow` (cal, ed, bd, fe, qa, bs), ev biracısı yolu `home-workflow` (wiz, bd, bs, cmp) bölümündedir. Yerleşim sürümü ve yayın durumu GitHub PR ve Cloudflare deployment geçmişinden izlenir.

| Kaynak sekme | Yüzey | Dosya | İngilizce konumlar (Türkçe eşleri /tr/ altında) |
|---|---|---|---|
| `#pane-ed` | iPad / web | [ed.webp](../marketing-site/public/images/product/ed.webp) | /, /how-it-works/, /features/recipe-design/ |
| `#pane-bd` | iPad | [bd.webp](../marketing-site/public/images/product/bd.webp) | /, /how-it-works/, /homebrewers/, /features/brew-day/ |
| `#pane-fe` | iPad | [fe.webp](../marketing-site/public/images/product/fe.webp) | /, /how-it-works/, /features/fermentation-monitoring/ |
| `#pane-bs` | iPad / web | [bs.webp](../marketing-site/public/images/product/bs.webp) | /, /how-it-works/, /features/production-management/ |
| `#pane-pr` | iPad / web | [pr.webp](../marketing-site/public/images/product/pr.webp) | /breweries/, /modules/, /compare/, /features/production-management/ |
| `#pane-tk` | iPad / web | [tk.webp](../marketing-site/public/images/product/tk.webp) | /breweries/, /features/production-management/ |
| `#pane-qa` | iPad / web | [qa.webp](../marketing-site/public/images/product/qa.webp) | /breweries/, /how-it-works/, /modules/, /features/quality-laboratory/ |
| `#pane-inv` | iPad / web | [inv.webp](../marketing-site/public/images/product/inv.webp) | /modules/, /features/inventory-costing/ |
| `#pane-lt` | iPad / web | [lt.webp](../marketing-site/public/images/product/lt.webp) | /features/inventory-costing/ |
| `#pane-wiz` | iPad | [wiz.webp](../marketing-site/public/images/product/wiz.webp) | /homebrewers/, /how-it-works/, /compare/ |
| `#pane-cmp` | iPad / web | [cmp.webp](../marketing-site/public/images/product/cmp.webp) | /homebrewers/, /how-it-works/, /features/recipe-design/ |
| `#pane-cal` | iPad / web | [cal.webp](../marketing-site/public/images/product/cal.webp) | /how-it-works/, /features/planning-scheduling/ |
| `#pane-tools` | iPad / web | [tools.webp](../marketing-site/public/images/product/tools.webp) | /technical-principles/, /features/brewing-calculations/ |
| `#pane-hw` | iPad / web | [hw.webp](../marketing-site/public/images/product/hw.webp) | /technical-principles/ |
| `#pane-cip` | iPad / web | [cip.webp](../marketing-site/public/images/product/cip.webp) | /features/packaging-compliance/ |
| `#pane-cl` | iPad / web | [cl.webp](../marketing-site/public/images/product/cl.webp) | /features/equipment-calibration/ |
