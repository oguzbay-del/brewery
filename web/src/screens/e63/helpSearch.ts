import {
  HELP_ARTICLES,
  type HelpArticle,
} from '../../../../sozlesme/istemci/typescript/src/yardim';

export type { HelpArticle };

/**
 * The help articles of E63. The text comes with the client: `sozlesme/yardim/yardim.json` is the
 * source for the web and for iOS. The server has no help search.
 */
export function helpArticles(locale: 'tr' | 'en'): readonly HelpArticle[] {
  return HELP_ARTICLES[locale];
}

/**
 * Text without case and accents. All forms of the letter i (`I`, `İ`, `ı`, `i`) become `i`, so
 * `IBU`, `ıbu` and `ibu` are equal in Turkish and in English. iOS has the same rule
 * (`HelpSearch.swift`).
 */
export function foldText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ı', 'i');
}

function matches(words: readonly string[], text: string): boolean {
  const content = foldText(text);
  return words.every((word) => content.includes(word));
}

/** The articles that have each word of the query. A match in the title comes first. */
export function searchHelp(query: string, articles: readonly HelpArticle[]): HelpArticle[] {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  const found = articles.filter((article) =>
    matches(words, [article.title, ...article.keywords, ...article.body].join('\n')),
  );
  return [
    ...found.filter((article) => matches(words, article.title)),
    ...found.filter((article) => !matches(words, article.title)),
  ];
}
