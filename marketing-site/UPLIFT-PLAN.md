# GRISTORA Pazarlama Sitesi: Görsel Uplift Master Planı (v1)

> **Kaynak:** `oguzbay-del/brewery` › `marketing-site/` · main `e4dcc10` · Astro 7 · Cloudflare Pages
> **Amaç:** Siteyi profesyonel bir grafik tasarım stüdyosundan çıkmış görünüme getirmek. Tasarım sistemi v2'ye geçmek, bilgi mimarisini yeniden kurmak, özellik içeriğini kendi sayfalarına taşımak ve yeni görseller eklemek.
> **Bu belgenin kullanımı:** Bölüm 1–6 planın kendisi; senin onayın içindir. Bölüm 7 iş paketlerini içerir. Her paket başka bir ajana (basit bir model de olabilir) **kopyala-yapıştır** ile verilebilecek bağımsız bir prompt'tur. Prompt'lar İngilizce yazıldı, çünkü depo belgeleri ve ajan kuralları İngilizce (ASD-STE100).

---

## 0. Bugünkü durum: incelemenin özeti

Site teknik olarak çok iyi durumda: kalite betikleri, a11y testleri, foto optimizasyonu ve EN/TR eşliği hazır. Profesyonel görünümü engelleyen sorunlar şunlar:

| Alan | Bulgu |
|---|---|
| **Stil katmanları** | `global.css` (496 satır) hâlâ eski bir katman taşıyor: `h1, h2 { font-family: Georgia }`, `border-radius: 2px` butonlar, `#d98215` gibi literal renkler. `stitch-layout.css` (643 satır) ve sayfa bazlı 12 CSS dosyası bunun üstüne yazıyor. Sonuç olarak aynı rol için birden fazla stil var: `.eyebrow` / `.sx-kicker`, `.button` / `.sx-*`. Breweries sayfasındaki kart başlıkları Georgia ile, diğer sayfalardakiler Jakarta ile görünüyor. |
| **Tekrarlanan `<head>`** | Her sayfa meta, OG ve JSON-LD bloğunu kendisi kopyalıyor. Ortak bir layout yok (`src/layouts/` mevcut değil). Yeni sayfa eklemek pahalı ve hataya açık. |
| **Ürün ekranları** | EN sayfalarında Türkçe arayüz görünüyor. `inv`, `fe` ve `hw` ekranları kesik ve altlarına "source image is cut off" notu düşülmüş. 500 L anlatılan yerde 23 L gösteren ekran var. Çerçeve tasarımı zayıf. |
| **Bilgi mimarisi** | Menüde 8 eşit ağırlıklı link var. Özellik sayfası 17 kartı 01–17 numarasıyla düz bir ızgarada listeliyor ve her kartta "ROADMAP STAGES · Homebrew MVP · Business core…" gibi kalabalık bir metin var. Her özellik detayında 15–25 madde bir `<details>` içinde gizli. Bu yetenekler ne aranabiliyor ne de linklenebiliyor. Breweries sayfası aynı 17 kartı bir kez daha tekrar ediyor. |
| **Uzun sayfalar** | Breweries 9.951 px, Homebrewers 9.610 px, How it works 8.989 px (iki ayrı tur ve bir tablo tek sayfada), Technical principles 7.839 px. |
| **Ritim ve tipografi** | Numaralı rozetler (01–06) sıra olmayan içerikte de kullanılıyor. 11 px eyebrow metinleri var. Bölüm aralıkları her sayfada farklı. Kart gölgeleri ve kenarlıkları tutarsız. |
| **İkon ve illüstrasyon** | İkon sistemi yok. Diyagramlar eski tarzda (MQ öncesi). |
| **Dönüşüm** | Header CTA'sı "Explore breweries". Ziyaretçiyi tek bir eyleme yönlendiren bir hedef yok. |

---

## 1. Sahip kararları

> **Durum (30 Aralık 2026):** D-01, D-02, D-03, D-04 ve D-05 sahip tarafından **onaylandı**; her birinde aşağıdaki öneri uygulanacak. **D-06 ertelendi**, bu yüzden WP-26 (About) şimdilik yapılmayacak. Ajanlar, onaylanan kararları issue'ya şu satırla kaydeder: `Owner decision 2026-12-30: D-0x approved as written in the uplift plan.`

| ID | Karar | Durum |
|---|---|---|
| D-01 | Newsreader italic serif aksan | **Onaylandı** |
| D-02 | Menü v2 (Product ▾, Resources ▾, birincil CTA) | **Onaylandı** |
| D-03 | Çekince metninin StatusBar'da toplanması | **Onaylandı** |
| D-04 | Erken erişim: Cloudflare Pages Function + KV | **Onaylandı** |
| D-05 | Yapay zekâyla üretilmiş fotoğraf (koşullu) | **Onaylandı** |
| D-06 | About sayfası ve kurucu içeriği | **Ertelendi.** WP-26 bekliyor. Menü ve footer'da About linki `enabled: false` kalır. |

Kararların ayrıntısı:

| ID | Karar | Önerim | Etkilenen paketler |
|---|---|---|---|
| **D-01** | Editoryal serif aksan: sistem Georgia'dan self-hosted bir serife geçilsin mi? | **Evet. `@fontsource/newsreader` (italic 400/500, Latin + Latin-ext).** Türkçe glifleri tam ve Jakarta ile uyumlu. Bu yeni bir bağımlılık, bu yüzden AGENTS.md gereği Claude incelemesi gerekiyor. Reddedilirse Georgia italic kalır ve yalnızca H1/H2 içindeki `<em>` ile sınırlanır. | WP-03, WP-04 |
| **D-02** | Menü yeniden yapılansın mı? (Product ▾ mega menü, Resources ▾, birincil CTA) | **Evet.** Ayrıntılar Bölüm 4'te. | WP-10 |
| **D-03** | "In development / planned / concept" çekincesi tek bir merkezi bileşene toplansın mı? | **Evet.** Header'ın altında tek satırlık bir durum şeridi olsun. Sayfa içinde başlıklar "designed to…" kalıbında şimdiki zamanla yazılsın. Fiyatlandırma ve karşılaştırma sayfalarındaki yasal çekinceler aynen kalsın. | WP-30 |
| **D-04** | Erken erişim formu: hangi servis? (Cloudflare Pages Functions + D1/KV, Formspree, Tally gömme vb.) | **Cloudflare Pages Function + KV** (aynı platform, ek SaaS yok). Karar çıkana kadar WP-27 bekler; `get-started` sayfası CTA hedefi olarak kalır. | WP-27 |
| **D-05** | Yapay zekâyla üretilmiş fotoğraf kullanılabilir mi? (MQ-09 ve PHOTO-ASSETS kurallarına ek) | **Evet, ancak şu koşullarla:** tanınabilir yüz yok, okunabilir metin ve etiket yok, sahte ürün arayüzü yok. Her görselin kaynağı `PHOTO-ASSETS.md`'ye "generated" olarak yazılsın. | WP-07 |
| **D-06** | "Hakkımızda / Neden GRISTORA" sayfası: kurucu adı, fotoğrafı ve hikâyesi paylaşılacak mı? | **Evet.** Kurucu fotoğrafı gerçek olmalı, üretilmemeli. Metni sahibi verir, ajan sadece düzenler. | WP-26 |

---

## 2. Tasarım Sistemi v2: spesifikasyon

> Renk paleti, logo ve marka kimliği **değişmiyor**. v2 bir "rafine etme" sürümü: aynı DNA, stüdyo seviyesinde disiplin.

### 2.1 Renk: ton rampaları (mevcut renkler korunuyor, ara tonlar ekleniyor)

| Token | Değer | Kullanım |
|---|---|---|
| `--forest-900` | `#0B2F26` | (= mevcut `--forest` / `--ink`) Ana metin, koyu paneller |
| `--forest-800` | `#123E33` | (= mevcut `--sx-forest-2`) Koyu panel içinde ikinci yüzey |
| `--forest-700` | `#1C4D40` | Koyu panel üzerinde hover ve kenarlık |
| `--forest-100` | `#E3EBE7` | Açık yeşil tint: rozet zemini, seçili satır |
| `--amber-600` | `#E08A45` | Birincil butonun hover tonu (`#d98215` literal değerinin yerine) |
| `--amber-500` | `#F4A261` | (= mevcut `--amber-fill`) |
| `--amber-text` | `#8B4A1F` | (= mevcut `--amber`) Kağıt zemin üzerinde amber metin |
| `--amber-100` | `#FCE9DA` | (= mevcut `--amber-tint` varsa ona eşitlenir) Amber rozet zemini |
| `--stone-0` | `#F7F6F3` | (= `--page`) |
| `--stone-1` | `#F0EFEB` | (= `--sx-band`) |
| `--stone-2` | `#E8E7E3` | (= `--soft`) |
| `--stone-3` | `#D9D7D1` | Görünür kenarlık (dekoratif değil, ayırıcı) |
| `--white` | `#FFFFFF` | Kart ve ekran çerçevesi |
| `--slate-600` | `#475569` | (= `--muted`) |

Kurallar: Eski isimler **alias olarak kalır**, böylece hiçbir sayfa kırılmaz. Yeni kodda yalnızca yeni isimler kullanılır. Bileşen ve sayfa CSS'inde literal hex değeri olmamalı; `audit-css-tokens.mjs` bunu denetler.

### 2.2 Tipografi

| Token | Değer | Not |
|---|---|---|
| `--font-display` | `"Plus Jakarta Sans Variable", "Plus Jakarta Sans", system-ui, sans-serif` | Başlıklar |
| `--font-body` | `"Inter Variable", "Inter", system-ui, sans-serif` | Gövde ve arayüz |
| `--font-serif` | `"Newsreader", Georgia, serif` (D-01 onaylanırsa) | Yalnızca başlıktaki `<em>` ve kısa alıntılar için |
| `--fs-display` | `clamp(2.75rem, 1.6rem + 4.6vw, 4.75rem)` · lh 1.02 · ls -0.035em · 650 | Ana sayfa hero |
| `--fs-h1` | `clamp(2.5rem, 1.7rem + 3.2vw, 4rem)` · lh 1.05 · ls -0.03em · 650 | Sayfa H1 |
| `--fs-h2` | `clamp(1.875rem, 1.4rem + 1.9vw, 3rem)` · lh 1.1 · ls -0.025em · 650 | Bölüm başlığı |
| `--fs-h3` | `clamp(1.25rem, 1.1rem + .6vw, 1.5rem)` · lh 1.25 · ls -0.01em · 600 | Kart başlığı |
| `--fs-lead` | `clamp(1.0625rem, 1rem + .3vw, 1.25rem)` · lh 1.6 | Giriş paragrafı |
| `--fs-body` | `1rem` · lh 1.6 | |
| `--fs-small` | `.875rem` · lh 1.5 | Altyazı ve not |
| `--fs-eyebrow` | `.75rem` · 650 · ls .14em · UPPERCASE | **11 px kullanılmayacak, minimum 12 px** |

