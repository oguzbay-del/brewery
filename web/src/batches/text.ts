import { resolveLocale } from '../i18n/catalog';
import type { BrewDayLabels } from './brew-day/BrewDayScreen';

export interface BatchComparisonLabels {
  planVersusActual: string;
  stepColumn: string;
  plannedColumn: string;
  actualColumn: string;
  notRecorded: string;
  noStepData: string;
}

export interface BatchTastingNoteLabels {
  tastingNote: string;
  tastingNoteField: string;
  tastingNoteEmpty: string;
  tastingNoteSave: string;
  tastingNoteSaving: string;
  tastingNoteSaved: string;
  tastingNoteReadOnly: string;
  tastingNoteClosed: string;
  tastingNoteStale: string;
  tastingNoteForbidden: string;
  tastingNoteError: string;
}

/** Print action of the batch summary (E15). */
export interface BatchSummaryPrintLabels {
  print: string;
}

export type BatchSummaryBaseLabels = Pick<
  BatchText,
  'summary' | 'close' | 'plannedVolume' | 'actualVolume' | 'stepsDone'
>;

export interface BatchSummaryLabels
  extends
    BatchSummaryBaseLabels,
    BatchComparisonLabels,
    BatchTastingNoteLabels,
    BatchSummaryPrintLabels {}

export interface BatchText {
  title: string;
  loading: string;
  error: string;
  empty: string;
  retry: string;
  loadMore: string;
  search: string;
  stage: string;
  allStages: string;
  summary: string;
  close: string;
  planned: string;
  brewing: string;
  fermenting: string;
  conditioning: string;
  packaging: string;
  completed: string;
  cancelled: string;
  volume: string;
  plannedVolume: string;
  actualVolume: string;
  stepsDone: string;
  openBrewDay: string;
  backToSummary: string;
  batchName: string;
  brewDay: BrewDayLabels;
}

const en: BatchText & BatchComparisonLabels & BatchTastingNoteLabels & BatchSummaryPrintLabels = {
  title: 'Batches',
  loading: 'Loading batches.',
  error: 'Batches could not be loaded.',
  empty: 'No batches.',
  retry: 'Retry',
  loadMore: 'Load more',
  search: 'Search batches',
  stage: 'Stage',
  allStages: 'All stages',
  summary: 'Summary',
  close: 'Close',
  print: 'Print',
  planned: 'Planned',
  brewing: 'Brewing',
  fermenting: 'Fermenting',
  conditioning: 'Conditioning',
  packaging: 'Packaging',
  completed: 'Completed',
  cancelled: 'Cancelled',
  volume: 'Volume',
  plannedVolume: 'Planned volume',
  actualVolume: 'Actual volume',
  stepsDone: 'Steps done',
  planVersusActual: 'Plan versus actual',
  stepColumn: 'Step',
  plannedColumn: 'Planned',
  actualColumn: 'Actual',
  notRecorded: 'Not recorded',
  noStepData: 'No step data.',
  tastingNote: 'Tasting note',
  tastingNoteField: 'Write the tasting note',
  tastingNoteEmpty: 'No tasting note.',
  tastingNoteSave: 'Save tasting note',
  tastingNoteSaving: 'Saving tasting note.',
  tastingNoteSaved: 'Tasting note saved.',
  tastingNoteReadOnly: 'The tasting note cannot be changed here.',
  tastingNoteClosed: 'The batch is closed. The tasting note did not change.',
  tastingNoteStale: 'The batch changed. Reload the summary and try again.',
  tastingNoteForbidden: 'You do not have permission to write the tasting note.',
  tastingNoteError: 'The tasting note could not be saved.',
  openBrewDay: 'Open brew day',
  backToSummary: 'Back to summary',
  batchName: 'Batch',
  brewDay: {
    title: 'Brew day',
    activeStep: 'Active step',
    steps: 'Brew day steps',
    loading: 'Loading brew day.',
    loadError: 'Brew day could not be loaded.',
    retry: 'Retry',
    empty: 'No brew day steps are available.',
    statuses: {
      pending: 'Pending',
      running: 'In progress',
      done: 'Done',
      skipped: 'Skipped',
    },
    unknownStatus: 'Unknown status',
    start: 'Start step',
    finish: 'Finish step',
    readOnly: 'Recording is unavailable for this batch.',
    actionError: 'The step could not be updated.',
    staleAction: 'This step changed. Reload the brew day before you try again.',
    packageCreated: (version) => `Brew day package ${version}`,
    packageError: 'The brew day package could not be loaded.',
    actualStart: 'Actual start',
    actualEnd: 'Actual finish',
  },
};

