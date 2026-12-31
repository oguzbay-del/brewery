import { resolveLocale } from '../i18n/catalog';

export interface SecurityText {
  title: string;
  sessions: string;
  identities: string;
  passkeys: string;
  loading: string;
  error: string;
  empty: string;
  remove: string;
  confirmRemove: string;
  current: string;
  stepUp: string;
  retry: string;
  addPasskey: string;
  passkeyName: string;
  passkeyAdded: string;
  passkeyFailed: string;
  passkeyUnsupported: string;
  verify: string;
  verifyFailed: string;
}

const en: SecurityText = {
  title: 'Sign-in security',
  sessions: 'Sessions',
  identities: 'Sign-in identities',
  passkeys: 'Passkeys',
  loading: 'Loading security settings.',
  error: 'Security settings could not be loaded.',
  empty: 'No entries.',
  remove: 'Remove',
  confirmRemove: 'Remove this entry?',
  current: 'Current session',
  stepUp: 'Recent sign-in is needed.',
  retry: 'Retry',
  addPasskey: 'Add passkey',
  passkeyName: 'Passkey name (optional)',
  passkeyAdded: 'The passkey is added.',
  passkeyFailed: 'The passkey could not be added.',
  passkeyUnsupported: 'This browser cannot create a passkey.',
  verify: 'Verify with passkey',
  verifyFailed: 'Verification did not succeed.',
};

const tr: SecurityText = {
  title: 'Giriş güvenliği',
  sessions: 'Oturumlar',
  identities: 'Giriş kimlikleri',
  passkeys: 'Geçiş anahtarları',
  loading: 'Güvenlik ayarları yükleniyor.',
  error: 'Güvenlik ayarları yüklenemedi.',
  empty: 'Kayıt yok.',
  remove: 'Sil',
  confirmRemove: 'Bu kayıt silinsin mi?',
  current: 'Geçerli oturum',
  stepUp: 'Yakın zamanda giriş yapmanız gerekiyor.',
  retry: 'Tekrar dene',
  addPasskey: 'Geçiş anahtarı ekle',
  passkeyName: 'Geçiş anahtarı adı (isteğe bağlı)',
  passkeyAdded: 'Geçiş anahtarı eklendi.',
  passkeyFailed: 'Geçiş anahtarı eklenemedi.',
  passkeyUnsupported: 'Bu tarayıcı geçiş anahtarı oluşturamıyor.',
  verify: 'Geçiş anahtarıyla doğrula',
  verifyFailed: 'Doğrulama başarısız oldu.',
};

export function securityText(): SecurityText {
  return resolveLocale() === 'tr' ? tr : en;
}