Kurallar:
- Başlıklarda serif **hiç kullanılmaz**; yalnızca `<em>` serif italic olur. `global.css` içindeki `h1, h2 { font-family: var(--serif) }` kuralı kaldırılır.
- Okuma genişliği: gövde metni en fazla `68ch`, lead en fazla `56ch`.
- TR uzun metinleri için başlıklarda `text-wrap: balance`, paragraflarda `text-wrap: pretty` kullanılır.

### 2.3 Boşluk, ızgara ve ritim

| Token | Değer |
|---|---|
| `--container` | `1240px` (mevcut `--content`) |
| `--container-narrow` | `880px` (metin ağırlıklı sayfalar) |
| `--gutter` | `clamp(20px, 4vw, 32px)` |
| `--section-y` | `clamp(4rem, 2.5rem + 6vw, 8rem)` (standart bölüm dikey boşluğu) |
| `--section-y-tight` | `clamp(3rem, 2rem + 4vw, 5rem)` |
| `--stack-xs/s/m/l/xl` | `8 / 16 / 24 / 40 / 64px` (dikey akış aralıkları) |

Kurallar: Her `<section>` tek bir ritim sınıfı kullanır: `.section` veya `.section--tight`. Sayfaya özel `padding-block` tanımlanmaz. Masaüstünde 12, tablette 8, mobilde 4 kolonluk ızgara kullanılır.

### 2.4 Şekil ve yükseklik (elevation)

| Token | Değer | Kullanım |
|---|---|---|
| `--radius-sm` | `10px` | Chip, input |
| `--radius-card` | `18px` | Kart |
| `--radius-panel` | `24px` | Büyük panel, foto çerçevesi |
| `--radius-pill` | `999px` | Buton |
| `--shadow-1` | `0 1px 2px rgba(11,47,38,.06), 0 1px 1px rgba(11,47,38,.04)` | Duran kart |
| `--shadow-2` | `0 12px 28px -12px rgba(11,47,38,.18)` | Hover ve açılır menü |
| `--shadow-3` | `0 32px 64px -24px rgba(11,47,38,.32)` | Ürün ekranı çerçevesi, hero paneli |

Kural: Bir kartta **ya** `1px solid var(--stone-2)` kenarlık ve `--shadow-1` **ya da** yalnızca zemin rengi farkı kullanılır. Ağır kenarlık ile ağır gölge birlikte kullanılmaz.

### 2.5 Hareket

| Token | Değer |
|---|---|
| `--ease-out` | `cubic-bezier(.2,.7,.2,1)` |
| `--dur-1 / -2 / -3` | `150ms / 240ms / 480ms` |

- **Reveal:** Öğe görünür alana girince `opacity 0→1` ve `translateY(12px→0)` ile `--dur-3` sürede belirir; kardeş öğeler arasında 60 ms gecikme olur. Tek bir ~40 satırlık `IntersectionObserver` betiği kullanılır. `prefers-reduced-motion: reduce` açıksa animasyon olmaz. JS kapalıysa içerik görünür kalır (`.js-reveal` sınıfı yalnızca JS tarafından eklenir).
- Parallax, döngüsel animasyon ve otomatik oynayan video kullanılmaz.

### 2.6 Numaralandırma kuralı
`01 / 02 / 03` işaretleri **yalnızca gerçek bir sıra** olan içerikte kullanılır: parti adımları, bağlantı adımları, how-it-works adımları. Özellik ve modül kartlarındaki numaralar kaldırılır; yerlerine ikon gelir.

### 2.7 İkon sistemi
- Kaynak: **Lucide** (ISC lisansı). Paket kurulmaz; gereken SVG dosyaları `public/icons/` altına kopyalanır ve `public/icons/LICENSE-lucide.txt` eklenir.
- Stroke 1.5, boyutlar 20 px (satır içi) ve 24 px (kart). Renk `currentColor`.
- Her özellik ve her modül için tek bir ikon kullanılır. Eşleme `src/data/icons.ts` dosyasında tutulur.

### 2.8 Ürün ekranı çerçevesi (`ScreenFrame`)
- Dış kutu: `--white`, `--radius-panel`, `padding: 10px`, `--shadow-3`, `1px solid var(--stone-2)`.
- Üst şerit (36 px): solda ekran adı (`--fs-small`, 600), sağda "Concept" rozeti. Sahte pencere noktaları **kullanılmaz**.
- Görsel `aspect-ratio` ve `object-position` değerlerini veriden alır. Kesik ekran gösterilmez; gerekirse alt tarafa 48 px'lik bir `--white` geçişiyle bilinçli bir kırpma yapılır.
- Altyazı çerçevenin dışında durur: başlık (600) + tek cümle (`--slate-600`). "Open full size" linki ikonlu ve küçük boyutludur.

