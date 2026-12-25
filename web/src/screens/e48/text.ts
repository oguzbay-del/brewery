import { resolveLocale } from '../../i18n/catalog';

export type E48Locale = 'tr' | 'en';

export function e48Locale(): E48Locale {
  return resolveLocale();
}

const text = {
  en: {
    title: 'Account',
    description: 'Manage your account, including deletion.',
    sectionTitle: 'Delete account',
    loading: 'Loading…',
    emptyTitle: 'No deletion request.',
    emptyDescription: 'Your account is active. You can start a deletion request below.',
    errorTitle: 'The deletion status could not be loaded.',
    forbiddenTitle: 'You do not have permission to see this.',
    retry: 'Try again',
    statusLabel: 'Status',
    statusPending: 'Deletion pending',
    purgeAt: 'Permanent deletion on or after',
    requestedAt: 'Requested on',
    start: 'Start deletion',
    cancel: 'Cancel deletion',
    confirmTitle: 'Delete your account?',
    confirmBody:
      'Your data is deleted permanently after the waiting period. You can cancel until then.',
    confirmCancel: 'Keep account',
    confirmAction: 'Delete account',
    stepUpTitle: 'Confirm it is you',
    stepUpBody: 'A recent second step is needed. Verify with your passkey, then try again.',
    stepUpAction: 'Verify with passkey',
    stepUpFailed: 'The check failed. Try again.',
    stepUpClose: 'Close',
    started: 'Deletion request created.',
    cancelled: 'Deletion request cancelled.',
    lastAdmin:
      'You are the last admin of a Business workspace, or of a Home workspace with other members. First give the admin role to someone else, or remove the other members and use Home mode.',
    actionError: 'The action failed. Try again.',
    notFound: 'There is no pending deletion request.',
  },
  tr: {
    title: 'Hesap',
    description: 'Hesabınızı ve hesap silmeyi yönetin.',
    sectionTitle: 'Hesabı sil',
    loading: 'Yükleniyor…',
    emptyTitle: 'Silme isteği yok.',
    emptyDescription: 'Hesabınız etkin. Aşağıdan silme isteği başlatabilirsiniz.',
    errorTitle: 'Silme durumu yüklenemedi.',
    forbiddenTitle: 'Bunu görme yetkiniz yok.',
    retry: 'Tekrar dene',
    statusLabel: 'Durum',
    statusPending: 'Silme bekliyor',
    purgeAt: 'Kalıcı silme en erken',
    requestedAt: 'İstek tarihi',
    start: 'Silmeyi başlat',
    cancel: 'Silmeyi iptal et',
    confirmTitle: 'Hesabınız silinsin mi?',
    confirmBody:
      'Verileriniz bekleme süresinden sonra kalıcı olarak silinir. O zamana kadar iptal edebilirsiniz.',
    confirmCancel: 'Hesabı koru',
    confirmAction: 'Hesabı sil',
    stepUpTitle: 'Kimliğinizi doğrulayın',
    stepUpBody:
      'Yakın zamanda ikinci bir adım gerekli. Passkey ile doğrulayın, sonra tekrar deneyin.',
    stepUpAction: 'Passkey ile doğrula',
    stepUpFailed: 'Doğrulama başarısız oldu. Tekrar deneyin.',
    stepUpClose: 'Kapat',
    started: 'Silme isteği oluşturuldu.',
    cancelled: 'Silme isteği iptal edildi.',
    lastAdmin:
      'Bir İşletme çalışma alanının ya da başka üyesi olan bir Ev çalışma alanının son yöneticisisiniz. Önce yönetici rolünü başkasına verin ya da diğer üyeleri çıkarıp Ev moduna geçin.',
    actionError: 'İşlem başarısız oldu. Tekrar deneyin.',
    notFound: 'Bekleyen bir silme isteği yok.',
  },
};

export type E48Text = (typeof text)['en'];

export function e48Text(locale: E48Locale = e48Locale()): E48Text {
  return text[locale];
}