const tr: BatchText & BatchComparisonLabels & BatchTastingNoteLabels & BatchSummaryPrintLabels = {
  title: 'Partiler',
  loading: 'Partiler yükleniyor.',
  error: 'Partiler yüklenemedi.',
  empty: 'Parti yok.',
  retry: 'Tekrar dene',
  loadMore: 'Daha fazla yükle',
  search: 'Parti ara',
  stage: 'Aşama',
  allStages: 'Bütün aşamalar',
  summary: 'Özet',
  close: 'Kapat',
  print: 'Yazdır',
  planned: 'Planlandı',
  brewing: 'Demleniyor',
  fermenting: 'Fermantasyon',
  conditioning: 'Olgunlaşma',
  packaging: 'Paketleme',
  completed: 'Tamamlandı',
  cancelled: 'İptal',
  volume: 'Hacim',
  plannedVolume: 'Planlanan hacim',
  actualVolume: 'Gerçek hacim',
  stepsDone: 'Tamamlanan adım',
  planVersusActual: 'Plan ve gerçekleşen',
  stepColumn: 'Adım',
  plannedColumn: 'Planlanan',
  actualColumn: 'Gerçekleşen',
  notRecorded: 'Kayıt yok',
  noStepData: 'Adım verisi yok.',
  tastingNote: 'Tadım notu',
  tastingNoteField: 'Tadım notunu yaz',
  tastingNoteEmpty: 'Tadım notu yok.',
  tastingNoteSave: 'Tadım notunu kaydet',
  tastingNoteSaving: 'Tadım notu kaydediliyor.',
  tastingNoteSaved: 'Tadım notu kaydedildi.',
  tastingNoteReadOnly: 'Tadım notu burada değiştirilemez.',
  tastingNoteClosed: 'Parti kapalı. Tadım notu değişmedi.',
  tastingNoteStale: 'Parti değişti. Özeti yenileyip tekrar deneyin.',
  tastingNoteForbidden: 'Tadım notunu yazma yetkiniz yok.',
  tastingNoteError: 'Tadım notu kaydedilemedi.',
  openBrewDay: 'Demleme gününü aç',
  backToSummary: 'Parti özetine dön',
  batchName: 'Parti',
  brewDay: {
    title: 'Demleme günü',
    activeStep: 'Etkin adım',
    steps: 'Demleme günü adımları',
    loading: 'Demleme günü yükleniyor.',
    loadError: 'Demleme günü yüklenemedi.',
    retry: 'Tekrar dene',
    empty: 'Demleme günü adımı yok.',
    statuses: {
      pending: 'Bekliyor',
      running: 'Sürüyor',
      done: 'Tamamlandı',
      skipped: 'Atlandı',
    },
    unknownStatus: 'Bilinmeyen durum',
    start: 'Adımı başlat',
    finish: 'Adımı bitir',
    readOnly: 'Bu parti için kayıt yapılamaz.',
    actionError: 'Adım güncellenemedi.',
    staleAction: 'Bu adım değişti. Yeniden denemeden önce demleme gününü yenileyin.',
    packageCreated: (version) => `Demleme paketi ${version}`,
    packageError: 'Demleme paketi yüklenemedi.',
    actualStart: 'Gerçek başlangıç',
    actualEnd: 'Gerçek bitiş',
  },
};

