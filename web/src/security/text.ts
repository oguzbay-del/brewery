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
};

const tr: SecurityText = {
  title: 'Giris guvenligi',
  sessions: 'Oturumlar',
  identities: 'Giris kimlikleri',
  passkeys: 'Passkeyler',
  loading: 'Guvenlik ayarlari yukleniyor.',
  error: 'Guvenlik ayarlari yuklenemedi.',
  empty: 'Kayit yok.',
  remove: 'Sil',
  confirmRemove: 'Bu kayit silinsin mi?',
  current: 'Gecerli oturum',
  stepUp: 'Yakinda giris yapilmasi gerekli.',
  retry: 'Tekrar dene',
};

export function securityText(): SecurityText {
  return resolveLocale() === 'tr' ? tr : en;
}
