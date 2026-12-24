import type { E42Text } from './E42Screen';

export interface AuditRouteText extends E42Text {
  allActions: string;
  apply: string;
  next: string;
  retry: string;
  reset: string;
  unknownActor: string;
  workspace: string;
  /** Names of the audit event codes (`AuditEvent` of the server). */
  actions: Record<string, string>;
}

const actionsEn: Record<string, string> = {
  'role.create': 'Role created',
  'role.update': 'Role changed',
  'role.delete': 'Role deleted',
  'role.permissions_set': 'Role permissions changed',
  'role.assign': 'Role assigned',
  'role.unassign': 'Role removed from member',
  'member.status_change': 'Member status changed',
  'member.remove': 'Member removed',
  'invitation.create': 'Invitation created',
  'invitation.revoke': 'Invitation revoked',
  'batch.closed_correction': 'Closed batch corrected',
  'recipe.approve': 'Recipe approval',
  'recipe.archive': 'Recipe archived',
  'record.delete': 'Record deleted',
  'record.restore': 'Record restored',
  'trash.restore': 'Restored from trash',
  'subscription.manual_adjust': 'Subscription corrected by hand',
  'entitlement.manual_adjust': 'Entitlement corrected by hand',
  'entitlement.change': 'Entitlement changed',
  'support.grant_change': 'Support access changed',
  'support.action': 'Support action',
  'login_method.add': 'Sign-in method added',
  'login_method.remove': 'Sign-in method removed',
  'passkey.change': 'Passkey changed',
  'session.revoke': 'Session closed',
  'device_key.renew': 'Device key renewed',
  'container.status_change': 'Keg status changed',
  'container.retire': 'Keg retired',
  'container.fill': 'Keg filled',
  'label.issue': 'Labels issued',
  'package_type.create': 'Package type created',
  'data.export': 'Data export requested',
  'account.delete': 'Account deletion',
  'oauth.grant': 'App access given',
  'oauth.grant_revoke': 'App access removed',
  'oauth.refresh_reuse': 'App access stopped: old token used again',
  'mcp.switch': 'AI assistant access switched',
  'workspace.mode_change': 'Workspace mode changed',
  'oauth.write': 'Record written by a connected app',
};

const actionsTr: Record<string, string> = {
  'role.create': 'Rol oluşturuldu',
  'role.update': 'Rol değiştirildi',
  'role.delete': 'Rol silindi',
  'role.permissions_set': 'Rol izinleri değiştirildi',
  'role.assign': 'Rol atandı',
  'role.unassign': 'Rol üyeden alındı',
  'member.status_change': 'Üye durumu değiştirildi',
  'member.remove': 'Üye çıkarıldı',
  'invitation.create': 'Davet oluşturuldu',
  'invitation.revoke': 'Davet iptal edildi',
  'batch.closed_correction': 'Kapalı parti düzeltildi',
  'recipe.approve': 'Tarif onayı',
  'recipe.archive': 'Tarif arşivlendi',
  'record.delete': 'Kayıt silindi',
  'record.restore': 'Kayıt geri alındı',
  'trash.restore': 'Çöp kutusundan geri alındı',
  'subscription.manual_adjust': 'Abonelik elle düzeltildi',
  'entitlement.manual_adjust': 'Kullanım hakkı elle düzeltildi',
  'entitlement.change': 'Kullanım hakkı değişti',
  'support.grant_change': 'Destek erişimi değiştirildi',
  'support.action': 'Destek işlemi',
  'login_method.add': 'Giriş yöntemi eklendi',
  'login_method.remove': 'Giriş yöntemi kaldırıldı',
  'passkey.change': 'Geçiş anahtarı değiştirildi',
  'session.revoke': 'Oturum kapatıldı',
  'device_key.renew': 'Cihaz anahtarı yenilendi',
  'container.status_change': 'Fıçı durumu değiştirildi',
  'container.retire': 'Fıçı emekliye ayrıldı',
  'container.fill': 'Fıçı dolduruldu',
  'label.issue': 'Etiket basıldı',
  'package_type.create': 'Ambalaj türü oluşturuldu',
  'data.export': 'Veri dışa aktarımı istendi',
  'account.delete': 'Hesap silme',
  'oauth.grant': 'Uygulama erişimi verildi',
  'oauth.grant_revoke': 'Uygulama erişimi kaldırıldı',
  'oauth.refresh_reuse': 'Uygulama erişimi kesildi: eski anahtar yeniden kullanıldı',
  'mcp.switch': 'Yapay zekâ asistanı erişimi açıldı veya kapatıldı',
  'workspace.mode_change': 'Çalışma alanı modu değiştirildi',
  'oauth.write': 'Bağlı uygulama kayıt yazdı',
};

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
    actions: actionsEn,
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
    actions: actionsTr,
  },
};

export function auditText(locale: 'tr' | 'en'): AuditRouteText {
  return text[locale];
}
