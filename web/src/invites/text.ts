import { resolveLocale } from '../i18n/catalog';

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

const en: InviteText = {
  title: 'Accept invitation',
  intro: 'Accept this invitation for the signed-in account.',
  accept: 'Accept invitation',
  accepting: 'Accepting invitation…',
  missingTitle: 'Invitation unavailable',
  missing: 'Open a complete invitation link.',
  accepted: 'Invitation accepted.',
  signIn: 'Sign in, then open the invitation link again.',
  expired: 'This invitation is expired or already used. Request a new invitation.',
  error: 'The invitation could not be accepted.',
  detailsBlocked: 'Invitation details and role are not available before acceptance in this API.',
  pinBlocked: 'A shared-device PIN flow is not available in the web contract.',
};

const tr: InviteText = {
  title: 'Daveti kabul et',
  intro: 'Bu daveti, giriş yapılan hesap için kabul et.',
  accept: 'Daveti kabul et',
  accepting: 'Davet kabul ediliyor…',
  missingTitle: 'Davet kullanılamıyor',
  missing: 'Eksiksiz bir davet bağlantısı aç.',
  accepted: 'Davet kabul edildi.',
  signIn: 'Giriş yap, sonra davet bağlantısını yeniden aç.',
  expired: 'Bu davetin süresi dolmuş veya daha önce kullanılmış. Yeni davet iste.',
  error: 'Davet kabul edilemedi.',
  detailsBlocked: 'Bu API, kabulden önce davet ayrıntılarını ve rolü sunmaz.',
  pinBlocked: 'Web sözleşmesinde ortak cihaz PIN akışı yok.',
};

export function inviteText(): InviteText {
  return resolveLocale() === 'tr' ? tr : en;
}
