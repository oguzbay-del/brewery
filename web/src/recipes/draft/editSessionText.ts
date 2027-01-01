import type { Locale } from '../../i18n/catalog';

interface EditSessionText {
  held: string;
  heldHint: string;
  takeOver: string;
  field: string;
  yours: string;
  theirs: string;
  empty: string;
  differences: string;
  sections: Record<string, string>;
}

const texts: Record<Locale, EditSessionText> = {
  en: {
    held: 'Another user is editing this recipe',
    heldHint: 'You can read the recipe. Take over to change it.',
    takeOver: 'Take over',
    field: 'Field',
    yours: 'Your value',
    theirs: 'Current value',
    empty: 'Empty',
    differences: 'Differences from the current draft',
    sections: {
      fermentables: 'Fermentables',
      hops: 'Hops',
      yeasts: 'Yeast',
      miscs: 'Other ingredients',
      water_additions: 'Water additions',
      mash_snapshot: 'Mash profile',
      fermentation_snapshot: 'Fermentation profile',
    },
  },
  tr: {
    held: 'Bu tarifi şu anda başka bir kullanıcı düzenliyor',
    heldHint: 'Tarifi okuyabilirsiniz. Değiştirmek için düzenlemeyi devralın.',
    takeOver: 'Devral',
    field: 'Alan',
    yours: 'Sizin değeriniz',
    theirs: 'Güncel değer',
    empty: 'Boş',
    differences: 'Güncel taslaktan farklar',
    sections: {
      fermentables: 'Malt ve şekerler',
      hops: 'Şerbetçiotu',
      yeasts: 'Maya',
      miscs: 'Diğer malzemeler',
      water_additions: 'Su katkıları',
      mash_snapshot: 'Mash profili',
      fermentation_snapshot: 'Fermantasyon profili',
    },
  },
};

export const editSessionText = (locale: Locale): EditSessionText => texts[locale];
