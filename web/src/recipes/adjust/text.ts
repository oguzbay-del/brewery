import { resolveLocale } from '../../i18n/catalog';

const tr = {
  title: 'Hedefle ayarla',
  description:
    'Hedef OG, IBU veya renk ver. Sunucu malt ve hop miktarlarını hesaplar; OG ve renk ayarında IBU korunur.',
  target: 'Hedef',
  targets: { og: 'OG', ibu: 'IBU', color: 'Renk' },
  valueLabel: { og: 'Hedef OG', ibu: 'Hedef IBU', color: 'Hedef renk' },
  units: { og: 'SG', ibu: 'IBU', color: 'SRM' },
  preview: 'Ayarı önizle',
  previewing: 'Hesaplanıyor…',
  valueRequired: 'Bir hedef değer gir.',
  valueRange: 'Değer izin verilen aralığın dışında.',
  previewError: 'Ayar hesaplanamadı. Tekrar dene.',
  forbidden: 'Bu tarifi görme yetkin yok.',
  status: {
    adjusted: 'Önerilen miktarlar hazır',
    unchanged: 'Değişiklik gerekmiyor',
    out_of_range: 'Bu renge ulaşılamıyor',
    not_applicable: 'Renk ayarı bu tarif türünde yapılmaz',
    failed: 'IBU ayarlanamadı: tarifte acılık veren hop yok',
  },
  notReached: 'Hedefe tam ulaşılamadı; en yakın sonuç gösteriliyor.',
  range: (min: string, max: string) => `Ulaşılabilir aralık: ${min} – ${max}\u00a0SRM`,
  table: 'Önerilen miktarlar',
  name: 'Malzeme',
  current: 'Şimdiki',
  proposed: 'Önerilen',
  kg: 'kg',
  fermentables: 'Malt',
  hops: 'Hop',
  summary: { og_sg: 'OG', ibu: 'IBU', color_srm: 'Renk (SRM)', abv_pct: 'ABV (%)' },
  save: 'Taslağa kaydet',
  saving: 'Kaydediliyor…',
  saved: 'Miktarlar taslağa kaydedildi.',
  notDraft: 'Bu sürüm yayımlanmış. Kaydetmek için yeni bir taslak başlat.',
  conflict: 'Taslak bu arada değişti. Önizlemeyi tekrar yap.',
  saveError: 'Kaydedilemedi. Tekrar dene.',
};

const en: typeof tr = {
  title: 'Adjust to target',
  description:
    'Give a target OG, IBU or colour. The server calculates the malt and hop amounts; OG and colour keep the IBU.',
  target: 'Target',
  targets: { og: 'OG', ibu: 'IBU', color: 'Colour' },
  valueLabel: { og: 'Target OG', ibu: 'Target IBU', color: 'Target colour' },
  units: { og: 'SG', ibu: 'IBU', color: 'SRM' },
  preview: 'Preview adjustment',
  previewing: 'Calculating…',
  valueRequired: 'Enter a target value.',
  valueRange: 'The value is outside the allowed range.',
  previewError: 'The adjustment could not be calculated. Try again.',
  forbidden: 'You do not have access to this recipe.',
  status: {
    adjusted: 'Proposed amounts are ready',
    unchanged: 'No change is necessary',
    out_of_range: 'This colour cannot be reached',
    not_applicable: 'Colour adjustment does not apply to this recipe type',
    failed: 'The IBU cannot be adjusted: the recipe has no bittering hop',
  },
  notReached: 'The target is not reached exactly; the nearest result shows.',
  range: (min: string, max: string) => `Reachable range: ${min} – ${max}\u00a0SRM`,
  table: 'Proposed amounts',
  name: 'Ingredient',
  current: 'Current',
  proposed: 'Proposed',
  kg: 'kg',
  fermentables: 'Malt',
  hops: 'Hop',
  summary: { og_sg: 'OG', ibu: 'IBU', color_srm: 'Colour (SRM)', abv_pct: 'ABV (%)' },
  save: 'Save to draft',
  saving: 'Saving…',
  saved: 'The amounts are saved in the draft.',
  notDraft: 'This version is published. Start a new draft to save.',
  conflict: 'The draft changed in the meantime. Preview again.',
  saveError: 'The amounts could not be saved. Try again.',
};

export type TargetAdjustText = typeof tr;

export function targetAdjustText(): TargetAdjustText {
  return String(resolveLocale()).toLowerCase().startsWith('en') ? en : tr;
}
