import { resolveLocale } from '../i18n/catalog';

const en = {
  title: 'Devices',
  subtitle: 'Manage your fermentation devices (iSpindel, RAPT).',
  workspaceMissing: 'Select a workspace to manage devices.',
  loading: 'Loading devices…',
  errorTitle: 'Devices could not be loaded',
  retry: 'Retry',
  emptyTitle: 'No devices yet',
  emptyBody: 'Add your first device to start tracking fermentation readings.',
  addTitle: 'Add device',
  nameLabel: 'Device name',
  namePlaceholder: 'e.g. Fermenter 1',
  kindLabel: 'Device type',
  kindIspindel: 'iSpindel',
  kindRapt: 'RAPT',
  addSubmit: 'Add device',
  addPending: 'Adding…',
  nameRequired: 'Device name is required.',
  listTitle: 'Registered devices',
  statusNeverSeen: 'No readings yet',
  lastSeen: (value: string) => `Last reading: ${value}`,
  remove: 'Remove',
  removeConfirm: (name: string) => `Remove "${name}"?`,
  removeConfirmAction: 'Yes, remove',
  removeCancel: 'Cancel',
  removePending: 'Removing…',
  rotate: 'Rotate key',
  rotatePending: 'Rotating…',
  keyDialogTitle: 'Device key',
  keyDialogBody: (name: string) => `A new key has been issued for "${name}".`,
  keyWarning:
    'This key is shown only once. It cannot be displayed again after you close this dialog.',
  keyCopy: 'Copy',
  keyCopied: 'Copied',
  keyCopyFailed: 'Could not copy the key. Select it and copy it manually.',
  keyClose: 'Close',
  requestFailed: 'The request could not be completed.',
};

const tr: typeof en = {
  title: 'Cihazlar',
  subtitle: 'Fermentasyon cihazlarınızı (iSpindel, RAPT) buradan yönetin.',
  workspaceMissing: 'Cihazları yönetmek için bir çalışma alanı seçin.',
  loading: 'Cihazlar yükleniyor…',
  errorTitle: 'Cihazlar yüklenemedi',
  retry: 'Tekrar dene',
  emptyTitle: 'Henüz cihaz yok',
  emptyBody: 'Fermentasyon ölçümlerini takip etmek için ilk cihazınızı ekleyin.',
  addTitle: 'Cihaz ekle',
  nameLabel: 'Cihaz adı',
  namePlaceholder: 'Örn. Fermantör 1',
  kindLabel: 'Cihaz türü',
  kindIspindel: 'iSpindel',
  kindRapt: 'RAPT',
  addSubmit: 'Cihaz ekle',
  addPending: 'Ekleniyor…',
  nameRequired: 'Cihaz adı gerekli.',
  listTitle: 'Kayıtlı cihazlar',
  statusNeverSeen: 'Henüz veri yok',
  lastSeen: (value: string) => `Son veri: ${value}`,
  remove: 'Kaldır',
  removeConfirm: (name: string) => `"${name}" cihazı kaldırılsın mı?`,
  removeConfirmAction: 'Evet, kaldır',
  removeCancel: 'Vazgeç',
  removePending: 'Kaldırılıyor…',
  rotate: 'Anahtarı yenile',
  rotatePending: 'Yenileniyor…',
  keyDialogTitle: 'Cihaz anahtarı',
  keyDialogBody: (name: string) => `"${name}" cihazı için yeni bir anahtar oluşturuldu.`,
  keyWarning:
    'Bu anahtar yalnızca bir kez gösterilir. Bu pencereyi kapattıktan sonra tekrar görüntülenemez.',
  keyCopy: 'Kopyala',
  keyCopied: 'Kopyalandı',
  keyCopyFailed: 'Anahtar kopyalanamadı. Seçip elle kopyalayın.',
  keyClose: 'Kapat',
  requestFailed: 'İşlem tamamlanamadı.',
};

export type DevicesText = typeof en;

export const devicesText = { tr, en };

export function getDevicesText(): DevicesText {
  const locale = String(resolveLocale() ?? '').toLowerCase();
  return locale.startsWith('tr') ? tr : en;
}
