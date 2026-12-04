export type E18Locale = 'tr' | 'en';

export function e18Locale(): E18Locale {
  return document.documentElement.lang.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

const text = {
  en: {
    title: 'Compare versions',
    description: 'Differences between two recipe versions, as the server reports them.',
    versionPrefix: 'Version',
    field: 'Field',
    changed: 'Changed',
    unchanged: 'Same',
    table: 'Differences',
    changedCount: 'Differences',
    empty: 'No differences',
    absent: '—',
    added: 'Added',
    removed: 'Removed',
    loading: 'Loading…',
    errorTitle: 'The comparison could not be loaded.',
    forbiddenTitle: 'You do not have permission to compare these versions.',
    notFoundTitle: 'One of the versions was not found.',
    retry: 'Try again',
    summary: {
      og_sg: 'Original gravity',
      fg_sg: 'Final gravity',
      abv_pct: 'ABV',
      ibu: 'IBU',
      color_srm: 'Color',
      est_cells_ml: 'Estimated cells',
      honey_pct: 'Honey share',
    } as Record<string, string>,
  },
  tr: {
    title: 'Sürüm karşılaştırma',
    description: 'İki tarif sürümü arasındaki farklar, sunucunun bildirdiği şekilde.',
    versionPrefix: 'Sürüm',
    field: 'Alan',
    changed: 'Değişti',
    unchanged: 'Aynı',
    table: 'Farklar',
    changedCount: 'Farklar',
    empty: 'Fark yok',
    absent: '—',
    added: 'Eklendi',
    removed: 'Kaldırıldı',
    loading: 'Yükleniyor…',
    errorTitle: 'Karşılaştırma yüklenemedi.',
    forbiddenTitle: 'Bu sürümleri karşılaştırma yetkiniz yok.',
    notFoundTitle: 'Sürümlerden biri bulunamadı.',
    retry: 'Tekrar dene',
    summary: {
      og_sg: 'Başlangıç yoğunluğu',
      fg_sg: 'Bitiş yoğunluğu',
      abv_pct: 'ABV',
      ibu: 'IBU',
      color_srm: 'Renk',
      est_cells_ml: 'Tahmini hücre',
      honey_pct: 'Bal payı',
    } as Record<string, string>,
  },
};

export type E18Text = (typeof text)['en'];

export function e18Text(locale: E18Locale = e18Locale()): E18Text {
  return text[locale];
}
