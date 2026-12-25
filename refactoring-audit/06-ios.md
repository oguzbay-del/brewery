# SwiftUI iOS/iPadOS (#2122)

- **İncelenen commit:** `a9fff8b2425c3a5dabeee5e256740c7623e0e155`
- **Yöntem:** Kaptan (Qwen4-35B) aday bulgu üretti. Claude her adayı koddan, çağıranlardan, testlerden, API sözleşmesinden ve gerektiğinde sunucu kodundan doğruladı. Kod değiştirilmedi, test koşulmadı. Bu ortamda Swift derleyicisi yok; bütün kararlar okuyarak verildi, simülatörde denenmedi.
- **Kapsam:** `ios/Demleme`, `DemlemeIntents` ve `DemlemeWidgets` altındaki 421 Swift dosyasından 55'i Kaptan'a gönderildi (12 parça; yaklaşık 68.500 satırın 20.400'ü, %30).
- **Kapsam dışı kalanlar:** 366 ürün dosyası gönderilmedi. Bunların içinde `BrewDayService.swift`, giriş ve oturum dosyalarının çoğu (`AccountAccess/`, yalnız `AccountAccessStore.swift` gönderildi), `SharedDevice/`, `Scan/`, `Workspace/`, `Kit/`, `DemlemeIntents` ve `DemlemeWidgets` var. 191 test dosyası da gönderilmedi; testler yalnız doğrulama için okundu.
- **Bulgu çıkmayan dosyalar:** Gönderilen 55 dosyanın 26'sında aday çıkmadı. Bu, sorunsuz oldukları anlamına gelmez.
- **Güvenlik:** Bu işte ayrı tutulan güvenlik maddesi sayısı 0. Oturum ve giriş kodunun çoğu gönderilmediği için bu sonuç bir güvenlik onayı değildir.

## Sonuç

| Karar | Sayı |
| --- | --- |
| DOĞRU | 10 (P1: 1, P2: 6, P3: 3) |
| DÜŞÜK DEĞER | 19 |
| YANLIŞ | 7 |
| KANITSIZ | 0 |
| **Toplam** | **36** |

Ayrıca Claude'un iki ek bulgusu var (P1: 1, P2: 1). Bunlar tabloya dahil değil.

P1, yanlış veya kaybolan veri için kullanıldı. Yalnız hata mesajı eksik ya da yanıltıcı olan bulgular P2'dir.

En önemliler:

1. iPad'de fermantasyon profili kaydedilince bütün adımların rampa süresi (`ramp_min`) sıfırlanıyor (P1, ek bulgu). Web'de bu durum için test var, iOS'ta yok.
2. Demleme gününde çevrimdışı alınan okuma sunucuda kesin reddedilirse kuyruktan siliniyor, ama listede kaydedilmiş gibi kalıyor (P1).
3. E27 ve E59 ekranlarında başarısız kayıt, formu veya listeyi "yüklenemedi" ekranıyla değiştiriyor (P2).
4. E27 geçmişinden geri yükleme başarısız olursa kullanıcı hiçbir şey görmüyor (P2).
5. `ScreenPackage/` klasörü (1.940 satır) uygulamada hiçbir yerden açılmıyor (P2, ek bulgu).

## Doğrulanan bulgular

### P1 · Claude'un ek bulgusu: iPad profil kaydı adımların rampa süresini siliyor
- **Yer:** `ios/Demleme/Screens/IPadE27FermentationProfileService.swift:101-109` (`apiStep`) ve `:295-309` (`StepDTO`); kayıt `IPadE27FermentationProfileView.swift:254-264`
- **Kanıt:** Sözleşmedeki `FermentationStep` dört alan taşır: `name`, `temp_c`, `duration_min`, `ramp_min`. iPad `ramp_min` alanını okumaz ve göndermez. Kullanıcı yalnız adı değiştirse bile `save` bütün adımları gönderir. Sunucu `steps` gelince eski adımları siler ve yeniden ekler (`sunucu/crates/api/src/settings/mod.rs:753-765`). Gönderilmeyen alan kolon varsayılanını, yani 0'ı alır (`:549-561`, `0007_kutuphane_ve_tanimlar.sql:327`). Web aynı durumu korur: `web/src/screens/e27/E27Route.test.tsx:42` "keeps the ramp of a step when the steps change".
- **Etki:** Web'de girilen rampa süreleri, iPad'de yapılan bir ad değişikliğiyle kaybolur. Eski değer kayıt geçmişinde durur; geri yükleme ile döner.
- **Öneri:** Adım düzenlenmediyse `steps` alanını hiç gönderme (web böyle yapıyor). Ek olarak `ramp_min` alanını modele ekle ve geri gönder.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Evet, rampa korunur.
- **Regresyon testi:** `IPadE27FermentationProfileServiceTests`: `ramp_min: 30` olan profili oku, yalnız adı değiştir, gönderilen gövdede `steps` yok ya da `ramp_min: 30` var.

### P1 · Reddedilen çevrimdışı okuma kaydedilmiş gibi görünüyor (aday 6)
- **Yer:** `ios/Demleme/BrewDay/BrewDayStore.swift:193-210`; liste `BrewDayCards.swift:145-166`
- **Kanıt:** Çevrimdışı okuma hem `pending` hem `recorded` listesine girer (`:171-174`, `:181-184`). Bağlantı gelince sunucu kesin ret verirse (`isFinalRefusal`: 401, 408 ve 429 dışındaki 4xx) kayıt kuyruktan silinir ve genel bir hata mesajı çıkar. Okuma `recorded` içinde kalır. "Bekliyor" simgesi yalnız `pending` üyeliğine bağlı olduğu için kaybolur. Satır artık sunucuya yazılmış bir okumadan ayırt edilemez. Reddedilen değer `unsavedReadings` içine de konmaz.
- **Kaptan'ın düzeltilen yanı:** Silme sessiz değildir; `.measurementFailed` mesajı gösterilir. Eksik olan, hangi okumanın reddedildiğidir. Aynı durum adımlarda da var: `applyLocally` ile "bitti" görünen adım, retten sonra yeniden yüklemeye kadar öyle kalır.
- **Öneri:** Reddedilen okumayı `recorded` içinden çıkar ya da "kaydedilmedi" işaretiyle göster ve yeniden deneme sun. Reddedilen adımda adımları sunucudan yeniden oku. Kuyruğun geri kalanı ilerlemeye devam etsin.
- **Risk / efor:** Orta / M. Kuyruk sırası değişmemeli.
- **Davranış değişir mi:** Evet
- **Regresyon testi:** `BrewDayStoreTests`: iki çevrimdışı okuma, ilki 422 alır. İkincisi gönderilir, ilki "kaydedilmedi" görünür. Bugün kesin ret yolunu sınayan kuyruk testi yok.

### P2 · E27 geri yükleme hatası gösterilmiyor (aday 19)
- **Yer:** `ios/Demleme/Screens/IPadE27FermentationProfileView.swift:280, 368-379`
- **Kanıt:** `restoreError` atanır, ama `historyContent` ve `historyList` içinde okunmaz. Hata durumunda sayfa açık kalır, hiçbir mesaj çıkmaz. Ekran `IPadRouteDestination.swift:92` üzerinden açılır, yani canlıdır.
- **Öneri:** `restoreError` metnini listenin üstünde `Callout` olarak göster.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Evet, hata görünür.
- **Regresyon testi:** Geri yükleme durumunu store'a taşı; başarısız `restore` sonrasında hata alanı dolu olsun.

### P2 · E27 kayıt hatası formu ve yazılan adı kaldırıyor (aday 21)
- **Yer:** `ios/Demleme/Screens/IPadE27FermentationProfileView.swift:254-271`; store `IPadE27FermentationProfileStore.swift:10-26`
- **Kanıt:** Kayıt, yükleme ile aynı `detailStore.run` çağrısını kullanır. Hata gelince durum `.failed` olur ve form yerine "Could not load the profile" çıkar. `saveError` yalnız formun içinde çizildiği için hiç görünmez. 403 gelirse "görüntüleme izni yok" ekranı çıkar. Hata ekranında yeniden dene düğmesi yoktur; kullanıcı geri çıkar ve yazdığı adı kaybeder. Sürüm çakışması (412) da aynı yola düşer.
- **Öneri:** Kayıt için ayrı bir durum tut (boşta, kaydediyor, hata). Form ekranda kalsın.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Evet
- **Regresyon testi:** Başarısız `update` sonrasında ayrıntı `.ready` kalır, ad korunur, kayıt hatası dolar.

### P2 · E59 kayıt hatası paket listesini gizliyor (aday 31)
- **Yer:** `ios/Demleme/ScreenDelivery06/PackageDefinitionsStore.swift:141-144, 176-182`; ekran `:284-304`
- **Kanıt:** `createContainer` hatası `fail` çağırır ve `.ready` durumunun yerine `.failed` koyar. Liste "Could not load packages" ile değişir. `packageTypesForSelection` boş döner, form da "Add a package type first" yazar. İkisi de yanlıştır; veri bellekte durur. Ekranda yeniden dene düğmesi yoktur.
- **Öneri:** Kayıt hatasını ayrı bir `saveError` alanında tut. `fail` yalnız `load` içinden çağrılsın.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Evet
- **Regresyon testi:** `PackageDefinitionsStoreTests`: başarısız `createContainer` sonrasında durum `.ready` kalır, `saveError` dolar.

### P2 · Fermantasyon adımının kimliği adı (aday 23)
- **Yer:** `ios/Demleme/Screens/IPadE27FermentationProfileService.swift:302`; kullanım `IPadE27FermentationProfileView.swift:169`
- **Kanıt:** `id: name ?? ""`. Sunucu adı zorunlu ve benzersiz tutmaz (`name text NOT NULL DEFAULT ''`). Web düzenleyicisi yeni adımı boş adla açar (`FermentationProfileEditor.tsx`, `emptyStep`). İki adsız adım aynı kimliği alır. SwiftUI `ForEach` yinelenen kimlikte tanımsız sonuç verir; bir adım yanlış ya da iki kez çizilebilir. Kayıt etkilenmez, çünkü gönderim diziden yapılır. Görsel sonuç simülatörde denenmedi.
- **Öneri:** Kimliği sıra numarasından üret (`steps.enumerated()`).
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Yalnız yinelenen adlarda
- **Regresyon testi:** İki adsız adımlı yanıt çözülür, kimlikler farklıdır.

### P2 · 404, "izin yok" olarak gösteriliyor (aday 10)
- **Yer:** `ios/Demleme/Screens/E01E10/IPadE01E10Models.swift:170`
- **Kanıt:** `IPadScreenFailure.from` 404'ü `.forbidden` yapar. Bu dönüşümü 16 dosya kullanır. Silinmiş bir parti veya tarif açılınca "Bu içeriği görüntüleme izni yok" çıkar. Sunucu 404'ü iki durumda verir: kayıt yok, kullanıcı çalışma alanının üyesi değil (`context.rs:5`). Uygulamanın diğer store'ları 404'ü ayrı ele alır (`ScanStore.swift:85`, `ProductScreenStore.swift:69`, `IPadE25YeastStore.swift:80`).
- **Kaptan'ın düzeltilen yanı:** Kanıt gösterilen `IPadE23ContainerView` bu türü kullanmaz.
- **Öneri:** `.notFound` durumu ekle, "Kayıt bulunamadı" metniyle göster. Derleyici eksik `switch` kollarını gösterir.
- **Risk / efor:** Düşük / M (çok sayıda ekran)
- **Davranış değişir mi:** Evet, yalnız metin
- **Regresyon testi:** `IPadScreenFailure.from` için 401, 403, 404 ve 500 tablosu.

### P2 · Yanıt yakalama yardımcısı 21 kez yazılmış (aday 24)
- **Yer:** Örnek: `IPadE12WaterMashService.swift:236`, `IPadE15BatchSummaryService.swift:224`, `Phone/LivePhoneScreenAdapters.swift:33`
- **Kanıt:** `ios/Demleme` içinde 21 ayrı `capture` işlevi var. Çoğu aynı işi yapar: `APIResponseCapture` kur, çağır, `data` yoksa hata at. `guard case .ok = output else { throw APIError.unexpected(status: 0) }` satırı 46 dosyada 141 kez geçer. E12 kopyası 422 alan hatalarını okur, E15 kopyası okumaz.
- **Öneri:** `APIClient` üzerine tek bir `captureData` yardımcısı koy; 422 işleme isteğe bağlı parametre olsun. `guard` satırı yerine üretilen `.ok` erişimcisi (`_ = try output.ok`) kullanılabilir. Tek seferde değil, dokunulan servisle birlikte taşı. Adaylar 5, 7, 14 ve 16 aynı konunun parçalarıdır; ayrı iş açma.
- **Risk / efor:** Düşük / M
- **Davranış değişir mi:** Hayır. Atılan hata türü aynı kalmalı.
- **Regresyon testi:** Mevcut servis testleri; yeni yardımcı için boş gövde ve 422 testi.

### P2 · Claude'un ek bulgusu: `ScreenPackage/` klasörü kullanılmıyor
- **Yer:** `ios/Demleme/ScreenPackage/` (5 dosya, 1.940 satır)
- **Kanıt:** Klasördeki ekranlar, store ve `LiveScreenPackageService` klasör dışında yalnız testlerde geçer (`ScreenPackageTests.swift`, `DailyInputTests.swift:105`). Hiçbir rota bunları açmaz. Canlı E31-E41 ekranları `Screens/IPadE31...` ile `IPadE41...` dosyalarındadır. Adaylar 1, 3, 4 ve 36 bu kullanılmayan koddadır.
- **Öneri:** Klasörü ve testlerini kaldır. `DailyInputTests` içindeki ondalık virgül testinin iPhone yarısı kalsın; iPad yarısı canlı `IPadE31ReceivingService` üzerinden yazılsın. Kaldırmadan önce iOS alanının sahibi olan oturuma sor.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır
- **Regresyon testi:** iOS derlemesi ve mevcut testler.

### P3 · E23 tarama hatası sonraki taramada ekranda kalıyor (aday 12)
- **Yer:** `ios/Demleme/Screens/IPadE23ContainerView.swift:92, 99, 119-131`
- **Kanıt:** `scanMissing` yalnız başarılı çözümde `false` olur. Kullanıcı yeniden tarar ve sayfayı kod okutmadan kapatırsa eski "Bu kod bulunamadı" yazısı durur.
- **Öneri:** Tarama düğmesinde `scanMissing = false` yap.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Evet, küçük
- **Regresyon testi:** Başarısız taramadan sonra düğmeye basınca yazı kaybolur (UI testi).

### P3 · E43 ve E44 ekranı metin karşılaştırmasıyla seçiliyor (aday 9)
- **Yer:** `ios/Demleme/Screens/ProductScreenViews.swift:84, 114-116`
- **Kanıt:** `ProductScreenKey` içinde `.e43` ve `.e44` zaten var (`ProductScreenReference.swift:5-6`). Komşu dallar `key == .e42` biçimini kullanır. Bugün sonuç doğrudur.
- **Öneri:** `key == .e43` ve `key == .e44` yaz, `isLabelInformation` işlevini kaldır.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır
- **Regresyon testi:** Mevcut `ProductScreen*` testleri.

### P3 · E16 formlarında aynı erişilebilirlik kimliği (aday 32)
- **Yer:** `ios/Demleme/Phone/PhoneE16CompactView.swift:182` ve `:221` (Kaptan 220 demişti)
- **Kanıt:** Karbonasyon ve seyreltme hacim alanları aynı `phone.e16.field.volume` kimliğini alır. Bugün bu kimliği kullanan test yok. VoiceOver etkilenmez; kimlik yalnız UI testi içindir.
- **Öneri:** `carbonation_volume` ve `dilution_volume` kullan.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır
- **Regresyon testi:** E16 için UI testi yazıldığında.

## Düşük değer

- `ScreenPackage/ScreenPackageService.swift:683` (1): Tipli sonuç atılıp ham gövde yeniden çözülüyor. Doğru, ama ham gövde bilerek okunuyor (`APIClient.swift:22-24`). Tipli çözüm hata verirse çağrı zaten hata atar; "atlanıyor" iddiası yanlış. Kod kullanılmıyor.
- `Screens/E01E10/IPadE01E10Service.swift:124` (2): `.e10` kolu erişilemez. Ama `switch` `default` içermiyor; kol silinirse kod derlenmez.
- `ScreenPackage/ScreenPackageService.swift:361` (3): Stil istekleri sırayla. En çok iki istek ve kullanılmayan kod.
- `ScreenPackage/ScreenPackageView.swift:253` (4): İki düğme dalı benzer. Buton stilleri ayrı tür olduğu için basit üçlü ifade derlenmez. Kod kullanılmıyor.
- `Screens/E01E10/IPadE01E10Service.swift:333` (5): 12 kollu tekrar. Yorumda bilinçli tek API sınırı olarak yazılı; aday 24 ile çözülür.
- `Phone/LivePhoneDeliveryService.swift:66-217` (7): Yakalama kalıbı 7 yükleme işlevinde yineleniyor (Kaptan 8 demişti). Aday 24 ile çözülür.
- `Screens/ProductScreenViews.swift:195` (8): Hata durumları üç `switch` içinde. Derleyici eksik kolu gösterir; önerilen `default:` bu korumayı kaldırır.
- `Screens/E01E10/IPadE01E10Models.swift:212, 255, 302, 328` (11): Sözlükte zorla açma. Bütün bugünkü anahtarlar tabloda. Yeni ekran eklenince `switch` tercih edilebilir.
- `DailyScreens/BrewSheet.swift:318` (14): Üç kısa okuma işlevi benzer. Aday 24 ile çözülür.
- `Screens/E01E10/IPadE01E10View.swift:280` (15): Pano sütunu ile bölüm içeriği benzer. Yerleşimleri farklı, tekrar yaklaşık 10 satır.
- `Screens/IPadE16ToolsService.swift:135-227` (16): Araç çağrıları benzer. Her araç ayrı üretilmiş işlem; aday 24 ile kısalır.
- `App/ContentView.swift:81` (17): `body` uzun. Dallar zaten ayrı görünümler, sıra yorumla açıklanmış.
- `Phone/PhoneNotificationsView.swift:326` (18): iPhone'da `ipad_route.retry` anahtarı. Metin "Yeniden dene", iki dilde de var, ortak `OfflineAware` de kullanıyor. Yalnız ad sorunu.
- `Screens/IPadE26ReportsService.swift:270` (20): JSON metni elle kuruluyor. Dolaylı, ama değerler `JSONEncoder` ile kaçırılıyor; bozuk çıktı üreten girdi yok.
- `Screens/IPadE39VesselMoveView.swift:71` (27): İki seçici aynı. 14 satır; dosyaya dokunulunca ayrılabilir.
- `Screens/E01E10/FermentationChartView.swift:78` (29): Aynı süzme birkaç kez yapılıyor. Doğrusal ve bellekte; ölçülmüş bir yavaşlık yok.
- `App/RecipeBatchRoute.swift:245` (30): Sözlükler her okumada kuruluyor. 7 ve 6 girişli. `static let` dil değişimini de dondurur.
- `Screens/IPadE31ReceivingView.swift:233` (34): Üç form kabuğu benzer. Alanlar ve eylemler farklı; genel sarmalayıcı kazanç sağlamaz.
- `ScreenPackage/ScreenPackageModels.swift:138` (36): Sözlükte zorla açma. `ScreenPackageTests.swift:34-36` bütün anahtarları iki dilde sınıyor. Kod kullanılmıyor.

## Yanlış veya kanıtsız

- `DailyScreens/BrewSheet.swift:239` (13, P1 adayı): "`??` önceliği `>` altında, sıralama bozuk." Tersi doğru. Swift'te `??` karşılaştırmadan yüksek önceliklidir; ifade amaçlandığı gibi çalışır.
- `Screens/IPadE27FermentationProfileService.swift:105` (22, P1 adayı): "Boş alan 0 olarak yazılıyor." `temp_c` ve `duration_min` sözleşmede zorunlu, veritabanında `NOT NULL`. Ekranda adım düzenleme de yok; `nil` buraya gelmez.
- `Phone/PhoneDeliveryView.swift:326` (25, P1 adayı): "Gönder düğmesi kapalı kalıyor." Lot kodu alanı barkod satırında çizilir ve aynı değere yazar; boşken düğmenin kapalı olması doğrudur. Ayrıca hiçbir çağıran `fields` veya `operation` vermiyor (`PhoneMoreView.swift:244`), form bugün görünmüyor.
- `Phone/PhoneEquipmentWizardView.swift:185` (26): "Hesap değişince eski kullanıcının taslağı okunur." Kullanıcı değişince ekran ağacı `.id(session.generation)` ile yeniden kurulur (`ContentView.swift:117`) ve taslak anahtarı yeni kullanıcıyla hesaplanır.
- `Screens/IPadE28AlertRulesView.swift:293` (28, P1 adayı; Kaptan dosya adını yanlış yazmış): "Hata atılırsa `isSaving` açık kalır." `onSave` türü `async -> Bool`; hata atamaz. `isSaving = false` her zaman çalışır.
- `Screens/IPadE38StyleGuideView.swift:118` (33): "Tarif sütunu sol kılavuzun değerini gösteriyor." İki sütun da aynı `recipeID` ile istenir (`IPadE38StyleGuideStore.swift:110`). Değer tarifin değeridir, iki tarafta aynıdır; ilk bulunanı almak doğrudur.
- `RecipeEditor/RecipeEditorStore.swift:253` (35, P1 adayı): "Hedef ayarı hatası kayboluyor." İşlev `.failed` döndürür ve `TargetAdjustSheet.swift:152` hata mesajını sayfada gösterir. `writeState` boşta kalır, çünkü hata düzenleyicinin değil sayfanındır.

## Doğrulama planı

1. Önce iki P1: her biri için başarısız test yaz, sonra düzelt. İkisi ayrı PR olsun.
2. E27 bulguları (19, 21, 23 ve rampa) aynı dosyalardadır; rampa düzeltmesinden sonra tek PR'da toplanabilir.
3. E59 (31) ve 404 metni (10) ayrı küçük PR'lar.
4. Yinelenen kimlik (23) ve kalan yazı (12) simülatörde elle denensin; burada yalnız okuma yapıldı.
5. Her PR'da iOS derlemesi, `DemlemeTests` ve ilgili ekranın görsel testi koşulsun.
6. Kalan 366 dosya için, giriş ve oturum koduna öncelik veren ikinci bir tur gerekir.
