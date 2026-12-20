import { resolveLocale } from '../../i18n/catalog';
import type { E20Labels } from './E20Screen';

export type E20Locale = 'tr' | 'en';

export interface E20Text extends E20Labels {
  release: string;
  statusInReview: string;
  statusApproved: string;
  versionPrefix: string;
  requesterUnknown: string;
  rejectTitle: string;
  rejectReason: string;
  rejectCancel: string;
  rejectConfirm: string;
  reasonRequired: string;
  actionFailed: string;
  actionConflict: string;
}

const text: Record<E20Locale, E20Text> = {
  en: {
    title: 'Approval box',
    description: 'Recipe versions that wait for approval or release.',
    loadingTitle: 'Loading…',
    emptyTitle: 'Nothing waits for approval.',
    emptyDescription: 'New review requests show here.',
    errorTitle: 'The approval box could not be loaded.',
    errorDescription: 'Check the connection and try again.',
    retry: 'Try again',
    permissionTitle: 'You cannot approve recipes.',
    permissionDescription: 'Ask a workspace admin for the recipe approval permission.',
    tableLabel: 'Versions that wait for an approver',
    columnTitle: 'Recipe',
    columnType: 'Step',
    columnRequester: 'Requested by',
    columnRequestedAt: 'Requested',
    columnStatus: 'Status',
    columnActions: 'Actions',
    kindRecipe: 'Review',
    kindRelease: 'Release',
    approve: 'Approve',
    reject: 'Reject',
    release: 'Release',
    statusInReview: 'In review',
    statusApproved: 'Approved',
    versionPrefix: 'v',
    requesterUnknown: 'Team member',
    rejectTitle: 'Reject this version?',
    rejectReason: 'Reason',
    rejectCancel: 'Cancel',
    rejectConfirm: 'Reject',
    reasonRequired: 'Write a reason to reject the version.',
    actionFailed: 'The step could not be saved. Try again.',
    actionConflict: 'Someone changed this version. The list is updated.',
  },
  tr: {
    title: 'Onay kutusu',
    description: 'Onay veya yayın bekleyen tarif sürümleri.',
    loadingTitle: 'Yükleniyor…',
    emptyTitle: 'Onay bekleyen bir şey yok.',
    emptyDescription: 'Yeni inceleme istekleri burada görünür.',
    errorTitle: 'Onay kutusu yüklenemedi.',
    errorDescription: 'Bağlantıyı kontrol edip yeniden deneyin.',
    retry: 'Yeniden dene',
    permissionTitle: 'Tarif onaylama yetkiniz yok.',
    permissionDescription: 'Tarif onay yetkisi için çalışma alanı yöneticisine başvurun.',
    tableLabel: 'Onaylayıcı bekleyen sürümler',
    columnTitle: 'Tarif',
    columnType: 'Adım',
    columnRequester: 'İsteyen',
    columnRequestedAt: 'İstek tarihi',
    columnStatus: 'Durum',
    columnActions: 'İşlemler',
    kindRecipe: 'İnceleme',
    kindRelease: 'Yayın',
    approve: 'Onayla',
    reject: 'Reddet',
    release: 'Yayınla',
    statusInReview: 'İncelemede',
    statusApproved: 'Onaylandı',
    versionPrefix: 's',
    requesterUnknown: 'Ekip üyesi',
    rejectTitle: 'Bu sürüm reddedilsin mi?',
    rejectReason: 'Gerekçe',
    rejectCancel: 'Vazgeç',
    rejectConfirm: 'Reddet',
    reasonRequired: 'Sürümü reddetmek için bir gerekçe yazın.',
    actionFailed: 'Adım kaydedilemedi. Yeniden deneyin.',
    actionConflict: 'Bu sürümü başka biri değiştirdi. Liste güncellendi.',
  },
};

export function e20Text(locale: E20Locale = resolveLocale()): E20Text {
  return text[locale];
}
