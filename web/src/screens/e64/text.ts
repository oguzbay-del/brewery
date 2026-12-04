export type E64Locale = 'tr' | 'en';

export function e64Locale(): E64Locale {
  return document.documentElement.lang.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

const text = {
  en: {
    title: 'Accept invitation',
    description: 'Join the workspace with the role below.',
    workspace: 'Workspace',
    role: 'Role',
    accept: 'Accept invitation',
    acceptedTitle: 'You joined the workspace.',
    expiredTitle: 'This invitation is not valid or has expired.',
    expiredBody: 'Ask the person who invited you to send a new invitation.',
    conflictTitle: 'You cannot accept this invitation.',
    errorTitle: 'The invitation could not be accepted.',
    forbiddenTitle: 'You do not have permission to accept this invitation.',
    retry: 'Try again',
  },
  tr: {
    title: 'Davet kabulü',
    description: 'Aşağıdaki rolle çalışma alanına katılın.',
    workspace: 'Çalışma alanı',
    role: 'Rol',
    accept: 'Daveti kabul et',
    acceptedTitle: 'Çalışma alanına katıldınız.',
    expiredTitle: 'Bu davet geçerli değil ya da süresi doldu.',
    expiredBody: 'Sizi davet eden kişiden yeni bir davet isteyin.',
    conflictTitle: 'Bu daveti kabul edemezsiniz.',
    errorTitle: 'Davet kabul edilemedi.',
    forbiddenTitle: 'Bu daveti kabul etme yetkiniz yok.',
    retry: 'Tekrar dene',
  },
};

export type E64Text = (typeof text)['en'];

export function e64Text(locale: E64Locale = e64Locale()): E64Text {
  return text[locale];
}
