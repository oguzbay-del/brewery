# React web (#2121)

- **İncelenen commit:** `a9fff8b2425c3a5dabeee5e256740c7623e0e155`
- **Yöntem:** Kaptan (Qwen4-35B) aday bulgu üretti. Claude her adayı koddan doğruladı. Kod değiştirilmedi, test koşulmadı.
- **Kapsam:** `web/src` altında test dışı 441 TypeScript dosyası var (57.939 satır). Bunların 51'i 12 parça halinde gönderildi (22.210 satır, yaklaşık %38). Seçim en büyük dosyalardan yapıldı.
- **Kapsanmayan:** Kalan 390 dosya taranmadı. 338 test dosyası, CSS, `web/e2e`, derleme ve lint ayarları da taranmadı. Gönderilen dosyaların bir kısmı için hiç aday çıkmadı; bu, sorun olmadığını kanıtlamaz. Claude diğer dosyalara yalnız bir bulguyu doğrularken baktı. Erişilebilirlik ve performans ölçülmedi.
- **Güvenlik:** Ayrı tutulan güvenlik bulgusu sayısı: 0. Adaylar arasında güvenlik konusu yoktu. Bu iş bir güvenlik taraması değildir.

## Sonuç

| Karar | Sayı |
| --- | --- |
| DOĞRU | 7 |
| DÜŞÜK DEĞER | 19 |
| YANLIŞ | 8 |
| KANITSIZ | 1 |
| **Toplam** | **35** |

Claude doğrulama sırasında 4 ek bulgu gördü. Bunlar tabloya dahil değildir ve aşağıda işaretlidir.

En önemliler:

1. Taslak kaydedildikten sonra "Hedefle ayarla" kaydı hep 412 alır; ekrandaki yönerge sorunu çözmez (P1, ek bulgu).
2. CIP kaydı ağ hatasından sonra yeniden gönderilirse ikinci kayıt oluşabilir (P2, ek bulgu).
3. Kap listesinde "daha fazla" düğmesine çift basmak aynı satırları iki kez ekler (P2, ek bulgu).
4. Bildirim ekranı bütün geçmişi indirmeden bir şey göstermez (P2).
5. Yaklaşık 3.900 satır web kodu uygulamadan erişilemez; 35 adayın 7'si bu tür kullanılmayan bileşenlerdeydi (P2, ek bulgu).
6. Kaptan'ın dört P1 adayının hiçbiri P1 değildir.

## Doğrulanan bulgular

### P1 · Claude'un ek bulgusu: "Hedefle ayarla" eski ETag ile kalıyor

- **Yer:** `web/src/recipes/adjust/TargetAdjustPanel.tsx:88-97` ve `:131-155`; `web/src/screens/e02/E02Route.tsx:357-379`.
- **Kanıt:** Panel sürümü ve ETag'i yalnız açılışta ve kendi kaydından sonra okur. E02'de aynı ekranda taslak düzenleyici de vardır. Düzenleyici kaydedince `onSaved` yeni ETag'i `savedEtag` alanına yazar. `CostLine` ve `PublishPanel` bu değeri alır, `TargetAdjustPanel` almaz. Panel yeniden kurulmaz, çünkü `DraftPanel` içindeki `token` değişmez.
- **Sonuç:** Kullanıcı taslağı kaydeder, sonra hedefle ayarlar ve kaydeder. İstek eski ETag ile gider ve 412 döner. Mesaj "Taslak bu arada değişti. Önizlemeyi tekrar yap." der. Önizleme ETag'i yenilemez, bu yüzden sonraki kayıt da 412 alır. Sayfa yenilenene kadar çıkış yoktur. Veri kaybı yoktur, sunucu yazmayı reddeder.
- **Aynı yerde ikinci sorun:** Kayıt başarılı olur ama ardından gelen `loadVersion()` (`:137`) hata alırsa ekran "Kaydedilemedi" der. Oysa miktarlar kaydedilmiştir.
- **Öneri:** Güncel ETag'i panele prop olarak ver ve değişince sürümü yeniden oku. 409 ve 412 sonrasında sürümü yeniden oku, eski önizlemeyi kaldır. Kayıt hatası ile yeniden okuma hatasını ayır.
- **Risk / efor:** Düşük / S.
- **Davranış değişir mi:** Evet, hata düzelir.
- **Regresyon testi:** E02'de taslağı kaydet, hedefle ayarla ve kaydet; istek yeni ETag'i taşır. Panelde 412 sonrası önizleme ve kayıt başarılı olur. Kayıt başarılı, yeniden okuma hatalı iken "Kaydedilemedi" görünmez.