export function batchSummaryLabels(base: BatchSummaryBaseLabels): BatchSummaryLabels {
  const comparison = resolveLocale() === 'tr' ? tr : en;
  return {
    ...base,
    planVersusActual: comparison.planVersusActual,
    stepColumn: comparison.stepColumn,
    plannedColumn: comparison.plannedColumn,
    actualColumn: comparison.actualColumn,
    notRecorded: comparison.notRecorded,
    noStepData: comparison.noStepData,
    tastingNote: comparison.tastingNote,
    tastingNoteField: comparison.tastingNoteField,
    tastingNoteEmpty: comparison.tastingNoteEmpty,
    tastingNoteSave: comparison.tastingNoteSave,
    tastingNoteSaving: comparison.tastingNoteSaving,
    tastingNoteSaved: comparison.tastingNoteSaved,
    tastingNoteReadOnly: comparison.tastingNoteReadOnly,
    tastingNoteClosed: comparison.tastingNoteClosed,
    tastingNoteStale: comparison.tastingNoteStale,
    tastingNoteForbidden: comparison.tastingNoteForbidden,
    tastingNoteError: comparison.tastingNoteError,
    print: comparison.print,
  };
}

export function batchText(): BatchText {
  return resolveLocale() === 'tr' ? tr : en;
}

/** Shopping list action of the batch start screen (E46). */
export interface StartShoppingText {
  add: string;
  adding: string;
  added: (count: number) => string;
  covered: (count: number) => string;
  unlinked: (count: number) => string;
  openList: string;
  denied: string;
  invalid: string;
  error: string;
}

const shoppingEn: StartShoppingText = {
  add: 'Add missing items to the shopping list',
  adding: 'Adding to the shopping list.',
  added: (count) => `Items added or updated: ${count}`,
  covered: (count) => `Covered by stock: ${count}`,
  unlinked: (count) => `Without a library ingredient: ${count}`,
  openList: 'Open the shopping list',
  denied: 'You do not have permission to change the shopping list.',
  invalid: 'The server did not accept the version or the volume.',
  error: 'The shopping list could not be updated.',
};

const shoppingTr: StartShoppingText = {
  add: 'Eksikleri alışveriş listesine ekle',
  adding: 'Alışveriş listesine ekleniyor.',
  added: (count) => `Eklenen veya güncellenen kalem: ${count}`,
  covered: (count) => `Stoktan karşılanan: ${count}`,
  unlinked: (count) => `Kütüphane malzemesi olmayan: ${count}`,
  openList: 'Alışveriş listesini aç',
  denied: 'Alışveriş listesini değiştirme yetkiniz yok.',
  invalid: 'Sunucu sürümü veya hacmi kabul etmedi.',
  error: 'Alışveriş listesi güncellenemedi.',
};

export function startShoppingText(): StartShoppingText {
  return resolveLocale() === 'tr' ? shoppingTr : shoppingEn;
}

/** Actual amounts and stock deduction of a batch. */
export interface ActualsText {
  title: string;
  loading: string;
  error: string;
  retry: string;
  empty: string;
  closed: string;
  line: string;
  planned: string;
  actual: string;
  deviation: string;
  notRecorded: string;
  inputLabel: (name: string, unit: string) => string;
  save: string;
  saveLabel: (name: string) => string;
  saving: string;
  saved: string;
  invalidAmount: string;
  deviationNotice: string;
  saveForbidden: string;
  saveConflict: string;
  saveInvalid: string;
  saveError: string;
  deduct: string;
  deducting: string;
  deductHint: string;
  deductForbidden: string;
  deductConflict: string;
  deductInvalid: string;
  deductError: string;
  movements: string;
  noMovements: string;
  skipped: string;
  negative: string;
  unknownIngredient: string;
  reasons: Record<string, string>;
  countUnit: string;
}

