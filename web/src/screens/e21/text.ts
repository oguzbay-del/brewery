import { resolveLocale } from '../../i18n/catalog';
import type { E21Text } from './E21Screen';
import type { LabResultFormText } from './LabResultForm';
import type { SpecFormText } from './SpecForm';

export type E21Locale = 'tr' | 'en';

export interface E21RouteText extends E21Text {
  parameters: Record<string, string>;
  actionFailed: string;
  actionForbidden: string;
  labForm: LabResultFormText;
  labSaveFailed: string;
  labSaveForbidden: string;
  specForm: SpecFormText;
  specEdit: string;
  specDelete: string;
  specDeleteTitle: string;
  specDeleteDescription: string;
  specCancel: string;
  specLoadFailed: string;
  specSaveFailed: string;
  specSaveForbidden: string;
  specStale: string;
  specReasonTitle: string;
  /** `{batches}` is the list of batch codes. */
  specReasonHint: string;
  specReason: string;
  specReasonSave: string;
}

const text: Record<E21Locale, E21RouteText> = {
  en: {
    title: 'Quality and release',
    description: 'Spec limits, laboratory results and the release decision of the batch.',
    loadingTitle: 'Loading…',
    errorTitle: 'The quality data could not be loaded.',
    errorDescription: 'Check the connection and try again.',
    retryLabel: 'Try again',
    permissionTitle: 'You cannot see the quality data.',
    permissionDescription: 'Ask a workspace admin for access to recipes.',
    specTitle: 'Specification',
    specTableLabel: 'Spec limits',
    specEmptyTitle: 'The recipe has no spec limits.',
    specEmptyDescription: 'Results cannot be checked until the recipe has a target range.',
    labTitle: 'Laboratory results',
    labTableLabel: 'Laboratory results',
    labEmptyTitle: 'No laboratory result yet.',
    labEmptyDescription: 'Results show here when they are recorded.',
    releaseTitle: 'Release',
    releaseTableLabel: 'Release decision',
    releaseEmptyTitle: 'No release decision.',
    releaseEmptyDescription: 'The batch waits for a decision.',
    searchLabel: 'Search',
    statusFilterLabel: 'Status',
    statusFilterAll: 'All',
    releaseAction: 'Release',
    holdAction: 'Hold',
    columns: {
      parameter: 'Parameter',
      target: 'Target',
      min: 'Min',
      max: 'Max',
      unit: 'Unit',
      lot: 'Batch',
      value: 'Value',
      result: 'Result',
      measuredOn: 'Measured',
      product: 'Product',
      status: 'Status',
      decidedOn: 'Decided',
      actions: 'Actions',
    },
    releaseStatus: { pending: 'Pending', released: 'Released', held: 'Held', rejected: 'Rejected' },
    labStatus: { pass: 'In spec', fail: 'Out of spec', pending: 'No limit' },
    parameters: { og: 'OG', fg: 'FG', abv: 'ABV', ibu: 'IBU', color: 'Color', ph: 'pH' },
    actionFailed: 'The decision could not be saved. Try again.',
    actionForbidden: 'You cannot record a release decision.',
    labForm: {
      title: 'Add a laboratory result',
      parameter: 'Parameter',
      value: 'Value',
      method: 'Method',
      methods: { in_house: 'In house', lab: 'Laboratory', tasting: 'Tasting' },
      date: 'Measured on',
      note: 'Note',
      save: 'Save result',
      valueRequired: 'Enter a value and a date.',
    },
    labSaveFailed: 'The result could not be saved. Check the value and try again.',
    labSaveForbidden: 'You cannot record laboratory results.',
    specForm: {
      addTitle: 'Add a target range',
      editTitle: 'Change the target range: {parameter}',
      parameter: 'Parameter',
      min: 'Min',
      max: 'Max',
      note: 'Note',
      add: 'Add range',
      save: 'Save range',
      cancel: 'Cancel',
      limitRequired: 'Enter a minimum or a maximum.',
      orderInvalid: 'The minimum must not be more than the maximum.',
    },
    specEdit: 'Edit',
    specDelete: 'Delete',
    specDeleteTitle: 'Delete the target range?',
    specDeleteDescription:
      'The results of this parameter will no longer block a release. This applies to all batches of the recipe.',
    specCancel: 'Cancel',
    specLoadFailed: 'The target ranges cannot be changed now. Reload the page.',
    specSaveFailed: 'The target range could not be saved. Check the values and try again.',
    specSaveForbidden: 'You cannot change target ranges.',
    specStale: 'The target range changed in the meantime. Check the current values.',
    specReasonTitle: 'Reason for the change',
    specReasonHint:
      'These batches have a result outside the present range: {batches}. Write why the range changes.',
    specReason: 'Reason',
    specReasonSave: 'Save with the reason',
  },
  tr: {
    title: 'Kalite ve serbest bırakma',
    description:
      'Partinin spesifikasyon sınırları, laboratuvar sonuçları ve serbest bırakma kararı.',
    loadingTitle: 'Yükleniyor…',
    errorTitle: 'Kalite verisi yüklenemedi.',
    errorDescription: 'Bağlantıyı kontrol edip yeniden deneyin.',
    retryLabel: 'Yeniden dene',
    permissionTitle: 'Kalite verisini görme yetkiniz yok.',
    permissionDescription: 'Tarif erişimi için çalışma alanı yöneticisine başvurun.',
    specTitle: 'Spesifikasyon',
    specTableLabel: 'Spesifikasyon sınırları',
    specEmptyTitle: 'Tarifte spesifikasyon sınırı yok.',
    specEmptyDescription: 'Tarifte hedef aralık olmadan sonuçlar denetlenemez.',
    labTitle: 'Laboratuvar sonuçları',
    labTableLabel: 'Laboratuvar sonuçları',
    labEmptyTitle: 'Henüz laboratuvar sonucu yok.',
    labEmptyDescription: 'Sonuçlar kaydedilince burada görünür.',
    releaseTitle: 'Serbest bırakma',
    releaseTableLabel: 'Serbest bırakma kararı',
    releaseEmptyTitle: 'Serbest bırakma kararı yok.',
    releaseEmptyDescription: 'Parti karar bekliyor.',
    searchLabel: 'Ara',
    statusFilterLabel: 'Durum',
    statusFilterAll: 'Tümü',
    releaseAction: 'Serbest bırak',
    holdAction: 'Beklet',
    columns: {
      parameter: 'Parametre',
      target: 'Hedef',
      min: 'En az',
      max: 'En çok',
      unit: 'Birim',
      lot: 'Parti',
      value: 'Değer',
      result: 'Sonuç',
      measuredOn: 'Ölçüm',
      product: 'Ürün',
      status: 'Durum',
      decidedOn: 'Karar',
      actions: 'İşlemler',
    },
    releaseStatus: {
      pending: 'Bekliyor',
      released: 'Serbest',
      held: 'Bekletiliyor',
      rejected: 'Reddedildi',
    },
    labStatus: { pass: 'Sınırda', fail: 'Sınır dışı', pending: 'Sınır yok' },
    parameters: { og: 'OG', fg: 'FG', abv: 'ABV', ibu: 'IBU', color: 'Renk', ph: 'pH' },
    actionFailed: 'Karar kaydedilemedi. Yeniden deneyin.',
    actionForbidden: 'Serbest bırakma kararı kaydetme yetkiniz yok.',
    labForm: {
      title: 'Laboratuvar sonucu ekle',
      parameter: 'Parametre',
      value: 'Değer',
      method: 'Yöntem',
      methods: { in_house: 'İşletme içi', lab: 'Laboratuvar', tasting: 'Tadım' },
      date: 'Ölçüm günü',
      note: 'Not',
      save: 'Sonucu kaydet',
      valueRequired: 'Bir değer ve tarih girin.',
    },
    labSaveFailed: 'Sonuç kaydedilemedi. Değeri kontrol edip yeniden deneyin.',
    labSaveForbidden: 'Laboratuvar sonucu kaydetme yetkiniz yok.',
    specForm: {
      addTitle: 'Hedef aralık ekle',
      editTitle: 'Hedef aralığı değiştir: {parameter}',
      parameter: 'Parametre',
      min: 'En az',
      max: 'En çok',
      note: 'Not',
      add: 'Aralığı ekle',
      save: 'Aralığı kaydet',
      cancel: 'Vazgeç',
      limitRequired: 'En az veya en çok değerini girin.',
      orderInvalid: 'En az değeri, en çok değerinden büyük olamaz.',
    },
    specEdit: 'Düzenle',
    specDelete: 'Sil',
    specDeleteTitle: 'Hedef aralık silinsin mi?',
    specDeleteDescription:
      'Bu parametrenin sonuçları artık serbest bırakmayı engellemez. Bu, tarifin tüm partileri için geçerlidir.',
    specCancel: 'Vazgeç',
    specLoadFailed: 'Hedef aralıklar şu anda değiştirilemiyor. Sayfayı yenileyin.',
    specSaveFailed: 'Hedef aralık kaydedilemedi. Değerleri kontrol edip yeniden deneyin.',
    specSaveForbidden: 'Hedef aralıkları değiştirme yetkiniz yok.',
    specStale: 'Hedef aralık bu arada değişti. Güncel değerleri kontrol edin.',
    specReasonTitle: 'Değişiklik gerekçesi',
    specReasonHint:
      'Şu partilerde şimdiki aralığın dışında sonuç var: {batches}. Aralığın neden değiştiğini yazın.',
    specReason: 'Gerekçe',
    specReasonSave: 'Gerekçeyle kaydet',
  },
};

export function e21Text(locale: E21Locale = resolveLocale()): E21RouteText {
  return text[locale];
}
