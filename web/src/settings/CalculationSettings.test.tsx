import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { resolveLocale } from '../i18n/catalog';
import { CalculationSettings } from './CalculationSettings';
import { calculationText } from './calculationText';

const mocks = vi.hoisted(() => ({
  apiFetchResponse: vi.fn(),
  workspace: {} as Record<string, unknown>,
}));
vi.mock('../api/client', () => ({ apiFetchResponse: mocks.apiFetchResponse }));
vi.mock('../workspace/useWorkspace', () => ({ useWorkspace: () => mocks.workspace }));

const text = calculationText(resolveLocale());
const path = '/v1/workspaces/ws1/settings';

function answer(settings: Record<string, unknown>, version: number): Response {
  return new Response(JSON.stringify({ settings, version, updated_at: null }), {
    headers: { ETag: `"${version}"` },
  });
}

const number = (name: string) => screen.findByRole('textbox', { name });

function type(input: HTMLElement, value: string): void {
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

beforeEach(() => {
  mocks.apiFetchResponse.mockReset();
  mocks.workspace = {
    status: 'ready',
    workspaceId: 'ws1',
    permissions: ['workspace.manage'],
  };
});
afterEach(() => cleanup());

describe('CalculationSettings', () => {
  it('shows the workspace values and says that recipes do not read them yet', async () => {
    mocks.apiFetchResponse.mockResolvedValue(
      answer({ ibu_equation: 'rager', steep_efficiency_pct: 20 }, 2),
    );
    render(<CalculationSettings />);
    expect(await number(text.fields.steep_efficiency_pct)).toHaveValue('20');
    expect(
      screen.getByRole('button', { name: new RegExp(text.fields.ibu_equation) }),
    ).toHaveTextContent('Rager');
    expect(await number(text.fields.hop_pellet_adj_pct)).toHaveValue('');
    expect(screen.getByText(text.description)).toBeInTheDocument();
    expect(mocks.apiFetchResponse).toHaveBeenCalledWith(path, { signal: expect.any(AbortSignal) });
    expect(screen.getByRole('button', { name: text.save })).toBeDisabled();
  });

  it('saves only the changed values with the ETag; an empty field sends null', async () => {
    mocks.apiFetchResponse
      .mockResolvedValueOnce(answer({ steep_efficiency_pct: 20, hop_leaf_adj_pct: 1 }, 2))
      .mockResolvedValueOnce(answer({ hop_leaf_adj_pct: 1, mash_fg_adjust: false }, 3));
    render(<CalculationSettings />);
    type(await number(text.fields.steep_efficiency_pct), '');
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.fields.mash_fg_adjust) }));
    fireEvent.click(await screen.findByRole('option', { name: text.off }));
    fireEvent.click(screen.getByRole('button', { name: text.save }));
    expect(await screen.findByText(text.saved)).toBeInTheDocument();
    expect(mocks.apiFetchResponse).toHaveBeenLastCalledWith(path, {
      method: 'PATCH',
      body: { steep_efficiency_pct: null, mash_fg_adjust: false },
      contentType: 'application/merge-patch+json',
      ifMatch: '"2"',
      signal: expect.any(AbortSignal),
    });
  });

  it('is read only without the permission workspace.manage', async () => {
    mocks.workspace = { status: 'ready', workspaceId: 'ws1', permissions: ['batch.record'] };
    mocks.apiFetchResponse.mockResolvedValue(answer({}, 0));
    render(<CalculationSettings />);
    expect(await screen.findByText(text.readOnly)).toBeInTheDocument();
    expect(await number(text.fields.steep_efficiency_pct)).toBeDisabled();
    expect(screen.queryByRole('button', { name: text.save })).not.toBeInTheDocument();
  });

  it('loads the values again after a 412 answer', async () => {
    mocks.apiFetchResponse
      .mockResolvedValueOnce(answer({}, 1))
      .mockRejectedValueOnce(new ApiError(412, null))
      .mockResolvedValueOnce(answer({ steep_efficiency_pct: 30 }, 2));
    render(<CalculationSettings />);
    type(await number(text.fields.steep_efficiency_pct), '25');
    fireEvent.click(screen.getByRole('button', { name: text.save }));
    expect(await screen.findByText(text.changedElsewhere)).toBeInTheDocument();
    expect(await number(text.fields.steep_efficiency_pct)).toHaveValue('30');
  });

  it('keeps the entered value when the save fails', async () => {
    mocks.apiFetchResponse
      .mockResolvedValueOnce(answer({}, 1))
      .mockRejectedValueOnce(new ApiError(422, null));
    render(<CalculationSettings />);
    type(await number(text.fields.hop_plug_adj_pct), '4');
    fireEvent.click(screen.getByRole('button', { name: text.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.invalid);
    expect(await number(text.fields.hop_plug_adj_pct)).toHaveValue('4');
  });

  it('shows an error with a retry, then the no permission state', async () => {
    mocks.apiFetchResponse
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new ApiError(403, null));
    render(<CalculationSettings />);
    fireEvent.click(await screen.findByRole('button', { name: text.retry }));
    await waitFor(() => expect(screen.getByText(text.denied)).toBeInTheDocument());
  });
});
