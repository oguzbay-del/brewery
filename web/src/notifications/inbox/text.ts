import { resolveLocale } from '../../i18n/catalog';

export interface NotificationInboxText {
  title: string;
  subtitle: string;
  loading: string;
  error: string;
  retry: string;
  emptyInbox: string;
  emptyHistory: string;
  inbox: string;
  history: string;
  select: string;
  detail: string;
  created: string;
  priority: string;
  status: string;
  approve: string;
  postpone: string;
  ignore: string;
  confirmApprove: string;
  confirmIgnore: string;
  postponeUntil: string;
  openBatch: string;
  pending: string;
  denied: string;
  writeUnavailable: string;
  actionError: string;
  loadMore: string;
  /** Labels of the API values of `Notification.status`. */
  statuses: Record<string, string>;
  /** Labels of `Notification.priority`: 1 critical, 2 normal, 3 low. */
  priorities: Record<number, string>;
}

const en: NotificationInboxText = {
  title: 'Notifications',
  subtitle: 'Review current notifications and their action history.',
  loading: 'Loading notifications.',
  error: 'Notifications could not be loaded.',
  retry: 'Retry',
  emptyInbox: 'No current notifications.',
  emptyHistory: 'No notification history.',
  inbox: 'Inbox',
  history: 'History',
  select: 'Select notification',
  detail: 'Notification details',
  created: 'Created',
  priority: 'Priority',
  status: 'Status',
  approve: 'Approve',
  postpone: 'Postpone',
  ignore: 'Ignore',
  confirmApprove: 'Approve this notification?',
  confirmIgnore: 'Ignore this notification?',
  postponeUntil: 'Postpone until',
  openBatch: 'Open batch',
  pending: 'Updating notification.',
  denied: 'You do not have permission to update notifications.',
  writeUnavailable: 'Notification actions are unavailable in this workspace.',
  actionError: 'The notification could not be updated.',
  loadMore: 'Show more',
  statuses: {
    open: 'Open',
    snoozed: 'Postponed',
    acknowledged: 'Acknowledged',
    dismissed: 'Ignored',
    resolved: 'Resolved',
  },
  priorities: { 1: 'Critical', 2: 'Normal', 3: 'Low' },
};

const tr: NotificationInboxText = {
  title: 'Bildirimler',
  subtitle: 'Güncel bildirimleri ve eylem geçmişini inceleyin.',
  loading: 'Bildirimler yükleniyor.',
  error: 'Bildirimler yüklenemedi.',
  retry: 'Tekrar dene',
  emptyInbox: 'Güncel bildirim yok.',
  emptyHistory: 'Bildirim geçmişi yok.',
  inbox: 'Bildirimler',
  history: 'Geçmiş',
  select: 'Bildirimi seç',
  detail: 'Bildirim ayrıntıları',
  created: 'Oluşturulma',
  priority: 'Öncelik',
  status: 'Durum',
  approve: 'Onayla',
  postpone: 'Sonra hatırlat',
  ignore: 'Yok say',
  confirmApprove: 'Bu bildirim onaylansın mı?',
  confirmIgnore: 'Bu bildirim yok sayılsın mı?',
  postponeUntil: 'Erteleme zamanı',
  openBatch: 'Partiye git',
  pending: 'Bildirim güncelleniyor.',
  denied: 'Bildirimleri güncelleme izniniz yok.',
  writeUnavailable: 'Bu çalışma alanında bildirim eylemleri kullanılamıyor.',
  actionError: 'Bildirim güncellenemedi.',
  loadMore: 'Daha fazla göster',
  statuses: {
    open: 'Açık',
    snoozed: 'Ertelendi',
    acknowledged: 'Onaylandı',
    dismissed: 'Yok sayıldı',
    resolved: 'Çözüldü',
  },
  priorities: { 1: 'Kritik', 2: 'Normal', 3: 'Düşük' },
};

export function notificationInboxText(): NotificationInboxText {
  return resolveLocale() === 'tr' ? tr : en;
}
