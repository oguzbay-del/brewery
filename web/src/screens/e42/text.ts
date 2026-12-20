import type { E42Text } from './E42Screen';

export interface AuditRouteText extends E42Text {
  allActions: string;
  apply: string;
  next: string;
  retry: string;
  reset: string;
  unknownActor: string;
  workspace: string;
}

const text: Record<'tr' | 'en', AuditRouteText> = {
  en: {
    title: 'Audit log',
    tableLabel: 'Audit entries',
    columns: {
      occurredAt: 'Time',
      actor: 'Actor',
      action: 'Action',
      target: 'Resource',
      outcome: 'Summary',
    },
    filters: { actorLabel: 'Actor ID', actorPlaceholder: 'User UUID', actionLabel: 'Action' },
    loading: { title: 'Loading audit entries…' },
    empty: { title: 'No audit entries found.' },
    error: { title: 'Audit entries could not be loaded.' },
    permission: { title: 'You do not have permission to view the audit log.' },
    allActions: 'All actions',
    apply: 'Apply filters',
    next: 'Next page',
    retry: 'Try again',
    reset: 'Clear filters',
    unknownActor: 'Actor name not shown',
    workspace: 'Select a workspace to view the audit log.',
  },
  tr: {
    title: 'Denetim kaydı',
    tableLabel: 'Denetim kayıtları',
    columns: {
      occurredAt: 'Zaman',
      actor: 'Kullanıcı',
      action: 'İşlem',
      target: 'Kaynak',
      outcome: 'Özet',
    },
    filters: {
      actorLabel: 'Kullanıcı kimliği',
      actorPlaceholder: 'Kullanıcı UUID',
      actionLabel: 'İşlem',
    },
    loading: { title: 'Denetim kayıtları yükleniyor…' },
    empty: { title: 'Denetim kaydı bulunamadı.' },
    error: { title: 'Denetim kayıtları yüklenemedi.' },
    permission: { title: 'Denetim kaydını görme yetkiniz yok.' },
    allActions: 'Tüm işlemler',
    apply: 'Filtreleri uygula',
    next: 'Sonraki sayfa',
    retry: 'Tekrar dene',
    reset: 'Filtreleri temizle',
    unknownActor: 'Kullanıcı adı gösterilmiyor',
    workspace: 'Denetim kaydını görmek için bir çalışma alanı seçin.',
  },
};

export function auditText(locale: 'tr' | 'en'): AuditRouteText {
  return text[locale];
}