### P2 · Claude'un ek bulgusu: CIP kaydının yeniden denemesi yeni anahtar kullanıyor

- **Yer:** `web/src/screens/e22/E22Screen.tsx:234`; `web/src/screens/e22/api.ts:68`.
- **Kanıt:** Ekran `createCipRun(workspaceId, body, {})` çağırır. Anahtar verilmediği için API katmanı her çağrıda yeni UUID üretir. Sunucu bu uçta idempotency uygular (`sunucu/crates/api/src/containers.rs:2149-2155`), ama yeni anahtar yeni iş demektir. Aynı ekrandaki `PackagingForm.tsx:137-141` aynı içerik için anahtarı korur.
- **Sonuç:** Sunucu kaydı yazar, yanıt yolda kaybolur, kullanıcı tekrar basar: iki CIP kaydı oluşur. Tekilliği sağlayan bir veritabanı kısıtı aramada bulunmadı.
- **Öneri:** `PackagingForm` desenini kullan: gövde aynıysa anahtarı koru, başarıda sil.
- **Risk / efor:** Düşük / S.
- **Davranış değişir mi:** Yalnız yeniden denemede.
- **Regresyon testi:** İlk istek ağ hatası verir, ikinci gönderim aynı anahtarı taşır. Alan değişince yeni anahtar üretilir.

### P2 · Claude'un ek bulgusu: Kap listesinde çift basış satırları tekrarlıyor

- **Yer:** `web/src/containers/ContainersScreen.tsx:481-494` ve `:704-708`.
- **Kanıt:** Düğme istek sürerken etkin kalır. `showMore` süren isteği denetlemez. İkinci basış aynı `nextCursor` ve aynı `generation` ile gider. İki yanıt da `setMore` ile eklenir. Ayrıca bu istek hata alırsa yüklenmiş liste yerine tam ekran hata gelir (`:490-492`).
- **Öneri:** İstek sürerken düğmeyi beklemede göster ve ikinci isteği engelle. Hata durumunda mevcut satırları koru. Kaptan'ın aynı yerdeki `AbortController` önerisi (aday 5) bu hatayı çözmez.
- **Risk / efor:** Düşük / S.
- **Davranış değişir mi:** Evet, hata düzelir.
- **Regresyon testi:** Çift basışta tek istek gider ve satırlar tekildir. Sonraki sayfa hata alınca ilk sayfa ekranda kalır.

### P2 · Bildirim ekranı bütün geçmişi indiriyor

- **Yer:** `web/src/notifications/inbox/NotificationInbox.tsx:52-64` (aday 25).
- **Kanıt:** `loadNotifications` imleç bitene kadar 200'lük sayfaları sırayla ister. Ekran son sayfaya kadar yükleniyor durumundadır. Sunucu durum süzgeci olmadan silinmemiş bütün bildirimleri döndürür (`sunucu/crates/api/src/notifications.rs:339-343`). Migration'larda eski bildirimi temizleyen bir iş bulunmadı. Tekrarlanan imlece karşı koruma da yoktur.
- **Sonuç:** Süre bildirim sayısıyla büyür. Küçük hesapta fark edilmez.
- **Öneri:** Önce ilk sayfayı göster, kalanını "daha fazla" ile getir. Gelen kutusu ve geçmiş ayrımı istemcide yapıldığı için yalnız sayfalama yetmez: sunucunun `status` süzgeci tek değer alır, birden çok değer kabul etmesi gerekebilir.
- **Risk / efor:** Orta / M.
- **Davranış değişir mi:** Evet, liste parça parça gelir.
- **Regresyon testi:** İki sayfalı yanıtta ilk sayfa hemen görünür. İlk sayfada açık bildirim yoksa ekran yanlışlıkla "boş" demez.

### P2 · Tarif taslağı düzenleyicisi tek bileşende çok iş yapıyor

