import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../i18n/locale';
import { ThemeProvider } from '../shell/ThemeProvider';
import { DisplaySettings } from './DisplaySettings';

beforeEach(() => {
  localStorage.clear();
  setLocale('en');
});

afterEach(() => cleanup());

describe('DisplaySettings', () => {
  it('changes the theme and the language', () => {
    render(
      <ThemeProvider>
        <DisplaySettings />
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Theme$/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');

    fireEvent.click(screen.getByRole('button', { name: /Language$/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Türkçe' }));
    expect(localStorage.getItem('demleme.locale')).toBe('tr');
  });

  it('shows nothing without a theme provider', () => {
    const { container } = render(<DisplaySettings />);

    expect(container).toBeEmptyDOMElement();
  });
});
