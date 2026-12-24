import { resolveLocale } from '../../i18n/catalog';
import type { E45Text } from './E45Screen';

/** Names of the server codes of a tour row. An unknown code shows as it is. */
export interface E45RouteText extends E45Text {
  statuses: Record<string, string>;
  alertCodes: Record<string, string>;
  severities: Record<string, string>;
}

const text: Record<'tr' | 'en', E45RouteText> = {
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
    statuses: {
      empty: 'Empty',
      planned: 'Planned',
      brewing: 'Brewing',
      fermenting: 'Fermenting',
      conditioning: 'Conditioning',
      packaging: 'Packaging',
      completed: 'Completed',
      cancelled: 'Cancelled',
    },
    alertCodes: {
      stale_measurement: 'Old measurement',
      temperature_out_of_range: 'Temperature out of range',
      overdue_task: 'Task overdue',
    },
    severities: {
      info: 'Information',
      warning: 'Warning',
      critical: 'Critical',
    },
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
    statuses: {
      empty: 'Boş',
      planned: 'Planlı',
      brewing: 'Demlemede',
      fermenting: 'Fermantasyonda',
      conditioning: 'Olgunlaşmada',
      packaging: 'Paketlemede',
      completed: 'Tamamlandı',
      cancelled: 'İptal',
    },
    alertCodes: {
      stale_measurement: 'Ölçüm eski',
      temperature_out_of_range: 'Sıcaklık sınır dışında',
      overdue_task: 'Görev gecikti',
    },
    severities: {
      info: 'Bilgi',
      warning: 'Uyarı',
      critical: 'Kritik',
    },
  },
};

export function e45Text(locale = resolveLocale()): E45RouteText {
  return text[locale];
}
