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
  methods: string;
  methodsLoading: string;
  methodsError: string;
  methodsEmpty: string;
  passkeys: string;
  passkeysLoading: string;
  passkeysError: string;
  passkeysEmpty: string;
  linkToken: string;
  linkSubmit: string;
  linkPending: string;
  linkLinked: string;
  linkConflict: string;
  linkStepUp: string;
  linkError: string;
  continue: string;
  providerError: string;
  apple: string;
  google: string;
  signOut: string;
  signOutError: string;
  workspace: string;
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
  methods: 'Sign-in methods',
  methodsLoading: 'Loading sign-in methods…',
  methodsError: 'The sign-in methods could not be loaded.',
  methodsEmpty: 'No sign-in method is linked.',
  passkeys: 'Passkeys',
  passkeysLoading: 'Loading passkeys…',
  passkeysError: 'The passkeys could not be loaded.',
  passkeysEmpty: 'No passkey is registered.',
  linkToken: 'Sign-in link token',
  linkSubmit: 'Link method',
  linkPending: 'Linking method…',
  linkLinked: 'Sign-in method linked.',
  linkConflict: 'This sign-in method is already linked to another account.',
  linkStepUp: 'Verify your identity before you link another method.',
  linkError: 'The sign-in method could not be linked.',
  continue: 'Continue',
  providerError: 'The sign-in with Apple or Google did not complete. Try again or use email.',
  apple: 'Sign in with Apple',
  google: 'Sign in with Google',
  signOut: 'Sign out',
  signOutError: 'The sign-out did not complete. Try again.',
  workspace: 'Workspace',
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
  methods: 'Giriş yöntemleri',
  methodsLoading: 'Giriş yöntemleri yükleniyor…',
  methodsError: 'Giriş yöntemleri yüklenemedi.',
  methodsEmpty: 'Bağlı giriş yöntemi yok.',
  passkeys: 'Geçiş anahtarları',
  passkeysLoading: 'Geçiş anahtarları yükleniyor…',
  passkeysError: 'Geçiş anahtarları yüklenemedi.',
  passkeysEmpty: 'Kayıtlı geçiş anahtarı yok.',
  linkToken: 'Giriş bağlantısı belirteci',
  linkSubmit: 'Yöntemi bağla',
  linkPending: 'Yöntem bağlanıyor…',
  linkLinked: 'Giriş yöntemi bağlandı.',
  linkConflict: 'Bu giriş yöntemi başka bir hesaba bağlı.',
  linkStepUp: 'Başka bir yöntem bağlamadan önce kimliğini doğrula.',
  linkError: 'Giriş yöntemi bağlanamadı.',
  continue: 'Devam et',
  providerError:
    'Apple veya Google ile giriş tamamlanmadı. Tekrar dene ya da e-postayla giriş yap.',
  apple: 'Apple ile giriş yap',
  google: 'Google ile giriş yap',
  signOut: 'Çıkış yap',
  signOutError: 'Çıkış tamamlanamadı. Tekrar dene.',
  workspace: 'Çalışma alanı',
};

export function signInText(): SignInText {
  return resolveLocale() === 'tr' ? tr : en;
}