const actualsEn: ActualsText = {
  title: 'Actual amounts',
  loading: 'Loading actual amounts.',
  error: 'Actual amounts could not be loaded.',
  retry: 'Retry',
  empty: 'The recipe has no ingredient lines.',
  closed: 'The batch is closed. Actual amounts cannot be changed.',
  line: 'Ingredient',
  planned: 'Planned',
  actual: 'Actual',
  deviation: 'Deviation',
  notRecorded: 'Not recorded',
  inputLabel: (name, unit) => `Actual amount of ${name} (${unit})`,
  save: 'Save',
  saveLabel: (name) => `Save ${name}`,
  saving: 'Saving.',
  saved: 'Saved.',
  invalidAmount: 'Enter a number with a decimal point and no thousands separator.',
  deviationNotice: 'A deviation record was opened for this line.',
  saveForbidden: 'You do not have permission to record actual amounts.',
  saveConflict: 'The batch is closed or changed. Reload and try again.',
  saveInvalid: 'The server did not accept the amount for this line.',
  saveError: 'The actual amount could not be saved.',
  deduct: 'Deduct from stock',
  deducting: 'Deducting from stock.',
  deductHint: 'Only saved actual amounts are deducted. A second call does not deduct them again.',
  deductForbidden: 'You do not have permission to deduct stock.',
  deductConflict: 'The batch is cancelled or the stock changed. Reload and try again.',
  deductInvalid: 'The server did not accept the stock deduction for this batch.',
  deductError: 'Stock could not be deducted.',
  movements: 'Stock movements',
  noMovements: 'This call moved no stock.',
  skipped: 'Skipped lines',
  negative: 'Stock is below zero',
  unknownIngredient: 'Unknown ingredient',
  reasons: {
    no_ingredient: 'The recipe line has no library ingredient.',
    no_lot: 'There is no stock lot.',
    unit_mismatch: 'The unit of the stock lot is different.',
    already_deducted: 'Already deducted.',
  },
  countUnit: 'pcs',
};

const actualsTr: ActualsText = {
  title: 'Gerçek miktarlar',
  loading: 'Gerçek miktarlar yükleniyor.',
  error: 'Gerçek miktarlar yüklenemedi.',
  retry: 'Tekrar dene',
  empty: 'Reçetede malzeme satırı yok.',
  closed: 'Parti kapalı. Gerçek miktarlar değiştirilemez.',
  line: 'Malzeme',
  planned: 'Planlanan',
  actual: 'Gerçekleşen',
  deviation: 'Sapma',
  notRecorded: 'Kayıt yok',
  inputLabel: (name, unit) => `${name} gerçek miktarı (${unit})`,
  save: 'Kaydet',
  saveLabel: (name) => `${name} miktarını kaydet`,
  saving: 'Kaydediliyor.',
  saved: 'Kaydedildi.',
  invalidAmount: 'Binlik ayırıcı kullanmadan, ondalık virgülü ile bir sayı girin.',
  deviationNotice: 'Bu satır için sapma kaydı açıldı.',
  saveForbidden: 'Gerçek miktarları kaydetme yetkiniz yok.',
  saveConflict: 'Parti kapalı veya değişti. Yenileyip tekrar deneyin.',
  saveInvalid: 'Sunucu bu satır için miktarı kabul etmedi.',
  saveError: 'Gerçek miktar kaydedilemedi.',
  deduct: 'Stoktan düş',
  deducting: 'Stoktan düşülüyor.',
  deductHint: 'Yalnız kaydedilmiş gerçek miktarlar düşülür. İkinci çağrı aynı miktarı yine düşmez.',
  deductForbidden: 'Stoktan düşme yetkiniz yok.',
  deductConflict: 'Parti iptal edilmiş veya stok değişmiş. Yenileyip tekrar deneyin.',
  deductInvalid: 'Sunucu bu parti için stok düşümünü kabul etmedi.',
  deductError: 'Stoktan düşülemedi.',
  movements: 'Stok hareketleri',
  noMovements: 'Bu çağrıda stok hareketi yok.',
  skipped: 'Atlanan satırlar',
  negative: 'Stok sıfırın altında',
  unknownIngredient: 'Bilinmeyen malzeme',
  reasons: {
    no_ingredient: 'Reçete satırında kütüphane malzemesi yok.',
    no_lot: 'Stok lotu yok.',
    unit_mismatch: 'Stok lotunun birimi farklı.',
    already_deducted: 'Daha önce düşüldü.',
  },
  countUnit: 'adet',
};

