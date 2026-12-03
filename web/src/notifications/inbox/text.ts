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
};

const tr: NotificationInboxText = {
  title: 'Bildirimler',
  subtitle: 'Guncel bildirimleri ve eylem gecmisini inceleyin.',
  loading: 'Bildirimler yukleniyor.',
  error: 'Bildirimler yuklenemedi.',
  retry: 'Tekrar dene',
  emptyInbox: 'Guncel bildirim yok.',
  emptyHistory: 'Bildirim gecmisi yok.',
  inbox: 'Bildirimler',
  history: 'Gecmis',
  select: 'Bildirimi sec',
  detail: 'Bildirim ayrintilari',
  created: 'Olusturulma',
  priority: 'Oncelik',
  status: 'Durum',
  approve: 'Onayla',
  postpone: 'Sonra hatirlat',
  ignore: 'Yoksay',
  confirmApprove: 'Bu bildirim onaylansin mi?',
  confirmIgnore: 'Bu bildirim yoksayilsin mi?',
  postponeUntil: 'Erteleme zamani',
  openBatch: 'Partiye git',
  pending: 'Bildirim guncelleniyor.',
  denied: 'Bildirimleri guncelleme izniniz yok.',
  writeUnavailable: 'Bu calisma alaninda bildirim eylemleri kullanilamiyor.',
  actionError: 'Bildirim guncellenemedi.',
};

export function notificationInboxText(): NotificationInboxText {
  return resolveLocale() === 'tr' ? tr : en;
}
