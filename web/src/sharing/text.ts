import type { Locale } from '../i18n/catalog';

export interface ShareText {
  open: { recipe: string; batch: string };
  intro: { recipe: string; batch: string };
  email: string;
  access: string;
  viewer: string;
  editor: string;
  send: string;
  sending: string;
  close: string;
  sent: string;
  sentNoMail: string;
  invalidEmail: string;
  denied: string;
  stepUp: string;
  securityLink: string;
  unavailable: string;
  error: string;
  mine: MySharesText;
}

/** The list of what the owner shared. */
export interface MySharesText {
  title: string;
  body: string;
  loading: string;
  loadError: string;
  loadDenied: string;
  retry: string;
  emptyTitle: string;
  emptyBody: string;
  notHome: string;
  record: string;
  recipe: string;
  batch: string;
  friend: string;
  /** For a friend without a display name. */
  unnamed: string;
  status: string;
  accepted: string;
  /** `{date}`: end of the invitation. */
  pending: string;
  since: string;
  actions: string;
  remove: string;
  /** `{record}` and `{friend}`. */
  removeNamed: string;
  withdraw: string;
  withdrawNamed: string;
  removeTitle: string;
  removeBody: string;
  withdrawTitle: string;
  withdrawBody: string;
  cancel: string;
  removed: string;
  gone: string;
  removeError: string;
  verify: string;
  verifyTitle: string;
  verifyFailed: string;
  signInAgain: string;
  enrollPasskey: string;
}

