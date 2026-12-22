# Malzeme kütüphanesi: veri kaynakları ve lisanslar

Ortak malzeme kütüphanesi (`kutuphane.json`) açık veriden üretilir. Kaynak seçimi sahip
kararıdır (Oğuz, 22.12.2026: "İkisiyle ilerle"; lisans konusu sahiptedir, kaynak ve lisansların
depoda yazılı olmasını istedi). Bu dosya kaynakları, lisansları ve dönüştürme kurallarını kaydeder.

| Kaynak | Adres | Commit (22.12.2026) | Lisans | Kullanılan |
| --- | --- | --- | --- | --- |
| open-brewing-data | https://github.com/j-loewen/open-brewing-data | `d78497c2abe45288fd1471aac5747799902d4cfe` | Veri: ODbL 1.0 (içerik DbCL 1.0); kod: AGPL 3.0 | Yalnız `data/` altındaki YAML veri: maltlar ve diğer fermente olabilenler, şerbetçiotları, mayalar, diğer katkılar |
| HopDatabase | https://github.com/kasperg3/HopDatabase | `cf9aad4b59fe7c30441550ef703e095f8b1116ab` | MIT (depo, © 2024 Kasper Andreas Rømer Grøntved) | Yalnız `website/public/data/hops.json`: ek şerbetçiotları ve eksik beta asidi |
| diydog-beerxml (BrewDog DIY Dog) | https://github.com/stuartraetaylor/diydog-beerxml | `d469275cb6eac356218b2bcbf15de582f22048a9` | Depoda lisans dosyası yok; sahip verinin açık olduğunu ve kullanılabileceğini söyledi (22.12.2026) | Bu kütüphaneye alınmadı (bkz. "BrewDog tarifleri") |

Her satır kaynağını ve lisansını taşır: `ingredients.data_source` (ör.
`open-brewing-data:hops/varieties/admiral`; iki kaynaktan birleşen satırda ikisi `; ` ile) ve
`ingredients.data_license` (`ODbL-1.0`, `MIT` veya `ODbL-1.0; MIT`). API bu iki alanı salt okunur
verir.

## open-brewing-data (ODbL 1.0)

- Depo README'si ve `NOTICE.md`: veri ODbL 1.0, tek tek değerler DbCL 1.0; ticari ve kapalı
  kaynak yazılımda kullanılabilir. İstenen atıf: *"Contains data from open-brewing-data,
  available under the ODbL"*.
- ODbL'nin iki yükümlülüğü: (1) veriyi kullanan üründe atıf; (2) değiştirilmiş veritabanı
  herkese açık kullanılırsa (Publicly Use) o veritabanı da ODbL ile sunulur. `kutuphane.json`
  dönüştürülmüş ve HopDatabase ile birleştirilmiş bir türev veritabanıdır; dönüştürücü ve çıktı
  bu depodadır. Atıfın uygulamada nerede gösterileceği ve türev veritabanının nasıl sunulacağı
  sahip kararıdır.
- Kaynağın içe aldığı `common-beer-data` (Wall-Brew-Co, MIT) satırları ve BJCP stil verisi
  kaynağın `NOTICE.md` dosyasındadır. Stiller bu kütüphaneye alınmadı.
- Kaynağın kodu (AGPL: `tools/`, `tests/`, `schemas/`) kopyalanmadı ve çalıştırılmadı.
  Dönüştürücü bu depoda baştan yazıldı.
- Ürün ve firma adları sahiplerinin markasıdır; yalnız ürünü tanımlamak için kullanılır.

## HopDatabase (MIT)

- Lisans dosyası MIT'tir ve depo bütününü kapsar. README'ye göre veri dört üreticinin sitesinden
  betikle toplanmıştır (Hopsteiner, Yakima Chief Hops, BarthHaas, Crosby Hops). Alınan yalnız
  sayısal değerlerdir (alfa, beta) ve ad, ülke; aroma metinleri alınmadı. Üretici sitelerinin
  kullanım koşulları denetlenmedi; bu da sahibin lisans konusunun parçasıdır.
- Satırın `notes` alanı değerin hangi üretici sitelerinden geldiğini yazar.

## Dönüştürme kuralları (`araclar/kutuphane_donustur.py`)

