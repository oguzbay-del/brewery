import { resolveLocale } from '../i18n/catalog';

export interface SupportText {
  title: string;
  search: string;
  topics: Record<string, string>;
  newRequest: string;
  requestTitle: string;
  description: string;
  send: string;
  sending: string;
  loading: string;
  error: string;
  retry: string;
  empty: string;
  myRequests: string;
  status: Record<string, string>;
  details: string;
  messages: string;
  staff: string;
  customer: string;
  resolve: string;
  resolved: string;
  accessNotice: string;
  accessBlocked: string;
  required: string;
}

const en: SupportText = {
  title: 'Help and support',
  search: 'Search help requests',
  topics: {
    account: 'Account',
    subscription: 'Subscription',
    recipes: 'Recipes',
    device: 'Device',
    other: 'Other',
  },
  newRequest: 'Open a support request',
  requestTitle: 'Title',
  description: 'Description',
  send: 'Send request',
  sending: 'Sending request…',
  loading: 'Loading support requests…',
  error: 'Support requests could not be loaded.',
  retry: 'Try again',
  empty: 'No support requests.',
  myRequests: 'My requests',
  status: {
    open: 'Open',
    answered: 'Answered',
    resolved: 'Resolved',
    closed: 'Closed',
  },
  details: 'Request',
  messages: 'Messages',
  staff: 'Support',
  customer: 'You',
  resolve: 'Mark resolved',
  resolved: 'The request is resolved.',
  accessNotice: 'Support access',
  accessBlocked:
    'This screen does not grant support access. Access grants need a separate authorized flow.',
  required: 'Enter a title and description.',
};

const tr: SupportText = {
  title: 'Yardım ve destek',
  search: 'Destek taleplerinde ara',
  topics: {
    account: 'Hesap',
    subscription: 'Abonelik',
    recipes: 'Tarifler',
    device: 'Cihaz',
    other: 'Diğer',
  },
  newRequest: 'Destek talebi aç',
  requestTitle: 'Başlık',
  description: 'Açıklama',
  send: 'Talep gönder',
  sending: 'Talep gönderiliyor…',
  loading: 'Destek talepleri yükleniyor…',
  error: 'Destek talepleri yüklenemedi.',
  retry: 'Tekrar dene',
  empty: 'Destek talebi yok.',
  myRequests: 'Taleplerim',
  status: {
    open: 'Açık',
    answered: 'Yanıtlandı',
    resolved: 'Çözüldü',
    closed: 'Kapandı',
  },
  details: 'Talep',
  messages: 'Mesajlar',
  staff: 'Destek',
  customer: 'Siz',
  resolve: 'Çözüldü olarak işaretle',
  resolved: 'Talep çözüldü.',
  accessNotice: 'Destek erişimi',
  accessBlocked: 'Bu ekran destek erişimi vermez. Erişim izni ayrı bir yetkili akış gerektirir.',
  required: 'Başlık ve açıklama gir.',
};

export function supportText(): SupportText {
  return resolveLocale() === 'tr' ? tr : en;
}
