import { describe, expect, it } from 'vitest';
import { foldText, helpArticles, searchHelp } from './helpSearch';

const ids = (query: string, locale: 'tr' | 'en') =>
  searchHelp(query, helpArticles(locale)).map((article) => article.id);

describe('help search', () => {
  it('has the same articles in both languages', () => {
    const tr = helpArticles('tr');
    expect(tr.length).toBeGreaterThan(0);
    expect(tr.map((article) => article.id)).toEqual(helpArticles('en').map(({ id }) => id));
  });

  it('gives all articles in their order for an empty query', () => {
    expect(searchHelp('  ', helpArticles('tr'))).toEqual(helpArticles('tr'));
  });

  it.each(['IBU', 'ıbu', 'ibu', 'İBU'])(
    'treats the forms of the letter i as equal: %s',
    (query) => {
      expect(ids(query, 'tr')[0]).toBe('ibu-calculation');
      expect(ids(query, 'en')[0]).toBe('ibu-calculation');
    },
  );

  it.each(['ŞERBETÇİOTU', 'serbetciotu', 'şerbetçiotu'])(
    'ignores accents and case: %s',
    (query) => {
      expect(ids(query, 'tr')).toContain('ibu-calculation');
    },
  );

  it('needs each word of the query', () => {
    expect(ids('destek erişim 72', 'tr')[0]).toBe('support-access');
    expect(ids('support xylophone', 'en')).toEqual([]);
  });

  it('puts a match in the title first', () => {
    expect(ids('delete', 'en').slice(0, 2)).toEqual(['recently-deleted', 'delete-account']);
  });

  it('folds Turkish letters', () => {
    expect(foldText('IŞIK ığdır ĞÜŞÖÇİ')).toBe('isik igdir gusoci');
  });
});
