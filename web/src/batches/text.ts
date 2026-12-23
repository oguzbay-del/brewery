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

export type BatchSummaryBaseLabels = Pick<
  BatchText,
  'summary' | 'close' | 'plannedVolume' | 'actualVolume' | 'stepsDone'
>;

export interface BatchSummaryLabels
  extends BatchSummaryBaseLabels, BatchComparisonLabels, BatchTastingNoteLabels {}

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

const en: BatchText & BatchComparisonLabels & BatchTastingNoteLabels = {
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

const tr: BatchText & BatchComparisonLabels & BatchTastingNoteLabels = {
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
