// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BREW_RETURN_POLL_MS, BrewReturnStrip } from './BrewReturnStrip';
import { setOpenBrewDay } from './presence';

const read = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ access: 'on' }));

vi.mock('./running', () => ({ readRunningBrewDay: read, formatRemaining: () => '12:40' }));
vi.mock('../workspace/useWorkspace', () => ({
  useWorkspace: () => ({ status: 'ready', workspaceId: 'w' }),
}));
vi.mock('../modules/ModulesProvider', () => ({ useModuleAccess: () => state.access }));
vi.mock('../i18n/useText', () => ({ useTranslate: () => (key: string) => key }));

const day = { batchId: 'b 1', stepName: 'Boil', number: 4, total: 7, endsAt: Date.now() + 1e6 };

function setVisibility(value: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

beforeEach(() => {
  state.access = 'on';
  read.mockReset().mockResolvedValue(day);
});

afterEach(() => {
  cleanup();
  setOpenBrewDay(null);
  setVisibility('visible');
  vi.useRealTimers();
});

describe('BrewReturnStrip', () => {
  it('links to the brew day with the step and the remaining time', async () => {
    render(<BrewReturnStrip />);
    const link = await screen.findByRole('link');
    expect(link.getAttribute('href')).toBe('#/batches/b%201/brew-day');
    expect(link.textContent).toContain('Boil');
    expect(link.textContent).toContain('ui.brew_return.time_left');
  });

  it('hides while that brew day is on the screen', async () => {
    render(<BrewReturnStrip />);
    await screen.findByRole('link');
    act(() => setOpenBrewDay('b 1'));
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('sends no request without the core module', () => {
    state.access = 'off';
    render(<BrewReturnStrip />);
    expect(read).not.toHaveBeenCalled();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('reads once a minute and stops while the tab is hidden', async () => {
    vi.useFakeTimers();
    render(<BrewReturnStrip />);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(read).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(BREW_RETURN_POLL_MS));
    expect(read).toHaveBeenCalledTimes(2);
    setVisibility('hidden');
    await act(() => vi.advanceTimersByTimeAsync(BREW_RETURN_POLL_MS * 3));
    expect(read).toHaveBeenCalledTimes(2);
    setVisibility('visible');
    expect(read).toHaveBeenCalledTimes(3);
  });
});
