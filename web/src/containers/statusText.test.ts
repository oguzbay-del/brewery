import { describe, expect, it } from 'vitest';
import { CONTAINER_STATUSES } from './api';
import { getTextKeys, translate } from '../i18n/catalog';

const LOCALES = ['tr', 'en'] as const;

describe('container status text', () => {
  for (const locale of LOCALES) {
    it(`has a text for each container status (${locale})`, () => {
      const keys = new Set(getTextKeys(locale));

      for (const status of CONTAINER_STATUSES) {
        const key = `ui.containers.status_${status}`;
        expect(keys.has(key), `missing key ${key} in ${locale}`).toBe(true);

        const text = translate(key, locale);
        expect(text, `key ${key} is unchanged in ${locale}`).not.toBe(key);
        expect(text.trim(), `key ${key} is empty in ${locale}`).not.toBe('');
      }
    });
  }
});