- Birimler kütüphane tablolarınınkidir: renk SRM (EBC / 1,97; Lovibond: SRM = 1,3546 × °L − 0,76,
  motorla aynı), verim kuru bazda yüzde (potansiyel SG'den: (SG − 1) / 0,04621 × 100), diyastatik
  güç Lintner (WK: (WK + 16) / 3,5), sıcaklık °C.
- Ölçüm `{min, max, typical}` ise `typical`, yoksa min ile max'ın ortası, yoksa tek sınır alınır
  (kaynağın BeerJSON dışa aktarma kuralı).
- Kaynakta olmayan değer yazılmaz; eksik değer için sıfır yazılmaz. Sıfır verim yalnız özüt
  vermeyen satırda gerçektir (pirinç ve arpa kabuğu) ve bu satırlar `not_fermentable` işaretlidir.
  Laktoz ve süt şekeri de `not_fermentable`.
- Zorunlu değeri olmayan satır atlanır: verimi olmayan ve verimli bir genel girdiye bağlı olmayan 32
  fermente olabilen, atenüasyonu olmayan 134 kültür (çoğu bakteri, kveik ve karışık kültür) ve
  HopDatabase'de alfası olmayan 1 şerbetçiotu ("Sticklebract"; ayrıca adı yalnız "Blend" olan
  satır).
- Verimi olmayan ama genel girdiye bağlı ürün (ör. Thomas Fawcett maltları) genel girdinin
  verimini alır ve bunu `notes` alanında yazar.
- Atenüasyonu %100'ü aşan glukoamilazlı mayalar (Fermentis SafBrew DA-16, DW-17, HA-18, LD-20;
  kaynakta %98–102) tabloda en çok %100 olarak tutulur; `notes` bunu yazar.
- Flokülasyon: "medium low" ve "medium high" `medium` olur (tablo dört düzey tutar).
- Şerbetçiotu birleştirme: open-brewing-data esastır. HopDatabase adı normalleştirilir (küçük harf,
  aksansız, yalnız harf ve rakam; tedarikçi ekleri atılır) ve open-brewing-data adı veya takma
  adlarıyla eşlenir; eşlenemeyen dokuz yazım dönüştürücüdeki gözden geçirilmiş listede
  (`HOP_MERGE_ALIASES`). Çakışmada open-brewing-data kazanır; HopDatabase yalnız boş beta asidini
  doldurur. Eşlenmeyen HopDatabase satırı ayrı satır olarak eklenir.
- Satır kimliği `md5('library:' || ref)` ile kaynaktaki kimlikten türer; tohum tekrar
  çalıştırılabilir ve veri güncellemesi aynı satırları değiştirir. Yeni veride olmayan eski satır
  silinmez (tarifler ona bağlı olabilir).

Sonuç (bu commit'lerle): 527 fermente olabilen, 235 şerbetçiotu (180 open-brewing-data, 55
HopDatabase; 163 HopDatabase satırı open-brewing-data ile birleşti, 2'si beta doldurdu), 427 maya,
14 diğer katkı; toplam 1203 satır. Dosya yaklaşık 400 KB (gzip ile yaklaşık 36 KB).

## Yeniden üretme

```sh
git clone --depth 1 https://github.com/j-loewen/open-brewing-data /tmp/veri-kaynak/open-brewing-data
git clone --depth 1 https://github.com/kasperg3/HopDatabase /tmp/veri-kaynak/HopDatabase
python3 -I araclar/kutuphane_donustur.py \
  --obd /tmp/veri-kaynak/open-brewing-data --obd-commit "$(git -C /tmp/veri-kaynak/open-brewing-data rev-parse HEAD)" \
  --hopdb /tmp/veri-kaynak/HopDatabase --hopdb-commit "$(git -C /tmp/veri-kaynak/HopDatabase rev-parse HEAD)" \
  --out sunucu/crates/db/data/kutuphane.json
python3 -I araclar/test_kutuphane_donustur.py
```

Dönüştürücü kaynak YAML'ı okumak için PyYAML ister. Veri değişirse `sunucu/crates/db/src/library.rs`
testlerindeki satır sayıları ve bilinen değerler güncellenir.

Tohum `migrate` ikilisinde göçlerden sonra çalışır (`db::library::seed_library`): yerelde
`make up`, Kubernetes'te göç işi. Örnek veri (`seed-sample`, "SAMPLE DATA") ayrıdır ve yalnız
geliştirme içindir.

## BrewDog tarifleri

Sahip 325 DIY Dog tarifinin kullanıcının kopyalayıp değiştirdiği hazır şablon olarak gelmesini
istedi (plan › Tarif sihirbazı, "Şablon" başlangıcı; T3.11). Sunucuda henüz şablon deposu yok;
bu iş yeni bir özellik olduğu için bu değişikliğe alınmadı. Kaynağın durumu: fermente
olabilenlerin hepsinde YIELD 0, COLOR 0 (değer değil, boş alan); tek bir yer tutucu stil; lisans
dosyası yok. Kütüphaneye ad eşlemesi (bu verilerle): 88 fermente olabilen adının 29'u birebir;
166 HOP adının 35'i normalleştirilmiş adla, kaynağın takma adları ve "(UK)" gibi ülke ekiyle 55'i
eşleşir (166 adın yaklaşık 100'ü şerbetçiotu değil: baharat, meyve, meşe talaşı vb.).