export function actualsText(): ActualsText {
  return resolveLocale() === 'tr' ? actualsTr : actualsEn;
}

/** Stage action of the selected batch (E15). */
export interface StageActionText {
  title: string;
  current: (stage: string) => string;
  next: Record<string, string>;
  cancel: string;
  confirmTitle: string;
  confirmBody: string;
  confirm: string;
  keep: string;
  invalid: string;
  onHold: string;
  onHoldHint: string;
  onHoldLink: string;
  stale: string;
  forbidden: string;
  error: string;
  emptiedTitle: string;
  emptiedLabel: string;
  emptiedHint: string;
  emptiedClear: string;
  emptiedBack: string;
  emptiedInvalid: string;
  emptiedInFuture: string;
  emptiedBeforeStart: string;
  emptiedRejected: string;
}

const stageActionEn: StageActionText = {
  title: 'Batch stage',
  current: (stage) => `Current stage: ${stage}`,
  next: {
    planned: 'Start brew day',
    brewing: 'Start fermentation',
    fermenting: 'Start conditioning',
    conditioning: 'Start packaging',
    packaging: 'Complete batch',
  },
  cancel: 'Cancel batch',
  confirmTitle: 'Cancel this batch?',
  confirmBody: 'A cancelled batch cannot be opened again.',
  confirm: 'Yes, cancel the batch',
  keep: 'Keep the batch',
  invalid: 'This stage change is not possible. The batch was loaded again.',
  onHold: 'On hold',
  onHoldHint: 'The stage changes again after the decision on the open deviation.',
  onHoldLink: 'Open the deviation',
  stale: 'The batch changed. It was loaded again. Try again.',
  forbidden: 'You do not have permission to change the batch stage.',
  error: 'The batch stage could not be changed.',
  emptiedTitle: 'Complete the batch',
  emptiedLabel: 'Time the tank was emptied',
  emptiedHint:
    'This time comes from the cleaning record of the tank. You can change it or clear it. Without a time, the present time applies.',
  emptiedClear: 'Clear the time',
  emptiedBack: 'Go back',
  emptiedInvalid: 'Enter the full date and time, or clear the time.',
  emptiedInFuture: 'The time cannot be in the future.',
  emptiedBeforeStart: 'The time cannot be before the batch went into the tank.',
  emptiedRejected: 'The server did not accept this time.',
};

const stageActionTr: StageActionText = {
  title: 'Parti aşaması',
  current: (stage) => `Şimdiki aşama: ${stage}`,
  next: {
    planned: 'Demleme gününü başlat',
    brewing: 'Fermantasyonu başlat',
    fermenting: 'Olgunlaşmayı başlat',
    conditioning: 'Paketlemeyi başlat',
    packaging: 'Partiyi tamamla',
  },
  cancel: 'Partiyi iptal et',
  confirmTitle: 'Bu parti iptal edilsin mi?',
  confirmBody: 'İptal edilen parti yeniden açılamaz.',
  confirm: 'Evet, partiyi iptal et',
  keep: 'Partiyi tut',
  invalid: 'Bu aşama değişikliği yapılamıyor. Parti yeniden yüklendi.',
  onHold: 'Beklemede',
  onHoldHint: 'Açık sapma için karar verilince aşama yeniden değişir.',
  onHoldLink: 'Sapmayı aç',
  stale: 'Parti değişti ve yeniden yüklendi. Tekrar deneyin.',
  forbidden: 'Parti aşamasını değiştirme yetkiniz yok.',
  error: 'Parti aşaması değiştirilemedi.',
  emptiedTitle: 'Partiyi tamamla',
  emptiedLabel: 'Tankın boşaltıldığı zaman',
  emptiedHint:
    'Bu zaman tankın temizlik kaydından gelir. Değiştirebilir veya silebilirsiniz. Boş bırakılırsa şimdiki zaman geçerli olur.',
  emptiedClear: 'Zamanı sil',
  emptiedBack: 'Geri dön',
  emptiedInvalid: 'Tarihi ve saati tam girin ya da zamanı silin.',
  emptiedInFuture: 'Zaman gelecekte olamaz.',
  emptiedBeforeStart: 'Zaman, partinin tanka girdiği zamandan önce olamaz.',
  emptiedRejected: 'Sunucu bu zamanı kabul etmedi.',
};