- **Yer:** `web/src/recipes/draft/RecipeDraftEditor.tsx:264-` (aday 1) ve `:463-564` (aday 4).
- **Kanıt:** Dosya 810 satırdır. Bileşende 20 `useState` vardır (Kaptan 19 saydı). Form, sürüm çakışması, erişim, hesaplama, oluşturma ve düzenleme aynı yerdedir. `submit` yaklaşık 100 satırdır ve oluşturma ile düzenleme yollarını birlikte taşır.
- **Öneri:** Önce oluşturma ve düzenleme kayıt yollarını ayır. Sonra sürüm çakışması durumunu bir hook'a taşı. İki ayrı PR yap.
- **Risk / efor:** Orta / L. Çakışma ve iptal sırası kolay bozulur.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Mevcut testler. Taşımadan önce şunlar kapsanmış olmalı: çakışmada yeniden uygula ve vazgeç, erişim değişince sıfırlama, aynı anahtarla yeniden deneme.

### P2 · Claude'un ek bulgusu: Uygulamadan erişilemeyen web kodu

- **Yer (`web/src` altında):** `recipes/comparison`, `recipes/fermentation-profile`, `recipes/scaling`, `recipes/water`, `recipes/style-comparison/StyleComparison.tsx`, `router`, `screens/e03`, `screens/e05`, `screens/e13`, `screens/e64`. Ayrıca `screens/e12/E12Route.tsx` içindeki `E12Route` yalnız testte çizilir.
- **Kanıt:** `main.tsx`'ten başlayan statik ve dinamik import taraması bu dosyalara ulaşmaz. Metin araması yalnız test ve `visual.tsx` kullanımlarını gösterir. Toplam yaklaşık 3.900 satırdır (testler hariç). Bazılarının yerini bağlı ekranlar almıştır: davet için `invites/InviteAcceptanceScreen`, fermantasyon profili için `screens/e27`.
- **Etki:** Kullanıcı paketine girmez. Test, tip denetimi ve inceleme maliyeti getirir. İncelemeyi yanıltır: 7 aday (2, 12, 15, 16, 28, 29, 30) bu bileşenlerdedir.
- **Öneri:** Her klasör için "bağla" veya "sil" kararı ver. Silme sahibin kararıdır. `recipes/style-comparison/api.ts` E38'de kullanılır, silinmemelidir.
- **Risk / efor:** Düşük / M.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Tip denetimi, lint, tüm web testleri ve görsel rapor. Kalıcı koruma için CI'a kullanılmayan dosya denetimi eklenebilir.

### P3 · Hata sınıflandırması dağınık

