import { resolveLocale } from '../i18n/catalog';

export type WorkspaceSetupLocale = 'tr' | 'en';

export interface WorkspaceSetupText {
  title: string;
  intro: string;
  name: string;
  nameHint: string;
  modeLegend: string;
  modeHint: string;
  modeHome: string;
  modeHomeHint: string;
  modeBusiness: string;
  modeBusinessHint: string;
  country: string;
  regionLegend: string;
  regionHint: string;
  regionUs: string;
  regionUk: string;
  timeZone: string;
  create: string;
  creating: string;
  nameRequired: string;
  nameTooLong: string;
  invalid: string;
  limit: string;
  failed: string;
  created: string;
  equipmentTitle: string;
  equipmentHint: string;
  skip: string;
}

const text: Record<WorkspaceSetupLocale, WorkspaceSetupText> = {
  en: {
    title: 'Set up your workspace',
    intro: 'Your recipes and batches are kept in a workspace.',
    name: 'Workspace name',
    nameHint: 'For example: Home brewery',
    modeLegend: 'How do you brew?',
    modeHint: 'The interface becomes simpler for your choice.',
    modeHome: 'At home',
    modeHomeHint: 'Home mode · simple, smart defaults',
    modeBusiness: 'I have a brewery',
    modeBusinessHint: 'Business mode · many users, tanks, lots',
    country: 'Country',
    regionLegend: 'Data region',
    regionHint:
      'The data of the workspace stays in this region. The text of support requests is kept on GitHub in the United States.',
    regionUs: 'United States',
    regionUk: 'United Kingdom',
    timeZone: 'Time zone',
    create: 'Create workspace',
    creating: 'Creating…',
    nameRequired: 'Write a workspace name.',
    nameTooLong: 'The workspace name is too long.',
    invalid: 'The server did not accept these values. Check them and try again.',
    limit: 'You are a member of the maximum number of workspaces.',
    failed: 'The workspace could not be created. Try again.',
    created: 'The workspace is ready.',
    equipmentTitle: 'Your equipment',
    equipmentHint: 'Volumes and losses are calculated from it.',
    skip: 'Skip for now',
  },
  tr: {
    title: 'Çalışma alanını kur',
    intro: 'Tariflerin ve partilerin bir çalışma alanında saklanır.',
    name: 'Çalışma alanı adı',
    nameHint: 'Örneğin: Ev bira atölyem',
    modeLegend: 'Nasıl demliyorsun?',
    modeHint: 'Arayüz buna göre sadeleşir.',
    modeHome: 'Evde',
    modeHomeHint: 'Ev modu · sade, akıllı varsayılanlar',
    modeBusiness: 'Bira fabrikam var',
    modeBusinessHint: 'İşletme modu · çoklu kullanıcı, tanklar, lotlar',
    country: 'Ülke',
    regionLegend: 'Veri bölgesi',
    regionHint:
      'Çalışma alanının verisi bu bölgede kalır. Destek taleplerinin metni ABD’deki GitHub’da tutulur.',
    regionUs: 'ABD',
    regionUk: 'İngiltere',
    timeZone: 'Saat dilimi',
    create: 'Çalışma alanını oluştur',
    creating: 'Oluşturuluyor…',
    nameRequired: 'Çalışma alanına bir ad ver.',
    nameTooLong: 'Çalışma alanı adı çok uzun.',
    invalid: 'Sunucu bu değerleri kabul etmedi. Kontrol edip yeniden dene.',
    limit: 'Üye olabileceğin en fazla çalışma alanı sayısına ulaştın.',
    failed: 'Çalışma alanı oluşturulamadı. Yeniden dene.',
    created: 'Çalışma alanı hazır.',
    equipmentTitle: 'Ekipmanın',
    equipmentHint: 'Hacim ve kayıplar buna göre hesaplanır.',
    skip: 'Şimdilik atla',
  },
};

export function workspaceSetupText(
  locale: WorkspaceSetupLocale = resolveLocale(),
): WorkspaceSetupText {
  return text[locale];
}
