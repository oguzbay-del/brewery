export type Locale = 'tr' | 'en';

interface CatalogEntry {
  readonly tr: string;
  readonly en: string;
}

export const messages = {
  'app.title': { tr: 'GRISTORA Destek Paneli', en: 'GRISTORA Support Panel' },
  'app.subtitle': {
    tr: 'Müşteri hesapları ve çalışma alanları için dahili destek görünümü.',
    en: 'Internal support view for customer accounts and workspaces.',
  },
  'app.footer': {
    tr: 'Yalnızca okuma ve denetimli destek işlemleri. Müşteri içeriği düzenlenmez.',
    en: 'Read-only and audited support actions only. Customer content is never edited.',
  },
  'locale.label': { tr: 'Dil', en: 'Language' },
  'locale.tr': { tr: 'Türkçe', en: 'Turkish' },
  'locale.en': { tr: 'İngilizce', en: 'English' },
  'search.title': {
    tr: 'Hesap ve çalışma alanı arama',
    en: 'Account and workspace search',
  },
  'search.description': {
    tr: 'Takma ad, çalışma alanı kimliği veya destek talep numarasıyla arayın.',
    en: 'Search by pseudonym, workspace id, or support request number.',
  },
  'search.queryLabel': { tr: 'Arama', en: 'Search query' },
  'search.queryPlaceholder': {
    tr: 'Takma ad, kimlik veya talep numarası',
    en: 'Pseudonym, id, or request number',
  },
  'search.submit': { tr: 'Ara', en: 'Search' },
  'search.loading': {
    tr: 'Çalışma alanları aranıyor…',
    en: 'Searching workspaces…',
  },
  'search.resultsLabel': {
    tr: 'Çalışma alanı sonuçları',
    en: 'Workspace results',
  },
  'search.emptyTitle': {
    tr: 'Eşleşen çalışma alanı yok',
    en: 'No matching workspace',
  },
  'search.emptyDescription': {
    tr: 'Farklı bir takma ad, kimlik veya talep numarası deneyin.',
    en: 'Try another pseudonym, id, or request number.',
  },
  'search.openSummary': { tr: 'Özeti aç', en: 'Open summary' },
  'search.pseudonym': { tr: 'Takma ad', en: 'Pseudonym' },
  'search.workspaceId': { tr: 'Çalışma alanı kimliği', en: 'Workspace id' },
  'search.mode': { tr: 'Mod', en: 'Mode' },
  'search.region': { tr: 'Bölge', en: 'Region' },
  'search.createdAt': { tr: 'Oluşturulma', en: 'Created' },
  'summary.title': { tr: 'Çalışma alanı özeti', en: 'Workspace summary' },
  'summary.description': {
    tr: 'Abonelik, kullanıcı ve erişim bilgileri.',
    en: 'Subscription, user, and access information.',
  },
  'summary.backToSearch': { tr: 'Aramaya dön', en: 'Back to search' },
  'summary.workspaceContext': { tr: '{name} ({id})', en: '{name} ({id})' },
  'summary.reasonLabel': { tr: 'İşlem nedeni', en: 'Reason for this action' },
  'summary.reasonPlaceholder': {
    tr: 'Bu özeti neden görüntülüyorsunuz?',
    en: 'Why are you viewing this summary?',
  },
  'summary.load': { tr: 'Özeti yükle', en: 'Load summary' },
  'summary.loading': { tr: 'Özet yükleniyor…', en: 'Loading summary…' },
  'summary.workspaceHeading': { tr: 'Çalışma alanı', en: 'Workspace' },
  'summary.name': { tr: 'Ad', en: 'Name' },
  'summary.id': { tr: 'Kimlik', en: 'Id' },
  'summary.mode': { tr: 'Mod', en: 'Mode' },
  'summary.region': { tr: 'Bölge', en: 'Region' },
  'summary.country': { tr: 'Ülke', en: 'Country' },
  'summary.createdAt': { tr: 'Oluşturulma', en: 'Created' },
  'summary.members': { tr: 'Aktif üye', en: 'Active members' },
  'summary.openRequests': {
    tr: 'Açık destek talebi',
    en: 'Open support requests',
  },
  'summary.accessHeading': { tr: 'Erişim', en: 'Access' },
  'summary.readOnly': { tr: 'Salt okunur', en: 'Read-only' },
  'summary.validUntil': { tr: 'Geçerlilik sonu', en: 'Valid until' },
  'summary.trialEndsAt': { tr: 'Deneme bitişi', en: 'Trial ends at' },
  'summary.grantActive': {
    tr: 'Destek erişimi açık',
    en: 'Support grant active',
  },
  'summary.subscriptionsHeading': { tr: 'Abonelikler', en: 'Subscriptions' },
  'summary.subscriptionsEmpty': { tr: 'Abonelik yok', en: 'No subscriptions' },
  'summary.source': { tr: 'Kaynak', en: 'Source' },
  'summary.productKey': { tr: 'Ürün anahtarı', en: 'Product key' },
  'summary.status': { tr: 'Durum', en: 'Status' },
  'summary.periodEndsAt': { tr: 'Dönem sonu', en: 'Period ends at' },
  'summary.sessionsDevicesHeading': {
    tr: 'Oturumlar ve cihazlar',
    en: 'Sessions and devices',
  },
  'summary.sessionsDevicesNotIncluded': {
    tr: 'Özet yanıtı oturum veya cihaz listesi içermez.',
    en: 'The summary answer does not include a session or device list.',
  },
  'summary.readOnlyNote': {
    tr: 'Bu ekran yalnızca okur; müşteri içeriğini düzenlemez.',
    en: 'This screen only reads; it never edits customer content.',
  },
  'validation.queryRequired': {
    tr: 'Arama metni gerekli.',
    en: 'A search query is required.',
  },
  'validation.queryTooLong': {
    tr: 'Arama metni en fazla 100 karakter olabilir.',
    en: 'The search query can be at most 100 characters.',
  },
  'validation.reasonRequired': {
    tr: 'Her işlem için bir neden gerekli.',
    en: 'A reason is required for every action.',
  },
  'validation.reasonTooLong': {
    tr: 'Neden en fazla 500 karakter olabilir.',
    en: 'The reason can be at most 500 characters.',
  },
  'common.yes': { tr: 'Evet', en: 'Yes' },
  'common.no': { tr: 'Hayır', en: 'No' },
  'common.notAvailable': { tr: '—', en: '—' },
  'common.retry': { tr: 'Yeniden dene', en: 'Retry' },
  'error.unauthorized.title': {
    tr: 'Destek oturumu doğrulanamadı',
    en: 'Staff sign-in required',
  },
  'error.unauthorized.description': {
    tr: 'Ters vekil sunucu geçerli bir personel kimliği iletmedi. Şirket hesabınızla oturum açıp yeniden deneyin.',
    en: 'The reverse proxy did not pass a valid staff identity. Sign in with your company account and try again.',
  },
  'error.forbidden.title': {
    tr: 'Destek erişimi gerekli',
    en: 'Staff access required',
  },
  'error.forbidden.description': {
    tr: 'Bu hesap etkin bir destek personeli değil veya bu işlem için yetkili değil.',
    en: 'This account is not an active staff member or is not allowed to perform this action.',
  },
  'error.unavailable.title': {
    tr: 'Destek paneli kullanılamıyor',
    en: 'Support panel unavailable',
  },
  'error.unavailable.description': {
    tr: 'Sunucuda destek paneli yapılandırılmamış. Yöneticiye haber verin.',
    en: 'The support panel is not configured on the server. Contact an administrator.',
  },
  'error.generic.title': {
    tr: 'İşlem tamamlanamadı',
    en: 'The action could not be completed',
  },
  'error.generic.description': {
    tr: 'HTTP {status} ({code}). İstek kimliği: {requestId}',
    en: 'HTTP {status} ({code}). Request id: {requestId}',
  },
  'error.network.title': {
    tr: 'Sunucuya ulaşılamadı',
    en: 'Could not reach the server',
  },
  'error.network.description': {
    tr: 'Bağlantıyı kontrol edip yeniden deneyin.',
    en: 'Check the connection and try again.',
  },
} as const satisfies Record<string, CatalogEntry>;

export type MessageKey = keyof typeof messages;

export function translate(
  locale: Locale,
  key: MessageKey,
  vars?: Readonly<Record<string, string | number>>,
): string {
  const template = messages[key][locale];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match: string, name: string) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}
