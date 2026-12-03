import { resolveLocale } from '../i18n/catalog';

export interface SignInText {
  title: string;
  intro: string;
  email: string;
  send: string;
  sending: string;
  sent: string;
  sentDetail: string;
  invalid: string;
  error: string;
  verifying: string;
  verified: string;
  accountConflict: string;
  providers: string;
  retry: string;
}

const en: SignInText = {
  title: 'Sign in with email',
  intro: 'We send a one-time sign-in link. No password is used.',
  email: 'Email address',
  send: 'Send link',
  sending: 'Sending link…',
  sent: 'Link sent',
  sentDetail: 'The link is valid for 15 minutes. If it does not arrive, check your spam folder.',
  invalid: 'Enter a valid email address.',
  error: 'The sign-in request could not be completed.',
  verifying: 'Verifying sign-in link…',
  verified: 'You are signed in.',
  accountConflict: 'Another account uses a sign-in method for this verified email.',
  providers: 'Sign in with that account before you link another method.',
  retry: 'Try again',
};

const tr: SignInText = {
  title: 'E-postayla giriş',
  intro: 'Tek kullanımlık giriş bağlantısı gönderiyoruz. Şifre kullanmıyoruz.',
  email: 'E-posta adresi',
  send: 'Bağlantı gönder',
  sending: 'Bağlantı gönderiliyor…',
  sent: 'Bağlantı gönderildi',
  sentDetail:
    'Bağlantı 15 dakika geçerlidir. Bağlantı gelmezse istenmeyen posta klasörünü kontrol et.',
  invalid: 'Geçerli bir e-posta adresi gir.',
  error: 'Giriş isteği tamamlanamadı.',
  verifying: 'Giriş bağlantısı doğrulanıyor…',
  verified: 'Giriş yapıldı.',
  accountConflict: 'Doğrulanmış bu e-postayı kullanan başka bir hesap var.',
  providers: 'Başka bir yöntem bağlamadan önce o hesaba giriş yap.',
  retry: 'Tekrar dene',
};

export function signInText(): SignInText {
  return resolveLocale() === 'tr' ? tr : en;
}
