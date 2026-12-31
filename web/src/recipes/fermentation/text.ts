import { useLocale } from '../../i18n/locale';

const en = {
  hint: 'The recipe keeps a copy of the profile. A later change of the saved profile does not change the recipe.',
  current: 'Fermentation profile of the draft',
  unnamed: 'Fermentation steps',
  none: 'The draft has no fermentation profile.',
  step: 'Step',
  temperature: 'Temperature',
  duration: 'Duration',
  days: (value: string) => `${value}\u00a0days`,
  picker: 'Saved profile',
  loading: 'Loading the saved profiles…',
  listError: 'The saved profiles could not be loaded.',
  retry: 'Try again',
  noProfiles: 'There are no saved profiles.',
  openProfiles: 'Open the fermentation profiles',
  attach: 'Use this profile',
  remove: 'Remove the profile',
  saving: 'Saving…',
  attached: 'The profile is in the draft.',
  removed: 'The profile is removed from the draft.',
  noSteps: 'This profile has no steps. Add steps to it first.',
  gone: 'This profile is deleted. Select another profile.',
  conflict: 'The draft changed elsewhere. Load it again and try again.',
  notDraft: 'This version is no longer a draft.',
  forbidden: 'You do not have permission to change this recipe.',
  failed: 'The profile could not be saved. Try again.',
};

const tr: typeof en = {
  hint: 'Tarif, profilin bir kopyasını saklar. Kayıtlı profil sonradan değişirse tarif değişmez.',
  current: 'Taslağın fermantasyon profili',
  unnamed: 'Fermantasyon adımları',
  none: 'Taslakta fermantasyon profili yok.',
  step: 'Adım',
  temperature: 'Sıcaklık',
  duration: 'Süre',
  days: (value: string) => `${value}\u00a0gün`,
  picker: 'Kayıtlı profil',
  loading: 'Kayıtlı profiller yükleniyor…',
  listError: 'Kayıtlı profiller yüklenemedi.',
  retry: 'Yeniden dene',
  noProfiles: 'Kayıtlı profil yok.',
  openProfiles: 'Fermantasyon profillerini aç',
  attach: 'Bu profili kullan',
  remove: 'Profili kaldır',
  saving: 'Kaydediliyor…',
  attached: 'Profil taslağa eklendi.',
  removed: 'Profil taslaktan kaldırıldı.',
  noSteps: 'Bu profilde adım yok. Önce profile adım ekle.',
  gone: 'Bu profil silinmiş. Başka bir profil seç.',
  conflict: 'Taslak başka yerde değişti. Yeniden yükleyip tekrar dene.',
  notDraft: 'Bu sürüm artık taslak değil.',
  forbidden: 'Bu tarifi değiştirme yetkin yok.',
  failed: 'Profil kaydedilemedi. Yeniden dene.',
};

export type RecipeFermentationText = typeof en;

export function useRecipeFermentationText(): RecipeFermentationText {
  return useLocale() === 'tr' ? tr : en;
}
