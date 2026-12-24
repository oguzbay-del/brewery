import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { setSessionLocale } from '../../i18n/catalog';
import { SelectField } from './SelectField';

afterEach(() => {
  cleanup();
  setSessionLocale(null);
});

it.each([
  ['tr', 'Seçin'],
  ['en', 'Select an item'],
] as const)('shows the %s placeholder when no choice is made', (locale, placeholder) => {
  setSessionLocale(locale);
  render(<SelectField label="Water" options={[{ value: 'a', label: 'A' }]} />);
  expect(screen.getByRole('button', { name: /Water/ })).toHaveTextContent(placeholder);
});
