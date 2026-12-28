import { resolveLocale } from '../../i18n/catalog';

export interface BatchCostText {
  title: string;
  loading: string;
  error: string;
  denied: string;
  retry: string;
  empty: string;
  note: string;
  recipeLabel: string;
  allRecipes: string;
  rangeLabel: string;
  ranges: Record<'quarter' | 'year' | 'all', string>;
  average: string;
  averageHint: (litres: string) => string;
  total: string;
  totalHint: (batches: number) => string;
  outliers: string;
  outlierHint: (threshold: string) => string;
  excluded: string;
  excludedHint: string;
  none: string;
  chart: string;
  chartRange: (low: string, high: string) => string;
  chartOutlier: string;
  perLitre: (value: string) => string;
  batch: string;
  recipe: string;
  date: string;
  litres: string;
  cost: string;
  litreCost: string;
  deviation: string;
  noBaseline: string;
  estimated: string;
  notPackaged: string;
  statuses: Record<string, string>;
  truncated: string;
}

const text: Record<'tr' | 'en', BatchCostText> = {
  en: {
    title: 'Batch cost',
    loading: 'Loading batch costs',
    error: 'The batch costs did not load.',
    denied: 'You do not have access to batch costs.',
    retry: 'Try again',
    empty: 'There are no completed batches in this period.',
    note: 'Ingredients only, from the stock deductions. Water, energy and packaging material are not included.',
    recipeLabel: 'Recipe',
    allRecipes: 'All recipes',
    rangeLabel: 'Period',
    ranges: { quarter: '3 months', year: '12 months', all: 'All' },
    average: 'Average cost per litre',
    averageHint: (litres) => `${litres}\u00a0L`,
    total: 'Ingredient cost',
    totalHint: (batches) => (batches === 1 ? '1 batch' : `${batches} batches`),
    outliers: 'Outlier batches',
    outlierHint: (threshold) => `${threshold}% or more from the recipe median`,
    excluded: 'Not counted',
    excludedHint: 'Missing price, stock deduction or volume',
    none: 'None',
    chart: 'Cost per litre by batch, oldest first',
    chartRange: (low, high) => `${low} to ${high}`,
    chartOutlier: 'Outlier',
    perLitre: (value) => `${value} / L`,
    batch: 'Batch',
    recipe: 'Recipe',
    date: 'Completed',
    litres: 'Litres',
    cost: 'Cost',
    litreCost: 'Cost / L',
    deviation: 'Against recipe',
    noBaseline: 'Under 3 batches',
    estimated: 'estimated',
    notPackaged: 'batch volume',
    statuses: {
      incomplete: 'Missing price',
      no_price: 'No price',
      no_consumption: 'No stock deduction',
      no_volume: 'No volume',
    },
    truncated: 'Only the newest 200 batches are shown.',
  },
  tr: {
    title: 'Parti maliyeti',
    loading: 'Parti maliyetleri yükleniyor',
    error: 'Parti maliyetleri yüklenemedi.',
    denied: 'Parti maliyetlerine erişiminiz yok.',
    retry: 'Tekrar dene',
    empty: 'Bu dönemde tamamlanan parti yok.',
    note: 'Yalnız malzeme, stok düşümlerinden. Su, enerji ve ambalaj malzemesi dahil değil.',
    recipeLabel: 'Tarif',
    allRecipes: 'Tüm tarifler',
    rangeLabel: 'Dönem',
    ranges: { quarter: '3 ay', year: '12 ay', all: 'Tümü' },
    average: 'Ortalama litre maliyeti',
    averageHint: (litres) => `${litres}\u00a0L`,
    total: 'Malzeme maliyeti',
    totalHint: (batches) => `${batches} parti`,
    outliers: 'Sapan parti',
    outlierHint: (threshold) => `Tarif medyanından %${threshold} veya daha fazla`,
    excluded: 'Hesaba girmeyen',
    excludedHint: 'Fiyat, stok düşümü ya da hacim eksik',
    none: 'Yok',
    chart: 'Partilere göre litre maliyeti, eskiden yeniye',
    chartRange: (low, high) => `${low} ile ${high} arası`,
    chartOutlier: 'Sapan',
    perLitre: (value) => `${value} / L`,
    batch: 'Parti',
    recipe: 'Tarif',
    date: 'Tamamlanma',
    litres: 'Litre',
    cost: 'Maliyet',
    litreCost: 'L maliyeti',
    deviation: 'Tarife göre',
    noBaseline: '3 partiden az',
    estimated: 'tahmini',
    notPackaged: 'parti hacmi',
    statuses: {
      incomplete: 'Eksik fiyat',
      no_price: 'Fiyat yok',
      no_consumption: 'Stok düşümü yok',
      no_volume: 'Hacim yok',
    },
    truncated: 'Yalnız en yeni 200 parti gösteriliyor.',
  },
};

export function batchCostText(locale: ReturnType<typeof resolveLocale> = resolveLocale()) {
  return { locale, ...text[locale === 'tr' ? 'tr' : 'en'] };
}
