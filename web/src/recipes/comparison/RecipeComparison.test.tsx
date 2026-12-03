import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import RecipeComparison, { type RecipeComparisonLabels } from './RecipeComparison';
import type { Comparison } from './api';

vi.mock('./api', () => ({ listVersions: vi.fn(), compareVersions: vi.fn() }));
import { compareVersions, listVersions } from './api';

const labels: RecipeComparisonLabels = {
  title: 'Compare',
  firstVersion: 'First version',
  secondVersion: 'Second version',
  chooseVersion: 'Choose',
  loading: 'Loading',
  emptyVersions: 'No versions',
  emptyDifferences: 'No differences',
  error: 'Error',
  access: 'Access denied',
  retry: 'Retry',
  onlyDifferences: 'Only differences',
  onlyDifferencesUnavailable: 'The server returns only differences.',
  field: 'Field',
  first: 'First',
  second: 'Second',
  change: 'Change',
  changed: 'Changed',
  added: 'Added',
  removed: 'Removed',
  header: 'Header',
  summary: 'Summary',
  missing: 'None',
  version: (item) => `Version ${item.number}`,
  section: (section) => section,
  fieldName: (_section, field) => field,
  value: (_section, _field, value) => String(value),
};
const versions = [
  { id: 'v1', number: 1, status: 'draft' },
  { id: 'v2', number: 2, status: 'approved' },
];
const comparison: Comparison = {
  a: { ...versions[0]!, recipe_id: 'r1' },
  b: { ...versions[1]!, recipe_id: 'r1' },
  fields: [{ field: 'batch_volume_l', a: 10, b: 20 }],
  lines: {
    hops: {
      added: [{ name: 'Citra', amount: 5 }],
      removed: [{ name: 'Saaz', amount: 2 }],
      changed: [{ key: 'Cascade#1', fields: [{ field: 'amount', a: 1, b: 3 }] }],
    },
  },
  summary: [{ field: 'ibu', a: 12, b: 14 }],
};

beforeEach(() => {
  vi.mocked(listVersions).mockReset().mockResolvedValue(versions);
  vi.mocked(compareVersions).mockReset().mockResolvedValue(comparison);
});
afterEach(cleanup);

async function selectVersions() {
  fireEvent.change(await screen.findByLabelText('First version'), { target: { value: 'v1' } });
  fireEvent.change(await screen.findByLabelText('Second version'), { target: { value: 'v2' } });
}

it('shows server differences for versions of the same recipe', async () => {
  render(
    <RecipeComparison workspaceId="ws" firstRecipeId="r1" secondRecipeId="r1" labels={labels} />,
  );
  await selectVersions();
  expect(await screen.findByRole('table')).toHaveTextContent('batch_volume_l');
  expect(screen.getByRole('table')).toHaveTextContent('Cascade#1');
  expect(screen.getByRole('table')).toHaveTextContent('Citra');
  expect(screen.getByRole('table')).toHaveTextContent('Saaz');
  expect(screen.getByRole('table')).toHaveTextContent('Added');
  expect(screen.getByRole('table')).toHaveTextContent('Removed');
  expect(screen.getByRole('table')).toHaveTextContent('ibu');
  expect(screen.getByLabelText('Only differences')).toBeDisabled();
});

it('compares versions from different recipes and shows empty results', async () => {
  vi.mocked(compareVersions).mockResolvedValue({
    ...comparison,
    b: { ...comparison.b, recipe_id: 'r2' },
    fields: [],
    lines: {},
    summary: [],
  });
  render(
    <RecipeComparison workspaceId="ws" firstRecipeId="r1" secondRecipeId="r2" labels={labels} />,
  );
  await selectVersions();
  expect(await screen.findByText('No differences')).toBeInTheDocument();
  expect(compareVersions).toHaveBeenCalledWith('ws', 'v1', 'v2', expect.any(AbortSignal));
});

it('ignores a stale comparison after a selection changes', async () => {
  let resolve!: (value: Comparison) => void;
  vi.mocked(compareVersions)
    .mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    )
    .mockResolvedValueOnce({
      ...comparison,
      b: { ...comparison.a },
      fields: [],
      lines: {},
      summary: [],
    });
  render(
    <RecipeComparison workspaceId="ws" firstRecipeId="r1" secondRecipeId="r1" labels={labels} />,
  );
  await selectVersions();
  await waitFor(() => expect(compareVersions).toHaveBeenCalledTimes(1));
  const signal = vi.mocked(compareVersions).mock.calls[0]![3];
  fireEvent.change(screen.getByLabelText('Second version'), { target: { value: 'v1' } });
  expect(await screen.findByText('No differences')).toBeInTheDocument();
  expect(signal.aborted).toBe(true);
  await act(async () => resolve(comparison));
  expect(screen.queryByText(/batch_volume_l/)).not.toBeInTheDocument();
});

