import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { LOCALE_STORAGE_KEY } from '../../i18n/catalog';

const api = vi.hoisted(() => ({
  getBatchQuality: vi.fn(),
  decideRelease: vi.fn(),
  putQualityResult: vi.fn(),
  listQualitySpecs: vi.fn(),
  createQualitySpec: vi.fn(),
  updateQualitySpec: vi.fn(),
  deleteQualitySpec: vi.fn(),
}));
const batches = vi.hoisted(() => ({ getBatch: vi.fn() }));
vi.mock('./api', () => api);
vi.mock('../../batches/api', () => batches);

import { E21Route } from './E21Route';
import { e21Text } from './text';

const text = e21Text('en');
const batch = { id: 'b1', code: 'B-042', name: 'Pale Ale', recipe_id: 'r1' };
const ogSpec = {
  id: 's1',
  recipe_id: 'r1',
  parameter: 'og',
  min: 1.048,
  max: 1.056,
  unit: 'sg',
  notes: null,
  version: 3,
};

function fill(label: string, value: string) {
  const field = screen.getByRole('textbox', { name: label });
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
}

async function renderManager() {
  api.getBatchQuality.mockResolvedValue(quality());
  batches.getBatch.mockResolvedValue(batch);
  api.listQualitySpecs.mockResolvedValue([ogSpec]);
  render(<E21Route workspaceId="w" batchId="b1" canManageSpecs />);
  await screen.findByRole('form', { name: text.specForm.addTitle });
}

