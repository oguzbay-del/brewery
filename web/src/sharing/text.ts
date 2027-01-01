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
  },
};

export function shareText(locale: Locale): ShareText {
  return texts[locale];
}
