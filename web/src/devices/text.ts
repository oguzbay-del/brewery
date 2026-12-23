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
  loading: 'Cihazlar yükleniyor.',
  error: 'Cihazlar yüklenemedi.',
  empty: 'Cihaz yok.',
  retry: 'Tekrar dene',
  add: 'Cihaz ekle',
  name: 'Ad',
  kind: 'Tür',
  remove: 'Sil',
  confirmRemove: 'Bu cihaz silinsin mi?',
  rotate: 'Anahtarı yenile',
  close: 'Kapat',
  keyTitle: 'Cihaz anahtarı',
  keyWarning: 'Bu anahtar bir kez gösterilir. Gizli tutun; tekrar gösterilemez.',
  copy: 'Kopyala',
  copied: 'Kopyalandı',
  stale: 'Başkası tarafından değiştirildi. Cihazları yeniden yükleyin.',
  ispindel: 'iSpindel',
  rapt: 'RAPT',
  tilt: 'Tilt',
  other: 'Diğer',
};

export function deviceText(): DeviceText {
  return resolveLocale() === 'tr' ? tr : en;
}
