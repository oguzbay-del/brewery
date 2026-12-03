import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import RecipeScalingSheet, { type RecipeScalingLabels } from './RecipeScalingSheet';
import { getRecipeVersion, previewRecipeScale, type ScalePreview, type SourceVersion } from './api';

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
  forbidden: 'You cannot open this recipe.',
  empty: 'No scaled ingredients.',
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
  applying: 'Applying',
  applyError: 'Could not apply the preview',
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
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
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

  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '40' } });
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
  expect(props.onApply).toHaveBeenCalledWith(preview, expect.any(String));
});

it('renders packaged yeast as packs and extract hops in liters', async () => {
  vi.mocked(previewRecipeScale).mockResolvedValue({
    ...preview,
    hops: [
      {
        name: 'Iso extract',
        amount_kg: 0.025,
        form: 'isomerized_extract',
      },
    ],
    yeasts: [
      {
        name: 'US-05',
        amount_kg: 0,
        packs: 2,
        use_packages: true,
      },
    ],
  });
  renderSheet();
  fireEvent.change(await screen.findByRole('spinbutton'), { target: { value: '40' } });
  fireEvent.click(screen.getByRole('button', { name: labels.preview }));

  expect(await screen.findByText('Iso extract')).toBeInTheDocument();
  expect(screen.getByText('0.025 L')).toBeInTheDocument();
  expect(screen.getByText('US-05')).toBeInTheDocument();
  expect(screen.getByText('2 packs')).toBeInTheDocument();
  expect(screen.queryByText('0 kg')).not.toBeInTheDocument();
});

it('renders host-provided Turkish labels without internal visible copy', async () => {
  renderSheet({
    labels: {
      ...labels,
      title: 'Tarifi ölçekle',
      targetVolume: 'Hedef hacim',
      preview: 'Önizle',
    },
  });

  expect(await screen.findByRole('dialog', { name: 'Tarifi ölçekle' })).toBeInTheDocument();
  expect(screen.getByLabelText('Hedef hacim')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Önizle' })).toBeInTheDocument();
});

it('does not request a preview for an empty, zero, or negative target', async () => {
  renderSheet();
  const target = await screen.findByRole('spinbutton');

  fireEvent.change(target, { target: { value: '0' } });
  expect(screen.getByText(labels.invalidTarget)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled();
  fireEvent.change(target, { target: { value: '-1' } });
  expect(previewRecipeScale).not.toHaveBeenCalled();
});

it('ignores a stale response after the target volume changes', async () => {
  const first = deferred<ScalePreview>();
  const second = deferred<ScalePreview>();
  vi.mocked(previewRecipeScale)
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  renderSheet();
  const target = await screen.findByRole('spinbutton');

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
  const pending = deferred<ScalePreview>();
  vi.mocked(previewRecipeScale).mockReturnValue(pending.promise);
  const { props } = renderSheet();
  fireEvent.change(await screen.findByRole('spinbutton'), { target: { value: '40' } });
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

  vi.mocked(getRecipeVersion).mockResolvedValue({ batch_volume_l: 20, status: 'approved' });
  rerender(<RecipeScalingSheet {...props} readOnly={false} versionId="approved-version" />);
  expect(await screen.findByText(labels.readOnly)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Apply to draft' })).toBeDisabled();
});

it('shows preview errors and retries the same target', async () => {
  vi.mocked(previewRecipeScale)
    .mockRejectedValueOnce(new Error('request failed'))
    .mockResolvedValueOnce(preview);
  renderSheet();
  fireEvent.change(await screen.findByRole('spinbutton'), { target: { value: '40' } });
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

it('shows an empty ingredient state while keeping the server summary', async () => {
  vi.mocked(previewRecipeScale).mockResolvedValue({
    ...preview,
    fermentables: [],
  });
  renderSheet();
  fireEvent.change(await screen.findByRole('spinbutton'), { target: { value: '40' } });
  fireEvent.click(screen.getByRole('button', { name: labels.preview }));

  expect(await screen.findByText(labels.empty)).toBeInTheDocument();
  expect(screen.getByText('{"gravity":1.05}')).toBeInTheDocument();
});

it('does not offer retry for a forbidden recipe', async () => {
  vi.mocked(getRecipeVersion).mockRejectedValue(new ApiError(403, null));
  renderSheet();

  expect(await screen.findByText(labels.forbidden)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: labels.retry })).not.toBeInTheDocument();
});

it('shows access and target errors separately from transient preview errors', async () => {
  vi.mocked(previewRecipeScale)
    .mockRejectedValueOnce(new ApiError(403, null))
    .mockRejectedValueOnce(
      new ApiError(422, {
        code: 'validation_failed',
        errors: [{ field: '/factor', code: 'out_of_range' }],
      } as never),
    );
  renderSheet();
  const target = await screen.findByRole('spinbutton');
  fireEvent.change(target, { target: { value: '40' } });
  fireEvent.click(screen.getByRole('button', { name: labels.preview }));
  expect(await screen.findByText(labels.forbidden)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: labels.retry })).not.toBeInTheDocument();

  fireEvent.change(target, { target: { value: '20020' } });
  fireEvent.click(screen.getByRole('button', { name: labels.preview }));
  expect(await screen.findAllByText(labels.invalidTarget)).not.toHaveLength(0);
  expect(screen.queryByRole('button', { name: labels.retry })).not.toBeInTheDocument();
});

it('isolates the draft callback and keeps one idempotent apply intent on retry', async () => {
  const first = deferred<void>();
  const received: { preview?: ScalePreview; key?: string } = {};
  const onApply = vi
    .fn()
    .mockImplementationOnce((draft: ScalePreview, key: string) => {
      received.preview = draft;
      received.key = key;
      draft.batch_volume_l = 1;
      return first.promise;
    })
    .mockResolvedValueOnce(undefined);
  renderSheet({ onApply });
  fireEvent.change(await screen.findByRole('spinbutton'), { target: { value: '40' } });
  fireEvent.click(screen.getByRole('button', { name: labels.preview }));
  expect(await screen.findByText('Pale malt')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: labels.apply }));
  fireEvent.click(screen.getByRole('button', { name: labels.applying }));
  expect(onApply).toHaveBeenCalledTimes(1);
  expect(screen.getByText('40 L')).toBeInTheDocument();

  await act(async () => first.reject(new Error('patch failed')));
  expect(await screen.findByText(labels.applyError)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: labels.retry }));
  expect(onApply).toHaveBeenCalledTimes(2);
  expect(onApply.mock.calls[1]?.[1]).toBe(received.key);
  expect(received.preview).not.toBe(preview);
});

