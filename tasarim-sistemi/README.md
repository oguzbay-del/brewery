GRISTORA; ev biracıları ve küçük bira fabrikaları için iPad, iPhone ve web'de çalışan (Apple Watch ileride opsiyonel) bir tarif ve üretim uygulaması. Görsel dil Apple'ın kendi uygulamalarını izler: sistem yazısı, sistem renkleri, standart bileşenler ve tek bir vurgu rengi, mayşe amberi.

## İçerik ve dil

- Arayüz metni Türkçe ve İngilizce (ABD/İngiltere/Avustralya yazım farklarıyla). Kullanıcıya "sen" diye hitap et ("İlk tarifini sihirbazla oluştur").
- Kısa, etken cümle. Düğme fiille başlar ve ne olacağını söyler: "Demlemeyi başlat", "Arşivle", "Değişiklikleri sil". "Tamam" ve "Gönder" gibi genel sözcük kullanma.
- Hata ve uyarı metni ne olduğunu ve ne yapılacağını söyler, özür dilemez: "Gecikmiş: FV2 SG okuması dünden beri yok."
- Bira dünyasının terimleri olduğu gibi kalır: OG, FG, IBU, ABV, SG, °P, EBC/SRM, dry hop, cold crash, keg, cask, CIP, BBT, FV.
- Sayılar bölge ayarına göre: TR ve AB'de ondalık virgül ("19,2 °C"), UK/US/AU'da nokta. SG her zaman üç basamak ("1.048"). Birim değerden bir boşlukla ayrılır.
- Tahmin her zaman aralıkla verilir ("3–4 gün · ±0.002"); veri yetmezse sayı yerine nedeni yazılır.
- Emoji kullanma; durumları ikon ve kelimeyle anlat.

## Renk

- Zemin `bg`, üzerindeki gruplar ve kartlar `card`; düğme ve ray zemini `fill`. Birincil metin `label`, ikincil `label2`, yalnız süs için `label3`.
- Vurgu tek renk, iki tonda: yazı ve ikonda koyu amber `tint`, geniş alanlarda parlak amber `tint-fill` ve üzerinde her zaman `tint-ink`. Parlak amberin üstüne beyaz yazma.
- `tint-fill` kullanılan yerler: ana düğme, demleme sayaç halkası, `BrewReturnBar`, seçili kenar çubuğu, grafik çubukları, takvim şeritleri. Ekranda tek ana düğme olur.
- Durum renkleri yalnız durum için: `green` tamam, `yellow` uyarı (açık temada turuncu), `red` hata ve acil, `blue` bilgi ve sistem eylemi. Hiçbiri marka rengi değil; durum her zaman bir kelime veya ikonla birlikte.
- Seçili satır `tint-soft`. Ayırıcı ve ince kenar `sep`.
- Grafik serileri `chart-1`…`chart-6` (UIQ-03b): amber, camgöbeği, mor, pembe, koyu arduvaz (koyu temada açık), taş grisi. Her seri sabit bir işaret taşır: daire, kare, üçgen, eşkenar dörtgen, artı, kesikli çizgi; renk tek başına anlam taşımaz, seri adı lejantta veya çizginin ucunda yazılır. Dört temada da `card` üzerinde en az 4.5:1 (en düşük 4.58:1); deuteranopi ve protanopi benzetiminde en yakın iki seri arasında ΔE ≥ 9. Seri renkleri durum rengi değildir: hedef aralığı ve alarm `green`, `yellow`, `red` ile ve kelimeyle gösterilir. Tek seri çizilen grafikte `chart-1` kullanılır; ızgara çizgisi `sep`, eksen yazısı `label2`.
- Grafik yazısı ve çizgisi `tint-fill` kullanmaz; tek serili grafik `chart-1` ile çizilir. `tint-fill` yalnız dolu alanlardadır.
- `frame` yalnız konseptteki cihaz çerçevesi ve kapak içindir.

## Temalar ve erişilebilirlik

