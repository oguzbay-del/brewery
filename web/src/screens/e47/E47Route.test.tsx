import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({ getRecipeVersion: vi.fn(), scaleRecipeVersion: vi.fn() }));
vi.mock('./api', () => api);

import { E47Route } from './E47Route';
import { e47Text } from './text';

const text = e47Text('en');
const version = {
  batch_volume_l: 20,
  fermentables: [{ name: 'Pale malt', amount_kg: 4 }],
  hops: [{ name: 'Cascade', amount_kg: 0.03 }],
};
const scaled = {
  factor: 2,
  batch_volume_l: 40,
  fermentables: [{ name: 'Pale malt', amount_kg: 8 }],
  hops: [{ name: 'Cascade', amount_kg: 0.06 }],
};

function view() {
  return render(<E47Route workspaceId="w" versionId="v" />);
}

async function setFactor(value: string): Promise<void> {
  const field = await screen.findByLabelText(text.factor);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E47Route', () => {
  it('shows server-scaled values without client rounding', async () => {
    api.getRecipeVersion.mockResolvedValue(version);
    api.scaleRecipeVersion.mockResolvedValue(scaled);
    view();
    expect(screen.getByText(text.loading)).toBeInTheDocument();
    await setFactor('2');
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    expect(await screen.findByText('8 kg')).toBeInTheDocument();
    expect(screen.getByText('0.06 kg')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
    expect(api.scaleRecipeVersion.mock.calls[0]?.[2]).toEqual({ factor: 2 });
  });

  it('sends batch_volume_l in volume mode', async () => {
    api.getRecipeVersion.mockResolvedValue(version);
    api.scaleRecipeVersion.mockResolvedValue(scaled);
    view();
    await screen.findByLabelText(text.factor);
    fireEvent.click(screen.getByRole('radio', { name: text.volumeMode }));
    const volume = await screen.findByLabelText(new RegExp(text.volume));
    fireEvent.change(volume, { target: { value: '40' } });
    fireEvent.blur(volume);
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    await waitFor(() => expect(api.scaleRecipeVersion).toHaveBeenCalled());
    expect(api.scaleRecipeVersion.mock.calls[0]?.[2]).toEqual({ batch_volume_l: 40 });
  });

  it('rejects an empty value without a request', async () => {
    api.getRecipeVersion.mockResolvedValue(version);
    view();
    await screen.findByLabelText(text.factor);
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    expect(await screen.findByText(text.valueRequired)).toBeInTheDocument();
    expect(api.scaleRecipeVersion).not.toHaveBeenCalled();
  });

  it('shows a preview error on a server failure', async () => {
    api.getRecipeVersion.mockResolvedValue(version);
    api.scaleRecipeVersion.mockRejectedValue(new ApiError(500, null));
    view();
    await setFactor('2');
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    expect(await screen.findByText(text.previewError)).toBeInTheDocument();
  });

  it('shows forbidden when the preview returns 403', async () => {
    api.getRecipeVersion.mockResolvedValue(version);
    api.scaleRecipeVersion.mockRejectedValue(new ApiError(403, null));
    view();
    await setFactor('2');
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    expect(await screen.findByText(text.forbiddenTitle)).toBeInTheDocument();
  });

  it('shows an empty table for a recipe without ingredients', async () => {
    api.getRecipeVersion.mockResolvedValue({ batch_volume_l: 20 });
    view();
    expect(await screen.findByText(text.emptyTitle)).toBeInTheDocument();
  });

  it('shows a load error with retry and a forbidden state', async () => {
    api.getRecipeVersion.mockRejectedValueOnce(new ApiError(500, null));
    view();
    expect(await screen.findByText(text.errorTitle)).toBeInTheDocument();
    api.getRecipeVersion.mockRejectedValue(new ApiError(403, null));
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText(text.forbiddenTitle)).toBeInTheDocument();
  });

  it('discards a pending preview when switching modes and accepts a fresh preview', async () => {
    api.getRecipeVersion.mockResolvedValue(version);
    let resolveObsolete!: (value: typeof scaled) => void;
    const freshScaled = {
      factor: 1.5,
      batch_volume_l: 30,
      fermentables: [{ name: 'Pale malt', amount_kg: 6 }],
      hops: [{ name: 'Cascade', amount_kg: 0.045 }],
    };
    api.scaleRecipeVersion
      .mockReturnValueOnce(
        new Promise<typeof scaled>((resolve) => {
          resolveObsolete = resolve;
        }),
      )
      .mockResolvedValueOnce(freshScaled);

    view();
    await setFactor('2');
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    expect(screen.getByRole('button', { name: text.preview })).toBeDisabled();

    fireEvent.click(screen.getByRole('radio', { name: text.volumeMode }));
    expect(screen.getByRole('button', { name: text.preview })).toBeEnabled();

    await act(async () => {
      resolveObsolete(scaled);
    });

    expect(screen.queryByText('8 kg')).not.toBeInTheDocument();
    expect(screen.queryByText('40')).not.toBeInTheDocument();

    const volume = await screen.findByLabelText(new RegExp(text.volume));
    fireEvent.change(volume, { target: { value: '30' } });
    fireEvent.blur(volume);
    fireEvent.click(screen.getByRole('button', { name: text.preview }));

    expect(await screen.findByText('6 kg')).toBeInTheDocument();
    expect(screen.getByText('30')).toBeInTheDocument();
  });
});
