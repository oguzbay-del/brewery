import { resolveLocale } from '../../i18n/catalog';

const tr = {
  title: 'Mod',
  modeLabel: 'Çalışma alanı modu',
  modes: { home: 'Ev', business: 'İşletme' },
  loading: 'Mod yükleniyor',
  loadError: 'Mod yüklenemedi',
  retry: 'Tekrar dene',
  readOnly: 'Modu yalnız çalışma alanını yönetme yetkisi olan üyeler değiştirebilir.',
  businessOnly: 'Yalnız İşletme modunda',
  businessFeatures: [
    'Roller, yetkiler, ortak cihaz',
    'Tarif onayı ve denetim kaydı',
    'Üretim panosu, Bugün, operatör görünümü',
    'Kalite, CIP, tank hareketi',
    'Vardiya ve bildirim yükseltme',
    'Mevzuat raporu, etiket',
  ],
  retention:
    "Mod geçişinde veri silinmez. Ev'e dönülürse İşletme kayıtları saklanır, yalnız görünmez.",
  confirmTitle: {
    home: 'Ev moduna geçilsin mi?',
    business: 'İşletme moduna geçilsin mi?',
  },
  confirmBody: {
    home: 'İşletme ekranları gizlenir. Kayıtlar silinmez; İşletme moduna dönünce yeniden görünür.',
    business:
      'İşletme ekranları ve hazır roller açılır. Tariflerin ve geçmişin aynen kalır. Hangi ekranlarda kayıt yapılabildiğini aboneliğin belirler.',
  },
  members: (count: string) => `Diğer üyeler (${count}) bugünkü erişimlerini korur.`,
  devices: (count: string) =>
    `Ortak cihazlarda (${count}) açık oturumlar kapanır. Cihazlar Ev modunda kullanılamaz.`,
  confirm: { home: "Ev'e geç", business: "İşletme'ye geç" },
  cancel: 'Vazgeç',
  saving: 'Mod değiştiriliyor…',
  done: {
    home: 'Çalışma alanı artık Ev modunda',
    business: 'Çalışma alanı artık İşletme modunda',
  },
  openStart: 'Açılış ekranını aç',
  stepUp: 'Kimliğini yeniden doğrula',
  stepUpDetail: 'Modu değiştirmek için passkey ile doğrulama gerekir.',
  stepUpAction: 'Doğrula ve değiştir',
  stepUpFailed: 'Doğrulama tamamlanmadı',
  enroll: 'Önce bir passkey ekle',
  enrollDetail: 'Modu değiştirmek için hesabında passkey olmalı.',
  enrollAction: "Güvenlik'i aç",
  signInAgain: 'Yeniden giriş yap',
  signInAgainDetail: 'Modu değiştirmek için son 10 dakikada giriş yapmış olman gerekir.',
  stale: 'Çalışma alanı bu sırada değişti',
  staleDetail: 'Güncel bilgiler yüklendi. Kontrol edip yeniden dene.',
  forbidden: 'Modu değiştirme yetkin yok',
  error: 'Mod değiştirilemedi. Tekrar dene.',
};

const en: typeof tr = {
  title: 'Mode',
  modeLabel: 'Workspace mode',
  modes: { home: 'Home', business: 'Business' },
  loading: 'Loading the mode',
  loadError: 'The mode could not be loaded',
  retry: 'Try again',
  readOnly: 'Only members who manage the workspace can change the mode.',
  businessOnly: 'Only in Business mode',
  businessFeatures: [
    'Roles, permissions, shared device',
    'Recipe approval and audit log',
    'Production board, Today, operator view',
    'Quality, CIP, tank movement',
    'Shifts and alert escalation',
    'Compliance report, label',
  ],
  retention:
    'Changing the mode deletes nothing. In Home, your Business records are kept and only hidden.',
  confirmTitle: { home: 'Switch to Home mode?', business: 'Switch to Business mode?' },
  confirmBody: {
    home: 'Business screens are hidden. Records are not deleted; they show again when you return to Business mode.',
    business:
      'Business screens and the preset roles become available. Your recipes and history stay the same. Your subscription decides on which screens you can record.',
  },
  members: (count: string) => `Other members (${count}) keep the access they have today.`,
  devices: (count: string) =>
    `Open sessions on shared devices (${count}) close. The devices cannot be used in Home mode.`,
  confirm: { home: 'Switch to Home', business: 'Switch to Business' },
  cancel: 'Cancel',
  saving: 'Changing the mode…',
  done: {
    home: 'The workspace is now in Home mode',
    business: 'The workspace is now in Business mode',
  },
  openStart: 'Open the start page',
  stepUp: 'Verify your identity again',
  stepUpDetail: 'Changing the mode needs a passkey check.',
  stepUpAction: 'Verify and change',
  stepUpFailed: 'The check was not completed',
  enroll: 'Add a passkey first',
  enrollDetail: 'Your account needs a passkey to change the mode.',
  enrollAction: 'Open Security',
  signInAgain: 'Sign in again',
  signInAgainDetail: 'To change the mode, you must have signed in within the last 10 minutes.',
  stale: 'The workspace changed in the meantime',
  staleDetail: 'The latest details are loaded. Check them and try again.',
  forbidden: 'You do not have permission to change the mode',
  error: 'The mode could not be changed. Try again.',
};

export type E58Text = typeof tr;

export function e58Text(): E58Text {
  return String(resolveLocale()).toLowerCase().startsWith('en') ? en : tr;
}
