export interface E63RouteText {
  title: string;
  description: string;
  helpTitle: string;
  helpSearch: string;
  helpClear: string;
  helpNone: string;
  helpNoneDetail: string;
  requestsTitle: string;
  requestsEmpty: string;
  requestsEmptyDetail: string;
  newRequest: string;
  draftTitle: string;
  kind: string;
  topic: string;
  message: string;
  access: string;
  accessDetail: string;
  noticeTitle: string;
  noticeDetail: string;
  cancel: string;
  send: string;
  reply: string;
  replySend: string;
  resolve: string;
  giveAccess: string;
  revokeAccess: string;
  accessUntil: string;
  accessUntilDetail: string;
  you: string;
  support: string;
  retracted: string;
  edited: string;
  closedTitle: string;
  closedDetail: string;
  threadLoading: string;
  loadingTitle: string;
  errorTitle: string;
  errorDetail: string;
  permissionTitle: string;
  permissionDetail: string;
  retry: string;
  workspace: string;
  stepUp: { title: string; detail: string; action: string; failed: string };
  failure: Record<'403' | '409' | '429' | 'other', { title: string; detail: string }>;
  kinds: Record<string, string>;
  topics: Record<string, string>;
  statuses: Record<string, string>;
}

const text: Record<'tr' | 'en', E63RouteText> = {
  en: {
    title: 'Help and support',
    description: 'Send feedback or ask for support, follow the replies and control support access.',
    helpTitle: 'Help',
    helpSearch: 'Search help',
    helpClear: 'Clear search',
    helpNone: 'No help topic matches this search',
    helpNoneDetail: 'Use other words, or open a support request below.',
    requestsTitle: 'My requests',
    requestsEmpty: 'No support requests yet',
    requestsEmptyDetail: 'Open a request when you need help.',
    newRequest: 'New request',
    draftTitle: 'Feedback',
    kind: 'Type',
    topic: 'Topic',
    message: 'Message',
    access: 'Give support access for 72 hours',
    accessDetail: 'Support can read the content of this workspace until the time limit.',
    noticeTitle: 'The start of the message becomes the title of the request.',
    noticeDetail: 'Do not write passwords or card numbers in the message.',
    cancel: 'Cancel',
    send: 'Send',
    reply: 'Reply',
    replySend: 'Send reply',
    resolve: 'Mark as resolved',
    giveAccess: 'Give access for 72 hours',
    revokeAccess: 'Revoke access',
    accessUntil: 'Support access is open',
    accessUntilDetail: 'Until {time}',
    you: 'You',
    support: 'Support',
    retracted: 'Message removed',
    edited: 'edited',
    closedTitle: 'This request is closed',
    closedDetail: 'It takes no new message. If the problem continues, open a new request.',
    threadLoading: 'Loading the request…',
    loadingTitle: 'Loading support…',
    errorTitle: 'Support could not be loaded.',
    errorDetail: 'Check the connection and try again.',
    permissionTitle: 'You do not have permission to use support here.',
    permissionDetail: 'Ask an owner of the workspace for access.',
    retry: 'Try again',
    workspace: 'Select a workspace first.',
    stepUp: {
      title: 'Confirm it is you to give access',
      detail: 'Access was not given. If you have no passkey, sign in again and then give access.',
      action: 'Verify with passkey',
      failed: 'The check failed. Access was not given.',
    },
    failure: {
      '403': {
        title: 'Support access is not allowed',
        detail: 'Your role does not allow this support action.',
      },
      '409': {
        title: 'The support request is in a conflicting state',
        detail: 'The request changed. Reload it and try the action again.',
      },
      '429': {
        title: 'Too many support requests',
        detail: 'Wait a moment before you try the support action again.',
      },
      other: { title: 'The support action failed', detail: 'Try the support action again.' },
    },
    kinds: { question: 'Question', bug: 'Bug', improvement: 'Improvement', request: 'Request' },
    topics: {
      account: 'Account',
      subscription: 'Subscription',
      recipes: 'Recipes',
      device: 'Device',
      other: 'Other',
    },
    statuses: { open: 'Open', answered: 'Answered', resolved: 'Resolved', closed: 'Closed' },
  },
  tr: {
    title: 'Yardım ve destek',
    description:
      'Geri bildirim veya destek talebi gönderin, yanıtları izleyin, destek erişimini yönetin.',
    helpTitle: 'Yardım',
    helpSearch: 'Yardımda ara',
    helpClear: 'Aramayı temizle',
    helpNone: 'Bu aramayla eşleşen yardım konusu yok',
    helpNoneDetail: 'Başka sözcükler deneyin veya aşağıdan destek talebi açın.',
    requestsTitle: 'Taleplerim',
    requestsEmpty: 'Henüz destek talebi yok',
    requestsEmptyDetail: 'Yardım gerektiğinde talep açın.',
    newRequest: 'Yeni talep',
    draftTitle: 'Geri bildirim',
    kind: 'Tür',
    topic: 'Konu',
    message: 'Mesaj',
    access: '72 saat destek erişimi ver',
    accessDetail: 'Destek ekibi süre bitene kadar bu çalışma alanının içeriğini okuyabilir.',
    noticeTitle: 'Mesajın başı talebin başlığı olur.',
    noticeDetail: 'Mesaja şifre veya kart numarası yazmayın.',
    cancel: 'Vazgeç',
    send: 'Gönder',
    reply: 'Yanıt',
    replySend: 'Yanıtı gönder',
    resolve: 'Çözüldü olarak işaretle',
    giveAccess: '72 saat erişim ver',
    revokeAccess: 'Erişimi geri al',
    accessUntil: 'Destek erişimi açık',
    accessUntilDetail: '{time} saatine kadar',
    you: 'Siz',
    support: 'Destek',
    retracted: 'Mesaj kaldırıldı',
    edited: 'düzenlendi',
    closedTitle: 'Bu talep kapandı',
    closedDetail: 'Yeni mesaj almaz. Sorun sürüyorsa yeni talep açın.',
    threadLoading: 'Talep yükleniyor…',
    loadingTitle: 'Destek yükleniyor…',
    errorTitle: 'Destek yüklenemedi.',
    errorDetail: 'Bağlantıyı kontrol edip tekrar deneyin.',
    permissionTitle: 'Burada desteği kullanma yetkiniz yok.',
    permissionDetail: 'Erişim için çalışma alanı sahibine başvurun.',
    retry: 'Tekrar dene',
    workspace: 'Önce bir çalışma alanı seçin.',
    stepUp: {
      title: 'Erişim vermek için kimliğinizi doğrulayın',
      detail: 'Erişim verilmedi. Passkey yoksa yeniden giriş yapıp erişimi sonra verin.',
      action: 'Passkey ile doğrula',
      failed: 'Doğrulama başarısız oldu. Erişim verilmedi.',
    },
    failure: {
      '403': {
        title: 'Destek erişimine izin yok',
        detail: 'Rolünüz bu destek işlemine izin vermiyor.',
      },
      '409': {
        title: 'Destek talebi çakışan bir durumda',
        detail: 'Talep değişti. Yeniden yükleyip işlemi tekrar deneyin.',
      },
      '429': {
        title: 'Çok fazla destek isteği',
        detail: 'Destek işlemini tekrar denemeden önce biraz bekleyin.',
      },
      other: { title: 'Destek işlemi başarısız oldu', detail: 'Destek işlemini tekrar deneyin.' },
    },
    kinds: { question: 'Soru', bug: 'Hata', improvement: 'İyileştirme', request: 'İstek' },
    topics: {
      account: 'Hesap',
      subscription: 'Abonelik',
      recipes: 'Tarifler',
      device: 'Cihaz',
      other: 'Diğer',
    },
    statuses: {
      open: 'Açık',
      answered: 'Yanıtlandı',
      resolved: 'Çözüldü',
      closed: 'Kapandı',
    },
  },
};

export function e63Text(locale: 'tr' | 'en'): E63RouteText {
  return text[locale];
}
