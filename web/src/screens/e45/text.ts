import { resolveLocale } from '../../i18n/catalog';
import type { E45Text } from './E45Screen';

const text: Record<'tr' | 'en', E45Text> = {
  en: {
    title: 'Daily tank tour',
    description: 'Review tank occupancy, recent measurements and alerts.',
    tableLabel: 'Tanks on this tour',
    printLabel: 'Print',
    tourDateLabel: 'Tour date',
    columns: {
      vessel: 'Tank',
      batch: 'Batch',
      daysInVessel: 'Days in tank',
      lastMeasurement: 'Last measurement',
      status: 'Status',
      alerts: 'Alerts',
      nextTask: 'Next scheduled task',
    },
    loadingTitle: 'Loading the tank tour…',
    emptyTitle: 'There are no tanks on this tour.',
    errorTitle: 'The tank tour could not be loaded.',
    retryLabel: 'Try again',
    permissionTitle: 'You do not have permission to view the tank tour.',
  },
  tr: {
    title: 'Günlük tank turu',
    description: 'Tank doluluğunu, son ölçümleri ve uyarıları inceleyin.',
    tableLabel: 'Turdaki tanklar',
    printLabel: 'Yazdır',
    tourDateLabel: 'Tur tarihi',
    columns: {
      vessel: 'Tank',
      batch: 'Parti',
      daysInVessel: 'Tankta geçen gün',
      lastMeasurement: 'Son ölçüm',
      status: 'Durum',
      alerts: 'Uyarılar',
      nextTask: 'Sıradaki planlı görev',
    },
    loadingTitle: 'Tank turu yükleniyor…',
    emptyTitle: 'Bu turda tank yok.',
    errorTitle: 'Tank turu yüklenemedi.',
    retryLabel: 'Tekrar dene',
    permissionTitle: 'Tank turunu görme yetkiniz yok.',
  },
};

export function e45Text(locale = resolveLocale()): E45Text {
  return text[locale];
}
