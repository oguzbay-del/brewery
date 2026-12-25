# Rust hesap motoru (#2118)

- **İncelenen commit:** `a9fff8b2425c3a5dabeee5e256740c7623e0e155`
- **Yöntem:** Kaptan (Qwen4-35B) aday bulgu üretti. Claude her adayı koddan, çağıranlardan, `formuller/` spesifikasyonundan ve test vektörlerinden doğruladı. Kod değiştirilmedi, test koşulmadı.
- **Kapsam:** `engine`, `engine-service` ve `engine-client` crate'lerindeki 33 kaynak dosyadan 18'i Kaptan'a gönderildi (12 parça).
- **Kaptan'a gönderilmeyenler (15):**
  - `engine`: `scale.rs`, `units.rs`, `adjust.rs`, `error.rs`, `calibration.rs`, `lib.rs`
  - `engine-service`: `tool.rs`, `convert.rs`, `brewery/dec.rs`, `check.rs`, `service.rs`, `main.rs`, `status.rs`, `lib.rs`
  - `engine-client`: `lib.rs`
- **Zayıf kapsam:** 12 parçadan birinin (03) cevabı boş geldi. O parçanın kodu fiilen incelenmedi. Sıraya göre büyük olasılıkla `engine/src/mash.rs` dosyasının ilk kısmıdır; kayıt bunu kesin göstermiyor.
- **Bulgu çıkmayan dosyalar:** `engine/src/trigger.rs`, `engine/src/recipe.rs`, `engine-service/src/recipe.rs`, `engine-service/src/brewery.rs`, `engine-service/src/brewery/tax.rs`. Bu, sorunsuz oldukları anlamına gelmez.
- Test dosyaları (`tests/`, `brewery/tests.rs`) kapsamda değildi. `check.rs` ve test vektörleri yalnız doğrulama için okundu.

## Sonuç

| Karar | Sayı |
| --- | --- |
| DOĞRU | 10 (P2: 2, P3: 8) |
| DÜŞÜK DEĞER | 10 |
| YANLIŞ | 8 |
| KANITSIZ | 0 |
| **Toplam** | **28** |

P0 ve P1 yok. Yanlış hesap üreten bir hata doğrulanmadı. Kaptan'ın üç P1 adayından biri yanlış, ikisi spesifikasyonda yazılı bilinçli davranış.

En önemliler:

1. Durgunluk kuralı `manual.rs` içinde iki kez yazılmış (P2).
2. Elle girilen kaynatma hacminin zinciri `engine-service` içinde hesaplanıyor. Bu, crate'in "hesap kodu yazma" kuralına aykırı (P2).
3. `ion_balance` sıfır girdide hata yerine NaN döndürüyor. T1.16 kabul ölçütüne uymuyor, ama bugün çağıranı yok (P3).
4. Kalan DOĞRU bulgular küçük tekrar temizliğidir. Tek bir küçük PR'da toplanabilir.

## Doğrulanan bulgular

### P2 · Durgunluk kuralı iki yerde yazılı (aday 25)
- **Yer:** `sunucu/crates/engine/src/manual.rs:272-284` ve `stall_check` (`manual.rs:639`)
- **Kanıt:** İki blok aynı koşulu kurar: son iki okuma en az 48 saat arayla, fark en çok `STALL_U`, sonra `NEAR_U` ile ayrım. `few_forecast` tahmini, `stall_check` ise `track_stability` içindeki "FG sabit" durumunu besler. Biri değişirse aynı yanıtta tahmin ve durum çelişir. `few_status_checked` de sonraki dört koşulu (2 okuma, %30, hedef, `k > 0`) tekrar eder; onu yalnız parite testi çağırır.
- **Öneri:** `few_forecast` içindeki blok `stall_check(&readings, fg_prior)` çağırsın, sonucu `FewForecast` türüne eşlesin.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır
- **Regresyon testi:** `parite_10` (`few_forecast`, `few_status`, `stall_check` vakaları) ve `engine-service` içindeki 36 ve 37 numaralı elle okuma testleri.

