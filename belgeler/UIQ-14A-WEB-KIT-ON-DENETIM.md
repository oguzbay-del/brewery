# UIQ-14A — Web Kit geçişi ve görsel kabul denetimi hazırlığı

**Denetim tarihi:** 2026-12-01

**İncelenen ana dal tabanı:** `43544ce` (`main`, #826; #808 tabanından güncellendi)
**Kapsam:** Yalnız ürün web arayüzü; UIQ-14 nihai kabulü değildir.

Bu rapor, ana daldaki kodu ve mevcut test tanımlarını inceler. Görsel testleri çalıştırmaz. UIQ-10B çalışma zamanı ekran kanıtı #802'nin kapsamındadır. Kod, ekran veya test değişikliği içermez.

## Sonuç

Ana dalda gezinme beş hash yolu tanımlar. Bunlardan yalnız `/batches`, `/containers` ve `/settings` ürün içeriğine bağlıdır. `/` ve `/recipes` başlık gösterir; tarif listesi bileşeni `/recipes` yoluna bağlanmamıştır. Mevcut görsel rapor bu beş yolu denetler, E01–E64 ekranlarını denetlemez.

Kit beş dışa aktarılan bileşen içerir. Ürün kodundaki üç Kit ithalatı yalnız tarif listesi, parti başlatma ve demleme günü bileşenlerindedir. Bu ithalatlarda `StateView`, `Callout` ve `StatusBadge` kullanılır; `SummaryCard` ile `AlarmMark` galeri dışında ürün koduna bağlanmaz. UIQ §4.2'deki üç modül uyarısı sınıfı, yerel fıçı `StatusBadge` bileşeni ve tema seçicisi kopyaları hâlâ mevcuttur. Ürün, shell veya test hazırlığı kodunda Kit galerisi dışında 14 yerel `<select>` vardır. Bazı özellik bileşenleri ve testleri vardır, ancak ürün rotasına bağlanmamıştır.

Kodda dört CSS tema değeri ile TR/EN katalogları bulunur. Mevcut route fixture'ı istenen tema ve dili gerçek uygulama tercihine bağladığını kanıtlamaz. Görsel rapor istenen ve uygulanan değerleri kaydeder, ancak eşit olduklarını doğrulamaz. Gerçek viewport, axe, tema ve dil sonucu bu denetimde elde edilmemiştir.

## Kanıt anahtarı

| Anahtar | Ana daldaki kanıt |
|---|---|
| **M** | Ekran adı, `pane-*` kimliği ve Ev/İşletme kapsamı: [`belgeler/URUN-EKRAN-MATRISI.md:54-117`](URUN-EKRAN-MATRISI.md). |
| **R** | Uygulama yolları: [`web/src/shell/navigation.ts:1-13`](../web/src/shell/navigation.ts); gerçek içerik dalları: [`web/src/shell/routes.tsx:40-65`](../web/src/shell/routes.tsx). |
| **S** | Shell, tema seçicisi ve navigation: [`web/src/shell/AppShell.tsx:24-85`](../web/src/shell/AppShell.tsx). |
| **K** | Kit'in dışa aktarılan beş parçası: [`web/src/kit/index.ts:1-10`](../web/src/kit/index.ts). Ürün kodundaki tek Kit ithalatları tarif listesinde `StateView` için [`web/src/recipes/list/RecipeList.tsx:2,235-250`](../web/src/recipes/list/RecipeList.tsx), parti başlatmada `Callout` ve `StateView` için [`web/src/batches/start/StartBatchForm.tsx:3,192-284`](../web/src/batches/start/StartBatchForm.tsx), demleme gününde üç parça için [`web/src/batches/brew-day/BrewDayScreen.tsx:3,268-353`](../web/src/batches/brew-day/BrewDayScreen.tsx). `SummaryCard` ve `AlarmMark` yalnız galeri örneklerindedir: [`web/src/kit/gallery/main.tsx:49-68`](../web/src/kit/gallery/main.tsx). |
| **D** | Tekrarlı modül uyarıları: [`web/src/modules/ModuleGate.tsx:21-110`](../web/src/modules/ModuleGate.tsx), [`web/src/shell/shell.css:100-116`](../web/src/shell/shell.css). Yerel fıçı `StatusBadge`: [`web/src/containers/ContainersScreen.tsx:36-42`](../web/src/containers/ContainersScreen.tsx). Galeri dışındaki 14 yerel `<select>`; shell [`web/src/shell/AppShell.tsx:73`](../web/src/shell/AppShell.tsx), özellikler [`web/src/imports/ImportScreen.tsx:141`](../web/src/imports/ImportScreen.tsx), [`web/src/devices/DevicesScreen.tsx:95`](../web/src/devices/DevicesScreen.tsx), [`web/src/alerts/AlertRuleForm.tsx:117`](../web/src/alerts/AlertRuleForm.tsx), [`web/src/tools/ToolForm.tsx:148`](../web/src/tools/ToolForm.tsx), [`web/src/equipment/EquipmentWizard.tsx:130`](../web/src/equipment/EquipmentWizard.tsx), parti listesi/başlatma [`web/src/batches/BatchListScreen.tsx:158`](../web/src/batches/BatchListScreen.tsx), [`web/src/batches/start/StartBatchForm.tsx:221`](../web/src/batches/start/StartBatchForm.tsx), fıçılar [`web/src/containers/ContainersScreen.tsx:282,468`](../web/src/containers/ContainersScreen.tsx), tarif listesi [`web/src/recipes/list/RecipeList.tsx:188-221`](../web/src/recipes/list/RecipeList.tsx). |
| **V** | Kit gallery raporu: [`web/e2e/visual/gallery-report.spec.ts:9-98`](../web/e2e/visual/gallery-report.spec.ts); ürün rota raporu: [`web/e2e/visual/route-report.spec.ts:28-125`](../web/e2e/visual/route-report.spec.ts); fixture ve rotalar: [`web/e2e/visual/route-fixtures.ts:82-292`](../web/e2e/visual/route-fixtures.ts); kapsam özeti: [`web/e2e/visual/README.md:1-9`](../web/e2e/visual/README.md). |
| **T** | Gerçek yerel tercih anahtarları: [`web/src/i18n/catalog.ts:4-48`](../web/src/i18n/catalog.ts), [`web/src/shell/ThemeProvider.tsx:4-42`](../web/src/shell/ThemeProvider.tsx). Tema token seçicileri: [`web/src/styles/tokens.css:181-275`](../web/src/styles/tokens.css). |
| **B** | Parti rotası, listesi ve özeti: [`web/src/batches/BatchRoute.tsx:1-15`](../web/src/batches/BatchRoute.tsx), [`web/src/batches/BatchRoute.test.tsx`](../web/src/batches/BatchRoute.test.tsx), [`web/src/batches/BatchListScreen.tsx:20-69,81-216`](../web/src/batches/BatchListScreen.tsx), [`web/src/batches/BatchListScreen.test.tsx:21-251`](../web/src/batches/BatchListScreen.test.tsx), [`web/src/batches/api.ts`](../web/src/batches/api.ts). |
| **C** | Fıçı/kap akışı: [`web/src/containers/ContainersScreen.tsx:92-180,559-569`](../web/src/containers/ContainersScreen.tsx), [`web/src/containers/ContainersScreen.test.tsx:100-175`](../web/src/containers/ContainersScreen.test.tsx), [`web/src/containers/api.ts:1-72`](../web/src/containers/api.ts). |
| **F** | Bağımsız özellik bileşenleri, API ve testleri: import [`web/src/imports/ImportScreen.tsx`](../web/src/imports/ImportScreen.tsx), [`web/src/imports/api.ts`](../web/src/imports/api.ts), [`web/src/imports/ImportScreen.test.tsx`](../web/src/imports/ImportScreen.test.tsx); araçlar [`web/src/tools/ToolsScreen.tsx`](../web/src/tools/ToolsScreen.tsx), [`web/src/tools/api.ts`](../web/src/tools/api.ts), [`web/src/tools/ToolsScreen.test.tsx`](../web/src/tools/ToolsScreen.test.tsx); uyarılar [`web/src/alerts/AlertRulesScreen.tsx`](../web/src/alerts/AlertRulesScreen.tsx), [`web/src/alerts/api.ts`](../web/src/alerts/api.ts), [`web/src/alerts/AlertRulesScreen.test.tsx`](../web/src/alerts/AlertRulesScreen.test.tsx); ekipman [`web/src/equipment/EquipmentScreen.tsx`](../web/src/equipment/EquipmentScreen.tsx), [`web/src/equipment/api.ts`](../web/src/equipment/api.ts), [`web/src/equipment/EquipmentScreen.test.tsx`](../web/src/equipment/EquipmentScreen.test.tsx); cihazlar [`web/src/devices/DevicesScreen.tsx`](../web/src/devices/DevicesScreen.tsx), [`web/src/devices/api.ts`](../web/src/devices/api.ts), [`web/src/devices/DevicesScreen.test.tsx`](../web/src/devices/DevicesScreen.test.tsx); takvim [`web/src/calendar/CalendarScreen.tsx`](../web/src/calendar/CalendarScreen.tsx), [`web/src/calendar/api.ts`](../web/src/calendar/api.ts), [`web/src/calendar/CalendarScreen.test.tsx`](../web/src/calendar/CalendarScreen.test.tsx). |
| **X** | Diğer feature/API/test akışları: tarif listesi [`web/src/recipes/list/RecipeList.tsx`](../web/src/recipes/list/RecipeList.tsx), [`web/src/recipes/list/api.ts`](../web/src/recipes/list/api.ts), [`web/src/recipes/list/RecipeList.test.tsx`](../web/src/recipes/list/RecipeList.test.tsx); demleme günü [`web/src/batches/brew-day/BrewDayScreen.tsx`](../web/src/batches/brew-day/BrewDayScreen.tsx), [`web/src/batches/brew-day/api.ts`](../web/src/batches/brew-day/api.ts), [`web/src/batches/brew-day/BrewDayScreen.test.tsx`](../web/src/batches/brew-day/BrewDayScreen.test.tsx); parti başlatma [`web/src/batches/start/StartBatchForm.tsx`](../web/src/batches/start/StartBatchForm.tsx), [`web/src/batches/start/api.ts`](../web/src/batches/start/api.ts), [`web/src/batches/start/StartBatchForm.test.tsx`](../web/src/batches/start/StartBatchForm.test.tsx); bağlı uygulamalar [`web/src/connected/ConnectedAppsScreen.tsx`](../web/src/connected/ConnectedAppsScreen.tsx), [`web/src/connected/api.ts`](../web/src/connected/api.ts), [`web/src/connected/ConnectedAppsScreen.test.tsx`](../web/src/connected/ConnectedAppsScreen.test.tsx); abonelik [`web/src/settings/SubscriptionDetails.tsx`](../web/src/settings/SubscriptionDetails.tsx), [`web/src/settings/useBilling.ts`](../web/src/settings/useBilling.ts), [`web/src/settings/SubscriptionDetails.test.tsx`](../web/src/settings/SubscriptionDetails.test.tsx), [`web/src/api/billing.ts`](../web/src/api/billing.ts); güvenlik [`web/src/security/SecurityScreen.tsx`](../web/src/security/SecurityScreen.tsx), [`web/src/security/api.ts`](../web/src/security/api.ts), [`web/src/security/SecurityScreen.test.tsx`](../web/src/security/SecurityScreen.test.tsx); Ayarlar modül listesi [`web/src/settings/ModulesList.tsx`](../web/src/settings/ModulesList.tsx), [`web/src/settings/ModulesList.test.tsx`](../web/src/settings/ModulesList.test.tsx), [`web/src/api/modules.ts`](../web/src/api/modules.ts). |
| **N** | Mevcut route görsel hücreleri yalnızca fixture rotalarına dayanır. `waitForRouteReady` genel shell başlığını arar; route testi bu başlığı, hash'i ve session/meta mock'larını doğrular. Feature endpoint eşleşmeyen istekler 404 alır ve `unmatchedRequests` sayacı route raporunda boş olma koşulu değildir. Kaynak: **V**. |

Satırdaki **Rota**, **Bileşen**, **Kısmi** ve `—` değerleri sırasıyla rota içeriğini, rotaya bağlanmamış bileşeni, kısmi/çapraz kesen kanıtı ve incelenen ana dalda kanıt yokluğunu gösterir. Bunlar ekran tamamlanma durumu değildir. Köşeli kanıt anahtarları yukarıdaki dosya referanslarına gider. `API` ifadesi web istemcisinin entegrasyon kanıtını belirtir; sunucu endpoint'inin yokluğu hakkında hüküm vermez.

Rota kanıtı ile özellik kanıtı ayrıdır. **Rota** yalnız `/batches`, `/containers` veya `/settings` içeriğine bağlı bileşenleri belirtir. **Bileşen** değeri, kaynak ve testleri bulunup `RouteContent` tarafından çağrılmayan özelliği belirtir. İçe aktarma, araçlar, uyarılar, ekipman, cihaz, takvim, parti başlatma, demleme günü, bağlı uygulamalar, güvenlik ve abonelik bunun örnekleridir.

Doğrulanan ürün Kit kullanımı yalnız şu üç bağdır:

| Bağlı dosya | İthal edilen Kit parçaları | Rota durumu |
|---|---|---|
| `web/src/recipes/list/RecipeList.tsx` | `StateView` | `/recipes` rotasına bağlı değil. |
| `web/src/batches/start/StartBatchForm.tsx` | `Callout`, `StateView` | `RouteContent` rotasına bağlı değil. |
| `web/src/batches/brew-day/BrewDayScreen.tsx` | `Callout`, `StateView`, `StatusBadge` | `RouteContent` rotasına bağlı değil. |

## E01–E64 ekran envanteri

Matriste web kapsamı açıkça dışlanmayan tüm ekranlar incelendi. E37 yalnızca opsiyonel Apple Watch ekranıdır ve web kapsamı dışındadır. E24, matris adında iPhone saha akışı olarak tanımlansa da web sütununda `?` kaldığından burada kapsam dışı sayılmamıştır.

| Ekran / panel | Plan modu | Web kanıtı: route, bileşen, API ve test | Kit / kopya | Eksik web kabul kanıtı |
|---|---|---|---|---|
| E01 Tarif sihirbazı · `pane-wiz` | Ev MVP | —; **R** yollarında ekran yok. | — | Route, API, test, tema/dil ve görsel kanıt yok. |
| E02 Tarif editörü · `pane-ed` | Ev MVP | —; **R** yollarında ekran yok. | — | Route, API, test, tema/dil ve görsel kanıt yok. |
| E03 Kaynatma programı · `pane-tl` | Ev MVP | —; **R** yollarında ekran yok. | — | Route, API, test, tema/dil ve görsel kanıt yok. |
| E04 Demleme günü · `pane-bd` | Ev MVP | Bileşen; brew-day bileşeni ve testleri var, shell yolundan çağrılmıyor [X]. | `Callout`, `StateView`, `StatusBadge` kullanılır [K]. | Gerçek route, ürün API mock'u ve rota görsel kanıtı yok. |
| E05 Kağıt, aktarma ve düzeltme · `pane-pp` | Ev MVP | —; **R** yollarında ekran yok. | — | Route, API, test, tema/dil ve görsel kanıt yok. |
| E06 Fermantasyon · `pane-fe` | Ev MVP | —; **R** yollarında ekran yok. | — | Route, API, test, tema/dil ve görsel kanıt yok. |
| E07 Stok ve alışveriş listesi · `pane-inv` | Ev MVP; lotlar İşletme | —; **R** yollarında ekran yok. | — | Ev/İşletme ayrımı dâhil route, API, test ve görsel kanıt yok. |
| E08 Ayarlar · `pane-st` | Ev MVP | Kısmi; `/settings` yalnızca modül listesini gösterir. Connected Apps bileşen/testi var, Ayarlar'a bağlanmamış [R/X]. | `ModuleGate` uyarıları mevcut kopyalardır [D]; ekranın kendisi Kit kullanmaz. | Tam Ayarlar akışı ve Connected Apps için route/API-görsel kabul kanıtı yok. |
| E09 Üretim panosu · `pane-pr` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | Route, API, test ve ISA-101 görsel kanıtı yok. |
| E10 İlk açılış · `pane-ob` | Ev MVP | Kısmi; ekipman sihirbazı ayrı bileşen olarak mevcut [F], onboarding rotası değil. | Ekipman formunda Kit kullanımı doğrulanmadı. | Mod/bölge/ekipman/giriş birleşik akışı için route ve kabul kanıtı yok. |
| E11 Tarif ve parti listesi · `pane-rl` | Ev MVP | Kısmi; `/batches` parti listesi/arama/filtre/pagination API ve testleriyle bağlı [R/B]. `RecipeList` API/testi mevcut, `/recipes` içinde render edilmez [X]. | `RecipeList` `StateView` kullanır; parti ve tarif filtrelerinde yerel `<select>` kullanılır [K/D]. | Tarif ve parti tek ekran kapsamı, klasör/etiket filtreleri ve gerçek tarif route görsel kanıtı eksik. |
| E12 Su ve mash pH · `pane-wa` | Ev MVP | —; **R** yollarında ekran yok. | — | Route, API, test ve hesap sonucu kabul kanıtı yok. |
| E13 Mash adımları ve maya starter · `pane-mm` | Ev MVP | —; **R** yollarında ekran yok. | — | Route, API, test ve görsel kanıt yok. |
| E14 İçe aktarma eşleştirme · `pane-im` | Ev MVP | Bileşen; import akışı ve component/API testleri var, route yok [F]. | Mevcut Kit kullanımı saptanmadı. | Route ve eşleştirme akışının gerçek ekran/API görsel kanıtı yok. |
| E15 Parti özeti · `pane-bs` | Ev MVP | Kısmi; parti listesinden seçilen kayıt özeti API ile yüklenir; loading/error/retry ve test vardır [R/B]. | Mevcut Kit kullanımı saptanmadı. | Plan–gerçekleşen raporu ve tadım notu tam değil; görsel kanıt yok. |
| E16 Araçlar · `pane-tools` | Ev MVP | Bileşen; araç ekranı ve hesap API/testleri var, route yok [F]. | Mevcut Kit kullanımı saptanmadı. | Gerçek route, araç türlerinin tamamı için kabul ve görsel kanıt yok. |
| E17 Malzeme kütüphanesi detayı · `pane-ing` | Ev MVP | —; **R** yollarında ekran yok. | — | Route, API, test ve görsel kanıt yok. |
| E18 Tarif ve sürüm karşılaştırma · `pane-cmp` | Ev MVP | —; **R** yollarında ekran yok. | — | Route, API, test ve görsel kanıt yok. |
| E19 Bugün · `pane-td` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | Üretim panosu ile tutarlı operatör ekranı ve ISA-101 kanıtı yok. |
| E20 Onay kutusu · `pane-ap` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | Onay/serbest bırakma route, API, test ve yetki kanıtı yok. |
| E21 Kalite · `pane-qa` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | Spesifikasyon, laboratuvar, serbest bırakma için kanıt yok. |
| E22 CIP ve ambalaj kaydı · `pane-cip` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | Route, API, test ve kanıt yok. |
| E23 Fıçılar · `pane-kg` | İşletme 2. sürüm | Kısmi; `/containers` fıçı listesi/detayı/olay/etiket API ve ekran testleriyle bağlı [R/C]. | Yerel durum rozeti Kit `StatusBadge` yerine ayrı uygulanır; form kontrolleri yerel `<select>` [C/K]. | QR tarama ve tam fıçı akışı; 7 viewport, 4 tema, TR/EN ve ekran görsel kanıtı yok. |
| E24 Saha taraması · `pane-sh` | İşletme 2. sürüm | —; rota listesinde saha akışı yok [R]. Web uygulanabilirliği matriste belirsiz (`?`). | — | Önce web platform kapsamı doğrulanmalı; tarama web ekranı veya açık kapsam dışı kanıtı yok. |
| E25 Maya yönetimi · `pane-ym` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | Hasat/jenerasyon route, API ve kabul kanıtı yok. |
| E26 Raporlar · `pane-rp` | İşletme 2. sürüm | —; **R** yollarında ekran yok. | — | Route, rapor API, test ve görsel kanıt yok. |
| E27 Fermantasyon profili editörü · `pane-fp` | Ev MVP | —; **R** yollarında ekran yok. | — | Route, API, test ve görsel kanıt yok. |
| E28 Otomatik uyarı kuralları · `pane-ru` | Ev MVP | Bileşen; kural ekranı ve testleri var, route yok [F]. | Mevcut Kit kullanımı saptanmadı. | Gerçek ekran route/API durumları ve görsel kanıt yok. |
| E29 Ekipman sihirbazı · `pane-eqw` | Ev MVP | Bileşen; ekipman/sihirbaz bileşeni ve testleri var, onboarding veya ayrı route yok [F]. | Mevcut Kit kullanımı saptanmadı. | Dört soruluk plan akışı ve gerçek route görsel kanıtı yok. |
| E30 Cihaz eşleştirme · `pane-dv` | Ev MVP | Bileşen; cihaz ekranı, API ve testleri var, route yok [F]. | Native `<select>` kullanımı mevcut. | Eşleştirme route'u ve gerçek cihaz durumlarında görsel kanıt yok. |
| E31 Mal kabul ve stok sayımı · `pane-rcv` | Ev MVP | —; **R** yollarında ekran yok. | — | Mal kabul, lot/stok API ve test kanıtı yok. |
| E32 Takvim ve geriye planlama · `pane-cal` | Ev MVP | Bileşen; takvim/geriye plan bileşeni ve testleri var, route yok [F]. | Mevcut Kit kullanımı saptanmadı. | Takvim route'u, tüm plan durumları ve görsel kanıt yok. |
| E33 Mead, cider, seltzer tarifi · `pane-mead` | Ev MVP | Kısmi; `RecipeList` bu tarif türlerinin filtre değerlerini içerir; route ve tarif oluşturma kanıtı yok [C/X]. | `StateView` kullanımı mevcut; tarif yazım bileşeni doğrulanmadı. | Özel tarif akışı ve route/API/test/görsel kabul kanıtı yok. |
| E34 Boş, bağlantı yok ve hata durumları · `pane-es` | Ev MVP | Kısmi; çeşitli bileşenlerde loading/empty/error durumu var [B/F/X]; ayrı ortak ekran yok. | `StateView` bazı feature bileşenlerinde kullanılır; modül mesajları ayrı kopyalardır [D/K]. | Çevrimdışı, izin, tüm hata ve boş durumları için route-bazlı kabul/axe kanıtı yok. |
| E35 Abonelik ve ödeme · `pane-sub` | Ev MVP | Bileşen; abonelik ayrıntısı ve testleri var, `/settings` rotasına bağlı değil [X]. | Mevcut Kit kullanımı saptanmadı. | Checkout/portal görsel akışı için route ve kabul kanıtı yok. |
| E36 Global arama · `pane-se` | Ev MVP | —; **R** yollarında ekran yok. | — | Arama route/API/test ve görsel kanıtı yok. |
| E37 Apple Watch · `pane-wt` | İleride, opsiyonel | —; web platformu matris tarafından dışlanır. | Uygulanamaz. | Web kabul kapsamı dışı. |
| E38 Stil kılavuzu karşılaştırması · `pane-sg` | Ev MVP | —; **R** yollarında ekran yok. | — | BJCP/BA görünümü ve kabul kanıtı yok. |
| E39 Tank hareketi · `pane-mv` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | Transfer/bölme/birleştirme route, API ve kanıtı yok. |
| E40 Ortak cihazda kullanıcı değiştirme · `pane-us` | İşletme çekirdek | —; **R** yollarında kullanıcı değiştirme yok. | — | Ortak cihaz ve kullanıcı değiştirme kanıtı yok. |
| E41 Kullanıcı davet akışı · `pane-us` | İşletme çekirdek | —; **R** yollarında davet yok. | — | Davet oluşturma/kabul ve görsel kanıt yok. |
| E42 Denetim kaydı · `pane-au` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | Denetim kaydı ekranı/API/test kanıtı yok. |
| E43 Sapma kaydı · `pane-dvx` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | Kalite sapması route/API/test kanıtı yok. |
| E44 Etiket bilgisi · `pane-lb` | İşletme 2. sürüm | —; **R** yollarında ekran yok. | — | Etiket bilgisi ekranı ve görsel kanıtı yok. |
| E45 Günlük tank turu çıktısı · `pane-tt` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | Tur çıktısı ve kabul kanıtı yok. |
| E46 Parti başlatma · `pane-pb` | Ev MVP | Bileşen; start-batch formu/API/testleri var, route çağırmıyor [X]. | `Callout` ve `StateView` kullanılır [K]. | Gerçek tariften partiye route ve ekran görsel kanıtı yok. |
| E47 Tarif ölçekleme · `pane-sc` | Ev MVP | —; **R** yollarında ekran yok. | — | Route, API, test ve görsel kanıt yok. |
| E48 Hesap · `pane-ac` | Ev MVP | Kısmi; güvenlik bileşeni oturum/kimlik/passkey yönetir, ancak route dışı ve hesap silme ekranı değildir [X]. | Mevcut Kit kullanımı saptanmadı. | Hesap silme dâhil plan kapsamı ve route/API/izin kanıtı yok. |
| E49 Tank detayı · `pane-tk` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | Tank detayı ve ISA-101 kanıtı yok. |
| E50 Lot izlenebilirlik raporu · `pane-lt` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | Lot API, rapor ve kabul kanıtı yok. |
| E51 “Nasıl hesaplandı” · `pane-hw` | Ev MVP | —; araç API'si E16'ya aittir; ayrı açıklama ekranı/route yok. | — | Hesap açıklaması, erişilebilir alternatif ve görsel kanıt yok. |
| E52 Kendi malzemesini ekle · `pane-ci` | Ev MVP | —; **R** yollarında ekran yok. | — | Malzeme ekleme route/API/test kanıtı yok. |
| E53 Su analiz raporu girişi · `pane-wr` | Ev MVP | —; **R** yollarında ekran yok. | — | Veri girişi ve kabul kanıtı yok. |
| E54 Kalibrasyon · `pane-cl` | Ev MVP | —; **R** yollarında ekran yok. | — | Kalibrasyon önerileri ve kanıt yok. |
| E55 Operatör görünümü · `pane-op` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | ISA-101 normal/deviation durumu ve görsel kanıt yok. |
| E56 Pano ve Bugün düzenleme · `pane-dz` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | Kart ekleme/sıralama/kayıtlı görünüm kanıtı yok. |
| E57 Bildirim yönlendirme · `pane-nt` | Ev MVP; vardiya/yükseltme İşletme çekirdek | —; **R** yollarında ekran yok. | — | Her iki modun bildirim kuralları, API ve görsel kanıtı yok. |
| E58 Mod ayrımı · `pane-md` | Ev MVP | Kısmi; `ROUTE_MODULES` ve `ModuleGate` erişim/kapalı durumunu yönetir; mod seçme ekranı yok [R/D]. | Modül uyarısı Kit `Callout` yerine kopya kullanır [D]. | Ev/İşletme mod ayarı ve ekran haritası route/API/kanıtı yok. |
| E59 Kaplar · `pane-kp` | Ev MVP; kutu/cask İşletme çekirdek | Kısmi; `/containers` package type ve container API'leri kullanır; mevcut ekran/test “Fıçılar” kapsamını doğrular [R/C]. | Yerel durum rozeti Kit `StatusBadge` yerine ayrı uygulanır; yerel select kontrolleri [C/K]. | Şişe/kutu/keg/cask ayar taksonomisi ve tam görsel kanıt yok. |
| E60 Gezinme kalıpları · `pane-gz` | Ev MVP | Kısmi; beş hash yolu, aktif gezinme, skip link ve temel route testi vardır [R/S]. | Tema `<select>` bileşeni `SelectField` değildir [S]. | Derin bağlantı, sheet/silme onayı, “Demlemeye dön” ve responsive shell kabulü yok. |
| E61 Bildirim kutusu · `pane-bk` | Ev MVP | —; **R** yollarında ekran yok. | — | Liste/eylem/geçmiş route ve kanıtı yok. |
| E62 Giriş ve hesap bağlama · `pane-gi` | Ev MVP | Kısmi; güvenlik alt ekranı oturum/kimlik/passkey işlemleri ve testlerini içerir; auth/account-linking route'u değildir [X]. | Mevcut Kit kullanımı saptanmadı. | Giriş ve e-posta bağlantı akışları için route/API/izin/görsel kanıtı yok. |
| E63 Yardım ve destek · `pane-yd` | Ev MVP | —; **R** yollarında ekran yok. | — | Yardım arama/talep/erişim izni route ve kanıtı yok. |
| E64 Davet kabulü · `pane-dk` | İşletme çekirdek | —; **R** yollarında ekran yok. | — | Davet edilen taraf, ortak cihaz PIN'i ve süre sonu için kanıt yok. |

## Tema, dil ve görsel kabul boşlukları

1. **Tema kapsamı mevcut, gerçek uygulama sonucu doğrulanmıyor.** CSS dört değeri tanımlar: `light`, `dark`, `contrast`, `contrast-dark` (**T**). Ürün `ThemeProvider` yalnızca `light`, `dark`, `high-contrast` tercihlerini saklar; yüksek kontrast CSS değeri sistemin koyu/açık temasına bağlıdır (**T**). Route fixture `theme`, `gristora.theme`, `locale`, `gristora.locale` anahtarlarını yazar; ürün ise `demleme.theme` ve `demleme.locale` okur. Fixture ayrıca `data-theme` ve `html.lang` değerlerini yazar, sonra ekrandaki select'leri arar. Ürün shell'inde dil seçicisi yoktur; tema select'i yalnızca `light`, `dark`, `high-contrast` seçeneklerini verir (**S/T/V**). Fixture uygulanan `data-theme`/`lang` değerlerini raporlar, fakat her ikisinin hücre isteğine eşit olduğunu assert etmez (**V**). Bu yüzden route test adı tek başına hücrede doğru dil/temayı kanıtlamaz.
2. **Galeri yalnız Türkçe içeriklidir.** Galeri raporu dört CSS temasını ve yedi viewport ile 320/640 px reflow genişliğini test tanımında döngüye alır, ancak Türkçe sabit kataloğu kullanır (**V**). İngilizce galeri kanıtı yoktur.
3. **Ürün rotası, screen route değildir.** Görsel fixture yalnızca `/`, `/recipes`, `/batches`, `/containers`, `/settings` yollarını tanımlar (**V**). Uygulama render'ı yalnızca batch, container ve module list bileşenlerini bu yollara bağlar (**R**). `/recipes` için genel başlık, tarif ekranı yerine route-ready kanıtı sağlayabilir. Batch başlığının workspace/module hazır olduğunda gizlenmesi, route fixture'ın `app-route-heading` şartını gerçek parti listesiyle eşleştirmeyebilir (**R/V**). Bu durum #802'nin gerçek route, contract-valid feature mock'u ve screen-specific readiness gereksinimiyle birlikte ele alınmalıdır.
4. **Feature API hatası route raporunu geçersiz kılmıyor.** Fixture session ve meta isteklerini yanıtlar; başka `/v1/` yollarını kaydedip 404 döndürür (**V**). Route raporu unmatched isteklerin boş olduğunu doğrulamaz; session/meta yanıtı ile genel heading/hash/section yeterlidir (**N**). Özellikle batch/container ekranları gerçek feature cevabı yerine hata durumu gösterebilir.
5. **UIQ §7/8 kanıtı eksik.** Geometri raporu overlap, yatay taşma, viewport dışına çıkma ve clipping bulgularını toplar. Alignment grupları opsiyoneldir; route/gallery çağrıları grupları sağlamaz (**V**). Rapor testleri bulguları ek dosyaya yazar, ancak bu bulguların sıfır olmasını koşul yapmaz. Ekran bazında tap hedefi `tap-min`, row density, uzun değer, menü/popover viewport sınırı, dense/loading/empty/error/permission halleri ve klavye sırası için görsel kabul kanıtı yoktur. Bu rapor veya repository incelemesi manuel Claude incelemesinin yerine geçmez.
6. **Screenshot kapsamı sınırlıdır.** Normal görsel koşu baseline üretmez. Ürün rota screenshot'ları yalnızca 1366×1024 ve 820×1180, light/dark, EN için tanımlıdır; galeri TR'dir. Bulgu yoksa route raporu screenshot eklemez (**V**). Bu denetimde görsel koşu, screenshot, axe sonucu veya CI artifact'i incelenmemiştir.

## Bağımsız takip önerileri

Bu öneriler dosya kapsamı içindir; bu rapor issue açmaz ve sahipli dosyaları değiştirmez.

| Öncelik | Dosya kapsamı | Önerilen iş ve kabul sınırı |
|---|---|---|
| 1 | `web/e2e/visual/**` | #802, report fixture'larını gerçek rotalı ekranlara bağlasın. Feature endpoint'leri contract-valid veriyle mock'lansın; unmatched API isteği, yanlış tema/dil ve ekran yerine genel shell başlığı kabul edilmesin. 7 viewport, 4 tema, TR/EN, 320/640 reflow, Chromium/WebKit, geometry/axe ve screenshot gereksinimlerini raporlayıp gerçek sonuç eklesin. |
| 2 | `web/src/shell/**` | UIQ-06 (#447) mevcut shell'i ve tema kontrolünü sahiplenir. Bu denetim `AppShell` veya route dosyasını değiştirmez. Responsive shell, gerçek ekran hazır olma koşulu ve tema `SelectField` geçişi bu bağımlılık tamamlandıktan sonra doğrulansın. |
| 3 | `web/src/modules/ModuleGate.tsx`, `web/src/shell/shell.css` ve ilgili testler | UIQ-13 kapsamındaki `.module-message`, `.module-banner`, `.module-notice` kopyaları `Callout` ile birleştirilsin. Erişim/izin durumları ve canlı bildirim davranışı korunarak test edilsin. Bu, #809/#810 CSS tanılama işinden ayrıdır. |
| 4 | `web/src/containers/ContainersScreen.tsx` ve ilgili testler | E23/E59 ayrımı korunarak yerel fıçı rozeti Kit `StatusBadge` ile eşleştirilsin veya domain çeviricisi açıkça test edilsin. E59'un desteklenen tüm kap türleri ve route-görsel kanıtı ayrı doğrulansın. |
| 5 | Her bağımsız feature dizini (`web/src/imports/**`, `web/src/tools/**`, `web/src/alerts/**`, `web/src/equipment/**`, `web/src/devices/**`, `web/src/calendar/**`, `web/src/batches/start/**`, `web/src/batches/brew-day/**`, `web/src/connected/**`, `web/src/security/**`, `web/src/settings/**`) | Bileşen/testi bulunan ekranlar için ayrı route entegrasyonu ve kabul işi tanımlansın. Ortak route/shell dosyalarına aynı anda farklı iş atanmadan önce #447 ve #802 sahipliği koordine edilsin. Bir özellik testi, ürün rotası veya ekran tamamlanma kanıtı sayılmasın. |
| 6 | Yeni ekran issue'su tanımlanmadan önce | **M** satırında mevcut web ekranı veya feature kanıtı bulunmayan ekranlara dosya listesi uydurulmasın. Önce ayrı ekran issue'su ve API/route sahibi belirlensin; ekran kapsamı ve mod kararı matris/plan kurallarınca korunmalıdır. |

## Sınırlar ve durum

- #447, UIQ-06 shell işidir; #809/#810 CSS denetimidir; #802 çalışma zamanı görsel kapsamını yönetir; #804 nihai gate etkinleştirmesini kapsar. Bu rapor bu işlerin kodunu veya branch'lerini değiştirmez.
- Bu denetimde `npm run format:check`, lint, typecheck, unit test, E2E, axe veya tarayıcı görseli çalıştırılmamıştır. Yalnızca doküman değişikliği yapıldığı için kod doğrulaması iddiası yoktur.
- Rota/özellik ayrımı ve takip önerileri `43544ce` ana dal snapshot'ına aittir. #826 yalnız shell focus/skip-link token kullanımını değiştirdi; bu denetimin ekran ve Kit envanterini değiştirmedi. Yeni route, test, merge veya CI kanıtı eklenince ilgili ekranlar yeniden incelenmelidir.
