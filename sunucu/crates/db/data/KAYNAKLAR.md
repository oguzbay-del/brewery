# Malzeme kütüphanesi: veri kaynakları ve lisanslar

Ortak malzeme kütüphanesi (`kutuphane.json`) açık veriden üretilir. Kaynak seçimi sahip
kararıdır (Oğuz, 22.12.2026: "İkisiyle ilerle"; lisans konusu sahiptedir, kaynak ve lisansların
depoda yazılı olmasını istedi). Bu dosya kaynakları, lisansları ve dönüştürme kurallarını kaydeder.

| Kaynak | Adres | Commit (22.12.2026) | Lisans | Kullanılan |
| --- | --- | --- | --- | --- |
| open-brewing-data | https://github.com/j-loewen/open-brewing-data | `d78497c2abe45288fd1471aac5747799902d4cfe` | Veri: ODbL 1.0 (içerik DbCL 1.0); kod: AGPL 3.0 | Yalnız `data/` altındaki YAML veri: maltlar ve diğer fermente olabilenler, şerbetçiotları, mayalar, diğer katkılar |
| HopDatabase | https://github.com/kasperg3/HopDatabase | `cf9aad4b59fe7c30441550ef703e095f8b1116ab` | MIT (depo, © 2024 Kasper Andreas Rømer Grøntved) | Yalnız `website/public/data/hops.json`: ek şerbetçiotları, eksik beta asidi ve toplam yağ, aroma sözcükleri |
| diydog-beerxml (BrewDog DIY Dog) | https://github.com/stuartraetaylor/diydog-beerxml | `d469275cb6eac356218b2bcbf15de582f22048a9` | Depoda lisans dosyası yok; sahip verinin açık olduğunu ve kullanılabileceğini söyledi (22.12.2026) | Malzeme kütüphanesine alınmadı; 325 tarif hazır tarif şablonu oldu (`sablonlar.json`, bkz. "BrewDog tarifleri") |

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
  betikle toplanmıştır (Hopsteiner, Yakima Chief Hops, BarthHaas, Crosby Hops). Alınan
  sayısal değerler (alfa, beta, toplam yağ), ad, ülke ve aroma sözcükleridir (`notes` listesi;
  E17, #1521). Üretici tanıtım cümlesi alınmaz: her sözcük gözden geçirilmiş listeden
  (`AROMA_WORDS`) bir koda çevrilir ve görünen ad Türkçe ve İngilizce olarak metin
  kataloğundan gelir (`ui.hop_aroma.*`). Üretici sitelerinin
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
  ve boş toplam yağı doldurur, aroma sözcüklerini ekler; `data_source` hangi alanın geldiğini
  yazar (ör. `HopDatabase:Citra (aroma)`). Eşlenmeyen HopDatabase satırı ayrı satır olarak eklenir.
- Şerbetçiotunda alfa asit aralığı (`alpha_min_pct`, `alpha_max_pct`; yalnız iki sınır da varsa)
  ve toplam yağ aralığı (mL/100 g; tek sınır verilmişse yalnız o, tek tipik değer ikisine de)
  kaynaktaki gibi durur. Mirsen, humulen, karyofilen ve farnesen toplam yağın yüzdesidir ve
  yukarıdaki tek değer kuralını izler: kaynak yalnız üst sınır veriyorsa değer o üst sınırdır.
- HopDatabase'in aroma puanları (`aromas`) ve sınıflandırması (`brewing_stats`) alınmadı.
- İkame: yalnız open-brewing-data'nın `substitutes` alanı (11 şerbetçiotu, 21 eşleşme). Kaynakta
  ikame yoksa boş kalır; benzerlik hesaplanmaz. HopDatabase'de ikame verisi yoktur.
- Satır kimliği `md5('library:' || ref)` ile kaynaktaki kimlikten türer; tohum tekrar
  çalıştırılabilir ve veri güncellemesi aynı satırları değiştirir. Yeni veride olmayan eski satır
  silinmez (tarifler ona bağlı olabilir).

Sonuç (bu commit'lerle): 527 fermente olabilen, 235 şerbetçiotu (180 open-brewing-data, 55
HopDatabase; 163 HopDatabase satırı open-brewing-data ile birleşti, 2'si beta, 3'ü toplam yağ,
140'ı aroma doldurdu), 427 maya,
14 diğer katkı; toplam 1203 satır. 235 şerbetçiotunun 226'sında toplam yağ, 194'ünde aroma, 191'inde alfa aralığı,
143'ünde mirsen payı, 11'inde ikame vardır. Dosya yaklaşık 400 KB (gzip ile yaklaşık 36 KB).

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

## BrewDog tarifleri (hazır tarif şablonları)

Sahip 325 DIY Dog tarifinin kullanıcının kopyalayıp değiştirdiği hazır şablon olarak gelmesini
istedi (22.12.2026; plan › Tarif sihirbazı, "Şablon" başlangıcı; T3.11). Sahip verinin açık
olduğunu ve kullanılabileceğini söyledi; depoda lisans dosyası yoktur, bu yüzden satırların
lisans alanı SPDX `NOASSERTION`'dır. Lisans konusu sahiptedir. Şablonlar kullanıcılar arası
paylaşım değildir: ortak, salt okunur satırlardır (`recipe_templates`); kopya, normal tarif
oluşturma yolundan çalışma alanında taslak tarif açar.

- Kaynak: https://github.com/stuartraetaylor/diydog-beerxml, commit
  `d469275cb6eac356218b2bcbf15de582f22048a9` (325 BeerXML dosyası; PunkAPI dışa aktarımı).
- Veri dosyası: `sablonlar.json` (yaklaşık 835 KB, gzip ile yaklaşık 130 KB; her satırda bir
  şablon). Elle düzenlenmez; dönüştürücü yeniden çalıştırılır.
- Eşleştirme listesi: `sablon_eslestirme.json` (gözden geçirilmiş takma adlar, düzeltmeler ve
  şerbetçiotu listesindeki şerbetçiotu olmayan adlar). Her takma adın `why` alanı gerekçesidir.
- Satır kaynağı: `recipe_templates.data_source` (`diydog:<dosya adı>`), lisans
  `recipe_templates.data_license` (`NOASSERTION`).

### Kaynağın durumu ve dönüştürme kuralları (`interchange::diydog`)

- Dosyalar BeerXML zorunlu alanlarını taşımaz (`BREWER`, `WATERS`, `MISCS` yok); içe aktarma
  okuyucusu (`interchange::beerxml`) onları reddeder. Okuyucu aynı güvenli XML katmanını ve
  nötr modeli kullanır, yalnız dolu alanları okur.
- Fermente olabilenlerin hepsinde `YIELD` 0 ve `COLOR` 0: değer değil, boş alan. Bu değerler
  alınmaz; satır eşlendiği kütüphane satırının verim ve rengini alır. Eşlenmeyen fermente
  olabilen şablona girmez (verimi bilinmez, OG yanlış olur); adı `unmapped` listesinde ve
  notlarda kalır ve şablon `complete = false` olur.
- Şerbetçiotu: tarifteki alfa doluysa o kullanılır, boşsa (0) eşlenen kütüphane satırınınki.
  Eşlenmeyen ve alfası boş şerbetçiotu şablona girmez (`no_alpha`).
- Maya: önce ad, sonra laboratuvar ve ürün kodu (ör. Wyeast 1056), sonra takma ad. Eşlenen
  mayanın form ve atenüasyonu kütüphaneden gelir.
- Şerbetçiotu listesindeki şeker, bal ve laktoz fermente olabilen satır olur (gözden geçirilmiş
  liste); baharat, meyve, kahve, meşe talaşı ve tuz katkı (misc) satırı olur. Aynı adlı
  kütüphane katkısı varsa (sodyum klorür) ona bağlanır.
- `EST_OG` ve `EST_FG` gravite puanıdır (`1050` → 1,050); `EST_COLOR` birimsiz EBC'dir
  (SRM = EBC / 1,97). Kaynağın OG, FG, IBU ve renk değerleri şablonda hedef olarak durur;
  sunucu kopyada kendi hesabını yapar. ABV kaynakta yoktur.
- Tek yer tutucu stil ("Generic Ale Profile") alınmaz; stil boş kalır.
- `PRIMARY_TEMP` mayalanma profilinin tek adımı olur (gün sayısı kaynakta yoktur).
- Notlardan "Contributed by" satırı (kişi adı) atılır; geri kalanı (tanıtım, yemek eşleşmesi,
  bira yapımcısı ipuçları) tarif notu olur.
- Düzeltme: `ship_wreck` dosyasında iki malt gram yerine kilogram yazılmış (20 L'de 360 kg ve
  535 kg); `corrections` listesi 0,36 ve 0,535 kg yazar.
- Şablon kimliği `md5('template:' || ref)`; tohum (`db::templates::seed_templates`) tekrar
  çalıştırılabilir ve kütüphaneden sonra çalışır (`ingredient_ref` → kütüphane `ingredient_id`).

### Sonuç (bu commit'lerle)

- 325 dosya, 325 şablon; 302'si eksiksiz, 23'ünde kütüphane değeri olmayan satır var.
- Fermente olabilen satırları (1.262): 305 birebir ad, 942 takma ad (toplam 1.247, %99,4),
  8 katkı satırı, 7 eşlenmeyen (Grano Dei Miracoli, Popcorn, Roasted Malt, Uncrushed Wheat,
  Weyermann Special III). 88 farklı adın 77'si eşlenir (22 birebir, 55 takma ad), 6'sı katkıdır.
- Şerbetçiotu listesi satırları (1.817): 1.671 şerbetçiotu kütüphaneye bağlı (1.252 birebir,
  348 normalleştirilmiş, 71 takma ad), 119 katkı, 18 fermente olabilen, 9 eşlenmeyen (Hercules,
  "Bramling Cross/ First Gold", alfası olmayan CO2 özütleri).
- Maya satırları (325): 316 eşlenir; 9'u eşlenmez (Champagne, Westvleteren 12, Wyeast 2126,
  adı olmayan bir satır).
- Kopya ve sunucu hesabı: 325 şablonun hepsi kopyalanır ve hesaplanır. 324 şablonda kaynak OG
  ile hesaplanan OG farkının ortancası +2,8 puan; 161'i ±5, 209'u ±10 puan içinde. Büyük farklar
  kaynağın kendi hatasıdır (ör. Dog E 12 kg malta 1,015 yazar). Kaynağın IBU'su da hop
  miktarlarıyla çoğu zaman uyuşmaz (ör. 5am Saint 30 IBU yazar, miktarlar yaklaşık 7 IBU verir).

### Yeniden üretme

```sh
mkdir -p /tmp/veri-kaynak && git clone --depth 1 https://github.com/stuartraetaylor/diydog-beerxml /tmp/veri-kaynak/diydog
cd sunucu && cargo run -p api --example sablon_donustur -- \
  --src /tmp/veri-kaynak/diydog --commit "$(git -C /tmp/veri-kaynak/diydog rev-parse HEAD)" \
  --aliases crates/db/data/sablon_eslestirme.json --out crates/db/data/sablonlar.json
```

Veri değişirse `db::templates` ve `tests/template_seed.rs` testlerindeki sayılar güncellenir.
