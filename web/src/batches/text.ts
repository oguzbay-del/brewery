import { resolveLocale } from '../i18n/catalog';

export interface BatchText {
  title: string;
  loading: string;
  error: string;
  empty: string;
  retry: string;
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
  loadMore: string;
  moreLoading: string;
  moreError: string;
  summaryLoading: string;
  summaryError: string;
  metric: string;
  plan: string;
  actual: string;
  og: string;
  fg: string;
  abv: string;
  ibu: string;
  color: string;
}

const en: BatchText = {
  title: 'Batches',
  loading: 'Loading batches.',
  error: 'Batches could not be loaded.',
  empty: 'No batches.',
  retry: 'Retry',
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
  volume: 'Volume (L)',
  plannedVolume: 'Planned volume',
  actualVolume: 'Actual volume',
  stepsDone: 'Steps done',
  loadMore: 'Load more',
  moreLoading: 'Loading more batches.',
  moreError: 'More batches could not be loaded.',
  summaryLoading: 'Loading summary.',
  summaryError: 'Summary could not be loaded.',
  metric: 'Measurement',
  plan: 'Plan',
  actual: 'Actual',
  og: 'Original gravity (SG)',
  fg: 'Final gravity (SG)',
  abv: 'Alcohol (% ABV)',
  ibu: 'Bitterness (IBU)',
  color: 'Color (SRM)',
};

const tr: BatchText = {
  title: 'Partiler',
  loading: 'Partiler yükleniyor.',
  error: 'Partiler yüklenemedi.',
  empty: 'Parti yok.',
  retry: 'Tekrar dene',
  search: 'Parti ara',
  stage: 'Aşama',
  allStages: 'Bütün aşamalar',
  summary: 'Özet',
  close: 'Kapat',
  planned: 'Planlandı',
  brewing: 'Demleniyor',
  fermenting: 'Fermantasyon',
  conditioning: 'Olgunlaşma',
  packaging: 'Paketleme',
  completed: 'Tamamlandı',
  cancelled: 'İptal',
  volume: 'Hacim (L)',
  plannedVolume: 'Planlanan hacim',
  actualVolume: 'Gerçek hacim',
  stepsDone: 'Tamamlanan adım',
  loadMore: 'Daha fazla yükle',
  moreLoading: 'Daha fazla parti yükleniyor.',
  moreError: 'Diğer partiler yüklenemedi.',
  summaryLoading: 'Özet yükleniyor.',
  summaryError: 'Özet yüklenemedi.',
  metric: 'Ölçüm',
  plan: 'Plan',
  actual: 'Gerçek',
  og: 'Başlangıç yoğunluğu (SG)',
  fg: 'Son yoğunluk (SG)',
  abv: 'Alkol (% ABV)',
  ibu: 'Acılık (IBU)',
  color: 'Renk (SRM)',
};

export function batchText(): BatchText {
  return resolveLocale() === 'tr' ? tr : en;
}
