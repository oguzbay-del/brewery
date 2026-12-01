import { resolveLocale } from '../i18n/catalog';

export interface BatchText {
  title: string;
  loading: string;
  error: string;
  empty: string;
  retry: string;
  loadMore: string;
  search: string;
  stage: string;
  allStages: string;
  summary: string;
  close: string;
  planned: string;
  brewing: string;
  fermenting: string;
  conditioning: string;
  packaging: string;
  completed: string;
  cancelled: string;
  volume: string;
  plannedVolume: string;
  actualVolume: string;
  stepsDone: string;
}

const en: BatchText = {
  title: 'Batches',
  loading: 'Loading batches.',
  error: 'Batches could not be loaded.',
  empty: 'No batches.',
  retry: 'Retry',
  loadMore: 'Load more',
  search: 'Search batches',
  stage: 'Stage',
  allStages: 'All stages',
  summary: 'Summary',
  close: 'Close',
  planned: 'Planned',
  brewing: 'Brewing',
  fermenting: 'Fermenting',
  conditioning: 'Conditioning',
  packaging: 'Packaging',
  completed: 'Completed',
  cancelled: 'Cancelled',
  volume: 'Volume',
  plannedVolume: 'Planned volume',
  actualVolume: 'Actual volume',
  stepsDone: 'Steps done',
};

const tr: BatchText = {
  title: 'Partiler',
  loading: 'Partiler yukleniyor.',
  error: 'Partiler yuklenemedi.',
  empty: 'Parti yok.',
  retry: 'Tekrar dene',
  loadMore: 'Daha fazla yükle',
  search: 'Parti ara',
  stage: 'Asama',
  allStages: 'Butun asamalar',
  summary: 'Ozet',
  close: 'Kapat',
  planned: 'Planlandi',
  brewing: 'Demleniyor',
  fermenting: 'Fermantasyon',
  conditioning: 'Olgunlasma',
  packaging: 'Paketleme',
  completed: 'Tamamlandi',
  cancelled: 'Iptal',
  volume: 'Hacim',
  plannedVolume: 'Planlanan hacim',
  actualVolume: 'Gercek hacim',
  stepsDone: 'Tamamlanan adim',
};

export function batchText(): BatchText {
  return resolveLocale() === 'tr' ? tr : en;
}
