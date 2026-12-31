import { resolveLocale } from '../../i18n/catalog';

export type E38Locale = 'tr' | 'en';

export function e38Locale(): E38Locale {
  return resolveLocale();
}

const text = {
  en: {
    title: 'Style guides',
    tabsLabel: 'Style guide sections',
    tabCompare: 'Comparison',
    tabOwn: 'My guides',
    description: 'Compare the ranges of one style in both style guides.',
    style: 'Style',
    metric: 'Metric',
    bjcp: 'BJCP',
    ba: 'Brewers Association',
    table: 'Style ranges',
    og: 'Original gravity',
    fg: 'Final gravity',
    ibu: 'Bitterness (IBU)',
    srm: 'Color (SRM)',
    abv: 'Alcohol (% ABV)',
    co2: 'Carbonation (vol)',
    loading: 'Loading…',
    emptyTitle: 'No styles found.',
    rowsEmpty: 'No ranges for this style.',
    errorTitle: 'The style guides could not be loaded.',
    forbiddenTitle: 'You do not have permission to see the style guides.',
    retry: 'Try again',
  },
  tr: {
    title: 'Stil kılavuzları',
    tabsLabel: 'Stil kılavuzu bölümleri',
    tabCompare: 'Karşılaştırma',
    tabOwn: 'Kılavuzlarım',
    description: 'Bir stilin aralıklarını iki stil kılavuzunda karşılaştırın.',
    style: 'Stil',
    metric: 'Ölçü',
    bjcp: 'BJCP',
    ba: 'Brewers Association',
    table: 'Stil aralıkları',
    og: 'Başlangıç yoğunluğu',
    fg: 'Bitiş yoğunluğu',
    ibu: 'Acılık (IBU)',
    srm: 'Renk (SRM)',
    abv: 'Alkol (% ABV)',
    co2: 'Karbonasyon (vol)',
    loading: 'Yükleniyor…',
    emptyTitle: 'Stil bulunamadı.',
    rowsEmpty: 'Bu stil için aralık yok.',
    errorTitle: 'Stil kılavuzları yüklenemedi.',
    forbiddenTitle: 'Stil kılavuzlarını görme yetkiniz yok.',
    retry: 'Tekrar dene',
  },
};

export type E38Text = (typeof text)['en'];

export function e38Text(locale: E38Locale = e38Locale()): E38Text {
  return text[locale];
}
