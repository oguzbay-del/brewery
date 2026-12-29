import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { setSessionLocale } from '../../i18n/catalog';
import { getCalculationExplanation, type CalculationExplanation } from './api';
import { E51Route } from './E51Route';
import { e51Text } from './text';

vi.mock('./api');

const get = vi.mocked(getCalculationExplanation);
const text = e51Text('en');

function result(source: 'stored' | 'engine', value: number): CalculationExplanation {
  return {
    source,
    engine_version: '0.1.0',
    schema_version: 1,
    metrics: [{ metric: 'ibu', value, unit: 'IBU', precision: 1, inputs: [] }],
  };
}

describe('E51Route', () => {
  beforeEach(() => {
    get.mockReset();
    setSessionLocale('en');
  });
  afterEach(() => {
    cleanup();
    setSessionLocale(null);
  });

  it('shows loading and the server value and source', async () => {
    get.mockResolvedValueOnce(result('stored', 38));
    render(<E51Route workspaceId="w" versionId="v" metric="ibu" />);
    expect(screen.getByRole('status')).toHaveTextContent(text.loading);
    expect(await screen.findByRole('heading', { name: 'ibu = 38\u00a0IBU' })).toBeVisible();
    expect(
      screen.getByText('Source: Saved result · Schema v1 · Calculation engine 0.1.0'),
    ).toBeVisible();
    expect(get).toHaveBeenCalledExactlyOnceWith('w', 'v', 'ibu', expect.any(AbortSignal));
  });

  it.each([
    ['stored', 'Kayıtlı sonuç'],
    ['engine', 'Motorun hesapladığı sonuç'],
  ] as const)(
    'localizes the %s source in Turkish without changing the result',
    async (source, label) => {
      setSessionLocale('tr');
      get.mockResolvedValueOnce(result(source, 38));
      render(<E51Route workspaceId="w" versionId="v" />);
      expect(await screen.findByRole('heading', { name: 'ibu = 38\u00a0IBU' })).toBeVisible();
      expect(screen.getByText(`Kaynak: ${label} · Şema v1 · Hesaplama motoru 0.1.0`)).toBeVisible();
      expect(screen.getByText('Hassasiyet: 1')).toBeVisible();
      expect(screen.getByText('Bu yanıtta formül adı ve girdiler yer almıyor.')).toBeVisible();
    },
  );

  it('shows an unknown source without misidentifying a new server value', async () => {
    get.mockResolvedValueOnce({ ...result('stored', 38), source: 'future-source' });
    render(<E51Route workspaceId="w" versionId="v" />);
    expect(await screen.findByRole('heading', { name: 'ibu = 38\u00a0IBU' })).toBeVisible();
    expect(
      screen.getByText('Source: Unknown · Schema v1 · Calculation engine 0.1.0'),
    ).toBeVisible();
  });

  it('shows an empty state for a server response with no metrics', async () => {
    get.mockResolvedValueOnce({ ...result('engine', 38), metrics: [] });
    render(<E51Route workspaceId="w" versionId="v" />);
    expect(await screen.findByText(text.empty)).toBeVisible();
  });

  it('retries a failed request with the same context', async () => {
    get.mockRejectedValueOnce(new ApiError(500, null)).mockResolvedValueOnce(result('engine', 21));
    render(<E51Route workspaceId="w" versionId="v" />);
    expect(await screen.findByText(text.failed)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByRole('heading', { name: 'ibu = 21\u00a0IBU' })).toBeVisible();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('shows permission denial without a retry action', async () => {
    get.mockRejectedValueOnce(new ApiError(403, null));
    render(<E51Route workspaceId="w" versionId="v" />);
    expect(await screen.findByText(text.forbidden)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.retry })).not.toBeInTheDocument();
  });

  it('clears old results immediately and ignores a late response after the context changes', async () => {
    let finishOld!: (value: CalculationExplanation) => void;
    get
      .mockResolvedValueOnce(result('stored', 38))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finishOld = resolve;
        }),
      )
      .mockResolvedValueOnce(result('engine', 21));
    const { rerender } = render(<E51Route workspaceId="w" versionId="v1" />);
    expect(await screen.findByRole('heading', { name: 'ibu = 38\u00a0IBU' })).toBeVisible();
    rerender(<E51Route workspaceId="w" versionId="obsolete" />);
    expect(screen.getByText(text.loading)).toBeVisible();
    expect(screen.queryByText('ibu = 38 IBU')).not.toBeInTheDocument();
    rerender(<E51Route workspaceId="other" versionId="v2" />);
    expect(await screen.findByRole('heading', { name: 'ibu = 21\u00a0IBU' })).toBeVisible();
    expect(get.mock.calls[1]?.[3]?.aborted).toBe(true);
    await act(async () => {
      finishOld(result('stored', 99));
    });
    expect(screen.getByRole('heading', { name: 'ibu = 21\u00a0IBU' })).toBeVisible();
    expect(screen.queryByText('ibu = 99 IBU')).not.toBeInTheDocument();
  });
});
