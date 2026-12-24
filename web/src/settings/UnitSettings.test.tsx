import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { translate } from '../i18n/catalog';
import { getLocale } from '../i18n/locale';
import { UnitSettings } from './UnitSettings';

const mocks = vi.hoisted(() => ({
  apiFetchResponse: vi.fn(),
  workspace: { status: 'ready', workspaceId: 'ws 1' } as Record<string, unknown>,
}));
vi.mock('../api/client', () => ({ apiFetchResponse: mocks.apiFetchResponse }));
vi.mock('../workspace/useWorkspace', () => ({ useWorkspace: () => mocks.workspace }));

const t = (key: string) => translate(`ui.unit_settings.${key}`, getLocale());
const path = '/v1/workspaces/ws%201/me/settings';

function answer(settings: Record<string, string | null>, version: number): Response {
  return new Response(JSON.stringify({ settings, version, updated_at: null }), {
    headers: { ETag: `"${version}"` },
  });
}

function select(field: string): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(t(field).replace(/[()]/g, '.')) });
}

async function choose(field: string, option: string) {
  fireEvent.click(select(field));
  fireEvent.click(await screen.findByRole('option', { name: t(option) }));
}

beforeEach(() => {
  mocks.apiFetchResponse.mockReset();
  mocks.workspace = { status: 'ready', workspaceId: 'ws 1' };
});
afterEach(() => cleanup());

describe('UnitSettings', () => {
  it('loads four fields and shows a null value as the region default', async () => {
    mocks.apiFetchResponse.mockResolvedValue(answer({ unit_system: 'us' }, 2));
    render(<UnitSettings />);
    await screen.findByRole('heading', { name: t('title') });
    await waitFor(() => expect(select('unit_system')).toBeInTheDocument());
    expect(select('unit_system')).toHaveTextContent(t('us'));
    for (const field of ['temperature_unit', 'gravity_unit', 'color_unit']) {
      expect(select(field)).toHaveTextContent(t('region_default'));
    }
    expect(mocks.apiFetchResponse).toHaveBeenCalledWith(path, { signal: expect.any(AbortSignal) });
  });

  it('patches only the changed field with the ETag, and sends null for the default', async () => {
    mocks.apiFetchResponse
      .mockResolvedValueOnce(answer({}, 0))
      .mockResolvedValueOnce(answer({ gravity_unit: 'plato' }, 1))
      .mockResolvedValueOnce(answer({ gravity_unit: null }, 2));
    render(<UnitSettings />);
    await screen.findByRole('heading', { name: t('title') });
    await waitFor(() => expect(select('gravity_unit')).toBeInTheDocument());
    await choose('gravity_unit', 'plato');
    expect(await screen.findByText(t('saved'))).toBeInTheDocument();
    expect(mocks.apiFetchResponse).toHaveBeenLastCalledWith(path, {
      method: 'PATCH',
      body: { gravity_unit: 'plato' },
      contentType: 'application/merge-patch+json',
      ifMatch: '"0"',
      signal: expect.any(AbortSignal),
    });
    await choose('gravity_unit', 'region_default');
    await waitFor(() => expect(mocks.apiFetchResponse).toHaveBeenCalledTimes(3));
    expect(mocks.apiFetchResponse.mock.calls[2]?.[1]).toMatchObject({
      body: { gravity_unit: null },
      ifMatch: '"1"',
    });
  });

  it('loads the values again after a 412 answer', async () => {
    mocks.apiFetchResponse
      .mockResolvedValueOnce(answer({}, 1))
      .mockRejectedValueOnce(new ApiError(412, null))
      .mockResolvedValueOnce(answer({ color_unit: 'ebc' }, 2));
    render(<UnitSettings />);
    await waitFor(() => expect(select('color_unit')).toBeInTheDocument());
    await choose('color_unit', 'srm');
    expect(await screen.findByText(t('changed_elsewhere'))).toBeInTheDocument();
    await waitFor(() => expect(select('color_unit')).toHaveTextContent(t('ebc')));
    expect(mocks.apiFetchResponse).toHaveBeenCalledTimes(3);
  });

  it('shows an error with a retry, and keeps the value when a save fails', async () => {
    mocks.apiFetchResponse
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(answer({}, 0))
      .mockRejectedValueOnce(new ApiError(500, null));
    render(<UnitSettings />);
    fireEvent.click(await screen.findByRole('button', { name: t('retry') }));
    await waitFor(() => expect(select('unit_system')).toBeInTheDocument());
    await choose('unit_system', 'imperial');
    expect(await screen.findByRole('alert')).toHaveTextContent(t('save_failed'));
    expect(select('unit_system')).toHaveTextContent(t('region_default'));
  });

  it('shows the no permission state for a 403 answer', async () => {
    mocks.apiFetchResponse.mockRejectedValue(new ApiError(403, null));
    render(<UnitSettings />);
    expect(await screen.findByText(t('denied'))).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows nothing and asks nothing without a workspace', () => {
    mocks.workspace = { status: 'empty' };
    const view = render(<UnitSettings />);
    expect(view.container).toBeEmptyDOMElement();
    expect(mocks.apiFetchResponse).not.toHaveBeenCalled();
  });
});