- Üç tema: Açık, Koyu ve Yüksek karşıtlık. Varsayılan "Sistem": cihazın açık/koyu ayarını izler; seçim cihaz başına. iOS "Karşıtlığı Artır" açıkken Yüksek karşıtlık teması kullanılır.
- Açık ve koyu temada okunması gereken her metin en az 4.5:1 karşıtlıktadır. Bunun için açık temada `label2` Apple'ın %60 değeri yerine %75 opaklıkta, `tint`, `green`, `yellow` ve `red` bir ton koyudur. Yüksek karşıtlık teması `label2`, `tint`, `tint-fill`, `tint-ink` ve `sep` değerlerini daha da koyulaştırır. `label3` yalnız süs ve pasif öge içindir (pasif öge karşıtlık şartından muaftır). Koyu temada yüksek karşıtlık (`contrast-dark`, koyu + Karşıtlığı Artır) aynı 5 token için daha parlak değer verir: `bg`/`card` üzerinde `label2` 12.6/10.7:1, `tint` 13.2/10.7:1, `sep` 3.9:1, `tint-fill` `bg` üzerinde 13.2:1, `tint-ink` `tint-fill` üzerinde 13.2:1.
- Odak halkası `blue`, 3 px, 2 px dışarıda.
- Durum hiçbir zaman yalnız renkle anlatılmaz: alarm işaretleri renk + şekil + numara, uyarı kutuları ikon + metin taşır.
- Yazı boyutu iOS Dinamik Yazı ayarını izler; tablodaki `t-` stilleri varsayılan (Large) boyutlardır. "Hareketi Azalt" açıkken geçiş animasyonları kapanır.
- Dokunma alanı en az `tap-min` (44 px).
- Konseptin tema seçicisi yüksek karşıtlığın açık ve koyu halini de gösterir.

## Tipografi

- Uygulamada Apple sistem yazısı: SF Pro (`sys`), rakamlar için SF Pro Rounded (`round`), kod ve lot için SF Mono (`mono`). Bu yazılar web'e gömülmez; web'de aynı yığın sistem yazısına düşer (macOS'ta SF, Windows'ta Segoe UI).
- Metin stilleri iOS Dinamik Yazı ölçeğidir: `t-large-title` sekme kökündeki büyük başlık, `t-headline` gezinme çubuğu başlığı, `t-body` hücre metni, `t-caption-1` hücre alt satırı.
- Rakamlar hizalanan her yerde eş genişlikli (`font-variant-numeric: tabular-nums`): değer sütunları, sayaçlar, tablolar.
- `t-timer` yalnız demleme sayacında, `t-operator-value` yalnız operatör görünümünde, `t-metric` özet kartlarında.

## Boşluk, köşe ve gölge

- 4 px tabanlı ölçek: `space-1` (4) ile `space-8` (32). Ekran kenarı ve hücre iç boşluğu `space-4`.
- Köşeler: ikon kutucuğu `radius-xs`, segment rayı ve küçük düğme `radius-sm`, liste, düğme ve uyarı kutusu `radius-md`, özet kartı ve büyük düğme `radius-lg`, anahtar `radius-pill`.
- Gölge yalnız iki yerde: segmentteki seçili parça (`shadow-seg`) ve anahtar topuzu (`shadow-knob`). Kartlar gölgesizdir; ayrım zemin farkıyla (`bg` / `card`) yapılır.

## Düzen ve gezinme

- iPad ve web: kenar çubuğu + içerik + gerektiğinde Inspector (Numbers gibi). iPhone: en fazla 5 sekme (`TabBar`), büyük başlık, seçiciler sheet olarak. iPhone veri görür ve kısa işleri yapar; tasarım, planlama ve yönetim ekranı iPhone'a konmaz (plan › iPhone kapsamı). Saha taraması iPhone'da tek kamera ekranıdır: okunan koda göre kart ve en çok üç eylem, ana eylem `Button` dolu ve büyük.
- Her ekran dört gezinme tipinden birindedir: sekme kökü, ileri itme (geri düğmesi önceki ekranın adını taşır), sheet (Vazgeç / Kaydet), tam ekran (demleme günü, sihirbaz; çıkış sol üstte). Sheet üstüne sheet açılmaz.
- Süren demleme her ekranda `BrewReturnBar` ile görünür.
- Web'de her ekranın kendi adresi vardır; üç seviyeden derin ekranlarda üstte iz yolu.
- iPhone sekmeleri sabittir: Ana sayfa, Tarifler, Partiler, Fıçılar, Ayarlar; kapalı modülün sekmesi gizlenir (Ev modunda Fıçılar yoktur). İşletmede Saha rolü: Tara, Bugün, Fıçılar, Bildirimler.
- İçerik sütunu `content-min` (480 px) altına inmez.
- Web'de ⌘K (Windows'ta Ctrl+K) genel aramayı açar. Üzerine gelince çıkan eylem, o eylemin tek yolu olmaz.
- Uygulamada sistem bileşenleri kullanılır (SwiftUI `TabView`, `NavigationSplitView`, `List`, `Toggle`, `Picker`); buradaki bileşenler web uygulaması ve konsept için aynı görünümü tanımlar. iOS 26'nın cam (Liquid Glass) görünümü yalnız gezinme katmanında ve sistemden gelir; içerikte ve operatör görünümünde cam kullanılmaz.

