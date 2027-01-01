import { resolveLocale } from '../i18n/catalog';

export interface InviteText {
  title: string;
  intro: string;
  accept: string;
  accepting: string;
  missingTitle: string;
  missing: string;
  accepted: string;
  openRecipe: string;
  openBatch: string;
  signIn: string;
  expired: string;
  error: string;
  conflict: string;
  forbidden: string;
  previewLoading: string;
  previewError: string;
  retry: string;
  workspace: string;
  role: string;
  expires: string;
  detailsLabel: string;
  pinAfterAccept: string;
  pinIntro: string;
  pinLabel: string;
  pinInvalid: string;
  pinSave: string;
  pinSaving: string;
  pinSaved: string;
  pinError: string;
}

const en: InviteText = {
  title: 'Accept invitation',
  intro: 'Accept this invitation for the signed-in account.',
  accept: 'Accept invitation',
  accepting: 'Accepting invitation…',
  missingTitle: 'Invitation unavailable',
  missing: 'Open a complete invitation link.',
  accepted: 'Invitation accepted.',
  openRecipe: 'Open the shared recipe',
  openBatch: 'Open the shared batch',
  signIn: 'Sign in, then open the invitation link again.',
  expired: 'This invitation is expired or already used. Request a new invitation.',
  error: 'The invitation could not be accepted.',
  conflict: 'You cannot accept this invitation.',
  forbidden: 'You do not have permission to accept this invitation.',
  previewLoading: 'Loading the invitation…',
  previewError: 'The invitation details could not be loaded.',
  retry: 'Try again',
  workspace: 'Workspace',
  role: 'Role',
  expires: 'Valid until',
  detailsLabel: 'Invitation details',
  pinAfterAccept: 'Shared-device PIN setup is available after the invitation is accepted.',
  pinIntro: 'Set a six-digit PIN for switching to this account on a shared device.',
  pinLabel: 'Shared-device PIN',
  pinInvalid: 'Enter exactly six digits.',
  pinSave: 'Save PIN',
  pinSaving: 'Saving PIN…',
  pinSaved: 'Shared-device PIN saved.',
  pinError: 'The PIN could not be saved.',
};

const tr: InviteText = {
  title: 'Daveti kabul et',
  intro: 'Bu daveti, giriş yapılan hesap için kabul et.',
  accept: 'Daveti kabul et',
  accepting: 'Davet kabul ediliyor…',
  missingTitle: 'Davet kullanılamıyor',
  missing: 'Eksiksiz bir davet bağlantısı aç.',
  accepted: 'Davet kabul edildi.',
  openRecipe: 'Paylaşılan tarifi aç',
  openBatch: 'Paylaşılan partiyi aç',
  signIn: 'Giriş yap, sonra davet bağlantısını yeniden aç.',
  expired: 'Bu davetin süresi dolmuş veya daha önce kullanılmış. Yeni davet iste.',
  error: 'Davet kabul edilemedi.',
  conflict: 'Bu daveti kabul edemezsin.',
  forbidden: 'Bu daveti kabul etme yetkin yok.',
  previewLoading: 'Davet yükleniyor…',
  previewError: 'Davet ayrıntıları yüklenemedi.',
  retry: 'Tekrar dene',
  workspace: 'Çalışma alanı',
  role: 'Rol',
  expires: 'Geçerlilik sonu',
  detailsLabel: 'Davet ayrıntıları',
  pinAfterAccept: 'Davet kabul edildikten sonra ortak cihaz PIN kurulumu yapılabilir.',
  pinIntro: 'Ortak cihazda bu hesaba geçmek için altı haneli bir PIN belirle.',
  pinLabel: 'Ortak cihaz PIN kodu',
  pinInvalid: 'Tam altı rakam gir.',
  pinSave: 'PIN kodunu kaydet',
  pinSaving: 'PIN kaydediliyor…',
  pinSaved: 'Ortak cihaz PIN kodu kaydedildi.',
  pinError: 'PIN kaydedilemedi.',
};

export function inviteText(): InviteText {
  return resolveLocale() === 'tr' ? tr : en;
}
