import type { Batch } from '../../batches/api';
import type { Locale } from '../../i18n/catalog';

export interface ActiveBatchText {
  title: string;
  open: string;
  stages: Record<Batch['stage'], string>;
}

const texts: Record<Locale, ActiveBatchText> = {
  en: {
    title: 'Active batch',
    open: 'Open the batch',
    stages: {
      planned: 'Planned',
      brewing: 'Brewing',
      fermenting: 'Fermenting',
      conditioning: 'Conditioning',
      packaging: 'Packaging',
      completed: 'Completed',
      cancelled: 'Cancelled',
    },
  },
  tr: {
    title: 'Aktif parti',
    open: 'Partiyi aç',
    stages: {
      planned: 'Planlandı',
      brewing: 'Demleniyor',
      fermenting: 'Fermantasyonda',
      conditioning: 'Olgunlaşıyor',
      packaging: 'Paketleniyor',
      completed: 'Tamamlandı',
      cancelled: 'İptal edildi',
    },
  },
};

export const activeBatchText = (locale: Locale): ActiveBatchText => texts[locale];
