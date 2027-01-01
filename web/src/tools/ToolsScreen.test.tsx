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

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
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
  it('renders the concept groups and the engine tool groups with the refractometer selected', () => {
    render(<ToolsScreen />);

    expect(screen.getByRole('heading', { name: 'Araçlar' })).toBeTruthy();
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Refraktometre',
      'Hidrometre düzeltmesi',
      'Alkol',
      'Priming şekeri',
      'Fıçı basıncı',
      'Seyreltme',
      'Strike ve infüzyon',
      'Birim çevirici',
      'Fermantasyon',
      'Maya',
      'Su profili',
      'Malt',
      'Bal şarabı ve şarap',
      'Sensör kalibrasyonu',
      'Etiket ve maliyet',
    ]);
    expect(screen.getByRole('tab', { name: 'Refraktometre' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(readyCard('Fermantasyon öncesi')).toBeTruthy();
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

  it('posts the keg pressure tool with the contract field names', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ keg_pressure_bar: 0.83, priming_g: 0, engine_version: '0.1.0' }),
    );

    render(<ToolsScreen />);
    fireEvent.click(screen.getByRole('tab', { name: 'Fıçı basıncı' }));

    const card = readyCard('Hacim ve sıcaklıktan basınç');
    fireEvent.change(within(card).getByLabelText(/Hedef CO₂/), { target: { value: '2.4' } });
    fireEvent.change(within(card).getByLabelText(/Bira sıcaklığı/), { target: { value: '4' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Hesapla' }));

    expect(await within(card).findByText('0,83')).toBeTruthy();
    const call = fetchMock.mock.calls[0] as unknown[];
    expect(calledUrl(call)).toContain('/v1/workspaces/ws-1/tools/carbonation');
    expect(calledBody(call)).toEqual({ co2_volumes: 2.4, temp_c: 4, type: 'keg', volume_l: 0 });
    expect(within(card).getByText('Regülatör basıncı (bar)')).toBeTruthy();
    expect(within(card).queryByText(/Seçilen şeker/)).toBeNull();
  });

  it('posts the strike temperature and leaves an empty optional field out', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ strike_c: 72.6666 }));

    render(<ToolsScreen />);
    fireEvent.click(screen.getByRole('tab', { name: 'Strike ve infüzyon' }));

    const card = readyCard('Strike suyu sıcaklığı');
    fireEvent.change(within(card).getByLabelText(/Strike suyu/), { target: { value: '15' } });
    fireEvent.change(within(card).getByLabelText(/^Tahıl \(kg\)/), { target: { value: '5' } });
    fireEvent.change(within(card).getByLabelText(/Tahıl sıcaklığı/), { target: { value: '20' } });
    fireEvent.change(within(card).getByLabelText(/Hedef mash sıcaklığı/), {
      target: { value: '66' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Hesapla' }));

    expect(await within(card).findByText('72,6666')).toBeTruthy();
    const call = fetchMock.mock.calls[0] as unknown[];
    expect(calledUrl(call)).toContain('/v1/workspaces/ws-1/tools/strike-temp');
    expect(calledBody(call)).toEqual({ water_l: 15, grain_kg: 5, grain_c: 20, step_c: 66 });
  });

  it('posts keg priming with the select and checkbox values and shows warnings', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        sugar_g: 95,
        peak_bar: 1.0,
        co2_topup_bar: null,
        warnings: [{ code: 'dry_matter_unknown', point: null }],
      }),
    );

    render(<ToolsScreen />);
    fireEvent.click(screen.getByRole('tab', { name: 'Priming şekeri' }));

    const card = readyCard('Fıçıda doğal karbonasyon');
    const values: Array<[RegExp, string]> = [
      [/Hedef CO₂/, '2.4'],
      [/Bira hacmi/, '19'],
      [/Boşluk hacmi/, '1'],
      [/En yüksek fermantasyon/, '20'],
      [/Olgunlaştırma/, '20'],
      [/Servis sıcaklığı/, '4'],
    ];
    for (const [label, value] of values) {
      fireEvent.change(within(card).getByLabelText(label), { target: { value } });
    }
    fireEvent.change(within(card).getByLabelText('Şeker'), { target: { value: 'sucrose' } });
    fireEvent.click(within(card).getByLabelText(/süpürüldü/));
    fireEvent.click(within(card).getByRole('button', { name: 'Hesapla' }));

    expect(await within(card).findByText('Kuru madde bilinmiyor; 1,0 kabul edildi.')).toBeTruthy();
    const call = fetchMock.mock.calls[0] as unknown[];
    expect(calledUrl(call)).toContain('/v1/workspaces/ws-1/tools/keg-priming');
    expect(calledBody(call)).toEqual({
      co2_vol: 2.4,
      beer_l: 19,
      headspace_l: 1,
      fermentation_max_c: 20,
      conditioning_c: 20,
      serving_c: 4,
      sugar: 'sucrose',
      mode: 'full',
      purged: true,
    });
    expect(within(card).queryByText(/CO₂ tamamlama/)).toBeNull();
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

    const card = readyCard('Fermantasyon öncesi');
    fireEvent.change(within(card).getByLabelText(/Brix/), {
      target: { value: '12' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Hesapla' }));

    expect(await screen.findByText('Bu alan geçersiz.')).toBeTruthy();
  });

  it('shows the result returned by the API', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ og_sg: 1.048, source: 'engine' }));

    render(<ToolsScreen />);

    const card = readyCard('Fermantasyon öncesi');
    fireEvent.change(within(card).getByLabelText(/Brix/), {
      target: { value: '12' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Hesapla' }));

    expect(await screen.findByText('1,048')).toBeTruthy();
    expect(screen.getByText('OG (SG)')).toBeTruthy();
    expect(screen.queryByText('engine')).toBeNull();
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

    const card = readyCard('Fermantasyon öncesi');
    fireEvent.change(within(card).getByLabelText(/Brix/), {
      target: { value: '12' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Hesapla' }));

    expect(await within(card).findByRole('button', { name: 'Hesaplanıyor…' })).toBeTruthy();

    await waitFor(() => expect(resolveFetch).toBeDefined());
    resolveFetch?.(jsonResponse({ og_sg: 1.048 }));

    expect(await screen.findByText('1,048')).toBeTruthy();
  });
});