### P2 · Elle girilen kaynatma hacmi zinciri serviste hesaplanıyor (aday 7)
- **Yer:** `sunucu/crates/engine-service/src/mash.rs:103-112`; asıl hesap `sunucu/crates/engine/src/mash.rs:1322` (`volume_chain`)
- **Kanıt:** `preboil_l` geldiğinde servis `post`, `cool`, `cold_wort` ve `evap_pct` değerlerini kendisi sıralar. Alt formüller motordan çağrılır, ama zincirin kendisi motorda da vardır. `engine-service/CLAUDE.md`: "Do not write calculation code." Bu yol canlıdır: API `boil_volume_l` alanını buraya geçirir (`api/src/recipes.rs:1215`). Bugünkü sonuç spesifikasyon 05 §5.2-§5.6 ile uyumlu.
- **Öneri:** `VolumeChainInput` içine `preboil_override_l: Option<f64>` ekle. Zincir tek yerde kalsın.
- **Risk / efor:** Orta (yapının diğer kurucuları ve parite testi güncellenir) / S-M
- **Davranış değişir mi:** Hayır
- **Regresyon testi:** `preboil_l = Some(29.0)` ve sıfırdan farklı kaynatma kaybı ile `postboil`, `cool_loss`, `cold_wort` ve `evap_pct` beklentisi. Bugünkü BIAB testi kaynatma kaybını 0 verir ve yalnız `preboil_l` değerini denetler.

### P3 · `ion_balance` sıfır girdide NaN döndürüyor (aday 23)
- **Yer:** `sunucu/crates/engine/src/home.rs:926-934`
- **Kanıt:** Bütün iyonlar 0 ise `0/0` NaN olur, sınıf `Check` çıkar. Yorum bunu kabul eder ve "error type: T1.16" der. T1.16 kapalıdır ve ölçütü "Python'un istisna attığı yerde Rust `Err`" idi. Bu fonksiyon atlanmış. Üretimde çağıranı yok; yalnız `parite_07` çağırır. Bu yüzden kullanıcı etkisi yok.
- **Öneri:** `Result<IonBalance>` döndür; toplam 0 ise `Error::invalid`. En geç ilk servis bağlantısından önce yap.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Evet, yalnız sıfır girdide
- **Regresyon testi:** Python referansından sıfır iyonlu hata vektörü; `Ions::default()` için `Err` testi.

### P3 · Renk toplamı ve hacmi iki fonksiyonda (aday 11)
- **Yer:** `sunucu/crates/engine/src/density.rs:1119` ve `:1133`
- **Kanıt:** MCU döngüsü ve hacim formülü aynı. Servis `recipe_color_checked`, renk ayarı kodu `recipe_color` kullanır. Ayrışırsa ayar sonucu gösterilen renkle uyuşmaz.
- **Öneri:** Ortak özel yardımcı `mcu_and_volume`. Denetim yalnız `_checked` içinde kalsın.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır
- **Regresyon testi:** `parite_01` renk vakaları; aynı tarifte iki fonksiyonun eşitliği.

### P3 · Fosforik asit yoğunluğu iki yerde (aday 14)
- **Yer:** `sunucu/crates/engine/src/water.rs:1181` ve `:1298`
- **Kanıt:** `1 + 0.49·p + 0.365·p²` iki kez yazılı. Kaptan "üç yer" demiş; üçüncüsü zaten `liquid_acid_mw_density` çağırıyor. Laktik satırı da aynı biçimde tekrarlı.
- **Öneri:** `sparge_acid_ml`, `liquid_acid_mw_density` çağırsın. `acid_per_liter` içindeki 0.375 birleştirilmesin; o fark spesifikasyonda kesin (aday 13).
- **Risk / efor:** Düşük; işlem sırası korunmalı / S
- **Davranış değişir mi:** Hayır
- **Regresyon testi:** `parite_03` sparge asidi ve `misc_acid_ra` vakaları.

### P3 · İki kademeli starter hesabı tekrarlı (aday 19)
- **Yer:** `sunucu/crates/engine/src/yeast.rs:91` ve `:816`
- **Kanıt:** Çekirdek aynı. İki fark var: sınır koşulu (`>` ve `>=`) ve büyüme tavanı. İkisi de spesifikasyon 04 §1.11'de yazılı, yani kasıtlı.
- **Öneri:** `two_stage_core(need, avail, stir, cap: Option<f64>)`. Sınır koşulu dışarıdaki fonksiyonlarda kalsın.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır
- **Regresyon testi:** `parite_04` araç ve tarif vakaları; `need == avail` için iki ayrı sonuç.

