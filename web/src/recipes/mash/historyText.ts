import type { Locale } from '../../i18n/catalog';

export interface MashHistoryText {
  show: string;
  heading: string;
  loading: string;
  empty: string;
  error: string;
  restore: string;
  restored: string;
  restoreError: string;
  forbidden: string;
  more: string;
  version: (number: number) => string;
}

const texts: Record<Locale, MashHistoryText> = {
  en: {
    show: 'Change history',
    heading: 'Change history',
    loading: 'Loading history.',
    empty: 'No earlier versions.',
    error: 'History could not be loaded.',
    restore: 'Restore',
    restored: 'The earlier version is restored.',
    restoreError: 'The version could not be restored.',
    forbidden: 'You do not have permission to restore.',
    more: 'Load more',
    version: (number) => `Version ${number}`,
  },
  tr: {
    show: 'Değişiklik geçmişi',
    heading: 'Değişiklik geçmişi',
    loading: 'Geçmiş yükleniyor.',
    empty: 'Önceki sürüm yok.',
    error: 'Geçmiş yüklenemedi.',
    restore: 'Geri yükle',
    restored: 'Önceki sürüm geri yüklendi.',
    restoreError: 'Sürüm geri yüklenemedi.',
    forbidden: 'Geri yükleme izniniz yok.',
    more: 'Daha fazla yükle',
    version: (number) => `Sürüm ${number}`,
  },
};

export const mashHistoryText = (locale: Locale): MashHistoryText => texts[locale];
