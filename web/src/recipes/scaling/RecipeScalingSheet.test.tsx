import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import RecipeScalingSheet, { type RecipeScalingLabels } from './RecipeScalingSheet';
import { getRecipeVersion, previewRecipeScale, type ScalePreview } from './api';

vi.mock('./api', () => ({
  getRecipeVersion: vi.fn(),
  previewRecipeScale: vi.fn(),
}));

const labels: RecipeScalingLabels = {
  title: 'Scale recipe',
  sourceVolume: 'Source volume',
  targetVolume: 'Target volume',
  volumeUnit: 'L',
  preview: 'Preview',
  cancel: 'Cancel',
  apply: 'Apply to draft',
  loading: 'Loading',
  error: 'Request failed',
  retry: 'Retry',
  invalidTarget: 'Enter a positive target volume.',
  readOnly: 'This version cannot be changed.',
  ingredients: 'Scaled ingredients',
  sections: {
    fermentables: 'Fermentables',
    hops: 'Hops',
    yeasts: 'Yeasts',
    miscs: 'Other ingredients',
    water_additions: 'Water additions',
  },
  summary: 'Calculation summary',
  noSummary: 'No calculation summary',
  kilogramUnit: 'kg',
  literUnit: 'L',
  packUnit: 'packs',
};

const preview: ScalePreview = {
  factor: 2,
  batch_volume_l: 40,
  fermentables: [{ amount_kg: 9, name: 'Pale malt' }],
  hops: [],
  yeasts: [],
  miscs: [],
  water_additions: [],
  summary: { gravity: 1.05 },
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function renderSheet(overrides: Partial<Parameters<typeof RecipeScalingSheet>[0]> = {}) {
  const props: Parameters<typeof RecipeScalingSheet>[0] = {
    workspaceId: 'ws-1',
    versionId: 'version-1',
    labels,
    onCancel: vi.fn(),
    onApply: vi.fn(),
    renderSummary: (summary) => <output>{JSON.stringify(summary)}</output>,
    ...overrides,
  };
  return { ...render(<RecipeScalingSheet {...props} />), props };
}

beforeEach(() => {
  vi.mocked(getRecipeVersion).mockReset().mockResolvedValue({
    batch_volume_l: 20,
    status: 'draft',
  });
  vi.mocked(previewRecipeScale).mockReset().mockResolvedValue(preview);
});

afterEach(() => cleanup());

it('reads the version, renders the server preview and hands it to the host', async () => {
  const { props } = renderSheet();
  expect(await screen.findByText('20 L')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Target volume'), { target: { value: '40' } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));

  expect(await screen.findByText('Pale malt')).toBeInTheDocument();
  expect(screen.getByText('9 kg')).toBeInTheDocument();
  expect(screen.getByText('{"gravity":1.05}')).toBeInTheDocument();
  expect(previewRecipeScale).toHaveBeenCalledWith(
    'ws-1',
    'version-1',
    { batch_volume_l: 40 },
    expect.any(AbortSignal),
  );

  fireEvent.click(screen.getByRole('button', { name: 'Apply to draft' }));
  expect(props.onApply).toHaveBeenCalledWith(preview);
});

it('does not request a preview for an empty, zero, or negative target', async () => {
  renderSheet();
  const target = await screen.findByLabelText('Target volume');

  fireEvent.change(target, { target: { value: '0' } });
  expect(screen.getByText(labels.invalidTarget)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled();
  fireEvent.change(target, { target: { value: '-1' } });
  expect(previewRecipeScale).not.toHaveBeenCalled();
});

it('ignores a stale response after the target volume changes', async () => {
  const first = deferred<unknown>();
  const second = deferred<unknown>();
  vi.mocked(previewRecipeScale)
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  renderSheet();
  const target = await screen.findByLabelText('Target volume');

  fireEvent.change(target, { target: { value: '30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
  fireEvent.change(target, { target: { value: '40' } });
  await act(async () => first.resolve({ ...preview, batch_volume_l: 30 }));

  expect(screen.queryByText('Pale malt')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
  await act(async () => second.resolve(preview));
  expect(await screen.findByText('Pale malt')).toBeInTheDocument();
});

it('cancels a pending preview and never applies it', async () => {
  const pending = deferred<unknown>();
  vi.mocked(previewRecipeScale).mockReturnValue(pending.promise);
  const { props } = renderSheet();
  fireEvent.change(await screen.findByLabelText('Target volume'), { target: { value: '40' } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

  expect(props.onCancel).toHaveBeenCalledOnce();
  expect(vi.mocked(previewRecipeScale).mock.calls[0]?.[3]?.aborted).toBe(true);
  await act(async () => pending.resolve(preview));
  expect(screen.queryByText('Pale malt')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Apply to draft' })).toBeDisabled();
});

it('keeps the apply action disabled for read-only and approved versions', async () => {
  const { rerender, props } = renderSheet({ readOnly: true });
  expect(await screen.findByText(labels.readOnly)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Apply to draft' })).toBeDisabled();

  vi.mocked(getRecipeVersion).mockResolvedValue({ batch_volume_l: 20, status: 'published' });
  rerender(<RecipeScalingSheet {...props} readOnly={false} versionId="published-version" />);
  expect(await screen.findByText(labels.readOnly)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Apply to draft' })).toBeDisabled();
});

it('shows preview errors and retries the same target', async () => {
  vi.mocked(previewRecipeScale)
    .mockRejectedValueOnce(new Error('request failed'))
    .mockResolvedValueOnce(preview);
  renderSheet();
  fireEvent.change(await screen.findByLabelText('Target volume'), { target: { value: '40' } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));

  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Pale malt')).toBeInTheDocument();
  expect(previewRecipeScale).toHaveBeenLastCalledWith(
    'ws-1',
    'version-1',
    { batch_volume_l: 40 },
    expect.any(AbortSignal),
  );
});
