# Maya hasadı canlılığı ve tarif–stil uyumu (denge, karbonasyon): spesifikasyon taslağı

Kaynak issue'lar: #999 (E25 maya hasadı ve nesil takibi) ve #1005 (E38 tarif–stil uyumu). Sahip kararları issue yorumlarındadır (06.12.2026). Bu belge **taslaktır**: sahip veya Claude formül incelemesi olmadan motor kodu yazılmaz.

Referans uygulama ve test vektörleri: `testler/12_maya_nesil_stil_uyumu_tv.py` (`python3 -I testler/12_maya_nesil_stil_uyumu_tv.py --ozet`; vektörler JSON olarak betikten üretilir, elle yazılmadı). Parite betiği (`testler/parite/12_*.py`) ve `vektorler/12.json` bu taslakta **yoktur**: ADR-0003 her vektör dosyası için Rust parite testi ister; inceleme sonrası eklenir.

İşaretler: **[kesin]** tanım, fizik veya mevcut bölümde belgelenmiş kural. **[tasarım]** bizim seçimimiz. **[to be verified]** yayımlı kaynakla doğrulanmadı; sahip kararı veya kaynak gerekir.

Birimler: gün, %, SG, IBU, SRM, ABV %, vol CO₂, g/L. Karşılaştırma ilkesi 00-OKU-BENI.md › Önemli genel notlar'dadır: gravite eşikleri tam sayı birimde (`u(SG) = round(SG × 100000)`), sürekli büyüklükte açık tolerans 1e-9. Hata kuralı: geçersiz girdi `Err(engine::Error::InvalidInput)`; vektörde `{"hata": "ValueError"}`.

---

## 1. Hasat edilmiş mayanın canlılığı (E25, #999)

### 1.1 Sahip kararları (özet)
- Maya hasadı ve nesil takibi yalnız İşletme modundadır; hasat yeni bir stok lotudur (Q1, Q3).
- Canlılık, neslin yaşından **türetilir**; sabit bir bozunma tablosu kullanılır; tablo değerleri kod yazılmadan önce `formuller/`'de belirlenir.
- Suş, tarifin ilk bağlı mayasıdır. Birden çok parti nesli varsa en yeni nesil ebeveyndir. Nesil sınırı yoktur.

### 1.2 Nesil numarası [kesin: tanım, issue gövdesi]
```
nesil(hasat) = kaynak_nesil + 1        kaynak_nesil ≥ 0, tam sayı
```
Üst sınır yoktur (sahip kararı). Negatif ya da tam sayı olmayan kaynak nesil hata verir.

### 1.3 Canlılık modeli [kesin model, to be verified parametre yorumu]
Yeni bir model **icat edilmez**: 04 §1.4'teki BeerSmith canlılık modeli, slurry parametreleriyle kullanılır (04 §1.2 varsayılanları):
```
V(%) = V0 · ((100 − r)/100) ^ (yaş_gün / 30)        yaş_gün > 0
V(%) = V0                                           yaş_gün = 0
V    = max(V, 5.0)                                  (yalnız yaş_gün > 0)
V0 = 96 %   (O_Y_SLURRY_VIABILITY)
r  = 25 %/ay (O_Y_SLURRY_AGING)
```
`yaş_gün` tam gündür ve `0 ≤ yaş_gün` olmalıdır (kesirli ya da negatif yaş hata). Taban 5 %'e `yaş_gün ≈ 308`'de ulaşılır (`30·ln(5/96)/ln(0.75)`).

Not: 04 §1.4 kaynağı BeerSmith'in kodudur (decompile); bu oranların yayımlı bir kaynağı bu belgede doğrulanmadı **[to be verified]**. Yaygın pratik kuralı "slurry haftalar içinde belirgin canlılık kaybeder" yönündedir; sayısal bir kural bu belgeye hatırdan yazılmadı.

