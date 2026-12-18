import { useCallback } from 'react';
import { translate, type TextKey, type TextParams } from './catalog';
import { useLocale } from './locale';

export { useLocale };

export function useText(key: TextKey, params: TextParams = {}): string {
  return translate(key, useLocale(), params);
}

/** Returns a translate function for keys that are built at run time (for example a status). */
export function useTranslate(): (key: string, params?: TextParams) => string {
  const locale = useLocale();
  return useCallback((key, params = {}) => translate(key, locale, params), [locale]);
}
