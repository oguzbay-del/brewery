import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const { workspaceState } = vi.hoisted(() => ({
  workspaceState: {
    value: { workspaceId: 'ws-1' } as Record<string, unknown>,
  },
}));

vi.mock('../workspace/useWorkspace', () => ({
  useWorkspace: () => workspaceState.value,
}));

vi.mock('../i18n/catalog', () => ({
  resolveLocale: () => 'tr',
}));

import { ToolsScreen } from './ToolsScreen';

let fetchMock: ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200): Response {
  const response = {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' } as unknown as Headers,
    json: async () => body,
    text: async () => JSON.stringify(body),
    clone: () => response,
  } as unknown as Response;
  return response;
}

function calledUrl(call: unknown[]): string {
  const input = call[0];

  if (typeof input === 'string') {
    return input;
  }

  if (input instanceof URL) {
    return input.toString();
  }

  if (input && typeof input === 'object' && 'url' in input) {
    return String((input as { url: unknown }).url);
  }

  return String(input);
}

function calledBody(call: unknown[]): unknown {
  const init = call[1] as RequestInit | undefined;
  return init?.body ? JSON.parse(String(init.body)) : undefined;
}

function readyCard(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

function tabAt(index: number): HTMLElement {
  const tab = screen.getAllByRole('tab')[index];
  if (!tab) {
    throw new Error(`No tab at index ${index}`);
  }
  return tab;
}

beforeEach(() => {
  workspaceState.value = { workspaceId: 'ws-1' };
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ToolsScreen', () => {
  it('renders the four groups with the refractometer selected', () => {
    render(<ToolsScreen />);

    expect(screen.getByRole('heading', { name: 'Araçlar' })).toBeTruthy();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    expect(screen.getByRole('tab', { name: 'Refraktometre' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(readyCard('Fermantasyonsuz refraktometre')).toBeTruthy();
  });

  it('shows the empty state when no workspace is selected', () => {
    workspaceState.value = { workspaceId: null };

    render(<ToolsScreen />);

    expect(screen.getByText('Araçları kullanmak için bir çalışma alanı seçin.')).toBeTruthy();
  });

  it('shows the loading state while the workspace is loading', () => {
    workspaceState.value = { workspaceId: 'ws-1', isLoading: true };

    render(<ToolsScreen />);

    expect(screen.getByText('Yükleniyor…')).toBeTruthy();
  });

  it('shows an error state when the workspace fails to load', () => {
    workspaceState.value = { status: 'error' };

    render(<ToolsScreen />);

    expect(screen.getByRole('alert').textContent).toBe('Çalışma alanı yüklenemedi');
  });

  it('moves tab selection and focus with the keyboard', () => {
    render(<ToolsScreen />);

    tabAt(0).focus();
    fireEvent.keyDown(tabAt(0), { key: 'ArrowRight' });

    expect(tabAt(1).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tabAt(1));
  });

  it('posts the carbonation tool with the right URL and body', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ volumes_co2: 2.4 }));

    render(<ToolsScreen />);
    fireEvent.click(screen.getByRole('tab', { name: 'Karbonasyon' }));

    const card = readyCard('Karbonasyon');
    fireEvent.change(within(card).getByLabelText(/Sıcaklık/), {
      target: { value: '18' },
    });
    fireEvent.change(within(card).getByLabelText(/Basınç/), {
      target: { value: '150' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Hesapla' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const call = fetchMock.mock.calls[0] as unknown[];
    expect(calledUrl(call)).toContain('/v1/workspaces/ws-1/tools/carbonation');
    expect(calledBody(call)).toEqual({
      temperature_c: 18,
      pressure_kpa: 150,
    });
  });

  it('shows a field error from a 422 problem+json response', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          code: 'validation_failed',
          title: 'Validation',
          status: 422,
          errors: [{ field: '/brix', code: 'out_of_range' }],
        },
        422,
      ),
    );

    render(<ToolsScreen />);

    const card = readyCard('Fermantasyonsuz refraktometre');
    fireEvent.change(within(card).getByLabelText(/Brix/), {
      target: { value: '12' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Hesapla' }));

    expect(await screen.findByText('Bu alan geçersiz.')).toBeTruthy();
  });

  it('shows the result returned by the API', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ specific_gravity: 1.048 }));

    render(<ToolsScreen />);

    const card = readyCard('Fermantasyonsuz refraktometre');
    fireEvent.change(within(card).getByLabelText(/Brix/), {
      target: { value: '12' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Hesapla' }));

    expect(await screen.findByText('1.048')).toBeTruthy();
    expect(screen.getByText('specific gravity')).toBeTruthy();
  });

  it('shows a submitting state while the request is pending', async () => {
    let resolveFetch: ((response: Response) => void) | undefined;
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    render(<ToolsScreen />);

    const card = readyCard('Fermantasyonsuz refraktometre');
    fireEvent.change(within(card).getByLabelText(/Brix/), {
      target: { value: '12' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Hesapla' }));

    expect(await within(card).findByRole('button', { name: 'Hesaplanıyor…' })).toBeTruthy();

    await waitFor(() => expect(resolveFetch).toBeDefined());
    resolveFetch?.(jsonResponse({ specific_gravity: 1.048 }));

    expect(await screen.findByText('1.048')).toBeTruthy();
  });
});
