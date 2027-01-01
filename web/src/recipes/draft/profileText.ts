import type { Locale } from '../../i18n/catalog';

export interface ProfileSnapshotText {
  heading: string;
  hint: string;
  mash: string;
  fermentation: string;
  current: string;
  none: string;
  choose: string;
  apply: string;
  loading: string;
  error: string;
  retry: string;
}

const texts: Record<Locale, ProfileSnapshotText> = {
  en: {
    heading: 'Process profiles',
    hint: 'The recipe keeps a copy. Apply the profile again after you change it, then save.',
    mash: 'Mash profile',
    fermentation: 'Fermentation profile',
    current: 'In the recipe',
    none: 'None',
    choose: 'Choose a profile',
    apply: 'Apply',
    loading: 'Loading profiles.',
    error: 'Profiles could not be loaded.',
    retry: 'Retry',
  },
  tr: {
    heading: 'Süreç profilleri',
    hint: 'Tarif bir kopya tutar. Profili değiştirdikten sonra yeniden uygula ve kaydet.',
    mash: 'Mash profili',
    fermentation: 'Fermantasyon profili',
    current: 'Tarifteki',
    none: 'Yok',
    choose: 'Profil seç',
    apply: 'Uygula',
    loading: 'Profiller yükleniyor.',
    error: 'Profiller yüklenemedi.',
    retry: 'Yeniden dene',
  },
};

export const profileSnapshotText = (locale: Locale): ProfileSnapshotText => texts[locale];