export function stageActionText(): StageActionText {
  return resolveLocale() === 'tr' ? stageActionTr : stageActionEn;
}

/** Sort control of the batch list (E11). */
export interface BatchSortText {
  label: string;
  newest: string;
  oldest: string;
}

const batchSortEn: BatchSortText = {
  label: 'Sort',
  newest: 'Newest first',
  oldest: 'Oldest first',
};

const batchSortTr: BatchSortText = {
  label: 'Sıralama',
  newest: 'Önce en yeni',
  oldest: 'Önce en eski',
};

export function batchSortText(): BatchSortText {
  return resolveLocale() === 'tr' ? batchSortTr : batchSortEn;
}

/** "Move to fermentation" sheet at the yeast step (E04). */
export interface HandoffText {
  open: string;
  title: string;
  og: string;
  volume: string;
  invalidOg: string;
  invalidVolume: string;
  save: string;
  saving: string;
  cancel: string;
  moved: string;
  readingsSaved: string;
  readingsError: string;
  moveError: string;
  forbidden: string;
  rejected: string;
}

const handoffEn: HandoffText = {
  open: 'Move to fermentation',
  title: 'Move to fermentation',
  og: 'Actual original gravity (SG)',
  volume: 'Volume into the fermenter (L)',
  invalidOg: 'Enter the gravity as a number, for example 1.052.',
  invalidVolume: 'Enter a volume above zero.',
  save: 'Save',
  saving: 'Saving.',
  cancel: 'Cancel',
  moved: 'The batch is now in fermentation.',
  readingsSaved: 'The readings are saved.',
  readingsError: 'The readings could not be saved. The batch did not move.',
  moveError: 'The batch could not move to fermentation. Try again.',
  forbidden: 'You do not have permission to record this batch.',
  rejected: 'The server did not accept these values.',
};

const handoffTr: HandoffText = {
  open: 'Fermantasyona al',
  title: 'Fermantasyona al',
  og: 'Gerçek başlangıç yoğunluğu (SG)',
  volume: 'Fermentöre giren hacim (L)',
  invalidOg: 'Yoğunluğu sayı olarak girin, örneğin 1,052.',
  invalidVolume: 'Sıfırdan büyük bir hacim girin.',
  save: 'Kaydet',
  saving: 'Kaydediliyor.',
  cancel: 'Vazgeç',
  moved: 'Parti artık fermantasyonda.',
  readingsSaved: 'Ölçümler kaydedildi.',
  readingsError: 'Ölçümler kaydedilemedi. Parti taşınmadı.',
  moveError: 'Parti fermantasyona alınamadı. Tekrar deneyin.',
  forbidden: 'Bu partiye kayıt yapma yetkiniz yok.',
  rejected: 'Sunucu bu değerleri kabul etmedi.',
};

export function handoffText(): HandoffText {
  return resolveLocale() === 'tr' ? handoffTr : handoffEn;
}

/** "Bottle / keg" action of the fermentation screen (E06). */
export interface PackageText {
  open: string;
  title: string;
  container: string;
  bottle: string;
  keg: string;
  volume: string;
  co2: string;
  temp: string;
  sugar: string;
  sugars: Record<'corn_sugar' | 'table_sugar' | 'dme', string>;
  calculate: string;
  result: (grams: string) => string;
  packageType: string;
  choose: string;
  noTypes: string;
  typesError: string;
  count: string;
  save: string;
  saving: string;
  cancel: string;
  done: string;
  loadError: string;
  invalidPriming: string;
  invalidVolume: string;
  invalidType: string;
  invalidCount: string;
  primingError: string;
  runError: string;
  moveError: string;
  runSaved: string;
  forbidden: string;
  rejected: string;
}

