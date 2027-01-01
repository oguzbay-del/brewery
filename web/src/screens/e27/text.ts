import { resolveLocale } from '../../i18n/catalog';

export type E27Locale = 'tr' | 'en';

export function e27Locale(): E27Locale {
  return resolveLocale();
}

const text = {
  en: {
    createTitle: 'New fermentation profile',
    editTitle: 'Fermentation profile',
    description: 'Set the temperature and the time of each fermentation step.',
    name: 'Profile name',
    steps: 'Steps',
    stepName: 'Step name',
    temperature: 'Temperature',
    temperatureUnit: '°C',
    duration: 'Duration',
    durationUnit: 'min',
    addStep: 'Add step',
    removeStep: 'Remove step',
    save: 'Save',
    saved: 'Saved.',
    loading: 'Loading…',
    errorTitle: 'The profile could not be loaded.',
    forbiddenTitle: 'You do not have permission to see this profile.',
    retry: 'Try again',
    nameRequired: 'Enter a name.',
    stepIncomplete: 'Enter a temperature and a duration for each step.',
    saveError: 'The profile could not be saved.',
    saveForbidden: 'You do not have permission to change this profile.',
    picker: 'Open a profile',
    newProfile: 'New profile',
    listLoading: 'Loading the saved profiles…',
    listError: 'The saved profiles could not be loaded.',
    listForbidden: 'You do not have permission to see the saved profiles.',
    readOnly: 'You can read the profiles, but you cannot change them.',
    pickTitle: 'Select a profile to read it.',
    listTitle: 'Fermentation profiles',
    noProfiles: 'There are no saved profiles.',
    conflict: 'Someone changed this profile. Reload and try again.',
  },
  tr: {
    createTitle: 'Yeni fermantasyon profili',
    editTitle: 'Fermantasyon profili',
    description: 'Her fermantasyon adımının sıcaklığını ve süresini belirleyin.',
    name: 'Profil adı',
    steps: 'Adımlar',
    stepName: 'Adım adı',
    temperature: 'Sıcaklık',
    temperatureUnit: '°C',
    duration: 'Süre',
    durationUnit: 'dk',
    addStep: 'Adım ekle',
    removeStep: 'Adımı kaldır',
    save: 'Kaydet',
    saved: 'Kaydedildi.',
    loading: 'Yükleniyor…',
    errorTitle: 'Profil yüklenemedi.',
    forbiddenTitle: 'Bu profili görme yetkiniz yok.',
    retry: 'Tekrar dene',
    nameRequired: 'Bir ad girin.',
    stepIncomplete: 'Her adım için sıcaklık ve süre girin.',
    saveError: 'Profil kaydedilemedi.',
    saveForbidden: 'Bu profili değiştirme yetkiniz yok.',
    picker: 'Profil aç',
    newProfile: 'Yeni profil',
    listLoading: 'Kayıtlı profiller yükleniyor…',
    listError: 'Kayıtlı profiller yüklenemedi.',
    listForbidden: 'Kayıtlı profilleri görme yetkiniz yok.',
    readOnly: 'Profilleri okuyabilirsiniz, ama değiştiremezsiniz.',
    pickTitle: 'Okumak için bir profil seçin.',
    listTitle: 'Fermantasyon profilleri',
    noProfiles: 'Kayıtlı profil yok.',
    conflict: 'Profil başkası tarafından değiştirildi. Yenileyip tekrar deneyin.',
  },
};

export type E27Text = (typeof text)['en'];

export function e27Text(locale: E27Locale = e27Locale()): E27Text {
  return text[locale];
}