### P3 · Mead besin fonksiyonları neredeyse aynı (aday 20)
- **Yer:** `sunucu/crates/engine/src/yeast.rs:1016` ve `:1033`
- **Kanıt:** `mead_tot_ferm_o` ve `mead_tot_ferm_k` yalnız yöntem denetimi ve bölen (50 / 100) ile ayrılıyor.
- **Öneri:** Yöntem ve bölen alan tek özel yardımcı. Açık fonksiyon adları kalsın.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır
- **Regresyon testi:** `parite_04` mead vakaları; yanlış yöntemde 0.

### P3 · `mead_ferm_o/k` girdiyi alan alan yeniden kuruyor (aday 21)
- **Yer:** `sunucu/crates/engine/src/yeast.rs:1050-1083`
- **Kanıt:** Girdi parçalanıp aynısı yeniden kuruluyor. `mead_tot_ferm_o(p)? / 4.0` yeterli. Kaptan'ın "yeni alan sessizce kaybolur" gerekçesi yanlış: Rust eksik alanda derlemez.
- **Öneri:** `p` doğrudan geçsin. Aday 20 ile aynı değişiklikte yap.
- **Risk / efor:** Yok denecek kadar az / S
- **Davranış değişir mi:** Hayır
- **Regresyon testi:** `parite_04`.

### P3 · Adım suyu toplamı iki uçta aynı (aday 8)
- **Yer:** `sunucu/crates/engine-service/src/mash.rs:220-225` ve `:372-377`
- **Kanıt:** Aynı `zip` + `map` + `mash_tot_water` bloğu iki kez var.
- **Öneri:** Dosya içinde `total_mash_water(&steps, &results)` yardımcısı.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır
- **Regresyon testi:** `mash_schedule_recalc_mash_matches_vector`, `recipe_water_composes_the_vectors`.

### P3 · Starter planında ölü çağrı (aday 5)
- **Yer:** `sunucu/crates/engine-service/src/yeast.rs:290`; ayrıca `:232` ve `:267`
- **Kanıt:** `stage_cells(false, …)` her zaman 0 döner. Diğer tek çağrı `true` verir. Yani `planned` parametresi de gereksiz.
- **Öneri:** Satırda yalnız `cells2` kalsın. `stage_cells` kaldırılsın, `cells_starter` doğrudan çağrılsın.
- **Risk / efor:** Yok denecek kadar az / S
- **Davranış değişir mi:** Hayır
- **Regresyon testi:** Mevcut starter planı testleri.

## Claude'un ek bulguları

Bunlar 28 sayısına dahil değildir.

- **P3 · Test yorumlarındaki vektör numaraları kaymış.** `engine-service/src/fermentation.rs` içindeki fıçı testleri vektörleri sıra numarasıyla anar. `11.json` dosyasına sonradan vaka eklenmiş. "Case 209" bugün 225, "Case 216" bugün 232 sırasında. Test değerleri doğru, yalnız izlenebilirlik bozuk. Öneri: sıra numarası yerine fonksiyon adı ve ayırt edici girdi yaz.
- **P3 · Yanlış belge satırı.** `engine/src/mash.rs` içindeki `BoilOffToolInput.cool_pct` "capped at 99" der. `boil_off_tool` bu sınırı uygulamaz; spesifikasyon 05 §6.2 de istemez. Yorum düzeltilmeli.

## Düşük değer

