import { resolveLocale } from '../i18n/catalog';

export interface DeviceText {
  title: string;
  loading: string;
  error: string;
  empty: string;
  retry: string;
  add: string;
  name: string;
  kind: string;
  remove: string;
  confirmRemove: string;
  rotate: string;
  close: string;
  keyTitle: string;
  keyWarning: string;
  copy: string;
  copied: string;
  stale: string;
  ispindel: string;
  rapt: string;
  tilt: string;
  other: string;
}

const en: DeviceText = {
  title: 'Devices',
  loading: 'Loading devices.',
  error: 'Devices could not be loaded.',
  empty: 'No devices.',
  retry: 'Retry',
  add: 'Add device',
  name: 'Name',
  kind: 'Kind',
  remove: 'Remove',
  confirmRemove: 'Remove this device?',
  rotate: 'Rotate key',
  close: 'Close',
  keyTitle: 'Device key',
  keyWarning: 'This key is shown once. Keep it secret; it cannot be shown again.',
  copy: 'Copy',
  copied: 'Copied',
  stale: 'Changed by someone else. Reload the devices.',
  ispindel: 'iSpindel',
  rapt: 'RAPT',
  tilt: 'Tilt',
  other: 'Other',
};

const tr: DeviceText = {
  title: 'Cihazlar',
  loading: 'Cihazlar yukleniyor.',
  error: 'Cihazlar yuklenemedi.',
  empty: 'Cihaz yok.',
  retry: 'Tekrar dene',
  add: 'Cihaz ekle',
  name: 'Ad',
  kind: 'Tur',
  remove: 'Sil',
  confirmRemove: 'Bu cihaz silinsin mi?',
  rotate: 'Anahtari yenile',
  close: 'Kapat',
  keyTitle: 'Cihaz anahtari',
  keyWarning: 'Bu anahtar bir kez gosterilir. Gizli tutun; tekrar gosterilemez.',
  copy: 'Kopyala',
  copied: 'Kopyalandi',
  stale: 'Baskasi tarafindan degistirildi. Cihazlari yeniden yukleyin.',
  ispindel: 'iSpindel',
  rapt: 'RAPT',
  tilt: 'Tilt',
  other: 'Diger',
};

export function deviceText(): DeviceText {
  return resolveLocale() === 'tr' ? tr : en;
}
