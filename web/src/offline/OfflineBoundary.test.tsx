// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setOpenBrewDay } from '../brew-return/presence';
import { OfflineBoundary } from './OfflineBoundary';

vi.mock('../i18n/useText', () => ({ useTranslate: () => (key: string) => key }));

function setOnline(online: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

afterEach(() => {
  cleanup();
  setOpenBrewDay(null);
  setOnline(true);
});

const renderBoundary = () =>
  render(
    <OfflineBoundary>
      <input aria-label="name" />
    </OfflineBoundary>,
  );

describe('OfflineBoundary', () => {
  it('covers the screen offline and keeps the typed input', () => {
    renderBoundary();
    const input = screen.getByRole<HTMLInputElement>('textbox');
    input.value = 'Pale Ale';
    setOnline(false);
    expect(screen.getByRole('heading', { name: 'ui.offline.title' })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    setOnline(true);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('Pale Ale');
  });

  it('does not mount a screen that opens without a connection', () => {
    renderBoundary();
    setOnline(false);
    act(() => {
      window.location.hash = '#/stock';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.queryByLabelText('name')).toBeNull();
    setOnline(true);
    expect(screen.getByRole('textbox')).toBeTruthy();
    window.location.hash = '';
  });

  it('keeps an open brew day visible under a notice', () => {
    setOpenBrewDay('b1');
    renderBoundary();
    setOnline(false);
    expect(screen.getByText('ui.offline.title')).toBeTruthy();
    expect(screen.getByRole('textbox')).toBeTruthy();
  });
});
