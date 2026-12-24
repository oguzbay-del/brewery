import { resolveLocale } from '../../i18n/catalog';
import type { E26Text } from './E26Screen';

const en = {
  title: 'Reports',
  description: 'View production summaries calculated by the server.',
  dashboardTitle: 'Production metrics',
  reportsTitle: 'Report runs',
  reportsLabel: 'Report runs',
  periodLabel: 'Period',
  periodPlaceholder: 'Choose a period',
  regulatoryTitle: 'Production summary',
  regulatoryDescription: 'Generate the production summary for the selected dates.',
  regulatoryAction: 'Generate report',
  columnName: 'Name',
  columnPeriod: 'Period',
  columnStatus: 'Status',
  columnUpdated: 'Created',
  columnActions: 'Actions',
  openReport: 'View result',
  loadingTitle: 'Loading reports…',
  loadingDescription: 'Reading report definitions.',
  emptyTitle: 'No report results yet.',
  emptyDescription: 'Generate a report to see the result here.',
  errorTitle: 'Reports could not be loaded.',
  errorDescription: 'Try again.',
  retry: 'Try again',
  permissionTitle: 'You do not have permission to view reports.',
  permissionDescription: '',
  today: 'Today',
  week: 'Last 7 calendar days',
  custom: 'Custom date range',
  dateFrom: 'Start date',
  dateTo: 'End date',
  invalidRange: 'Choose valid dates. The start cannot be after the end.',
  unavailable: 'The production summary is not available for this workspace.',
  queued: 'Report queued.',
  running: 'Generating the report…',
  done: 'Report ready.',
  failed: 'The report failed.',
  expired: 'The report has expired.',
  timeout: 'The report is taking longer than expected.',
  retryPending:
    'The request may have reached the server. Retry it before choosing a different period.',
  check: 'Check status',
  download: 'Download report',
  details: 'Report result',
} satisfies E26Text & Record<string, string>;

const tr: typeof en = {
  title: 'Raporlar',
  description: 'Sunucunun hazırladığı üretim özetlerini görüntüleyin.',
  dashboardTitle: 'Üretim metrikleri',
  reportsTitle: 'Rapor çalıştırmaları',
  reportsLabel: 'Rapor çalıştırmaları',
  periodLabel: 'Dönem',
  periodPlaceholder: 'Bir dönem seçin',
  regulatoryTitle: 'Üretim özeti',
  regulatoryDescription: 'Seçilen tarihler için üretim özetini oluşturun.',
  regulatoryAction: 'Rapor oluştur',
  columnName: 'Ad',
  columnPeriod: 'Dönem',
  columnStatus: 'Durum',
  columnUpdated: 'Oluşturulma',
  columnActions: 'İşlemler',
  openReport: 'Sonucu gör',
  loadingTitle: 'Raporlar yükleniyor…',
  loadingDescription: 'Rapor tanımları alınıyor.',
  emptyTitle: 'Henüz rapor sonucu yok.',
  emptyDescription: 'Sonucu görmek için bir rapor oluşturun.',
  errorTitle: 'Raporlar yüklenemedi.',
  errorDescription: 'Tekrar deneyin.',
  retry: 'Tekrar dene',
  permissionTitle: 'Raporları görme yetkiniz yok.',
  permissionDescription: '',
  today: 'Bugün',
  week: 'Son 7 takvim günü',
  custom: 'Özel tarih aralığı',
  dateFrom: 'Başlangıç tarihi',
  dateTo: 'Bitiş tarihi',
  invalidRange: 'Geçerli tarihler seçin. Başlangıç, bitişten sonra olamaz.',
  unavailable: 'Bu çalışma alanında üretim özeti kullanılamıyor.',
  queued: 'Rapor sıraya alındı.',
  running: 'Rapor hazırlanıyor…',
  done: 'Rapor hazır.',
  failed: 'Rapor hazırlanamadı.',
  expired: 'Raporun süresi doldu.',
  timeout: 'Rapor beklenenden uzun sürüyor.',
  retryPending: 'İstek sunucuya ulaşmış olabilir. Başka bir dönem seçmeden önce tekrar deneyin.',
  check: 'Durumu kontrol et',
  download: 'Raporu indir',
  details: 'Rapor sonucu',
};

const enNames: Record<string, string> = {
  'production-summary': 'Production summary',
  batch_count: 'Batches',
  total_volume_l: 'Volume',
  status_counts: 'Batches by status',
};

const trNames: Record<string, string> = {
  'production-summary': 'Üretim özeti',
  batch_count: 'Parti sayısı',
  total_volume_l: 'Toplam hacim',
  status_counts: 'Duruma göre partiler',
};

// The same names as on the production tour (E45).
const enStatuses: Record<string, string> = {
  planned: 'Planned',
  brewing: 'Brewing',
  fermenting: 'Fermenting',
  conditioning: 'Conditioning',
  packaging: 'Packaging',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const trStatuses: Record<string, string> = {
  planned: 'Planlı',
  brewing: 'Demlemede',
  fermenting: 'Fermantasyonda',
  conditioning: 'Olgunlaşmada',
  packaging: 'Paketlemede',
  completed: 'Tamamlandı',
  cancelled: 'İptal',
};

export type E26Titles = {
  report: (id: string, fallback: string) => string;
  batchStatus: (code: string) => string;
};

export function e26Text(locale = resolveLocale()) {
  return locale === 'tr' ? tr : en;
}

export function e26Titles(locale = resolveLocale()): E26Titles {
  const names = locale === 'tr' ? trNames : enNames;
  const statuses = locale === 'tr' ? trStatuses : enStatuses;
  return {
    report: (id, fallback) => names[id] ?? fallback,
    batchStatus: (code) => statuses[code] ?? code,
  };
}