it('shows an empty version list and retries errors', async () => {
  vi.mocked(listVersions)
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(versions)
    .mockResolvedValueOnce([]);
  render(
    <RecipeComparison workspaceId="ws" firstRecipeId="r1" secondRecipeId="r2" labels={labels} />,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('No versions')).toBeInTheDocument();
});

it('does not show an old result when a previous pair is selected again', async () => {
  vi.mocked(compareVersions)
    .mockResolvedValueOnce(comparison)
    .mockResolvedValueOnce({
      ...comparison,
      b: { ...comparison.a },
      fields: [],
      lines: {},
      summary: [],
    })
    .mockReturnValueOnce(new Promise(() => {}));
  render(
    <RecipeComparison workspaceId="ws" firstRecipeId="r1" secondRecipeId="r1" labels={labels} />,
  );
  await selectVersions();
  await screen.findByText(/batch_volume_l/);
  fireEvent.change(screen.getByLabelText('Second version'), { target: { value: 'v1' } });
  await screen.findByText('No differences');
  fireEvent.change(screen.getByLabelText('Second version'), { target: { value: 'v2' } });
  expect(screen.queryByText(/batch_volume_l/)).not.toBeInTheDocument();
  expect(screen.getByText('Loading')).toBeInTheDocument();
});

it('shows access errors from the comparison request', async () => {
  vi.mocked(compareVersions).mockRejectedValueOnce(new ApiError(403, null));
  render(
    <RecipeComparison workspaceId="ws" firstRecipeId="r1" secondRecipeId="r1" labels={labels} />,
  );
  await selectVersions();
  expect(await screen.findByText('Access denied')).toBeInTheDocument();
});

it('shows list access errors and retries the request', async () => {
  vi.mocked(listVersions)
    .mockRejectedValueOnce(new ApiError(403, null))
    .mockResolvedValueOnce(versions);
  render(
    <RecipeComparison workspaceId="ws" firstRecipeId="r1" secondRecipeId="r2" labels={labels} />,
  );

  expect(await screen.findByText('Access denied')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByLabelText('First version')).toBeEnabled();
});

it('retries a failed comparison without changing the selections', async () => {
  vi.mocked(compareVersions).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(comparison);
  render(
    <RecipeComparison workspaceId="ws" firstRecipeId="r1" secondRecipeId="r1" labels={labels} />,
  );
  await selectVersions();

  expect(await screen.findByText('Error')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('table')).toBeInTheDocument();
  expect(compareVersions).toHaveBeenCalledTimes(2);
});

it('isolates selections and results when the workspace changes', async () => {
  const view = render(
    <RecipeComparison workspaceId="ws-1" firstRecipeId="r1" secondRecipeId="r1" labels={labels} />,
  );
  await selectVersions();
  await screen.findByRole('table');

  vi.mocked(listVersions).mockClear();
  vi.mocked(compareVersions).mockClear();
  view.rerender(
    <RecipeComparison workspaceId="ws-2" firstRecipeId="r1" secondRecipeId="r1" labels={labels} />,
  );

  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(await screen.findByLabelText('First version')).toHaveValue('');
  expect(compareVersions).not.toHaveBeenCalled();
  expect(listVersions).toHaveBeenCalledWith('ws-2', 'r1', expect.any(AbortSignal));
});

it('keeps the comparison table in the keyboard order and exposes the scroll region', async () => {
  render(
    <RecipeComparison workspaceId="ws" firstRecipeId="r1" secondRecipeId="r1" labels={labels} />,
  );
  await selectVersions();

  const table = await screen.findByRole('table');
  const region = table.closest('[role="region"]');
  expect(region).not.toBeNull();
  expect(region).toHaveAttribute('tabindex', '0');
  expect(region).toHaveAttribute('data-scroll-region');
  expect(table.querySelectorAll('thead th[scope="col"]')).toHaveLength(4);
  expect(table.querySelectorAll('tbody th[scope="row"]').length).toBeGreaterThan(0);
});

it('uses host-provided Turkish labels without hard-coded visible text', async () => {
  const turkish = {
    ...labels,
    title: 'Tarifleri karşılaştır',
    firstVersion: 'İlk sürüm',
    secondVersion: 'İkinci sürüm',
    chooseVersion: 'Sürüm seç',
    loading: 'Yükleniyor',
  };
  render(
    <RecipeComparison workspaceId="ws" firstRecipeId="r1" secondRecipeId="r1" labels={turkish} />,
  );

  expect(await screen.findByRole('heading', { name: 'Tarifleri karşılaştır' })).toBeInTheDocument();
  expect(screen.getAllByRole('combobox', { name: /sürüm/i })).toHaveLength(2);
});