- **Yer:** `web/src/recipes/draft/RecipeDraftEditor.tsx:543-550`, `:589-602` (aday 3; Kaptan'ın satırı bir kaymıştı) ve `web/src/access/InvitationScreen.tsx:150-159`, `:180-189` (aday 34).
- **Kanıt:** Düzenleyicide aynı 403 denetimi iki kez, davet ekranında aynı "yetki / ek doğrulama" bloğu iki kez yazılmıştır. Aynı 403 karşılaştırması `web/src` genelinde 117 satırda, 86 dosyada geçer. `step_up_required` denetimi yedi dosyada ayrı ayrı yazılmıştır. Bugün davranış farkı yoktur: sunucu kodu her zaman `step_up_required` olarak gönderir (`sunucu/crates/api/src/error.rs:135`).
- **Öneri:** `web/src/api/errors.ts` içine `isForbidden` ve `isStepUpRequired` ekle. Önce bu iki dosyada kullan. Diğer dosyaları toplu değiştirme; dokunuldukça geçir.
- **Risk / efor:** Düşük / S.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** İki yardımcı için birim testi (403, 403 ve `step_up_required`, 412, ağ hatası).

### P3 · Stok girişi ve sayım aynı gönderim akışını kopyalıyor

- **Yer:** `web/src/stock/receiving/StockReceiving.tsx:235-299` ve `:420-481` (aday 6).
- **Kanıt:** Niyet anahtarı, süren istek, bağlı bileşen denetimi, hata eşleme ve sıfırlama iki formda aynıdır. Farklar API çağrısı, sıfır miktar kuralı (sayımda sıfır geçerli) ve form alanlarıdır.
- **Öneri:** Dosya içinde `useStockSubmit` hook'u çıkar. Miktar kuralı formda kalsın.
- **Risk / efor:** Orta / M. Stok yazma yoludur; anahtar yeniden kullanımı bozulursa çift hareket oluşur.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** İki form için de: ağ hatasından sonra aynı anahtar, doğrulama hatasından sonra yeni anahtar, sayımda sıfır kabul.

### P3 · Taslak alan listesi derleyici denetimi dışında

- **Yer:** `web/src/screens/e02/E02Route.tsx:54-84` (aday 13).
- **Kanıt:** `VERSION_INPUT_KEYS` yalnız `as const` ile tanımlıdır ve sürüm `unknown` üzerinden okunur. Sözleşmede bir alan adı değişirse derleme geçer ve alan formdan sessizce düşer. Bugün veri kaybı yoktur: düzenleyici yalnız değişen alanları gönderir. Listede olmayan `mash_snapshot`, `water_snapshot`, `fermentation_snapshot` ve `options` bu yüzden silinmez.
- **Öneri:** Listeye `satisfies readonly (keyof VersionInput)[]` ekle.
- **Risk / efor:** Çok düşük / S.
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Tip denetimi yeterlidir.

## Düşük değer

- `containers/ContainersScreen.tsx:484` (5) · İstek iptal edilmiyor. `generation` denetimi eski yanıtı zaten atar. Asıl sorun yukarıdaki çift basıştır.
- `recipes/editor/RecipeVersionReader.tsx:504` (7) · Beş malzeme bloğu benzer. Ortak parçalar (`IngredientSection`, `DetailRow`, `StockBadge`) zaten ayrılmış; kalan alanlar gerçekten farklı.
- `inventory/InventoryReadView.tsx:187` (10) · `Intl.NumberFormat` her çizimde kuruluyor. Çizim başına bir nesne; ölçülmüş bir sorun yok.
- `inventory/InventoryReadView.tsx:277` (11) · JSON gidiş dönüşü. Çalışır; kararlı bağımlılık anahtarı sağlar.
- `recipes/scaling/RecipeScalingSheet.tsx:307` (12) · Kapanan bileşende `setState`. React 19'da uyarı vermez ve etkisizdir. Bileşen kullanılmıyor.
- `recipes/water/WaterProfiles.tsx:455` (15) · Üçlü ifadenin iki kolu aynı. Doğru, ama bileşen kullanılmıyor.
- `recipes/water/WaterProfiles.tsx:450` (16) · Alan hataları aynı genel metni gösteriyor. Doğru, ama bileşen kullanılmıyor. Ekrana bağlanırsa önce bu düzelmeli.
- `screens/web-06/CalibrationScreen.tsx:269` (17) · Düğme form içinde. `type="button"` açıkça yazılı; hata yok.
- `batches/start/StartBatchForm.tsx:153` (18) · İstek sürerken form değişirse sonuç gizleniyor. İstek, kullanıcının bastığı andaki değerlerle doğru işi yapar. Gizleme kodda bilinçli yazılmış (`:69`). Sonucu "şu değerler için" diye göstermek küçük bir iyileştirme olur.
- `shell/ScreenRouteContent.tsx:106` (20) · `default` yok. Bugünkü 48 rota anahtarının hepsinin bir `case`'i var. İstenirse derleme zamanı tamlık denetimi eklenebilir.
- `screens/e26/E26Route.tsx:67` (21) · İki doğrulama zinciri benzer. Yük şekilleri farklı; kazanç birkaç satır.
- `screens/e22/E22Screen.tsx:167` (23) · Yeni CIP kaydı hem tabloda hem listede görünür. Neden Kaptan'ın dediği yeniden okuma değil, `onCipRunCreated` geri çağrısıdır. Tablo son kaydın ayrıntısı, liste yapılan kayıtların onayıdır.
- `screens/web-06/EscalationPanel.tsx:135` (24) · `ShiftsPanel` ile benzer taslak akışı. İki kullanım var; vardiya tarafındaki "kullanımda" denetimi, anahtar ve geri koyma mantığı farklı. Üçüncü kullanım çıkarsa ortaklaştır.
- `connected/ConnectedAppsScreen.tsx:185` (27) · Yeniden denemede iptal sinyali yok. Düğme yükleme sırasında görünmez, ikinci deneme başlayamaz. Kapanan ekranda etkisi yok. P1 değil.
- `recipes/style-comparison/StyleComparison.tsx:233` (28) · Seçilen rehber sıfırlanmıyor. Doğru, ama bileşen kullanılmıyor. P1 değil.
- `recipes/style-comparison/StyleComparison.tsx:238` (29) · Bir tarafın hatası tabloyu gizliyor. Doğru, ama bileşen kullanılmıyor.
- `recipes/adjust/TargetAdjustPanel.tsx:137` (31) · `loadVersion()` sinyalsiz. Kapanan bileşende etkisiz. Aynı satırlardaki gerçek hata yukarıdaki P1'dir.
- `signin/SignInScreen.tsx:49` (33) · E-posta deseni iki yerde aynı. Tek satırlık ön denetim; asıl denetim sunucuda.
- `signin/SignInScreen.tsx:64` (35) · İki liste bileşeni benzer. İki kısa kullanım için genel bileşen gereksiz.

## Yanlış veya kanıtsız

- `i18n/productScreenLabels.ts:370` (2) · "CO₂ değeri yanlışlıkla boş." YANLIŞ: hesap sonucu tipi `CalculatedFigures` içinde CO₂ alanı yok. Boş değer bilinçli; ekran "eksik" metnini gösterir.
- `recipes/editor/RecipeVersionReader.tsx:282` (8) · "Sürüm değişince çift yükleme olur." YANLIŞ: tek ürün kullanımı (`E02Route.tsx:470-483`) `selectedVersionId` vermez.
- `inventory/InventoryReadView.tsx:358` (9) · "A→B→A imleç döngüsü yakalanmaz." YANLIŞ: B sayfasında `history` A'yı içerir ve `history.includes` düğmeyi kapatır (`:359-361`).
- `screens/e12/E12RecipeRoute.tsx:284` (19) · "Eski `ready` kullanılır." YANLIŞ: yeniden yükleme `requestId`'yi artırır ve eski kayıt yanıtı atılır (`:257-260`, `:283`). Yama, basış anındaki veriyle hemen kurulur.
- `screens/e26/E26Route.tsx:231` (22) · "Zaman aşımı eski `intent`'i okur." YANLIŞ: `intent` bir `let` değişkenidir; geri çağrı güncel değeri okur. Kaptan da sonucun doğru olduğunu yazmış.
- `screens/web-06/ShiftsPanel.tsx:139` (26) · "JSON anahtarı kırılgan, `EscalationPanel` tutarsız." YANLIŞ: gövde hep aynı alan sırasıyla kurulur. `EscalationPanel` `If-Match` ile `PATCH` yapar; çift yazma sürüm denetimine takılır.
- `screens/e12/E12Route.tsx:248` (30) · "`context` eski sonuç üretir." YANLIŞ: `useEffect` `context`'e bağlı değil ve istek sayacı eski yanıtı atar. Bileşen yalnız testte çizilir.
- `shell/AppShell.tsx:149` (32) · "Çizim sırasında durum sıfırlama yerine `useEffect` kullan." YANLIŞ öneri: mevcut biçim React'in desteklediği yoldur. `useEffect` önce eski panelle bir kare çizer.
- `recipes/draft/lines/RecipeLineEditor.tsx:249` (14) · "`NumberCell` kayabilir." KANITSIZ: bozulan bir girdi gösterilmedi. `0` ile `null` ayrı karşılaştırılır; `NaN` üst bileşene iletilmez.

## Doğrulama planı

1. P1 için önce E02 düzeyinde başarısız olan testi yaz, sonra düzelt.
2. CIP anahtarı ve kap listesi düzeltmelerini ayrı küçük PR'larla yap.
3. Her PR'da `npm run typecheck`, `npm run lint`, `npm run format:check` ve `npm test` çalıştır. Ekran değişirse görsel raporu incele.
4. Kullanılmayan klasörler için sahipten "bağla veya sil" kararı al. Karardan önce bu dosyalarda refactoring yapma.
5. Taranmayan 390 dosya için ikinci bir tur gerekip gerekmediğine karar ver.
