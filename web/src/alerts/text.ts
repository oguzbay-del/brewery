import { resolveLocale } from '../i18n/catalog';

export interface AlertText {
  title: string;
  loading: string;
  error: string;
  empty: string;
  retry: string;
  create: string;
  edit: string;
  remove: string;
  confirmRemove: string;
  name: string;
  measurement: string;
  operator: string;
  value: string;
  cooldown: string;
  priority: string;
  save: string;
  cancel: string;
  stale: string;
  enabled: string;
  disabled: string;
}

const en: AlertText = {
  title: 'Alert rules',
  loading: 'Loading alert rules.',
  error: 'Alert rules could not be loaded.',
  empty: 'No alert rules.',
  retry: 'Retry',
  create: 'Create rule',
  edit: 'Edit',
  remove: 'Remove',
  confirmRemove: 'Remove this alert rule?',
  name: 'Name',
  measurement: 'Measurement',
  operator: 'Operator',
  value: 'Value',
  cooldown: 'Cooldown (minutes)',
  priority: 'Priority',
  save: 'Save',
  cancel: 'Cancel',
  stale: 'Changed by someone else. Reload the rules.',
  enabled: 'Enabled',
  disabled: 'Disabled',
};

const tr: AlertText = {
  title: 'Uyarı kuralları',
  loading: 'Uyarı kuralları yükleniyor.',
  error: 'Uyarı kuralları yüklenemedi.',
  empty: 'Uyarı kuralı yok.',
  retry: 'Tekrar dene',
  create: 'Kural oluştur',
  edit: 'Düzenle',
  remove: 'Sil',
  confirmRemove: 'Bu uyarı kuralı silinsin mi?',
  name: 'Ad',
  measurement: 'Ölçüm',
  operator: 'Operatör',
  value: 'Değer',
  cooldown: 'Bekleme (dakika)',
  priority: 'Öncelik',
  save: 'Kaydet',
  cancel: 'İptal',
  stale: 'Başkası tarafından değiştirildi. Kuralları yeniden yükleyin.',
  enabled: 'Etkin',
  disabled: 'Devre dışı',
};

export function alertText(): AlertText {
  return resolveLocale() === 'tr' ? tr : en;
}
