import { resolveLocale, translate } from '../i18n/catalog';

export interface InviteText {
  title: string;
  intro: string;
  accept: string;
  accepting: string;
  missingTitle: string;
  missing: string;
  accepted: string;
  signIn: string;
  expired: string;
  error: string;
  detailsBlocked: string;
  pinBlocked: string;
}

export function inviteText(): InviteText {
  const locale = resolveLocale();
  const text = (key: string): string => translate(`ui.invite.${key}`, locale);
  return {
    title: text('title'),
    intro: text('intro'),
    accept: text('accept'),
    accepting: text('accepting'),
    missingTitle: text('missing_title'),
    missing: text('missing'),
    accepted: text('accepted'),
    signIn: text('sign_in'),
    expired: text('expired'),
    error: text('error'),
    detailsBlocked: text('details_blocked'),
    pinBlocked: text('pin_blocked'),
  };
}