function quality(release_state = 'pending') {
  return {
    batch_id: 'b1',
    limits: [{ parameter: 'og', min: 1.048, max: 1.056, unit: 'sg' }],
    results: [
      {
        parameter: 'og',
        value: 1.052,
        unit: 'sg',
        measured_at: '2026-12-01T09:00:00Z',
        outcome: 'pass',
      },
      {
        parameter: 'ph',
        value: 5.9,
        unit: 'pH',
        measured_at: '2026-12-01T09:00:00Z',
        outcome: 'fail',
      },
    ],
    release_state,
    release: null,
  };
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E21Route', () => {
  it('saves a laboratory result with the unit of the parameter and reloads', async () => {
    api.getBatchQuality.mockResolvedValue(quality());
    api.putQualityResult.mockResolvedValue({});
    batches.getBatch.mockResolvedValue(batch);
    render(<E21Route workspaceId="w" batchId="b1" />);
    const value = await screen.findByRole('textbox', { name: text.labForm.value });
    fireEvent.change(value, { target: { value: '1.05' } });
    fireEvent.blur(value);
    fireEvent.click(screen.getByRole('button', { name: text.labForm.save }));
    await waitFor(() => expect(api.getBatchQuality).toHaveBeenCalledTimes(2));
    expect(api.putQualityResult).toHaveBeenCalledWith(
      'w',
      'b1',
      'og',
      expect.objectContaining({ value: 1.05, unit: 'sg', method: 'in_house', note: null }),
    );
  });

  it('hides the entry form when the server refuses the permission', async () => {
    api.getBatchQuality.mockResolvedValue(quality());
    api.putQualityResult.mockRejectedValue(new ApiError(403, null));
    batches.getBatch.mockResolvedValue(batch);
    render(<E21Route workspaceId="w" batchId="b1" />);
    const value = await screen.findByRole('textbox', { name: text.labForm.value });
    fireEvent.change(value, { target: { value: '1.05' } });
    fireEvent.blur(value);
    fireEvent.click(screen.getByRole('button', { name: text.labForm.save }));
    expect(await screen.findByText(text.labSaveForbidden)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.labForm.save })).not.toBeInTheDocument();
  });

  it('shows Turkish decimals and three gravity decimals', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'tr');
    try {
      batches.getBatch.mockResolvedValue(batch);
      api.getBatchQuality.mockResolvedValue({
        ...quality(),
        limits: [{ parameter: 'og', min: 1.05, max: 1.056, unit: 'sg' }],
      });
      render(<E21Route workspaceId="w" batchId="b1" />);
      expect(await screen.findByText('1,050')).toBeInTheDocument();
      expect(screen.getByText('1,052\u00a0SG', { normalizer: (v) => v })).toBeInTheDocument();
    } finally {
      window.localStorage.removeItem(LOCALE_STORAGE_KEY);
    }
  });

  it('shows the limits, results and the pending release of the batch', async () => {
    api.getBatchQuality.mockResolvedValue(quality());
    batches.getBatch.mockResolvedValue(batch);
    render(<E21Route workspaceId="w" batchId="b1" />);
    expect(await screen.findByText('5.9 pH')).toBeInTheDocument();
    expect(screen.getByText('1.052 SG')).toBeInTheDocument();
    expect(screen.getByText('1.048')).toBeInTheDocument();
    expect(screen.getByText('Pale Ale')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: text.releaseAction })).toBeInTheDocument();
    expect(api.getBatchQuality).toHaveBeenCalledWith('w', 'b1');
  });

  it('releases the batch and reloads', async () => {
    api.getBatchQuality.mockResolvedValueOnce(quality());
    api.getBatchQuality.mockResolvedValueOnce(quality('released'));
    batches.getBatch.mockResolvedValue(batch);
    api.decideRelease.mockResolvedValue({});
    render(<E21Route workspaceId="w" batchId="b1" />);
    fireEvent.click(await screen.findByRole('button', { name: text.releaseAction }));
    expect(api.decideRelease).toHaveBeenCalledWith('w', 'b1', 'released');
    expect(await screen.findByText(text.releaseStatus.released)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.releaseAction })).not.toBeInTheDocument();
  });

  it('holds the batch', async () => {
    api.getBatchQuality.mockResolvedValue(quality());
    batches.getBatch.mockResolvedValue(batch);
    api.decideRelease.mockResolvedValue({});
    render(<E21Route workspaceId="w" batchId="b1" />);
    fireEvent.click(await screen.findByRole('button', { name: text.holdAction }));
    expect(api.decideRelease).toHaveBeenCalledWith('w', 'b1', 'held');
  });

  it('hides the decision buttons after a 403 on release', async () => {
    api.getBatchQuality.mockResolvedValue(quality());
    batches.getBatch.mockResolvedValue(batch);
    api.decideRelease.mockRejectedValue(new ApiError(403, null));
    render(<E21Route workspaceId="w" batchId="b1" />);
    fireEvent.click(await screen.findByRole('button', { name: text.releaseAction }));
    expect(await screen.findByText(text.actionForbidden)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: text.releaseAction })).not.toBeInTheDocument(),
    );
  });

  it('shows the permission state on 403', async () => {
    api.getBatchQuality.mockRejectedValue(new ApiError(403, null));
    batches.getBatch.mockResolvedValue(batch);
    render(<E21Route workspaceId="w" batchId="b1" />);
    expect(await screen.findByText(text.permissionTitle)).toBeInTheDocument();
  });

  it('shows an error with retry on other failures', async () => {
    api.getBatchQuality.mockRejectedValueOnce(new ApiError(500, null));
    api.getBatchQuality.mockResolvedValueOnce(quality());
    batches.getBatch.mockResolvedValue(batch);
    render(<E21Route workspaceId="w" batchId="b1" />);
    fireEvent.click(await screen.findByRole('button', { name: text.retryLabel }));
    expect(await screen.findByText('5.9 pH')).toBeInTheDocument();
  });

  it('drops the notice of the old batch when the batch changes', async () => {
    api.getBatchQuality.mockResolvedValue(quality());
    batches.getBatch.mockResolvedValue(batch);
    api.decideRelease.mockRejectedValue(new ApiError(500, null));
    const view = render(<E21Route workspaceId="w" batchId="b1" />);
    fireEvent.click(await screen.findByRole('button', { name: text.releaseAction }));
    expect(await screen.findByText(text.actionFailed)).toBeInTheDocument();
    view.rerender(<E21Route workspaceId="w" batchId="b2" />);
    await waitFor(() => expect(api.getBatchQuality).toHaveBeenLastCalledWith('w', 'b2'));
    expect(screen.queryByText(text.actionFailed)).not.toBeInTheDocument();
  });

  it('adds a target range for a parameter without one and reloads', async () => {
    await renderManager();
    api.createQualitySpec.mockResolvedValue({});
    fireEvent.click(screen.getByRole('button', { name: text.specForm.add }));
    expect(screen.getByText(text.specForm.limitRequired)).toBeInTheDocument();
    fill(text.specForm.min, '1.02');
    fill(text.specForm.max, '1.01');
    fireEvent.click(screen.getByRole('button', { name: text.specForm.add }));
    expect(screen.getByText(text.specForm.orderInvalid)).toBeInTheDocument();
    expect(api.createQualitySpec).not.toHaveBeenCalled();
    fill(text.specForm.min, '');
    fireEvent.click(screen.getByRole('button', { name: text.specForm.add }));
    await waitFor(() => expect(api.getBatchQuality).toHaveBeenCalledTimes(2));
    // `og` has a range, so the first free parameter is `fg`.
    expect(api.createQualitySpec).toHaveBeenCalledWith('w', 'r1', {
      parameter: 'fg',
      min: null,
      max: 1.01,
      notes: null,
    });
  });

  it('changes a target range', async () => {
    await renderManager();
    api.updateQualitySpec.mockResolvedValue({});
    fireEvent.click(screen.getByRole('button', { name: `${text.specEdit}: OG` }));
    fill(text.specForm.max, '1.06');
    fireEvent.click(screen.getByRole('button', { name: text.specForm.save }));
    await waitFor(() =>
      expect(api.updateQualitySpec).toHaveBeenCalledWith('w', ogSpec, {
        min: 1.048,
        max: 1.06,
        notes: null,
      }),
    );
    expect(await screen.findByRole('form', { name: text.specForm.addTitle })).toBeInTheDocument();
  });

  it('shows the current range when another person changed it', async () => {
    await renderManager();
    api.updateQualitySpec.mockRejectedValue(new ApiError(412, null));
    fireEvent.click(screen.getByRole('button', { name: `${text.specEdit}: OG` }));
    fireEvent.click(screen.getByRole('button', { name: text.specForm.save }));
    expect(await screen.findByText(text.specStale)).toBeInTheDocument();
    expect(api.listQualitySpecs).toHaveBeenCalledTimes(2);
  });

  it('deletes a target range only after the confirmation', async () => {
    await renderManager();
    api.deleteQualitySpec.mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole('button', { name: `${text.specDelete}: OG` }));
    const dialog = await screen.findByRole('dialog', { name: text.specDeleteTitle });
    expect(api.deleteQualitySpec).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: text.specDelete }));
    await waitFor(() => expect(api.deleteQualitySpec).toHaveBeenCalledWith('w', ogSpec, undefined));
    await waitFor(() => expect(api.getBatchQuality).toHaveBeenCalledTimes(2));
  });

  it('asks for the reason while a batch has a failed result, and sends it', async () => {
    await renderManager();
    const refused = new ApiError(422, {
      code: 'validation_failed',
      errors: [{ field: '/reason', code: 'required', params: { batches: ['B-042', 'B-050'] } }],
    } as never);
    api.updateQualitySpec.mockRejectedValueOnce(refused).mockResolvedValueOnce({});
    fireEvent.click(screen.getByRole('button', { name: `${text.specEdit}: OG` }));
    fill(text.specForm.max, '1.06');
    fireEvent.click(screen.getByRole('button', { name: text.specForm.save }));
    const form = await screen.findByRole('form', { name: text.specReasonTitle });
    expect(within(form).getByText(/B-042, B-050/)).toBeInTheDocument();
    const save = within(form).getByRole('button', { name: text.specReasonSave });
    expect(save).toBeDisabled();
    fill(text.specReason, ' New style ');
    fireEvent.click(save);
    await waitFor(() => expect(form).not.toBeInTheDocument());
    expect(api.updateQualitySpec).toHaveBeenLastCalledWith('w', ogSpec, {
      min: 1.048,
      max: 1.06,
      notes: null,
      reason: 'New style',
    });

    api.deleteQualitySpec.mockRejectedValueOnce(refused).mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole('button', { name: `${text.specDelete}: OG` }));
    const dialog = await screen.findByRole('dialog', { name: text.specDeleteTitle });
    fireEvent.click(within(dialog).getByRole('button', { name: text.specDelete }));
    await screen.findByRole('form', { name: text.specReasonTitle });
    fill(text.specReason, 'No limit');
    fireEvent.click(screen.getByRole('button', { name: text.specReasonSave }));
    await waitFor(() =>
      expect(api.deleteQualitySpec).toHaveBeenLastCalledWith('w', ogSpec, 'No limit'),
    );
  });

  it('hides the target controls after a 403', async () => {
    await renderManager();
    api.createQualitySpec.mockRejectedValue(new ApiError(403, null));
    fill(text.specForm.max, '1.01');
    fireEvent.click(screen.getByRole('button', { name: text.specForm.add }));
    expect(await screen.findByText(text.specSaveForbidden)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: text.specForm.addTitle })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `${text.specEdit}: OG` })).not.toBeInTheDocument();
  });

  it('keeps the limits read-only without the permission or when the ranges do not load', async () => {
    api.getBatchQuality.mockResolvedValue(quality());
    batches.getBatch.mockResolvedValue(batch);
    const view = render(<E21Route workspaceId="w" batchId="b1" />);
    expect(await screen.findByText('1.048')).toBeInTheDocument();
    expect(api.listQualitySpecs).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: `${text.specEdit}: OG` })).not.toBeInTheDocument();
    view.unmount();
    api.listQualitySpecs.mockRejectedValue(new ApiError(500, null));
    render(<E21Route workspaceId="w" batchId="b1" canManageSpecs />);
    expect(await screen.findByText(text.specLoadFailed)).toBeInTheDocument();
    expect(screen.getByText('1.048')).toBeInTheDocument();
  });
});