### 2.9 Fotoğraf işleme
- Çerçeve `--radius-panel` ile yuvarlatılır. Hero görselleri tam genişlikte, içerik görselleri 16:9 veya 4:5 oranında olur.
- Üzerinde metin olan fotoğraflarda `--overlay-forest` kullanılır: `linear-gradient(90deg, rgba(11,47,38,.92) 0%, rgba(11,47,38,.55) 45%, rgba(11,47,38,0) 75%)`. Bu bir dekoratif gradyan değil, kontrast katmanıdır.
- Tüm yeni görsellerde aynı renk derecelendirmesi kullanılır: sıcak, düşük doygunluk, yeşilimsi gölgeler (WP-07'deki stil çapası).

---

## 3. Bileşen envanteri (v2)

Tümü `src/components/ui/` altında, tek amaçlı ve props ile yapılandırılabilir olacak:

| Bileşen | Görev | Yerine geçtiği eski yapılar |
|---|---|---|
| `Button.astro` | `variant: primary / secondary / ghost / on-dark`, `size: md / lg`, `href`, `icon` | `.button`, `.button-primary`, `.header-cta`, `.text-link`, sayfaya özel CTA'lar |
| `Eyebrow.astro` | Tek eyebrow stili | `.eyebrow` + `.eyebrow-line`, `.sx-kicker`, `.feature-card-eyebrow` |
| `SectionHeader.astro` | eyebrow + H2 (opsiyonel `<em>`) + lead, `align: start / split / center` | `.section-heading`, `.fd-head`, sayfa içi kopyalar |
| `Card.astro` | `variant: feature / link / quiet / dark`, opsiyonel ikon, başlık, metin, link | `.feature-card`, `.fd-cap`, `.sx-*` kartları |
| `Chip.astro` | Nötr, amber ve forest rozetleri | `.feature-tag`, `.sx-chip` |
| `StageBadge.astro` | Yol haritası aşaması: tek renkli nokta + kısa etiket ("MVP", "Core", "R2", "Later", "Considering") ve tooltip'te tam metin | Kartlardaki "ROADMAP STAGES · …" metin yığını |
| `ScreenFrame.astro` | Bölüm 2.8 | `ProductScreens.astro` ve `FeatureDetail` içindeki ekran bloğu |
| `PhotoFrame.astro` | `PagePhoto` sarmalayıcısı, oran ve opsiyonel overlay | `.page-photo-band` |
| `StatusBar.astro` | D-03: tek satırlık "In development" şeridi | Sayfa içine dağılmış çekince metinleri |
| `CtaBand.astro` | Kapanış CTA'sı (koyu panel) | Her sayfadaki farklı kapanış blokları |
| `Callout.astro` | `variant: scope / note` ("GRISTORA bir ERP değildir" tipi) | `.fd-note`, scope boundary blokları |
| `ScrollStory.astro` | Yapışkan (sticky) metin + değişen ekran (WP-20) | `HomeBatchStory`, `ProductTour` içindeki dikey liste |
| `CompareTable.astro` | Erişilebilir, yatay kaydırılabilir karşılaştırma tablosu | how-it-works ve modules tabloları |
| `MegaMenu.astro` | WP-10 | `SiteHeader` içindeki düz link listesi |
| `Icon.astro` | `name`, `size` → `public/icons/<name>.svg` (inline) | — |

`/styleguide/` adında **noindex** bir iç sayfa tüm bileşenleri ve durumlarını (hover, focus, disabled, on-dark) gösterir. Görsel test referansı olarak kullanılır.

---

## 4. Bilgi mimarisi v2

### 4.1 Menü (D-02)

```
[Logo]   Product ▾   Breweries   Homebrewers   Pricing   Resources ▾      [TR]  ( Get early access → )
```

**Product ▾ mega menü (4 kolon + alt şerit):**

| Recipes & process | Brewing & fermentation | Brewery operations | Platform & data |
|---|---|---|---|
| Recipe design & management | Brew day & production records | Planning & scheduling | Reports, insights & sustainability |
| Brewing calculations | Fermentation & batch tracking | Brewery production management | Import, export & brewing tools |
| Water, mash & yeast | Equipment & calibration | Inventory, ingredients & costing | Ask your own AI about your beer |
| | Connected devices & integrations | Quality, laboratory & release | Platform, security & data ownership |
| | | Packaging, CIP & compliance | |
| | | Teams, roles & notifications | |

Alt şerit: `All features →` · `Modules →` · `How it works →`

**Resources ▾:** Technical principles · Calculation methods · Compare paths · Roadmap (yeni) · FAQ · About (yeni, D-06)

Birincil CTA: `Get early access` → D-04 kararı çıkana kadar `/get-started/`, sonra `/early-access/`.

### 4.2 URL ağacı (EN; TR aynı slug'larla `/tr/` altında)

```
/                                   Home (yeniden tasarım)
/features/                          Features hub (4 kategori, bento)
/product/recipes-and-process/       YENİ kategori sayfası
/product/brewing-and-fermentation/  YENİ
/product/brewery-operations/        YENİ
/product/platform-and-data/         YENİ
/features/<slug>/                   Feature detail v2 (17 adet)
/features/<slug>/<capability>/      YENİ yetenek sayfaları (~55–65 adet; "Tüm kapsamı görün" akordeonundaki her grup kendi sayfası olur)
/modules/                           Modül matrisi (yeniden tasarım)
/how-it-works/                      Seçim sayfası (kısa)
/how-it-works/breweries/            YENİ: 6 adımlı ScrollStory
/how-it-works/homebrewers/          YENİ: 4 adımlı ScrollStory
/breweries/  /homebrewers/          Kısaltılmış ve yeniden tasarlanmış kitle sayfaları
/technical-principles/ (+ methods)  Editoryal yeniden tasarım
/pricing/ /compare/ /get-started/ /faq/ /contact/   Cila
/roadmap/                           YENİ (features.ts içindeki stages verisinden üretilir, uydurma tarih yok)
/about/                             YENİ (D-06)
/early-access/                      YENİ (D-04)
/styleguide/                        YENİ, noindex
```

### 4.3 "Fonksiyonları kendi sayfalarına taşıma" stratejisi

**Bugün:** `features.ts` içindeki her özellikte `sections[]` (3–5 grup, her grupta 3–7 madde) var. Bu içerik detay sayfasının en altında kapalı bir `<details>` içinde duruyor.

**Hedef:** Her `section` kendi sayfası olur: `/features/<slug>/<section.slug>/`.

1. **Veri:** `FeatureSection` tipine `slug`, `summary` (1–2 cümle), `icon`, opsiyonel `screen` (productScreens anahtarı) ve opsiyonel `photo` alanları eklenir. TR dosyasında da aynı `slug` değerleri kullanılır.
2. **Eşik kuralı (ince içerik önlemi):** 3'ten az maddesi olan bir grup **sayfa olmaz**; ebeveyn sayfada kart olarak kalır. Sayfa olan her yetenek en az ~180 kelime içermelidir. Bu metin yalnızca mevcut maddelerin açılımıyla yazılır; yeni iddia eklenmez.
3. **Detay sayfası değişir:** `<details>` kaldırılır. Yerine "Explore the capabilities" başlıklı ve yetenek sayfalarına linkleyen bir kart ızgarası gelir.
4. **Yetenek sayfası şablonu:**
   - Breadcrumb (Product › Kategori › Özellik › Yetenek)
   - Hero (eyebrow = özellik adı, H1 = section heading, lead = summary)
   - Opsiyonel ScreenFrame
   - Madde listesi: her madde bir "detail row" olur (ikon + kalın başlık + 1–2 cümle açıklama)
   - Business ve Home farkı (veride varsa)
   - Aynı özellikteki diğer yetenekler
   - Önceki/sonraki gezinmesi
   - CtaBand
5. **SEO:** `sitemap.xml.ts`, `languageAlternates.ts`, `breadcrumbs.ts`, `validate-site.mjs`, `check-localized-links.mjs` ve `tests/browser/site-routes.js` yeni rotaları kapsayacak şekilde güncellenir.

---

## 5. Sayfa bazında yeniden tasarım özetleri

| Sayfa | Yeni yapı (yukarıdan aşağıya) |
|---|---|
| **Home** | 1) Tam genişlik foto hero, tek StatusBar, H1, lead, `Get early access` + `See one batch, end to end` · 2) "Designed for" şeridi (veriden doğrulanan 4 olgu: server-side calculation engine · BJCP 2021 & BA style guides · Web, iPhone, iPad · EN/TR, metric & US units) · 3) **ScrollStory "One batch record"** (4 adım, yapışkan metin, değişen ekran; sitenin imza bölümü) · 4) 4 kategori bento (2 büyük kart ekranlı, 2 küçük kart fotolu) · 5) "Numbers should be understood": formül kartı ile "How it was calculated" örneği · 6) Kitle ayrımı (Breweries birincil, Homebrewers ikincil) · 7) CtaBand |
| **Features hub** | Hero (kısa) · kitle filtresi (All / Breweries / Homebrewers; JS'siz çalışan anchor sekmeleri, JS ile filtre) · 4 kategori bölümü, her biri bento · StageBadge açıklaması (legend) · CtaBand |
| **Kategori sayfaları (4)** | Foto hero (WP-07 görselleri) · kategorinin sorusu · özellik kartları (ekranlı) · kategoriye özel diyagram (varsa) · ilgili modüller · CtaBand |
| **Feature detail** | Bölünmüş hero: solda metin ve soru, sağda ScreenFrame (fotoğraf aşağıya iner) · ana yetenekler (ikonlu, numarasız) · yetenek sayfası kartları · Business/Home farkı · ilgili modül + sonraki özellik |
| **Breweries** | 9.951 px'den yaklaşık 5.500 px'e: hero · 5 adımlı iş akışı (numaralı, gerçek bir sıra) · roller tablosu · kayıt modeli diyagramı · "Not an ERP" Callout · 17 kartlık grid **kaldırılır**, yerine "4 kategori" linkleri gelir · SSS (4 soru) · CtaBand. "Know the scope before the detail" bölümünde başlık kelime kelime kırılıyor; bu hata giderilir. |
| **Homebrewers** | Breweries ile aynı iskelet; sıcak ev mutfağı fotoğrafları |
| **How it works** | Seçim sayfası (2 büyük kart) ve iki ayrı ScrollStory sayfası. Karşılaştırma tablosu `/compare/` ile çakışıyorsa oraya taşınır. |
| **Modules** | 9 modül × (Home, Brewery) CompareTable · modül kartları (ikonlu, numarasız) · "Not an ERP" Callout · ekran şeridi (kesik ekranlar düzeltilmiş hâliyle) |
| **Technical principles** | Editoryal tek kolon (`--container-narrow`), yan tarafta yapışkan içindekiler listesi, formül blokları için `MethodReference` v2 |
| **Pricing / Compare / Get started / FAQ / Contact** | Token v2'ye geçiş, CtaBand, FAQ'da `FAQPage` JSON-LD, Contact'ta iki kolonlu düzen |

---

## 6. Dalgalar ve bağımlılıklar

```
DALGA 0  (paralel)       WP-01 Before evidence · WP-02 BaseLayout   (D-01..D-05 onaylandı, D-06 ertelendi)
DALGA 1  (WP-02 sonrası) WP-03 Tokens v2 → WP-04 DESIGN.md v2 → WP-05 Components + /styleguide · WP-06 Icons
DALGA 2  (paralel)       WP-07 Image generation · WP-08 Product screens fix · WP-09 Diagram restyle
DALGA 3  (WP-05 sonrası) WP-10 Nav+Footer · WP-11 Feature taxonomy data → WP-12 Category pages
                         → WP-13 Capability route/template → WP-14a..d Capability content
                         → WP-15 Features hub v2 · WP-16 Feature detail v2
DALGA 4  (WP-05 sonrası) WP-17 Home · WP-18 Breweries · WP-19 Homebrewers · WP-20 How-it-works split + ScrollStory
                         · WP-21 Modules · WP-22 Technical principles · WP-23 Pricing/Compare/Get-started · WP-24 FAQ/Contact/Legal/404
DALGA 5                  WP-25 Roadmap · WP-27 Early access (D-04 onaylı)   [WP-26 About: ERTELENDİ, D-06]
DALGA 6                  WP-28 Motion layer · WP-29 OG images + JSON-LD · WP-30 Copy pass (D-03) · WP-31 Final QA + perf budget
```

Not: WP-20'deki `ScrollStory` bileşeni WP-17'de de (Home) kullanılıyor. Bu yüzden WP-20'nin bileşen kısmı WP-17'den önce bitmeli; alternatif olarak bileşen WP-05'e alınabilir.

**Boyut tahmini** (S < 300 satır diff, M < 900, L < 2.000, XL > 2.000): XL paketler: WP-03, WP-05, WP-13, WP-14a–d, WP-17. Geri kalanlar M veya L.

**Önerilen model ataması:** Plan ve spesifikasyon bu belgede hazır, bu yüzden paketlerin çoğu basit bir modelle yapılabilir. Şu paketleri **daha güçlü bir modele** ver: WP-03 (CSS konsolidasyonu, gerileme riski yüksek), WP-13 (rota, sitemap ve test zinciri), WP-20 (sticky ve erişilebilirlik etkileşimi), WP-31 (QA kararı).

---

## 7. İş paketleri (ajan prompt'ları)

> Her prompt'un başına **önce 7.0 Ortak Önsöz'ü** yapıştır, ardından ilgili WP metnini ekle. Her WP ayrı bir branch ve ayrı bir PR'dır.

---

### 7.0 ORTAK ÖNSÖZ (her prompt'un başına yapıştırılacak)

```md
# Shared context — GRISTORA marketing site uplift

Repository: github.com/oguzbay-del/brewery · Work ONLY inside `marketing-site/`.
Stack: Astro 7, plain CSS (no Tailwind), TypeScript data files in `src/data/`, EN pages in `src/pages/`, TR pages in `src/pages/tr/`.

## Read first (mandatory)
1. `AGENTS.md` (root) and `marketing-site/CHATGPT-SCOPE.md` — branch naming, PR rules, loop marker, do-not-merge rules.
2. `marketing-site/DESIGN.md` — current design rules. If the task says "DS v2", also read `marketing-site/DESIGN.md` section "DS v2" (added by WP-04) or the spec pasted in your task.
3. `marketing-site/README.md` — commands and QA checklist.
4. `marketing-site/TR-GLOSSARY.md` — mandatory for any Turkish copy.

## Hard rules
- Keep EN and TR parity: every EN page/section change has the same change in `src/pages/tr/` and `*.tr.ts`.
- Do not invent features, availability, customers, logos, testimonials, metrics, prices, dates, integrations or certifications. Only reword claims that already exist in `src/data/*.ts` or current page copy.
- Do not add an npm dependency unless your task explicitly allows it.
- Use CSS custom properties (tokens). No new literal hex/rgb values in component or page CSS (only in the token file).
- No serif font in headings except inside `<em>`. Minimum font size 12px.
- Numbered markers (01/02/…) only on real sequences.
- Accessibility: semantic HTML, one H1, logical H2/H3, visible focus, keyboard access, `prefers-reduced-motion`, `forced-colors`. Decorative images use `alt=""`.
- Do not update protected Playwright screenshot baselines unless your task says so.
- Do not touch: `.github/`, `adr/`, `AGENTS.md`, `REVIEW.md`, any `CLAUDE.md`, product code (`web/`, `ios/`, `sunucu/`).
- Write PR text and code comments in ASD-STE100 simple English.

## Checks (run all, report real output in the PR)
cd marketing-site
npm install
npm run check
npm run build
npm run validate:site
npm run test:scripts
npm run test:browser

## Visual evidence (mandatory for visual changes)
Take before/after screenshots for EN and TR at 390, 768, 1440px widths for every page you changed. Attach them to the PR. Follow `DESIGN-EXCELLENCE.md` › "Repeatable visual test flow".

## Definition of done
All checks pass · EN/TR parity · before/after screenshots attached · PR body has a `## Plan` section and a `## Acceptance` checklist copied from your task with each item ticked.
```

---

### WP-01: Before evidence (baseline screenshots)

```md
# WP-01 — Capture the "before" visual baseline

## Goal
Create a complete, reproducible visual record of the current site before the uplift starts. Later packages compare against it.

## Steps
1. Create `marketing-site/scripts/capture-uplift-baseline.mjs`. Use the existing `@playwright/test` dependency (no new dependency).
2. The script reads all routes from `tests/browser/site-routes.js` (EN and TR).
3. For each route, at widths 390, 768, 1440 (height 900), take a full-page screenshot. Before the capture, scroll to the bottom in steps of 600px with a 150ms wait, so lazy images load. Disable the Astro dev toolbar (use `astro preview` on the built `dist/`).
4. Save to `marketing-site/reports/uplift/before/<lang>/<route-slug>-<width>.png` and write `reports/uplift/before/index.md` with a table: route, width, page height in px, number of `<img>` elements, number of `h2`.
5. Add the npm script `"capture:baseline": "node scripts/capture-uplift-baseline.mjs"`.
6. Add `reports/uplift/before/**/*.png` to `.gitignore` if the total size is more than 25 MB. Then commit only `index.md` and upload the PNG files as a PR artifact or a zip in the PR.

## Acceptance
- [ ] Script runs with `npm run build && npm run capture:baseline` with no error.
- [ ] Every route in site-routes.js has 3 screenshots per language.
- [ ] `index.md` table is complete.
```

---

### WP-02: Shared BaseLayout (no visual change)

```md
# WP-02 — Introduce a shared BaseLayout and remove duplicated <head> markup

## Goal
Every page now repeats ~30 lines of <head> markup (meta, OG, Twitter, canonical, robots, JSON-LD, font preload). Move this into one layout. The rendered HTML must stay functionally identical.

## Read
- `src/pages/features/index.astro` (typical page), `src/pages/index.astro`, `src/pages/tr/index.astro`
- `src/data/headMetadata.ts`, `src/data/languageAlternates.ts`, `src/data/breadcrumbs.ts`
- `src/components/FontPreload.astro`, `SiteHeader.astro`, `SiteFooter.astro`

## Steps
1. Create `src/layouts/BaseLayout.astro` with props:
   `lang: "en"|"tr"`, `title: string`, `description: string`, `path: string` (route without base, e.g. "features/"), `ogImage?: string`, `ogImageAlt?: string`, `structuredData?: object[]`, `breadcrumbs?: {name,url}[]`, `headerCurrent?: SiteHeader current`, `headerHome?: boolean`, `alternatePath?: string`, `bodyClass?: string`, `mainClass?: string`, `themeColor?: string`, `noindex?: boolean`.
2. The layout renders: doctype, `<html lang>`, full <head> (keep the existing tags and order exactly, including the `allowIndexing` hostname rule and hreflang alternates if a page has them today), skip link, `SiteHeader`, `<main id="main-content" class={mainClass}>`, `Breadcrumbs` when `breadcrumbs` is given, `<slot />`, `SiteFooter`.
3. Global CSS imports (`global.css`, `stitch-layout.css`) move into the layout. Page-specific CSS imports stay in the page.
4. Migrate ALL pages in `src/pages/` and `src/pages/tr/` (including dynamic routes and 404) to the layout. Do it page by page.
5. Add a test `scripts/check-head-parity.mjs` (+ `.test.mjs`) that compares, for each built HTML file in `dist/`, the set of <head> tags (name/property + content, link rel + href, script ld+json) against a snapshot JSON generated from the current `main` build (commit the snapshot as `reports/uplift/head-snapshot.json`). Run it in `npm run test:scripts`.

## Acceptance
- [ ] No page under `src/pages/` contains `<!doctype html>` except through BaseLayout.
- [ ] `check-head-parity` passes: zero differences in head tags.
- [ ] Before/after screenshots identical (pixel diff ≤ 0.1%) for 5 sample routes EN+TR.
- [ ] All standard checks pass.

## Out of scope
Any visual change.
```

---

### WP-03: Tokens v2 + CSS consolidation (XL, use a stronger model)

```md
# WP-03 — Design tokens v2 and CSS layer consolidation

## Goal
Create one token file and one base layer. Remove the legacy layer in `global.css` that conflicts with the Stitch layer. Visual result: the same design, with consistent typography, spacing, radii and shadows on every page.

## Token spec (implement exactly)
Create `src/styles/tokens.css` and import it first in BaseLayout.

/* colour ramps — keep old names as aliases */
--forest-900:#0B2F26; --forest-800:#123E33; --forest-700:#1C4D40; --forest-100:#E3EBE7;
--amber-600:#E08A45; --amber-500:#F4A261; --amber-text:#8B4A1F; --amber-100:#FCE9DA;
--stone-0:#F7F6F3; --stone-1:#F0EFEB; --stone-2:#E8E7E3; --stone-3:#D9D7D1; --white:#FFFFFF; --slate-600:#475569;
/* aliases (do not delete — existing CSS uses them) */
--page:var(--stone-0); --forest:var(--forest-900); --ink:var(--forest-900); --surface:var(--white);
--muted:var(--slate-600); --soft:var(--stone-2); --amber:var(--amber-text); --amber-fill:var(--amber-500);
--amber-ink:var(--forest-900); --sx-band:var(--stone-1); --sx-forest-2:var(--forest-800);
/* type */
--font-display:"Plus Jakarta Sans Variable","Plus Jakarta Sans",system-ui,sans-serif;
--font-body:"Inter Variable","Inter",system-ui,sans-serif;
--font-serif:Georgia,"Times New Roman",serif;   /* WP-04 changes this to "Newsreader",Georgia,serif (D-01 approved) */
--fs-display:clamp(2.75rem,1.6rem + 4.6vw,4.75rem);
--fs-h1:clamp(2.5rem,1.7rem + 3.2vw,4rem);
--fs-h2:clamp(1.875rem,1.4rem + 1.9vw,3rem);
--fs-h3:clamp(1.25rem,1.1rem + .6vw,1.5rem);
--fs-lead:clamp(1.0625rem,1rem + .3vw,1.25rem);
--fs-body:1rem; --fs-small:.875rem; --fs-eyebrow:.75rem;
/* layout */
--container:1240px; --container-narrow:880px; --gutter:clamp(20px,4vw,32px);
--section-y:clamp(4rem,2.5rem + 6vw,8rem); --section-y-tight:clamp(3rem,2rem + 4vw,5rem);
--stack-xs:8px; --stack-s:16px; --stack-m:24px; --stack-l:40px; --stack-xl:64px;
/* shape + elevation */
--radius-sm:10px; --radius-card:18px; --radius-panel:24px; --radius-pill:999px;
--shadow-1:0 1px 2px rgba(11,47,38,.06),0 1px 1px rgba(11,47,38,.04);
--shadow-2:0 12px 28px -12px rgba(11,47,38,.18);
--shadow-3:0 32px 64px -24px rgba(11,47,38,.32);
--overlay-forest:linear-gradient(90deg,rgba(11,47,38,.92) 0%,rgba(11,47,38,.55) 45%,rgba(11,47,38,0) 75%);
/* motion */
--ease-out:cubic-bezier(.2,.7,.2,1); --dur-1:150ms; --dur-2:240ms; --dur-3:480ms;
/* focus (keep existing values) */

If a token name above already exists in `global.css` or `stitch-layout.css` with a different value, write the conflict in the PR and use the value of the CURRENT rendered page (check computed style in the browser), then add a TODO for WP-04.

## Base layer
Create `src/styles/base.css` (imported after tokens.css):
- body: `font-family:var(--font-body)`, `font-size:var(--fs-body)`, `line-height:1.6`, `color:var(--ink)`, `background:var(--page)`.
- h1,h2,h3: `font-family:var(--font-display)`, weights 650/650/600, letter-spacing per spec (h1 -0.03em, h2 -0.025em, h3 -0.01em), line-height 1.05/1.1/1.25, `text-wrap:balance`.
- `h1 em, h2 em { font-family:var(--font-serif); font-style:italic; font-weight:400; color:var(--amber-text); }`
- p: `text-wrap:pretty`; `.lead { font-size:var(--fs-lead); max-width:56ch; color:var(--muted); }`
- `.container`, `.container-narrow`, `.section`, `.section--tight`, `.section--band` (stone-1 background), `.section--dark` (forest-900 background, stone-0 text).
- `.stack-*` utilities using `display:flex; flex-direction:column; gap:var(--stack-*)`.

## Consolidation steps
1. In `global.css`, delete rules that set a serif font on h1/h2, `border-radius:2px` buttons, `.hero-art*`, `.audience-image*`, `.brew-illustration`, `.principle*` and every other selector with ZERO matches in `src/**/*.astro` (verify each with a search; list deleted selectors in the PR).
2. Replace literal colours in all `src/styles/*.css` with tokens (e.g. `#d98215` → `var(--amber-600)`). Extend `scripts/audit-css-tokens.mjs` so it fails on any literal colour outside `tokens.css`.
3. Replace every `font-size: 11px` / `.6875rem` with `var(--fs-eyebrow)` (12px).
4. Replace every section-level `padding-block` that is between 64px and 128px with the `.section` class or `var(--section-y)`.
5. Card fix: wherever a card has both a border and a shadow heavier than `--shadow-1`, keep the border and use `--shadow-1`; on hover `--shadow-2`.
6. Breweries page bug: in the "Know the scope before the detail" block the H2 breaks one word per line. Fix the grid column (min-inline-size:0; correct column template).

## Acceptance
- [ ] `tokens.css` and `base.css` exist and load first.
- [ ] `audit-css-tokens` fails on literal colours outside tokens.css; it passes on the branch.
- [ ] No heading renders Georgia except `<em>` (verify with computed style on 10 routes).
- [ ] No text below 12px (axe + a script check of computed font sizes on 10 routes).
- [ ] Total CSS bytes in `dist/` are the same or smaller.
- [ ] Before/after screenshots for ALL routes at 390/1440 EN, list every visible difference in the PR, and explain why each difference is intended.
```

---

### WP-04: DESIGN.md v2 documentation (+ D-01 serif)

```md
# WP-04 — Document Design System v2 in DESIGN.md

## Goal
Make DS v2 the written source of truth so later agents follow it.

## Steps
1. Add a new top-level section "## DS v2 (owner decision <date>)" to `marketing-site/DESIGN.md`. Keep old sections; mark replaced rules with "Superseded by DS v2 §x".
2. Content to write (copy the values from `src/styles/tokens.css` after WP-03):
   - Colour ramps table with each token, value, role and WCAG contrast against stone-0, stone-1 and white (calculate; do not guess).
   - Type scale table (display/h1/h2/h3/lead/body/small/eyebrow) and the rules: serif only in `<em>`, minimum 12px, `68ch` body measure, `56ch` lead measure.
   - Spacing/grid/section rhythm tokens and the rule "one rhythm class per section".
   - Radius and elevation tables and the rule "border OR shadow, not both heavy".
   - Motion tokens and the reveal rule.
   - Numbering rule (sequences only).
   - Icon rule (Lucide copies, 1.5 stroke, 20/24px).
   - ScreenFrame rule (no truncation notes, crop with fade, no fake window dots, caption outside).
   - Photo rules (radius, overlay token, colour grade from WP-07 style anchor).
3. Owner decision D-01 is APPROVED (2026-12-30). Add `@fontsource/newsreader` (this one dependency is allowed for this task; write "D-01 approved 2026-12-30" in the issue and request the dependency review required by AGENTS.md), import only `newsreader/latin-400-italic.css`, `latin-ext-400-italic.css` and `500-italic`, set `--font-serif:"Newsreader",Georgia,serif`. Extend `scripts/subset-turkish-fonts.py` the same way it handles Inter and Jakarta, so Turkish glyphs are included. Add the preload to `FontPreload.astro`.
4. Update `MQ-03-TOKENS.md` with a short pointer to DS v2.

## Acceptance
- [ ] DESIGN.md has the complete DS v2 section with calculated contrast numbers.
- [ ] Turkish characters (ğ, ş, ı, İ, ç, ö, ü) render in Newsreader italic on /tr/ (screenshot proof). Font payload increase ≤ 40 KB.
```

---

### WP-05: Component library + /styleguide (XL)

```md
# WP-05 — Build the DS v2 component library and an internal style guide page

## Goal
Create reusable components so page packages do not reinvent buttons, cards and headers.

## Create in `src/components/ui/` (each with a scoped <style> using tokens only)
1. `Button.astro` — props: `href?`, `variant: "primary"|"secondary"|"ghost"|"on-dark"`, `size: "md"|"lg"`, `icon?: string` (trailing, default arrow-right), `type?` for <button>. Pill radius. Heights md 44px, lg 52px. Primary: amber-500 fill, forest-900 text, hover amber-600, no translate on hover when reduced motion. Secondary: transparent, 1.5px forest-900 border. Ghost: text only + underline on hover. On-dark: stone-0 border/text. Focus: existing focus ring tokens.
2. `Eyebrow.astro` — uppercase, `--fs-eyebrow`, 650, `.14em`, amber-text colour, optional leading 24px line. Prop `tone: "default"|"on-dark"`.
3. `SectionHeader.astro` — props: `eyebrow?`, `title` (HTML allowed for `<em>`; use `set:html` only with trusted data strings from src/data), `lead?`, `align: "start"|"split"|"center"`, `as: "h1"|"h2"`, `id?`. "split" = title left, lead right at ≥1024px.
4. `Card.astro` — props: `variant: "feature"|"link"|"quiet"|"dark"`, `href?` (whole card clickable with a single link; the title is the link, use the stretched-link pattern), `icon?`, `eyebrow?`, `title`, `text?`, slot for extra content. Radius 18, padding 28/24 (desktop/mobile), border stone-2 + shadow-1, hover shadow-2.
5. `Chip.astro` — `tone: "neutral"|"amber"|"forest"`.
6. `StageBadge.astro` — input: one `FeatureStage`. Output: a dot + short label. Map: "Homebrew MVP"→"Home MVP", "Homebrew second release"→"Home R2", "Business core"→"Business core", "Business second release"→"Business R2", "Later"→"Later", "Under consideration"→"Considering". TR short labels must use TR-GLOSSARY terms. Full label in a visually hidden span (not a tooltip only).
7. `ScreenFrame.astro` — props: `screenKey` (from `src/data/productScreens.ts`), `lang`, `crop?: {aspect:string, position:string}`, `priority?: boolean`. Spec: white box, radius 24, padding 10, border stone-2, shadow-3; top strip 36px with the screen title (small, 600) and a "Concept" Chip; image fills; if `crop` is set, apply `aspect-ratio` + `object-fit:cover` + `object-position` and a 48px bottom fade to white; caption under the frame: title + one sentence + small "Open full size" link with icon. NEVER render a "cut off" note.
8. `PhotoFrame.astro` — wraps existing `PagePhoto`; props `ratio: "16/9"|"4/5"|"21/9"`, `overlay?: boolean`, `eager?`.
9. `StatusBar.astro` — one line under the header: Chip "In development" + one short sentence from a single data string per language in `src/data/status.ts`. Dismiss is NOT needed.
10. `CtaBand.astro` — dark panel (forest-900, radius 24), title + text + primary + secondary Button. Data-driven.
11. `Callout.astro` — `variant: "scope"|"note"`; icon + title + text.
12. `CompareTable.astro` — props `columns`, `rows`, `caption`; `<table>` with `<caption>`, `scope` attributes, sticky first column on mobile, horizontal scroll region with `tabindex=0`, `role=region` and `aria-label`.
13. `Icon.astro` — inline SVG from `public/icons/<name>.svg` (read at build time with `fs`), `size` 16/20/24, `aria-hidden` unless `label` is given.

## Style guide page
Create `src/pages/styleguide.astro` (EN only, `noindex`, NOT in sitemap, NOT in nav). Show every component in every variant and state (hover/focus forced via classes), on stone-0, stone-1, white and forest-900 backgrounds. Show the token tables (colour swatches with values, type scale samples with Turkish sample text "Fermantasyon ölçümü — Ğ Ş İ ı ç ö ü").

## Acceptance
- [ ] All 13 components exist and are used on /styleguide.
- [ ] axe passes on /styleguide.
- [ ] `/styleguide/` is excluded from sitemap and `validate-site` (update the scripts).
- [ ] No literal colours in component CSS.
```

---

### WP-06: Icon set

```md
# WP-06 — Icon set (Lucide copies, no dependency)

## Goal
One consistent icon for each feature, each module and common UI actions.

## Steps
1. Download the listed SVGs from the official Lucide repository (https://github.com/lucide-icons/lucide, folder `icons/`), at a pinned release tag. Copy them into `public/icons/`. Add `public/icons/LICENSE-lucide.txt` with the ISC licence text and the release tag.
2. Normalise each SVG: `stroke="currentColor"`, `stroke-width="1.5"`, `fill="none"`, remove width/height, keep viewBox `0 0 24 24`.
3. Create `src/data/icons.ts` with this mapping (use these exact Lucide names; if a name does not exist in the pinned release, choose the closest and record it in the PR):
   features: recipe-design→book-open-text · brewing-calculations→calculator · water-mash-yeast→droplets · brew-day→timer · fermentation-monitoring→activity · equipment-calibration→gauge · planning-scheduling→calendar-range · inventory-costing→package · production-management→factory · quality-laboratory→flask-conical · packaging-compliance→package-check · team-notifications→users · connected-devices→radio · connect-your-ai-agent→bot · imports-exports-tools→arrow-left-right · platform-security-data→shield-check · analytics-reports→chart-column
   modules: core→layers · devices→radio · stock→boxes · production→factory · quality→flask-conical · cost-reports→receipt · tax-compliance→landmark · team→users · connections→plug
   ui: arrow-right · arrow-up-right · chevron-down · check · x · info · external-link · menu · globe
   categories: recipes-and-process→wheat · brewing-and-fermentation→beer · brewery-operations→warehouse · platform-and-data→database
4. Add `icon` to each module in `modules.ts` / `modules.tr.ts` via the map (do not duplicate; import from icons.ts).

## Acceptance
- [ ] All icons render via `Icon.astro` on /styleguide in a grid with their names.
- [ ] Licence file present.
```

---

### WP-07: Image generation (D-05)

```md
# WP-07 — Generate the new editorial photo set

## Goal
Produce 22 new images in one consistent art direction for the new category pages, capability pages, new pages and the missing AI-agent photo.

## Rules (owner decision D-05, approved 2026-12-30)
Image 8 (`about-hero`) is not needed now (D-06 deferred). Skip it; generate the other 21.
- No identifiable faces (people from behind, hands, or out of focus).
- No readable text, labels, logos, brand names or screens with UI. Screens must be dark/blank or not visible.
- No fake product UI. No beer brand labels.
- Record every image in `marketing-site/PHOTO-ASSETS.md` with: key, prompt, model, date, "generated", alt EN, alt TR.
- Put originals into the raw-photo source folder used by `scripts/optimize-photos.py` (read `PHOTO-ASSETS.md` to find it). Run `npm run optimize:photos` so AVIF/WebP/JPEG sizes are produced. Add each key to `src/data/photos.ts` with EN and TR alt text.

## Style anchor (append to EVERY prompt)
"Editorial documentary photograph for a premium brewing-software brand. Natural window light with warm tungsten accents, deep forest-green shadows, muted low-saturation palette of stainless steel, warm wood, brick and stone beige. Shallow depth of field, 35mm lens, subtle film grain, calm and precise mood. No text, no readable labels, no logos, no brand names, no visible screens with interface, no faces facing the camera. Photorealistic."

## Image list (key — aspect — subject prompt)
Category heroes (3:2, 2400px wide):
1. `cat-recipes-and-process` — "A brewer's hands writing a grain bill on a clipboard resting on the rim of a stainless mash tun, small steel scoops of pale, crystal and roasted malt beside it."
2. `cat-brewing-and-fermentation` — "Close view of a conical fermenter sample valve with cold condensation, a glass hydrometer floating in a sample cylinder of golden wort below it."
3. `cat-brewery-operations` — "Wide view of a working brewery floor, two brewers seen from behind moving a transfer hose between tall fermenters, slight motion blur, a blank whiteboard on the brick wall."
4. `cat-platform-and-data` — "A rugged tablet in a stainless wall bracket beside fermenters, its screen dark and reflecting the tanks, a QR-tagged valve in soft focus."
New pages (3:2):
5. `feature-connect-your-ai-agent` — "A small brewery office at dusk, a closed laptop and a notebook on a wooden desk, fermenters glowing through an interior glass wall."
6. `roadmap-hero` — "A new brewery being fitted out: unwrapped stainless fermenters on pallets, morning light through tall industrial windows, construction tape on the floor."
7. `early-access-hero` — "First pour of a fresh hazy pale ale from a stainless tap into a clear glass, backlit by a warm window, foam rising."
8. `about-hero` — "A worn brewer's logbook, a refractometer and a pencil on a stainless bench, empty beer glass with lacing, warm late-afternoon light." (Founder portrait is NOT generated; see D-06.)
Capability detail set (4:5, 1600px wide):
9. `cap-water-profile` — "Brewing salts measured on a small digital scale beside two water sample bottles and a pH meter."
10. `cap-mash-planning` — "A long digital thermometer probe in a steaming mash of crushed grain, a wooden paddle resting on the rim."
11. `cap-yeast-preparation` — "A glass flask of yeast starter on a magnetic stir plate, swirl visible, lab bench in soft focus."
12. `cap-brew-sheet` — "A printed brew sheet on a clipboard with handwritten numbers too small to read, wet fingerprints, next to a kettle valve."
13. `cap-gravity-reading` — "A refractometer held to the window light, a drop of wort on the prism."
14. `cap-dry-hop` — "Green hop pellets falling from a stainless bucket into the top hatch of a fermenter."
15. `cap-cold-crash` — "Frost and condensation forming on the cooling jacket of a stainless fermenter, macro."
16. `cap-cip` — "A cleaning hose connected to a tank spray-ball port, water droplets on stainless steel."
17. `cap-kegging` — "Stainless kegs being filled on a simple filling stand, hoses and pressure gauge."
18. `cap-canning` — "Close view of a small can seamer with a freshly sealed unlabelled aluminium can."
19. `cap-lab-sample` — "A pipette drawing beer into a cuvette next to a compact lab spectrophotometer with a dark display."
20. `cap-lot-tracking` — "Malt sacks on a pallet with blank paper lot tags tied to them, warehouse light."
21. `cap-tank-handover` — "Two brewers' hands passing a clipboard in front of a fermenter, one wearing a rubber glove."
22. `cap-recipe-versions` — "Two small tasting glasses of slightly different pale ales on a wooden board with blank tasting cards."

## Acceptance
- [ ] 21 images exist in all optimised formats; total added size after optimisation ≤ 6 MB.
- [ ] Each image has EN and TR alt text and a PHOTO-ASSETS.md entry.
- [ ] A contact sheet `reports/uplift/generated-photos.md` shows all 22 images in a grid with their keys, so the owner can review consistency. Reject and regenerate any image with readable text, distorted hands or faces.
```

---

### WP-08: Product screens fix

```md
# WP-08 — Fix product screenshots: language, truncation and data consistency

## Goal
Remove all "The source image is cut off at the bottom" notes. Show English screens on EN pages. Make figures in screens match the copy (one coherent sample batch).

## Read
`src/data/productScreens.ts`, `src/components/ProductScreens.astro`, `src/components/FeatureDetail.astro`, `src/components/HomeBatchStory.astro`, `src/data/productTour.ts`, `marketing-site/PRODUCT-SCREEN-REGISTER.md`, `marketing-site/PRODUCT-SCREEN-QA.md`, `belgeler/URUN-EKRAN-MATRISI.md`.

## Steps
1. Find the source of each screen in PRODUCT-SCREEN-REGISTER.md. If the source is a renderable concept panel in this repository, render EN and TR variants at 2x with the same viewport. Name them `<key>.en.webp` and `<key>.tr.webp` in `public/images/product/`.
2. If an EN render is NOT possible from source, do NOT fake it. Keep the TR image, and in `productScreens.ts` set `localeAvailable: ["tr"]`. ScreenFrame then shows a small "Turkish interface" chip. Record the gap in the PR.
3. Truncated screens (`inv`, `fe`, `hw`): re-render at full height if the source allows it. Otherwise add `crop: {aspect, position}` in productScreens.ts so ScreenFrame crops on purpose (WP-05 spec). Delete the `truncated` logic and the `truncated` strings in FeatureDetail.astro, HomeBatchStory and ProductTour.
4. Data consistency: the home and how-it-works copy says 500 L target / 490 L transferred / 19 °C. If screens can be re-rendered, use these values for the brewery scenario. If not, change the illustrative COPY to match the screens (e.g. 23 L home scenario), so copy and screens never contradict. List every changed number in the PR.
5. Update `ScreenFrame` usages to choose `<key>.<lang>.webp` when available.

## Acceptance
- [ ] Zero occurrences of "cut off" / "eksik" truncation notes in `dist/`.
- [ ] No page shows numbers in copy that contradict its screen (manual check list in the PR for home, how-it-works, breweries, homebrewers).
- [ ] EN pages use EN screens where available; the rest show the "Turkish interface" chip.
```

---

### WP-09: Diagram restyle

```md
# WP-09 — Restyle the 9 SVG diagrams to DS v2

## Files
`public/images/diagrams/*.svg` (calibration-record-model, brewery-record-chain, homebrew-ingredient-context, homebrew-learning-loop, fermentation-observation-timeline, business-batch-timeline, fermentation-profile-example, target-vs-actual-example, measurement-source-context) and the HTML/CSS "batch context" diagram on /breweries.

## Rules
- Only DS v2 colours (forest-900/800/100, amber-500/text/100, stone-0..3, slate-600, white).
- Font in SVG text: `font-family="Inter, system-ui, sans-serif"`; min 12px at 1x display size.
- Line weight 1.5px; node radius 10px; arrowheads simple and filled forest-900.
- Keep all labels and data exactly; do not add data.
- Each SVG keeps `<title>` and `<desc>`; TR variants if the diagram has text (check if TR versions exist; create `*.tr.svg` if text is EN-only and the TR page uses it).
- Replace the HTML "batch context" numbered circles on /breweries with the same style (numbers are allowed here: it is a sequence).

## Acceptance
- [ ] All diagrams visually consistent (contact sheet in PR).
- [ ] Text readable at 390px (screenshot).
```

---

### WP-10: Navigation v2 + footer v2 (D-02)

```md
# WP-10 — Mega menu header and sitemap footer

## Header
Rewrite `src/components/SiteHeader.astro` (keep the props API; add `current` values "resources").
Desktop (≥1100px): Logo · Product ▾ · Breweries · Homebrewers · Pricing · Resources ▾ · [TR/EN] · Button primary "Get early access" (TR: "Erken erişim") → `/get-started/` (WP-27 changes it later).
- Product ▾ opens a mega panel (full container width, stone-0, radius 24, shadow-2). 4 columns from `src/data/navigation.ts`:
  Recipes & process: recipe-design, brewing-calculations, water-mash-yeast
  Brewing & fermentation: brew-day, fermentation-monitoring, equipment-calibration, connected-devices
  Brewery operations: planning-scheduling, production-management, inventory-costing, quality-laboratory, packaging-compliance, team-notifications
  Platform & data: analytics-reports, imports-exports-tools, connect-your-ai-agent, platform-security-data
  Each item: Icon (20px) + feature title (from features.ts / features.tr.ts). Column title links to `/product/<category>/` (created in WP-12; until then link to `/features/#<category>`).
  Bottom strip: All features · Modules · How it works.
- Resources ▾: Technical principles · Calculation methods (/technical-principles/#methods or the methods index) · Compare paths · Roadmap · FAQ · About. Hide links to pages that do not exist yet behind a data flag `enabled`: Roadmap `enabled: false` until WP-25 merges; About `enabled: false` (D-06 deferred, do not create the page).
- Disclosure pattern: `<button aria-expanded aria-controls>`; opens on click and Enter/Space; Escape closes and returns focus; click outside closes; NO hover-only opening. Without JS, the button is a link to /features/ (progressive enhancement).
- Header is sticky with a stone-0/90% background and backdrop-blur 8px; when the page scrolls > 8px add shadow-1. On the home hero keep the current dark treatment.
Mobile (<1100px): existing `<details>` drawer, regrouped into the same structure (Product groups as collapsible sub-lists), primary CTA full width at the bottom.

## Footer
Rewrite `SiteFooter.astro`: 5 columns on desktop (Brand + one-line descriptor + language switch | Product (4 category links + All features + Modules) | Audiences (Breweries, Homebrewers, How it works) | Resources (Principles, Methods, FAQ, Compare, Roadmap) | Company (Contact, Privacy, App privacy, Terms, Legal)). Bottom row: © year GRISTORA · "Made for the craft of brewing." 2 columns on mobile.

## Acceptance
- [ ] Keyboard-only: open/close both menus, Tab through all items, Escape works (Playwright test added to tests/browser).
- [ ] axe passes on 5 routes with menus open.
- [ ] No horizontal overflow at 320px.
- [ ] EN/TR labels from TR-GLOSSARY.
```

---

### WP-11: Feature taxonomy data

```md
# WP-11 — Add categories and capability slugs to the feature data

## Goal
Prepare data for category pages and capability pages. No page changes in this package.

## Steps
1. Create `src/data/categories.ts` and `categories.tr.ts`: `{ id, slug, title, question, summary, icon, photo, features: FeatureSlug[] }` for the 4 categories (ids/slugs: recipes-and-process, brewing-and-fermentation, brewery-operations, platform-and-data; feature lists as in WP-10). `question` and `summary`: write ONLY from the summaries of the features they contain (no new claims). Photos: `cat-<slug>` from WP-07.
2. In `features.ts` and `features.tr.ts` extend `FeatureSection` with: `slug: string` (kebab-case from the EN heading, max 4 words, unique within the feature, the same in TR), `summary: string` (1–2 sentences, rewritten from the section intro + items), `icon?: string`, `screen?: string`, `photo?: string`.
3. Add `category: CategoryId` to each feature.
4. Thin-content rule: add `page: boolean` to each section. `page = true` only when the section has ≥ 3 items. Otherwise `false`.
5. Assign `photo` keys from WP-07 (`cap-*`) where the subject matches; leave empty otherwise. Assign `screen` keys from productScreens placements where the subject matches.
6. Add a unit test in `tests/unit/` that checks: every section has a unique slug inside its feature; EN and TR have the same slugs in the same order; every `photo`/`screen`/`icon` key exists.

## Acceptance
- [ ] Test passes. A table in the PR lists feature → section slug → page true/false → photo → screen.
```

---

### WP-12: Category pages (4 × EN/TR)

```md
# WP-12 — Category landing pages

## Route
`src/pages/product/[category].astro` and `src/pages/tr/product/[category].astro` with `getStaticPaths` from categories.ts.

## Layout (DS v2 components)
1. Hero: PhotoFrame ratio 21/9 with overlay; on top: Eyebrow "PRODUCT", H1 = category title, lead = category summary, Button primary "Get early access", Button ghost "All features".
2. Section: SectionHeader (split) with eyebrow "THE QUESTION" and H2 = category question.
3. Feature grid: for each feature, a large Card (variant feature) with Icon, title, the feature `question` as text, up to 3 capability links (section titles with page=true), and a ScreenFrame thumbnail if the feature has a placement. Grid: 2 columns ≥1024px, 1 column below. The first feature card spans 2 columns if the count is odd.
4. Related modules strip: Chips linking to `/modules/#<id>` for modules used by the features.
5. CtaBand.
Add each category route to sitemap, languageAlternates, breadcrumbs (Home › Product › Category), validate-site, site-routes test.
SEO: title "<Category> — brewery software | GRISTORA"; description from summary; CollectionPage JSON-LD.

## Acceptance
- [ ] 8 pages build; links valid; axe passes; screenshots 390/1440 EN/TR.
```

---

### WP-13: Capability route + template (XL, use a stronger model)

```md
# WP-13 — Capability pages: /features/<slug>/<capability>/

## Route
`src/pages/features/[slug]/[capability].astro` + TR twin. `getStaticPaths` yields only sections with `page: true`. Move the existing `src/pages/features/[slug].astro` to `src/pages/features/[slug]/index.astro` (and TR) WITHOUT URL change; verify trailing-slash behaviour is the same.

## Template `src/components/CapabilityPage.astro`
1. Breadcrumbs: Home › Product › <Category> › <Feature> › <Capability>.
2. Hero (split): left = Eyebrow (feature title, links to the feature), H1 = section heading, lead = section summary, Chips for audiences of the parent feature; right = ScreenFrame (if `screen`) else PhotoFrame 4/5 (if `photo`) else Icon tile (forest-100 background, 96px icon).
3. "What it covers": each item becomes a detail row → Icon "check" + item text in 600 weight for the first clause (split at the first comma/colon if natural; otherwise full item) + rest in body. Use `<ul>` semantics.
4. If the parent feature has `modes`, show a 2-column Business/Home block (reuse the WP-16 style).
5. "More in <Feature>": Cards for the sibling capabilities (page=true) + a link to non-page sections on the feature page.
6. Previous / next capability navigation inside the feature (wrap to the feature page at the ends).
7. CtaBand.
8. StatusBar is already in the layout.

## Wiring
sitemap.xml.ts, languageAlternates.ts, breadcrumbs.ts, validate-site.mjs, check-localized-links.mjs, tests/browser/site-routes.js. Add BreadcrumbList + WebPage JSON-LD.
SEO title: "<Capability> — <Feature> | GRISTORA". Description: section summary (≤ 155 chars, trimmed at a word).

## Acceptance
- [ ] Number of pages = count of page:true sections × 2 languages (state the number).
- [ ] validate-site, localized-links and browser tests pass with the new routes.
- [ ] Old feature URLs unchanged (compare the dist file list before/after).
```

---

### WP-14a–d: Capability content (4 parallel prompts)

> Aynı prompt'u dört kez ver. Her seferinde `CATEGORY` değerini değiştir: `recipes-and-process`, `brewing-and-fermentation`, `brewery-operations`, `platform-and-data`.

```md
# WP-14 — Write capability page content for CATEGORY = <fill in>

## Goal
Every capability page (section with page:true) in this category reads like a professional product page, not a bullet list. EN and TR.

## Allowed sources (ONLY these)
The section `intro` and `items`, the parent feature `summary`, `question`, `capabilities`, `modes`, `note`, and `web-stratejisi/41-*` claim guardrails. Do NOT add capabilities, integrations, numbers or dates that are not in these sources.

## For each section with page:true, add to the data (features.ts / features.tr.ts):
- `summary` (refine if WP-11 text is weak): 1–2 sentences, brewer-centred, present tense "GRISTORA is designed to…".
- `details: { title: string; text: string }[]` — one entry per item. `title` = 2–6 words; `text` = 1–2 sentences that explain the item in plain words for a brewer. Keep planned/scope wording where the source has it ("may be evaluated", "planned").
- `outcome: string` — one sentence: what the brewer can decide or check with this (derived from the feature question).
Then update CapabilityPage to render `details` instead of raw items when present, and render `outcome` as a highlighted Callout (variant note) under "What it covers".

## Language
EN: ASD-STE100-friendly, short sentences, active voice. TR: natural Turkish, follow TR-GLOSSARY strictly, do not translate word by word. Check each TR page at 390px for long-word overflow.

## Acceptance
- [ ] Every capability page in the category has ≥ 180 words of main content (script count in the PR).
- [ ] A reviewer table in the PR: item (source) → detail title/text (EN) → (TR), so a reviewer can verify no new claim was added.
```

---

### WP-15: Features hub v2

```md
# WP-15 — Redesign /features/ (EN/TR)

## Layout
1. Hero (no photo band): Eyebrow "THE PRODUCT", H1 "Every brewing task, <em>one record.</em>" (TR: use the existing TR H1 tone; the owner can change it), lead (1 sentence), the existing WorkflowLinks restyled as Chips.
2. Audience filter: a tablist-like control "All · Breweries · Homebrewers". Without JS, all cards show. With JS (≤ 30 lines inline script), cards without the audience get `hidden`, and the result count is announced in an `aria-live="polite"` region. Use buttons with `aria-pressed`, not ARIA tabs.
3. For each category (data from categories.ts): SectionHeader (split; eyebrow = category title; H2 = category question; lead = summary; link "Category overview →" to /product/<slug>/).
   Bento grid: the first feature in each category is a large tile (2 cols × 2 rows ≥1024px) with ScreenFrame thumbnail; others are Cards with Icon, title, one-line summary (truncate to 2 lines with line-clamp, full text stays in DOM), and a row of StageBadges.
4. Stage legend: one compact row explaining the badge labels (once per page).
5. CtaBand.
Remove: the 01–17 numbers, the "ROADMAP STAGES · …" text blocks, the hero photo band (move features-hero photo to the CtaBand background or delete its usage).

## Acceptance
- [ ] Keyboard and screen-reader check of the filter (Playwright test).
- [ ] Page height at 1440 ≤ 1.2 × current height despite added content.
```

---

### WP-16: Feature detail v2

```md
# WP-16 — Redesign the feature detail template (FeatureDetail.astro)

## New order
1. Hero split: left = Eyebrow chip (category), H1, "The brewer's question" block (keep, restyle: forest-100 background, radius 18, no left border stripe), lead, Chips (audiences + module). Right = ScreenFrame (primary screen). If no screen, PhotoFrame 4/5.
2. Key capabilities: Cards with Icons (map: use the parent feature icon for all, or the section icon when it matches), NO numbers.
3. NEW "Explore the capabilities": Card grid (variant link) of sections with page:true → capability pages; sections with page:false render as compact Cards with their item list inline.
4. Business / Home modes: 2 Cards (dark for Business, quiet for Home), same as now but DS v2.
5. Agent blocks (connect-your-ai-agent only): keep content; restyle chat as two Cards; steps keep numbers (a sequence); limits as Callout list.
6. Photo band: move the feature photo down here as a 21/9 PhotoFrame between modes and next.
7. Related module + Next feature (keep, DS v2).
Remove: `<details>` full scope, `truncated` logic (if WP-08 not merged yet, keep it behind the flag), "Planned scope:" prefix in the EN lead (StatusBar covers it; D-03 approved).

## Acceptance
- [ ] All 17 × 2 pages render; screenshot contact sheet for 4 features (one per category) EN/TR 390/1440.
```

---

### WP-17: Home page v2 (XL)

```md
# WP-17 — Redesign the home page (index.astro + tr/index.astro)

## Sections (in this order)
1. Hero: keep the full-bleed `home-hero` photo with `--overlay-forest`. Content: Chip "In development" (only here + StatusBar elsewhere), H1 at `--fs-display` (keep current H1 text unless WP-30 changes it), lead ≤ 2 lines at 1440, Button primary lg "Get early access", Button on-dark "See one batch, end to end" → #batch. Remove the duplicate audience buttons from the hero (audiences get their own section).
2. "Designed for" strip: 4 items with Icon + short label, verified against features.ts text: "Server-side calculation engine", "BJCP 2021 & Brewers Association styles", "Web, iPhone and iPad", "Metric and US units, EN/TR". If any claim is not in the data, drop it.
3. #batch — ScrollStory (component from WP-20; if WP-20 is not merged, build ScrollStory here following WP-20's spec and WP-20 reuses it): 4 steps (Recipe target, Brew day, Fermentation, Batch review) from HomeBatchStory data. Left column sticky text with step numbers (a sequence), right column ScreenFrames; the active step is highlighted. Mobile: normal stacked list.
4. Category bento: 4 tiles from categories.ts. Two large tiles (Brewery operations, Recipes & process) with a ScreenFrame; two smaller tiles with PhotoFrame (cat-* photos) and Icon. Each tile links to /product/<slug>/.
5. Technical approach: split section. Left: Eyebrow, H2 "Numbers should be <em>understood</em>, not just displayed." Right: a "calculation card" built in HTML/CSS (not an image): one example result (use an example that exists in `methods.ts` or technical-principles copy, e.g. IBU Tinseth) with inputs, formula name, result and "How it was calculated" disclosure. Mark it "Illustrative".
6. Audience split: 2 large Cards (Breweries = dark primary, Homebrewers = quiet secondary), each with 3 feature links and a Button.
7. Modules teaser: CompareTable with 9 modules × Home/Brewery (compact), link "All modules →".
8. CtaBand: "Clarity for every brew." + Get early access + Pricing.

## Acceptance
- [ ] LCP element is the hero image (eager, fetchpriority=high); LCP ≤ 2.5s on a throttled "Fast 3G"-like profile in Lighthouse CI or Playwright trace (report value).
- [ ] CLS ≤ 0.05.
- [ ] Page height at 1440 ≤ current height.
```

---

### WP-18: Breweries page v2

```md
# WP-18 — Redesign /breweries/ (EN/TR)

## Target page height at 1440: ~5,500px (now 9,951px).
## Order
1. Hero (keep breweries-hero photo; PhotoFrame 21/9 + overlay; H1; lead; Button primary Get early access; ghost "How it works for breweries" → /how-it-works/breweries/).
2. Workflow: 5 steps (Review the recipe → Plan the work → Record the batch → Review fermentation and vessels → Connect quality and traceability). Numbered (a sequence). Horizontal stepper ≥1024px with connecting line; vertical on mobile. Each step: question, 1–2 sentences, link to the feature.
3. Product screens: 3 ScreenFrames (production board, tank detail, quality record) in a 3-col row → on mobile, horizontal scroll-snap with visible scrollbar and keyboard focusable region.
4. Roles: CompareTable (Role · Primary information need · Editorial emphasis) + the "Agent access on your terms" Card (keep copy).
5. Record model: the restyled diagram (WP-09) + 5 Cards (Recipe, Production record, Ingredient lots, Vessel events, Quality records) with Icons, no numbers.
6. Callout scope: "A brewing workspace, not a general ERP." + the excluded list in 2 columns.
7. Category links: 4 Cards → /product/<slug>/ (REPLACES the 17-card grid).
8. FAQ: 4 questions as accessible disclosure (`<details>`), restyled.
9. CtaBand.
Merge the two closing CTA blocks ("Build a clearer view…" and "Find the right brewing workspace") into ONE CtaBand.
Fix: every card title uses --font-display (no Georgia).
```

---

### WP-19: Homebrewers page v2

```md
# WP-19 — Redesign /homebrewers/ (EN/TR)
Apply the same structure as WP-18 with homebrewer data and photos (homebrewers-hero). Steps come from the existing homebrewers page sections (do not invent). Replace the feature grid with links to the 2–3 relevant categories (Recipes & process, Brewing & fermentation, Platform & data). One CtaBand. Target height ≤ 5,500px at 1440.
```

---

### WP-20: How it works split + ScrollStory (use a stronger model)

```md
# WP-20 — Split /how-it-works/ into a chooser and two scroll stories

## Component `src/components/ui/ScrollStory.astro`
Props: `steps: { id, eyebrow, title, text, sample?: string, link?: {label,href}, screenKey: string }[]`, `lang`.
- ≥1024px: two columns. Left column: list of steps; each step block is min-height 70vh; the text of the active step has full opacity, others 0.45. Right column: `position: sticky; top: 15vh` frame that shows the ScreenFrame of the active step (cross-fade --dur-2; with reduced motion: instant swap).
- Active step detection: IntersectionObserver on step blocks (rootMargin "-45% 0px -45% 0px"). ≤ 50 lines JS. Without JS: every step shows its own ScreenFrame inline (mobile layout).
- <1024px: stacked: each step = text then its ScreenFrame.
- Accessibility: the sticky visual is `aria-hidden="true"` duplicates; each step ALSO contains its own ScreenFrame visually hidden on desktop? NO — instead: the inline ScreenFrame is the real content (in DOM in each step) and is hidden with CSS on desktop only via `display:none` at ≥1024px, while the sticky frame is `aria-hidden`. Alt text therefore stays in reading order.
- Step numbers are shown (it is a sequence).

## Pages
- `/how-it-works/` → chooser: short hero (keep how-it-works-hero photo), two large Cards (Breweries 6 steps / Homebrewers 4 steps), and the "One product. Two distinct workflows." CompareTable ONLY IF `/compare/` does not already contain the same comparison (check; if it does, link to /compare/ instead and remove the table here).
- `/how-it-works/breweries/` → ScrollStory with the 6 professional steps from productTour.ts + the scope Callout + CtaBand.
- `/how-it-works/homebrewers/` → ScrollStory with the 4 home steps + CtaBand.
Wire routes (sitemap, alternates, breadcrumbs, validate-site, site-routes). Keep old anchors working: add `id`s on the chooser that link to the new pages.

## Acceptance
- [ ] Keyboard and screen reader read order verified (describe in PR).
- [ ] Reduced motion: no fades, no opacity dimming.
- [ ] No layout shift while scrolling (CLS ≤ 0.02 during a scripted scroll).
```

---

### WP-21: Modules page v2

```md
# WP-21 — Redesign /modules/ (EN/TR)
1. Hero: H1 "Nine modules. Two brewing <em>paths.</em>" (keep), lead.
2. CompareTable: rows = 9 modules (Icon + name), columns = Home, Brewery, Covers (feature links). Cell values from modules.ts ("Included", "Simplified", "Planned", "Second release", "—") rendered as Chips with an icon (check / minus / clock) — never colour only.
3. Module Cards: 3-col grid; Icon + name (no "MODULE 01" numbers), description, detail, feature links as a compact list. Each Card has `id=<module id>` (existing anchors must keep working).
4. Callout scope "Focused brewing operations, not a full ERP." (keep copy).
5. Screens: 3 ScreenFrames using WP-08 fixed screens.
6. CtaBand.
```

---

### WP-22: Technical principles + methods v2

```md
# WP-22 — Editorial redesign of /technical-principles/ and /technical-principles/methods/<slug>/
1. Use `--container-narrow` for text, with a sticky table of contents on the left at ≥1200px (built from H2s; `nav aria-label="On this page"`; current section highlighted via IntersectionObserver; works without JS as a plain list).
2. Restyle `MethodReference.astro` and `MethodFamilyPage.astro`: formula blocks in a white Card with a monospace-free math line (use the existing markup; do not add KaTeX), input/variable tables via CompareTable, source references as a numbered list (a sequence).
3. Pull quotes: the key principle sentences as large `--font-serif` italic quotes (Newsreader, D-01 approved; requires WP-04 merged).
4. Photos: keep technical-principles-hero; PhotoFrame 21/9.
5. CtaBand.
```

---

### WP-23: Pricing, Compare, Get started

```md
# WP-23 — DS v2 pass on /pricing/, /compare/, /get-started/ (EN/TR)
- Keep ALL disclaimer and non-live wording exactly (legal rule in README).
- Pricing: plan Cards with equal heights, the recommended plan as `variant dark`, feature lists with check icons, term-discount toggle (if present) as an accessible segmented control (buttons with aria-pressed). CompareTable for the plan comparison.
- Compare: CompareTable component; sticky first column on mobile.
- Get started: step layout (numbered, a sequence), one primary action per step, CtaBand removed (the page IS the CTA).
- Remove page-specific CSS that duplicates components (`pricing.css`, `comparison.css`): keep only what is unique.
```

---

### WP-24: FAQ, Contact, Legal, 404

```md
# WP-24 — DS v2 pass on /faq/, /contact/, /legal/, /privacy/, /terms/, 404 (EN/TR)
- FAQ: grouped questions (by the existing groups or by audience), `<details>` restyled (chevron icon rotates, reduced motion respected), `FAQPage` JSON-LD from the same data (one source of truth; move Q&A into `src/data/faq.ts` + `.tr.ts` if inline).
- Contact: 2 columns (left: purpose + response expectation from current copy; right: contact methods as Cards). No form unless one exists today.
- Legal pages: `--container-narrow`, readable typographic rhythm (h2 margins, list spacing), "Last updated" line kept.
- 404: keep 404 photo; large H1; search-like quick links (4 categories + Home + FAQ).
```

---

### WP-25: Roadmap page (new)

```md
# WP-25 — New /roadmap/ page generated from data (EN/TR)

## Rules
No dates. No promises beyond the `stages` already in features.ts. Copy: "Stages show the planned order. They are not release dates."

## Layout
1. Hero: roadmap-hero photo (WP-07), H1 "What we are building, <em>in order.</em>" (TR equivalent), lead + the rule sentence above.
2. Stage columns (desktop horizontal, mobile vertical): Home MVP · Business core · Home R2 · Business R2 · Later · Considering. Each column lists features (Icon + title → link) that include that stage. A feature can appear in several columns.
3. Audience filter (reuse WP-15 filter script).
4. CtaBand: Get early access.
Wire routes; add to Resources menu (`enabled: true`) and footer.
```

---

### WP-26: About page (new, D-06) — ERTELENDİ, şimdilik ajana verme

```md
# WP-26 — New /about/ page (EN/TR) — BLOCKED until D-06 content is supplied

## Inputs required from the owner (put in the issue)
Founder name, role, real photo (licensed), 150–300 words "why GRISTORA", optional brewing background facts.

## Layout
1. Hero: about-hero photo (WP-07) + H1 "Why we build <em>GRISTORA</em>".
2. Founder block: real photo (PhotoFrame 4/5) + name/role + story (owner text, edit only for grammar and TR-GLOSSARY).
3. Principles: 3–4 Cards from the technical-principles page (link there).
4. "How we work in the open": links to Roadmap, Technical principles, Calculation methods.
5. CtaBand.
Do not invent team members, investors, partners, locations or dates.
```

---

### WP-27: Early access (new, D-04)

```md
# WP-27 — /early-access/ page with a working form

## Owner decision D-04 approved (2026-12-30): Cloudflare Pages Function + KV
Prerequisite outside the repository: the owner creates a KV namespace and binds it as `EARLY_ACCESS` to the `gristora` Pages project (Preview and Production). Write the exact binding steps in the PR body. Do not change DNS or production routing.
1. `functions/api/early-access.ts` (Pages Functions folder at the marketing-site root, check Cloudflare Pages config in README): POST JSON {email, audience: "brewery"|"homebrewer", breweryName?, country?, consent: true, lang}. Validate server-side: email format and length ≤ 254, audience allowlist, breweryName ≤ 120, country ISO-3166 alpha-2 allowlist, consent must be true. Store in KV `EARLY_ACCESS` with key = lowercase email (idempotent; same email updates timestamp only). Rate limit: max 5 requests / IP / hour (KV counter). Honeypot field. Return 204 / 400 with error codes. Never log the email.
2. Page: hero (early-access-hero photo), 3 bullet reasons (from existing claims), the form (labels visible, error messages linked with aria-describedby, success state focus management), privacy note linking /privacy/.
3. Header CTA and every CtaBand primary → /early-access/.
4. Privacy page: add a short section on early-access data (owner must approve the text; put a draft in the PR).
5. Tests: unit tests for validation; Playwright happy-path + validation-error path with the function mocked.
```

---

### WP-28: Motion layer

```md
# WP-28 — Subtle motion layer
1. `src/scripts/reveal.ts` (≤ 40 lines): adds `js-reveal` to <html>; IntersectionObserver (threshold .15) adds `is-visible` to elements with `data-reveal`; children with `data-reveal-child` get `--reveal-index` for a 60ms stagger. Unobserve after reveal.
2. CSS in base.css: `.js-reveal [data-reveal]:not(.is-visible){opacity:0;transform:translateY(12px)}` + transition `opacity var(--dur-3) var(--ease-out), transform var(--dur-3) var(--ease-out)`; `@media (prefers-reduced-motion: reduce){ … none }`.
3. Apply `data-reveal` ONLY to: SectionHeaders, bento grids (children stagger), CtaBand. Never to the hero (LCP) and never to text inside ScrollStory.
4. Button and Card hover: --dur-1. Mega menu open: --dur-2 opacity+translateY(4px).

## Acceptance
- [ ] CLS unchanged; no content hidden without JS (test with JS disabled).
```

---

### WP-29: Per-page OG images + structured data

```md
# WP-29 — Per-page social cards and JSON-LD
1. Extend `scripts/render-social-card.mjs` to render one 1200×630 PNG per route type: home, each audience page, each category, each feature, pricing, roadmap (capability pages reuse their feature card). Template: forest-900 background, logo (approved SVG from public/brand/, NOT draft), eyebrow, title (Jakarta 650, max 2 lines, auto-size), the category icon at 160px in amber-500, bottom line "gristora.com". TR variants with TR text.
2. Output `public/og/<lang>/<route-slug>.png`; BaseLayout picks `ogImage` by route with fallback to the current social-card.
3. JSON-LD: Organization (from organization.ts) on home; SoftwareApplication on home and /features/ with `applicationCategory: "BusinessApplication"`, `operatingSystem: "Web, iOS, iPadOS"` ONLY if these platforms are in the data, NO offers/price/rating; FAQPage on /faq/ (WP-24); BreadcrumbList everywhere (exists).
4. Validate with `validate-site.mjs` (extend: every page has og:image that exists in dist).
```

---

### WP-30: Copy pass "confident honesty" (D-03)

```md
# WP-30 — Copy pass: one status message, confident page copy (EN/TR)

Owner decision D-03 approved (2026-12-30).

## Rules
- The "In development" status appears ONLY in StatusBar (all pages) and the home hero chip.
- Remove repeated qualifiers in headings and leads: "planned", "concept", "is intended to", "is being designed". Replace with design-intent present tense: "GRISTORA is designed to …", "In GRISTORA, the brewer …".
- KEEP every qualifier that protects a claim of compatibility, integration, import format, device support, compliance, pricing or availability (e.g. "may be evaluated", "will be confirmed only after testing"). If unsure, KEEP.
- Keep "Illustrative" labels on example figures.
- Pricing/compare/get-started disclaimer text: unchanged.

## Deliverable
A PR with a diff table: page → old sentence → new sentence → rule applied. Max 120 sentence changes per PR; split into 2 PRs (EN+TR for audience/home pages first, then features data).
```

---

### WP-31: Final QA + performance budget (use a stronger model)

```md
# WP-31 — Visual acceptance and performance budget

## Steps
1. Run WP-01 capture again into `reports/uplift/after/`. Produce `reports/uplift/before-after.md` with side-by-side links for every route at 390 and 1440 (EN and TR).
2. Performance budget (Lighthouse CI or Playwright + web-vitals, mobile profile): LCP ≤ 2.5s, CLS ≤ 0.05, total JS ≤ 15 KB gzip per page, CSS ≤ 60 KB gzip, images above the fold ≤ 250 KB. Report per route type.
3. Accessibility: axe on all routes (0 serious/critical), keyboard walk-through of header menus, filter, ScrollStory, FAQ, forms; 200% zoom on 5 routes; forced-colors on 5 routes; TR long words at 320px.
4. Consistency audit script `scripts/audit-ds-v2.mjs`: fails if any built page contains: font-size < 12px (computed), a heading with a serif computed font not inside em, a literal "cut off"/"eksik" note, an element with both border and shadow-3, a "MODULE 0x"/"01" marker outside allowed components (ScrollStory, stepper, get-started steps, numbered lists).
5. Defect triage table P0–P3. No open P0/P1 at sign-off.
```

---

## 8. Ekler

### 8.1 Bütçe ve sıralama önerisi (~100 USD token)

| Grup | Paketler | Model | Pay |
|---|---|---|---|
| Altyapı | WP-01, 02, 03, 04, 05, 06 | WP-03 ve 05 güçlü, diğerleri basit model | ~30% |
| Varlıklar | WP-07, 08, 09 | Basit model + görsel üretimi | ~15% |
| Bilgi mimarisi ve içerik | WP-10 – 16 | WP-13 güçlü, WP-14a–d basit (paralel) | ~30% |
| Sayfalar | WP-17 – 24 | WP-20 güçlü, diğerleri basit | ~18% |
| Yeni sayfalar ve kapanış | WP-25 – 31 | WP-31 güçlü | ~7% |

### 8.2 Riskler

- **WP-03 gerileme riski:** Bu paket tüm sayfalara dokunuyor. WP-01'deki before ekran görüntüleri olmadan başlanmamalı.
- **WP-13 ve WP-14 SEO riski:** Yetenek sayfaları ince içerik olabilir. 3 madde ve 180 kelime eşiği bu yüzden zorunlu.
- **WP-08 kaynak riski:** EN ekran render'ı mümkün olmayabilir. Bu durumda sahte ekran yapılmaz, "Turkish interface" çipi kullanılır.
- **Paralel PR çakışması:** WP-17 ile WP-20 `ScrollStory` bileşenini paylaşıyor; hangisi önce merge edilirse diğeri onu kullanır. WP-15 ile WP-25 filtre betiğini paylaşıyor.
- **Görsel tutarlılık:** WP-07'deki stil çapası her prompt'ta birebir kullanılmalı. Kontak sayfası (contact sheet) sahibe onaya gider.