### 1.4 Bozunma tablosu [tasarım: model değerleri; to be verified: sahip "sabit tablo"yu bu biçimde mi istedi]
Sahip "yaşa göre sabit bozunma tablosu" dedi. Tablo, §1.3 modelinin gösterim noktalarındaki değeridir; böylece sayı uydurulmaz ve tek doğruluk kaynağı model kalır. Ham değerler (yuvarlanmamış) betikten üretilir; ekranda 1 ondalık gösterilir:

| Yaş (gün) | 0 | 1 | 3 | 7 | 14 | 21 | 30 | 45 | 60 | 90 | 120 | 180 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Canlılık % | 96.0 | 95.1 | 93.3 | 89.8 | 83.9 | 78.5 | 72.0 | 62.4 | 54.0 | 40.5 | 30.4 | 17.1 |

Motor tablo satırı aramaz; her gün için §1.3 formülünü hesaplar (tablo yalnız gösterim noktalarıdır). Sahip gerçek bir sabit arama tablosu (ara değer yok, yayımlı değerlerle) isterse bu bölüm ve §1.3 yeniden yazılır.

### 1.5 Yaş tanımı [to be verified]
```
yaş_gün = (as_of_gün − başlangıç_gün)        tam gün; as_of < başlangıç ise hata
```
Sahip kararı "pitch'ten bu yana gün" der. Hasat kaydı için başlangıç olarak **hasat tarihi** (`harvested_at`) alınması önerilir, çünkü bozunma hasattan sonra stokta başlar; sahip "pitch" ile başka bir olayı (ör. ebeveyn partinin pitch tarihi) kastediyorsa değişir. Gün sınırı (çalışma alanı saat dilimi) ve `as_of` kaynağı API işinde belirlenir.

### 1.6 Kapsam dışı (bu belgede yok)
- Hasat hücre sayısı ve yoğunluğu: 04 §1.2'de `O_Y_SLURRY_CONC` kullanılmıyor **[belirsiz]**; yeni bir yoğunluk sabiti uydurulmadı.
- Hasat miktarı → stok lotu eşlemesi (envanter işidir).

---

## 2. Denge: BU:GU (E38, #1005)

### 2.1 Tanım [kesin: yaygın bira ölçütü]
```
GU     = (OG − 1) × 1000            gravite puanı
BU:GU  = IBU / GU
```
`GU` tam sayı birimde hesaplanır: `GU = (u(OG) − 100000) / 100`. `GU ≤ 0` (OG ≤ 1.000) sıfıra bölme olur ve **hata** verir. `IBU < 0` hata. OG üst sınırı 2.0 (makullük, 11 ile aynı kural).

Not: BU:GU oranı brewing literatüründe yaygın bir acılık–şeker dengesi göstergesidir; bu belgede belirli bir yayımlı kaynağa sayfa atfı **yoktur** **[to be verified: kaynak]**.

### 2.2 Stil aralığı [tasarım; to be verified: sahip onayı]
`styles` tablosunda BU:GU aralığı yoktur (`og_*`, `fg_*`, `ibu_*`, `srm_*`, `abv_*`, `co2_*`). Aralık uydurulmaz; stilin kendi OG ve IBU aralıklarından zarf türetilir:
```
bugu_min = ibu_min / GU(og_max)
bugu_max = ibu_max / GU(og_min)
```
Bu zarf geniştir (stilin uç köşelerini kapsar), yani yalnız bariz dengesiz tarifleri "dışarıda" sayar. Daha dar bir ölçüt (ör. orta noktalar) sahip kararı gerektirir. Stilde `ibu_*` veya `og_*` boşsa denge ölçütü değerlendirilmez (§4).

### 2.3 Çıktı
Yalnız geç/kal (puan yok, sahip kararı 06.12). `status ∈ {below, within, above}` §4 kuralıyla.

---

## 3. Karbonasyon uyumu (E38, #1005)

