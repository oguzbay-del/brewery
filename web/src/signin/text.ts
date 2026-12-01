import { resolveLocale, translate } from '../i18n/catalog';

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

export function signInText(): SignInText {
  const locale = resolveLocale();
  const text = (key: string): string => translate(`ui.signin.${key}`, locale);
  return {
    title: text('title'),
    intro: text('intro'),
    email: text('email'),
    send: text('send'),
    sending: text('sending'),
    sent: text('sent'),
    sentDetail: text('sent_detail'),
    invalid: text('invalid'),
    error: text('error'),
    verifying: text('verifying'),
    verified: text('verified'),
    accountConflict: text('account_conflict'),
    providers: text('providers'),
    retry: text('retry'),
  };
}