const packageEn: PackageText = {
  open: 'Bottle / keg',
  title: 'Bottle / keg',
  container: 'Container',
  bottle: 'Bottle',
  keg: 'Keg',
  volume: 'Beer volume to package (L)',
  co2: 'Carbonation (CO2 volumes)',
  temp: 'Highest fermentation temperature (°C)',
  sugar: 'Priming sugar',
  sugars: { corn_sugar: 'Corn sugar', table_sugar: 'Table sugar', dme: 'Dry malt extract' },
  calculate: 'Calculate priming',
  result: (grams) => `Priming sugar: ${grams} g`,
  packageType: 'Package type',
  choose: 'Choose a package type',
  noTypes: 'There is no package type for this container.',
  typesError: 'The package types could not be loaded.',
  count: 'Number of containers',
  save: 'Mark as packaged',
  saving: 'Saving.',
  cancel: 'Cancel',
  done: 'The batch is packaged.',
  loadError: 'The batch could not be loaded.',
  invalidPriming: 'Enter the volume, the carbonation and the temperature as numbers.',
  invalidVolume: 'Enter a volume above zero.',
  invalidType: 'Choose a package type.',
  invalidCount: 'Enter a whole number from 1 to 10000.',
  primingError: 'The priming sugar could not be calculated.',
  runError: 'The packaging record could not be saved. The batch did not move.',
  moveError: 'The batch could not move to packaging. Try again.',
  runSaved: 'The packaging record is saved.',
  forbidden: 'You do not have permission to package this batch.',
  rejected: 'The server did not accept these values.',
};

const packageTr: PackageText = {
  open: 'Şişele / fıçıla',
  title: 'Şişele / fıçıla',
  container: 'Kap',
  bottle: 'Şişe',
  keg: 'Fıçı',
  volume: 'Paketlenecek bira hacmi (L)',
  co2: 'Karbonasyon (CO2 hacmi)',
  temp: 'En yüksek fermantasyon sıcaklığı (°C)',
  sugar: 'Priming şekeri',
  sugars: { corn_sugar: 'Mısır şekeri', table_sugar: 'Toz şeker', dme: 'Kuru malt özütü' },
  calculate: 'Priming hesapla',
  result: (grams) => `Priming şekeri: ${grams} g`,
  packageType: 'Paket tipi',
  choose: 'Paket tipi seçin',
  noTypes: 'Bu kap için paket tipi yok.',
  typesError: 'Paket tipleri yüklenemedi.',
  count: 'Kap sayısı',
  save: 'Paketlendi olarak işaretle',
  saving: 'Kaydediliyor.',
  cancel: 'Vazgeç',
  done: 'Parti paketlendi.',
  loadError: 'Parti yüklenemedi.',
  invalidPriming: 'Hacmi, karbonasyonu ve sıcaklığı sayı olarak girin.',
  invalidVolume: 'Sıfırdan büyük bir hacim girin.',
  invalidType: 'Bir paket tipi seçin.',
  invalidCount: '1 ile 10000 arasında bir tam sayı girin.',
  primingError: 'Priming şekeri hesaplanamadı.',
  runError: 'Paketleme kaydı kaydedilemedi. Parti taşınmadı.',
  moveError: 'Parti paketlemeye alınamadı. Tekrar deneyin.',
  runSaved: 'Paketleme kaydı kaydedildi.',
  forbidden: 'Bu partiyi paketleme yetkiniz yok.',
  rejected: 'Sunucu bu değerleri kabul etmedi.',
};

export function packageText(): PackageText {
  return resolveLocale() === 'tr' ? packageTr : packageEn;
}