it('moves focus into the dialog, traps Tab, and restores focus after cancel', async () => {
  const opener = document.createElement('button');
  opener.textContent = 'Open';
  document.body.append(opener);
  opener.focus();
  const { unmount, props } = renderSheet();

  expect(screen.getByRole('dialog')).toHaveFocus();
  const target = await screen.findByRole('spinbutton');
  await waitFor(() => expect(target).toHaveFocus());
  screen.getByRole('button', { name: labels.preview }).focus();
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Tab' });
  expect(screen.getByRole('button', { name: labels.cancel })).toHaveFocus();

  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(props.onCancel).toHaveBeenCalledOnce();
  unmount();
  expect(opener).toHaveFocus();
  opener.remove();
});

it('cancels stale source and preview requests after the workspace changes', async () => {
  const pendingSource = deferred<SourceVersion>();
  vi.mocked(getRecipeVersion).mockReturnValueOnce(pendingSource.promise).mockResolvedValue({
    batch_volume_l: 20,
    status: 'draft',
  });
  const pendingPreview = deferred<ScalePreview>();
  vi.mocked(previewRecipeScale).mockReturnValueOnce(pendingPreview.promise);
  const { props, rerender } = renderSheet();
  rerender(<RecipeScalingSheet {...props} workspaceId="ws-2" versionId="version-2" />);
  const target = await screen.findByRole('spinbutton');

  fireEvent.change(target, { target: { value: '40' } });
  fireEvent.click(screen.getByRole('button', { name: labels.preview }));
  rerender(<RecipeScalingSheet {...props} workspaceId="ws-3" versionId="version-3" />);
  await act(async () => pendingPreview.resolve(preview));

  expect(vi.mocked(previewRecipeScale).mock.calls[0]?.[3]?.aborted).toBe(true);
  expect(screen.queryByText('Pale malt')).not.toBeInTheDocument();
  expect(screen.queryByText('20 L')).toBeInTheDocument();
  await act(async () => pendingSource.resolve({ batch_volume_l: 10, status: 'draft' }));
});