### 3.1 Tarif değeri [kesin]
Tarifin hedef karbonasyonu `F_R_CARB_VOLS` (vol CO₂; 04 §3.4) olarak zaten tarifte saklanır. **Yeni karbonasyon formülü yoktur**: priming ve basınç hesapları 04 §3 ve 11 §2'dedir. Uyum yalnız bu hedef değeri stilin `co2_min_vols`–`co2_max_vols` aralığıyla karşılaştırır.

### 3.2 Birim [kesin]
`g/L = vol × 1.9635` (04 §3.7 F1 kararı 9; tek sabit). Gösterim içindir; karşılaştırma vol ile yapılır.

### 3.3 Hedef yoksa
Tarifte hedef karbonasyon boşsa ölçüt değerlendirilmez (§4); sıfır varsayılmaz.

---

## 4. Ölçüt karşılaştırması (OG, FG, ABV, IBU, SRM, renk, denge, karbonasyon)

Tarif değeri `x`, stil aralığı `[lo, hi]`:
```
sürekli (ABV, IBU, SRM, BU:GU, vol):  x < lo − 1e-9 → below ;  x > hi + 1e-9 → above ;  yoksa within
gravite (OG, FG):                      u(x) < u(lo) → below ;  u(x) > u(hi) → above ;  yoksa within
```
- `lo > hi` hata. Sınır değer `within` sayılır.
- Aralığın bir ucu boşsa (`NULL`) o uç denetlenmez. İki uç da boşsa ölçüt değerlendirilmez; sözleşmedeki `below|within|above` kümesinde "değerlendirilmedi" yoktur, bu durum API işinde belirlenir **[to be verified]**.
- `overall_within_count`: değerlendirilen ölçütlerden `within` olanların sayısı.
- Renk = SRM (zaten beş ölçütten biri). Sahip kararı (06.12, 20:50) ölçüt kümesine renk, denge ve karbonasyonu ekledi.
- Stil kapsamı: kullanıcı yalnız tarifin kendi beyan ettiği stile göre değerlendirilir. Önceki 06.12 17:33 kararı ("herhangi bir stil") sonraki 06.12 20:50 kararıyla değiştirildi; geçerli olan 20:50 kararıdır.

---

## 5. Test vektörleri

Betik 55 vaka üretir (tablo noktaları, taban, parametreli canlılık, negatif/kesirli yaş, nesil artışı, BU:GU ve OG ≤ 1 hatası, stil zarfı ve ters aralık, vol→g/L, gravite sınırı ±1 birim, 1.014/1.013 ikili kayan nokta sınırı, sürekli sınır ve tolerans, boş uç). Elle girilmiş sayı yoktur. Örnekler:

| Vaka | Sonuç |
|---|---|
| canlılık, 30 gün | 72.0 % |
| canlılık, 90 gün | 40.5 % |
| canlılık, 400 gün | 5.0 % (taban) |
| BU:GU, 35 IBU, OG 1.050 | 0.7 |
| BU:GU, OG 1.000 | hata |
| stil zarfı, IBU 20–40, OG 1.044–1.056 | 0.357–0.909 |
| 2.4 vol → g/L | 4.7124 |
| OG 1.05601, stil 1.044–1.056 | above |

---

## 6. Açık noktalar (sahip veya Claude formül incelemesi)

1. §1.3 oranlarının (V0 96 %, r 25 %/ay, taban 5 %) yayımlı kaynakla doğrulanması; BeerSmith kodundan gelir.
2. §1.4: "sabit tablo" model değerleri mi olsun, yoksa yayımlı arama tablosu mu.
3. §1.5: yaşın başlangıç olayı (hasat tarihi önerilir) ve gün sınırı saat dilimi.
4. §2.1 BU:GU için yayımlı kaynak atfı.
5. §2.2: stil BU:GU aralığı zarf mı, daha dar mı (ve `styles` tablosuna ayrı alan eklenir mi).
6. §4: boş uçlarda ölçüt durumu **[to be verified]**. Stil kapsamı kararı netleşti (yalnız tarifin beyan ettiği stil, 06.12 20:50).
