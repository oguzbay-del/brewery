# ADR-0021: Web ikon seti: Lucide'den kopyalanan çizimler ve kit/Icon

**Durum:** kabul (PR'ın `main`'e birleşmesiyle) · **Tarih:** 28 Aralık 2026 · **Karar:** Oğuz (#2164 epic'i, ilke 7) · **Uygulayan:** Claude · **İş:** UPLIFT-03 (#2167)

ADR-0016 › 3'ün ikon kısmının yerini alır. ADR-0016'nın geri kalanı geçerlidir.

## Bağlam

- SF Symbols web'de kullanılamaz. ADR-0016 bütün ikonların GRISTORA tarafından özgün çizilmesini öngörüyordu; bu set hiç yapılmadı. Kit bileşenleri ve birkaç ekran kendi içinde tek tek SVG taşıyor.
- Kabuk işi (UPLIFT-04, #2168) kenar çubuğundaki 27 girişin her biri için ikon istiyor. Hepsini sıfırdan çizmek, zaten iyi çizilmiş genel ikonları (arama, takvim, ayarlar) yeniden üretmek olur.
- React Aria dışında yeni arayüz bağımlılığı eklenmiyor.

## Seçenekler

| Seçenek | Sonuç |
| --- | --- |
| Lucide'den gereken çizimleri kopyalamak | **Seçildi.** Bağımlılık yok, tek çizgi dili, yalnız kullanılan ikonlar pakete girer. |
| `lucide-react` paketini eklemek | Elendi: bağımlılık kuralını bozar; güncellemede çizim habersiz değişebilir. |
| Bütün seti özgün çizmek (ADR-0016) | Elendi: genel ikonlarda kazancı yok, tutarlılığı korumak zor. |

## Karar

1. **Kaynak:** Lucide outline çizimleri, `lucide-static` 1.96.0 npm arşivinden, yolları değiştirilmeden kopyalanır (yalnız çizgi kalınlığı ayarlanır). npm bağımlılığı eklenmez. Lisans metni (ISC ve Feather kaynaklı parçalar için MIT) `web/src/kit/Icon/LICENSE-lucide.txt` dosyasındadır.
2. **Özgün çizimler:** `tank`/`fermenter`, `hydrometer`, `yeast`, `kettle` ve `cip` aynı ızgara ve çizgi diliyle GRISTORA tarafından çizilir. Şişe (`bottle-wine`), fıçı (`barrel`), `hop`, `grain` (wheat) ve `water` (droplets) Lucide'dendir. Set ayrıca eylem ve ayar kategorisi ikonlarını içerir. Çizimleri sahip 28 Aralık 2026'da ikon seçim sayfasında seçti. Aynı nesneyi anlatan adlar tek çizimi paylaşır (`tank`, `fermenter`, `tank-plan`; `keg`, `container`; `cip`, `cleaning`); test başka tekrarı reddeder.
3. **Biçim:** 24 birimlik ızgara, dolgu yok, yuvarlak uç, `currentColor`. Boyut 16, 20 (varsayılan) veya 24 px. Çizgi 16 ve 20 px'te 1,75, 24 px'te 1,5 ızgara birimi; böylece yanındaki metnin ağırlığına yakın kalır.
4. **Ad:** `IconName` ikonun GRISTORA'daki anlamını söyler (`batch`, `tank-plan`), çizimini değil. Çizim değişirse ekran kodu değişmez. Her çizimin Lucide adı `shapes.tsx` içinde yorumdadır.
5. **Erişilebilirlik:** `label` verilmezse ikon süstür ve `aria-hidden` taşır. Tek başına anlam taşıyan ikon `label` alır ve `role="img"` olur. Yalnız ikonlu düğmede ad düğmededir; `Button` tipi `iconOnly` ile `aria-label` ister, eksikse derleme durur. Durum yalnız ikonla veya renkle anlatılmaz.
6. **Yeni ikon:** yalnız bir ekran gerektirdiğinde eklenir: önce Lucide'de aranır, aynı sürümden kopyalanır, yoksa çizilir. Kit galerisi bütün adları kendiliğinden gösterir.

## Kenar çubuğu adları

UPLIFT-04 bu eşlemeyi kullanır; giriş anahtarları `web/src/shell/navigation.ts` içindedir.

| Giriş | Ad | Giriş | Ad |
| --- | --- | --- | --- |
| `/` | `home` | E09 | `production` |
| E19 | `today` | E09P | `tank-plan` |
| E56 | `layout` | E55 | `operator` |
| E36 | `search` | E20 | `approvals` |
| E61 | `inbox` | `/containers` | `container` |
| `/recipes` | `recipe` | E39 | `tank-moves` |
| E14 | `import` | E45 | `tank-tour` |
| E27 | `fermentation-profile` | E22 | `cleaning` |
| E53 | `water` | E25 | `yeast` |
| E52 | `ingredient` | E26 | `reports` |
| `/batches` | `batch` | E26C | `costs` |
| E32 | `calendar` | `/stock` | `stock` |
| E16 | `tools` | E54 | `calibration` |
| | | `/settings` | `settings` |

Ayar kategorileri: E58 `mode`, E29 `tank`, E59 `bottle`, E41 `users`, E62 `security`, E35 `subscription`, E42 `audit-log`, E57 `notification-settings`, E28 `alert-rules`, E30 `devices`, E08 `connected-apps`, E63 `help`.

## Sonuçlar

- Kit bileşenlerinin ve ekranların içindeki eski tekil SVG'ler bu kararla değişmez; dokunulduklarında `Icon`'a taşınabilir.
- Lucide güncellemesi otomatik gelmez; çizim değişikliği incelenen bir PR'dır.
- iOS etkilenmez; orada SF Symbols kullanılır.
