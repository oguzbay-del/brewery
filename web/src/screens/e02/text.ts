import { resolveLocale } from '../../i18n/catalog';

export type E02Locale = 'tr' | 'en';

export interface E02Text {
  /** Screen heading while the recipe name is not known. */
  title: string;
  /** Accessible name of the tab list. */
  tabsLabel: string;
  tabRecipe: string;
  tabFermentation: string;
  tabAdjust: string;
  tabFinish: string;
  /** Shown on the fermentation, adjust and approval tabs of a recipe without a draft. */
  fermentationNeedsDraft: string;
  adjustNeedsDraft: string;
  approvalNeedsDraft: string;
  adjustHint: string;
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
  publishHeading: string;
  publishHint: string;
  reviewHint: string;
  publish: string;
  publishing: string;
  approveAndPublish: string;
  submitReview: string;
  submitting: string;
  published: string;
  inReview: string;
  openApprovals: string;
  needFermentable: string;
  publishConflict: string;
  notDraft: string;
  publishDenied: string;
  publishFailed: string;
  reload: string;
  styleRangesHeading: string;
  styleRangesTrigger: string;
  styleRangesClose: string;
  styleRangesLoading: string;
  styleRangesFailed: string;
  styleRangesNoStyle: string;
  styleRangesEmpty: string;
  styleMetricPh: string;
  styleWithin: string;
  styleBelow: string;
  styleAbove: string;
  styleUnknown: string;
  /** The scale chip of the recipe header. It opens the scaling screen (E47). */
  scale: string;
  /** The stock badge of an ingredient row. */
  inStock: string;
}

const text: Record<E02Locale, E02Text> = {
  en: {
    title: 'Recipe',
    tabsLabel: 'Recipe sections',
    tabRecipe: 'Recipe',
    tabFermentation: 'Fermentation',
    tabAdjust: 'Adjust to target',
    tabFinish: 'Export and approval',
    fermentationNeedsDraft: 'The profile needs an open draft. Start a new draft on the Recipe tab.',
    adjustNeedsDraft: 'The adjustment needs an open draft. Start a new draft on the Recipe tab.',
    approvalNeedsDraft: 'The approval needs an open draft. Start a new draft on the Recipe tab.',
    adjustHint: 'The adjustment uses the saved draft. Save your changes on the Recipe tab first.',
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
    publishHeading: 'Approve the version',
    publishHint:
      'Save your changes first. A published version does not change; batches start from it.',
    reviewHint: 'In Business mode an approver checks the version in the approval box.',
    publish: 'Publish',
    publishing: 'Publishing…',
    approveAndPublish: 'Approve and publish',
    submitReview: 'Send for review',
    submitting: 'Sending…',
    published: 'The version is published. You can start a batch from it.',
    inReview: 'The version waits for approval in the approval box.',
    openApprovals: 'Open the approval box',
    needFermentable: 'Add at least one fermentable line, save, and then publish.',
    publishConflict: 'The draft changed elsewhere. Load it again and try again.',
    notDraft: 'This version is no longer a draft.',
    publishDenied: 'You do not have the permission for this step.',
    publishFailed: 'The step failed. Try again.',
    reload: 'Load again',
    styleRangesHeading: 'Style ranges',
    styleRangesTrigger: 'Style ranges',
    styleRangesClose: 'Close',
    styleRangesLoading: 'Loading the style ranges…',
    styleRangesFailed: 'The style ranges could not be loaded.',
    styleRangesNoStyle: 'This recipe has no style or no stored calculation.',
    styleRangesEmpty: 'The style has no limits for these values.',
    styleMetricPh: 'Mash pH',
    styleWithin: 'In range',
    styleBelow: 'Below range',
    styleAbove: 'Above range',
    styleUnknown: 'Not compared',
    scale: 'Scale',
    inStock: 'In stock',
  },
  tr: {
    title: 'Tarif',
    tabsLabel: 'Tarif bölümleri',
    tabRecipe: 'Tarif',
    tabFermentation: 'Fermantasyon',
    tabAdjust: 'Hedefle ayarla',
    tabFinish: 'Dışa aktarma ve onay',
    fermentationNeedsDraft:
      'Profil için açık bir taslak gerekir. Tarif sekmesinde yeni bir taslak başlat.',
    adjustNeedsDraft: 'Ayar için açık bir taslak gerekir. Tarif sekmesinde yeni bir taslak başlat.',
    approvalNeedsDraft:
      'Onay için açık bir taslak gerekir. Tarif sekmesinde yeni bir taslak başlat.',
    adjustHint:
      'Ayar, kaydedilen taslağı kullanır. Önce Tarif sekmesindeki değişikliklerini kaydet.',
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
    publishHeading: 'Sürümü onayla',
    publishHint:
      'Önce değişikliklerini kaydet. Yayınlanan sürüm değişmez; partiler bu sürümden başlar.',
    reviewHint: 'İşletme modunda sürümü onay kutusunda bir onaylayan kontrol eder.',
    publish: 'Yayınla',
    publishing: 'Yayınlanıyor…',
    approveAndPublish: 'Onayla ve yayınla',
    submitReview: 'İncelemeye gönder',
    submitting: 'Gönderiliyor…',
    published: 'Sürüm yayınlandı. Bu sürümden parti başlatabilirsin.',
    inReview: 'Sürüm onay kutusunda onay bekliyor.',
    openApprovals: 'Onay kutusunu aç',
    needFermentable: 'En az bir fermente edilebilir satır ekle, kaydet, sonra yayınla.',
    publishConflict: 'Taslak başka yerde değişti. Yeniden yükleyip tekrar dene.',
    notDraft: 'Bu sürüm artık taslak değil.',
    publishDenied: 'Bu adım için yetkin yok.',
    publishFailed: 'Adım tamamlanamadı. Yeniden dene.',
    reload: 'Yeniden yükle',
    styleRangesHeading: 'Stil aralıkları',
    styleRangesTrigger: 'Stil aralıkları',
    styleRangesClose: 'Kapat',
    styleRangesLoading: 'Stil aralıkları yükleniyor…',
    styleRangesFailed: 'Stil aralıkları yüklenemedi.',
    styleRangesNoStyle: 'Bu tarifin stili veya kayıtlı hesabı yok.',
    styleRangesEmpty: 'Stilin bu değerler için sınırı yok.',
    styleMetricPh: 'Ezme pH',
    styleWithin: 'Aralıkta',
    styleBelow: 'Aralığın altında',
    styleAbove: 'Aralığın üstünde',
    styleUnknown: 'Karşılaştırılmadı',
    scale: 'Ölçekle',
    inStock: 'Stokta',
  },
};

export function e02Text(locale: E02Locale = resolveLocale()): E02Text {
  return text[locale];
}
