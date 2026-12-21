import { resolveLocale } from '../../i18n/catalog';

export type E02Locale = 'tr' | 'en';

export interface E02Text {
  editHeading: string;
  loadingDraft: string;
  draftLoadFailed: string;
  retry: string;
  noDraft: string;
  newDraft: string;
  creatingDraft: string;
  newDraftFailed: string;
  calculationHeading: string;
  calculationSource: string;
}

const text: Record<E02Locale, E02Text> = {
  en: {
    editHeading: 'Edit the recipe',
    loadingDraft: 'Loading the draft…',
    draftLoadFailed: 'The draft could not be loaded.',
    retry: 'Try again',
    noDraft: 'This recipe has no open draft. Start a new draft to change it.',
    newDraft: 'Start a new draft',
    creatingDraft: 'Starting the draft…',
    newDraftFailed: 'The draft could not be started.',
    calculationHeading: 'Calculated values',
    calculationSource: 'The server calculated these values from the saved draft.',
  },
  tr: {
    editHeading: 'Tarifi düzenle',
    loadingDraft: 'Taslak yükleniyor…',
    draftLoadFailed: 'Taslak yüklenemedi.',
    retry: 'Yeniden dene',
    noDraft: 'Bu tarifin açık taslağı yok. Değiştirmek için yeni bir taslak başlat.',
    newDraft: 'Yeni taslak başlat',
    creatingDraft: 'Taslak başlatılıyor…',
    newDraftFailed: 'Taslak başlatılamadı.',
    calculationHeading: 'Hesaplanan değerler',
    calculationSource: 'Bu değerleri sunucu kaydedilen taslaktan hesapladı.',
  },
};

export function e02Text(locale: E02Locale = resolveLocale()): E02Text {
  return text[locale];
}