## Yerleşim ve taşma

- Kart ve hücrede sabit yükseklik yok; `min-height` kullanılır, büyük yazıda aşağı esner.
- Grid ve Flex çocuklarında `min-width: 0`; SwiftUI'da dar alanda `ViewThatFits`.
- Başlık ve uyarı alt satıra sarar; dar ikili satır dikey olur; sekme kesilmez, kayar; geniş tablo sayfayı değil kendini kaydırır.
- Sayı ile birim arasında bölünmez boşluk (`21,0\u00a0°C`).
- Yüzen bar (`BrewReturnBar`) içeriği örtmez (`safeAreaInset`).
- Grafik etiketi veri çizgisine binmez; sığmıyorsa üst özet şeridi veya tek ipucu balonu.
- Sınama: uzun Türkçe metin, iOS `AX1`, web %150 ve %200 yakınlaştırma, 768 px.

## Giriş düğmeleri ve iç araçlar

- "Apple ile devam et" ve "Google ile devam et" düğmeleri kendimiz çizilmez: Apple'da `SignInWithAppleButton`, web'de Apple'ın JS düğmesi; Google için Google'ın marka kurallarındaki düğme. İkisi aynı boyda, alt alta; Apple üstte. Yedek "E-postayla bağlantı al" düz metin bağlantısıdır.
- Destek paneli (iç kullanım) aynı token ve bileşenleri kullanır; ayırt etmek için adres çubuğunda ve başlıkta koyu "İÇ KULLANIM" etiketi bulunur. Müşteri ekranlarında bu etiket kullanılmaz.

## Operatör görünümü

- Üretim panosu, Bugün, tank detayı ve demleme günü için cihaz başına açılan görünüm (ISA-101). Normal durum gri ve renksizdir: `hp-bg`, `hp-tile`, `hp-ink`, `hp-ink2`.
- Renk yalnız sapmada: `AlarmMark` 1 acil (`hp-a1`, kare), 2 uyarı (`hp-a2`, eşkenar dörtgen), 3 bilgi (`hp-a3`, daire). Yanıp sönme yalnız onaylanmamış acil alarmda.
- Değerlerin yanında küçük ölçek: ray `hp-track`, normal aralık `hp-band`.
- Bildirim öncelikleri aynı üç seviyeyi kullanır.
- Onay düğmeleri en az `tap-min` (44 px).
- Sensör verisi eskimişse kartta ikon ve "Veri eski · saat" yazar; alarm rengi kullanılmaz.

## Baskı

- Yazdırılan formlar (brew sheet, tank turu, etiket) temadan bağımsızdır: her zaman beyaz kağıt üzerinde siyah (yalnız marka sembolü Forest Green olabilir). Kağıt boyutu bölgeye göre (US Letter, diğerleri A4). Formdaki QR kod taramayı doğru partiye bağlar. Fıçı, tank ve lot QR etiketi de aynı kuralla basılır; kodun yanında okunur seri numarası veya lot kodu bulunur.

## İkonlar ve logo

- Uygulamada Apple SF Symbols kullanılır; çizgi kalınlığı metin ağırlığını izler. Konsept ve buradaki önizlemeler SF Symbols'e benzeyen basit çizgi ikonlarla çizilmiştir; web uygulamasında SF Symbols lisansı web'e izin vermediği için ayrı bir ikon seti seçilmesi gerekir.
- Onaylı marka dosyaları: [koyu zemin logosu](assets/brand/gristora-logo.svg) (açık yazı), [açık zemin logosu](assets/brand/gristora-logo-light.svg) (Forest Green yazı), [sembol](assets/brand/gristora-symbol.svg) (uygulama başlığında sembol ve yanında metin olarak "GRISTORA", ADR-0012 › 3), [sloganlı logo](assets/brand/gristora-logo-proof.svg). Dosyaları değiştirme.
- Plus Jakarta Sans yalnız marka başlıkları içindir. Uygulama sistem yazısını korur.
- Marka rengi uygulamaya yalnız vurgu olarak girer (ADR-0012 › 3): `tint-fill` açık ve koyu temada Amber Gold `#F4A261`, koyu temada `tint` de `#F4A261`. Açık temada Amber Gold yazı rengi olmaz (beyaz üzerinde 2.06:1). Yüksek karşıtlık temaları marka rengini kullanmaz. Forest Green, Stone Beige ve Slate Gray uygulamada renk token'ı olmaz; Forest Green yalnız uygulama ikonu zemininde ve yazdırılan formların sembolünde görünür.