const texts: Record<Locale, ShareText> = {
  en: {
    open: { recipe: 'Share recipe', batch: 'Share batch' },
    intro: {
      recipe: 'Your friend gets a link by e-mail and sees only this recipe.',
      batch: 'Your friend gets a link by e-mail and sees only this batch.',
    },
    email: 'E-mail address of your friend',
    access: 'Access',
    viewer: 'Can view',
    editor: 'Can edit',
    send: 'Send invitation',
    sending: 'Sending…',
    close: 'Close',
    sent: 'Invitation sent.',
    sentNoMail: 'The invitation was made, but the e-mail could not be sent. Try again later.',
    invalidEmail: 'Enter a valid e-mail address.',
    denied: 'You do not have permission to share.',
    stepUp: 'Confirm it is you: sign in again or verify with your passkey, then try again.',
    securityLink: 'Open security settings',
    unavailable: 'Sharing is not available for this workspace.',
    error: 'The invitation could not be sent.',
    mine: {
      title: 'Shared by me',
      body: 'The recipes and batches that you shared with friends, and your open invitations.',
      loading: 'Loading your shares…',
      loadError: 'Your shares could not be loaded.',
      loadDenied: 'You do not have permission to see the shares.',
      retry: 'Try again',
      emptyTitle: 'Nothing shared yet',
      emptyBody: 'Open a recipe or a batch to share it with a friend.',
      notHome: 'Only a Home workspace has this list.',
      record: 'Recipe or batch',
      recipe: 'Recipe',
      batch: 'Batch',
      friend: 'Friend',
      unnamed: 'Friend without a name',
      status: 'Status',
      accepted: 'Accepted',
      pending: 'Invitation open until {date}',
      since: 'Since',
      actions: 'Actions',
      remove: 'Remove',
      removeNamed: 'Remove the share of {record} with {friend}',
      withdraw: 'Withdraw',
      withdrawNamed: 'Withdraw the invitation to {record}, sent {date}',
      removeTitle: 'Remove this share?',
      removeBody: 'Your friend can no longer open it.',
      withdrawTitle: 'Withdraw this invitation?',
      withdrawBody: 'The link in the e-mail stops working.',
      cancel: 'Cancel',
      removed: 'Removed.',
      gone: 'This share had already changed. The list is up to date now.',
      removeError: 'The share could not be removed.',
      verify: 'Verify with passkey',
      verifyTitle: 'Confirm it is you to remove the share.',
      verifyFailed: 'The check did not succeed. Try again.',
      signInAgain: 'Sign in again, then remove the share.',
      enrollPasskey: 'Add a passkey in the security settings, then remove the share.',
    },
  },
  tr: {
    open: { recipe: 'Tarifi paylaş', batch: 'Partiyi paylaş' },
    intro: {
      recipe: 'Arkadaşınız e-postayla bir bağlantı alır ve yalnız bu tarifi görür.',
      batch: 'Arkadaşınız e-postayla bir bağlantı alır ve yalnız bu partiyi görür.',
    },
    email: 'Arkadaşınızın e-posta adresi',
    access: 'Erişim',
    viewer: 'Görüntüleyebilir',
    editor: 'Düzenleyebilir',
    send: 'Daveti gönder',
    sending: 'Gönderiliyor…',
    close: 'Kapat',
    sent: 'Davet gönderildi.',
    sentNoMail: 'Davet oluşturuldu ama e-posta gönderilemedi. Sonra tekrar deneyin.',
    invalidEmail: 'Geçerli bir e-posta adresi girin.',
    denied: 'Paylaşma izniniz yok.',
    stepUp:
      'Siz olduğunuzu doğrulayın: yeniden giriş yapın veya geçiş anahtarınızı kullanın, sonra tekrar deneyin.',
    securityLink: 'Güvenlik ayarlarını aç',
    unavailable: 'Bu çalışma alanında paylaşım kullanılamıyor.',
    error: 'Davet gönderilemedi.',
    mine: {
      title: 'Paylaştıklarım',
      body: 'Arkadaşlarınızla paylaştığınız tarifler ve partiler ile açık davetleriniz.',
      loading: 'Paylaşımlarınız yükleniyor…',
      loadError: 'Paylaşımlarınız yüklenemedi.',
      loadDenied: 'Paylaşımları görme izniniz yok.',
      retry: 'Yeniden dene',
      emptyTitle: 'Henüz paylaşım yok',
      emptyBody: 'Bir tarifi veya partiyi arkadaşınızla paylaşmak için onu açın.',
      notHome: 'Bu liste yalnız Ev çalışma alanında vardır.',
      record: 'Tarif veya parti',
      recipe: 'Tarif',
      batch: 'Parti',
      friend: 'Arkadaş',
      unnamed: 'Adsız arkadaş',
      status: 'Durum',
      accepted: 'Kabul edildi',
      pending: 'Davet {date} tarihine kadar açık',
      since: 'Tarih',
      actions: 'İşlemler',
      remove: 'Kaldır',
      removeNamed: '{record} paylaşımını kaldır: {friend}',
      withdraw: 'Geri çek',
      withdrawNamed: '{record} davetini geri çek, gönderim {date}',
      removeTitle: 'Bu paylaşım kaldırılsın mı?',
      removeBody: 'Arkadaşınız artık açamaz.',
      withdrawTitle: 'Bu davet geri çekilsin mi?',
      withdrawBody: 'E-postadaki bağlantı çalışmaz olur.',
      cancel: 'Vazgeç',
      removed: 'Kaldırıldı.',
      gone: 'Bu paylaşım zaten değişmişti. Liste şimdi güncel.',
      removeError: 'Paylaşım kaldırılamadı.',
      verify: 'Geçiş anahtarıyla doğrula',
      verifyTitle: 'Paylaşımı kaldırmak için siz olduğunuzu doğrulayın.',
      verifyFailed: 'Doğrulama başarısız. Yeniden deneyin.',
      signInAgain: 'Yeniden giriş yapın, sonra paylaşımı kaldırın.',
      enrollPasskey: 'Güvenlik ayarlarında geçiş anahtarı ekleyin, sonra paylaşımı kaldırın.',
    },
  },
};

export function shareText(locale: Locale): ShareText {
  return texts[locale];
}