- `engine-service/src/water.rs:677` (aday 2): test yardımcısında 50 sabiti. CaCO₃ eşdeğer ağırlığıdır, ayar değildir. Yalnız test kodu.
- `engine/src/mash.rs:1511` (aday 9): `boil_off_tool` sonlu girdi denetlemez. Doğru, ama üretimde çağıranı yok. Servis uçları `finite` ve `out` ile denetler. Uca bağlanırsa eklenir.
- `engine/src/density.rs:117` (aday 10): `extract_calories` OG'yi sınırlamaz. Spesifikasyon 01 §7.2-§7.3 böyle ayırır; sınırlama kullanım fonksiyonlarındadır. FG > OG hâli vektörde kilitli (1.010 / 1.020). Üretimde yalnız sınırlı sürüm çağırır.
- `engine/src/water.rs:569` (aday 13): 0.375 ve 0.365 farkı. Yazım hatası değil. Spesifikasyon 03 §6.2 farkı kesin diye yazar ve iki katsayıyı korumayı ister. Satıra kısa bir atıf yorumu eklenebilir.
- `engine/src/water.rs:795` (aday 15): `adjusted_ph` her turda iki kez çağrılır. Doğru, ama en çok 16 küçük çağrı. Ölçülmüş bir sorun yok.
- `engine/src/brewery_tax.rs:79` (aday 16): ayrı ABV hesabı. Formül aynı, yalnız OE ≥ AE sınırı yok. Dosya başında yazılı ve kendi referansıyla parite testli.
- `engine/src/brewery_tax.rs:928` (aday 17): `c_to_f(t_c)` tekrarı (iki değil üç kez). Saf ve ucuz.
- `engine/src/home.rs:1026` (aday 22): `dryhop_loss`, `kettle_hop_loss` ile aynı. Tek satır, iki ayrı kavram; asıl model `hop_absorption` içinde tek yerde. Üretimde çağıranları yok.
- `engine/src/manual.rs:88` (aday 26): `weight` ve `weight_u`. Tek satırlık formülün denetimli ve denetimsiz sürümü.
- `engine/src/manual.rs:311` (aday 27): `fg_prior` için uydurma iki kez yapılır. Doğru, ama birkaç okumalık kapalı formül. Hız kazancı önemsiz.

## Yanlış veya kanıtsız

- `engine-service/src/fermentation.rs:481` (aday 1): "ilerleme eski okumayı kullanır". Cihazlı partide elle okuma tasarım gereği model noktası değildir (proto açıklaması, spesifikasyon 10 §1.1, mevcut test). Saatlik medyan son okumanın kovasını da içerir. Ayrıca bu ucu bugün API çağırmıyor.
- `engine-service/src/fermentation.rs:1676` (aday 3): "yorum yanlış testten kopyalanmış". Yorum doğru vakayı anlatır (kısmi, oran 0.5). Sorun sıra numarasının kaymasıdır; ek bulguya bakın.
- `engine-service/src/yeast.rs:546` (aday 4, P1 adayı): "kg yerine boyutsuz sayı, ~1000 kat hata". SG kg/L olarak kullanılır, litre ile çarpımı kg verir. `back_agent_weight` aynı formülü kullanır. `backsweeten_custom_potential` testi iki yolu karşılaştırır.
- `engine-service/src/yeast.rs:36` (aday 6): "`percent` NaN geçirir". `non_negative` önce `finite` çağırır (`check.rs`). NaN reddedilir.
- `engine/src/density.rs:1065` (aday 12): "sınırlama tolerans denetimini atlatır". FG > OG iken sınırlama olmasa ABV negatif çıkar; denetim yine çalışmaz. Alkol yokken tolerans uygulanmaması doğrudur.
- `engine/src/brewery_tax.rs:335` (aday 18): "`prec28` ölçeği hesaba katmaz". Python da katsayının anlamlı basamağını sayar, üssü saymaz. Yöntem aynıdır. 28 basamak sınırı için parite vakaları var.
- `engine/src/hops.rs:205` (aday 24): Kaptan kendisi geri çekti. Rust dönüşümü doyurur, `.min(14)` sınırlar.
- `engine/src/brewery.rs:285` (aday 28): Kaptan kendisi geri çekti. Pay ve payda işareti birlikte değişir, sonuç pozitiftir.

## Doğrulama planı

1. İki P2 bulguyu ayrı PR'larda yap. Önce eksik `preboil_l` testini ekle, sonra zinciri motora taşı.
2. P3 tekrarlarını tek PR'da topla (aday 5, 8, 11, 14, 19, 20, 21).
3. `ion_balance` için önce referans ve vektör, sonra kod (motor kuralı: önce spesifikasyon).
4. Her PR'da: `cargo test -p engine`, `cargo test -p engine-service`, clippy. Parite vektörlerinin beklenen değerleri değişmemeli; `ion_balance` hata vakası hariç.
5. Kaptan'a gönderilmeyen 15 dosya ve boş dönen parça için ikinci tur yap. Öncelik: `engine/src/mash.rs`, `scale.rs`, `adjust.rs`, `units.rs`, `engine-service/src/tool.rs`, `convert.rs`.
