import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { LOCALE_STORAGE_KEY } from '../i18n/catalog';
import { ScreenTip } from './ScreenTip';

describe('ScreenTip', () => {
  afterEach(() => localStorage.clear());

  it('stays closed after the user closes it', () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'tr');
    const first = render(<ScreenTip id="water-mash-ph" />);
    fireEvent.click(screen.getByRole('button', { name: 'Anladım' }));
    expect(screen.queryByText('İpucu')).not.toBeInTheDocument();
    expect(document.activeElement).not.toBe(document.body);
    first.unmount();

    render(<ScreenTip id="water-mash-ph" />);
    expect(screen.queryByText('İpucu')).not.toBeInTheDocument();
  });

  it('keeps the other tips open and uses the saved language', () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    localStorage.setItem('demleme.tip.water-mash-ph.closed', '1');
    render(<ScreenTip id="import-matches" />);
    expect(screen.getByText('Tip')).toBeVisible();
  });
});
