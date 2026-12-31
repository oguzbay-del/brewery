import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import {
  getRecipe,
  getRecipeVersion,
  type Recipe,
  type RecipeVersion,
} from '../../recipes/editor/api';
import { getStyleFit, type StyleFit } from '../e38/api';
import { StyleRanges, type StyleRangeLabels } from './StyleRanges';
import { e02Text } from './text';

vi.mock('../e38/api', () => ({ getStyleFit: vi.fn() }));
vi.mock('../../recipes/editor/api', () => ({ getRecipe: vi.fn(), getRecipeVersion: vi.fn() }));

vi.mock('../../kit/InspectorPanel/InspectorPanel', () => ({
  InspectorPanel: ({ title, children }: { title: string; children: ReactNode }) => (
    <section aria-label={title}>{children}</section>
  ),
}));

const mockedFit = vi.mocked(getStyleFit);
const text = e02Text('en');

const labels: StyleRangeLabels = {
  originalGravity: 'OG',
  finalGravity: 'FG',
  bitterness: 'IBU',
  color: 'Color',
  alcohol: 'ABV',
  formatNumber: (value) => String(value),
};

const fit: StyleFit = {
  recipe_version_id: 'version-1',
  style_id: 'style-1',
  overall_within_count: 1,
  metrics: [
    { key: 'og', value: 1.056, min: 1.045, max: 1.06, status: 'within' },
    { key: 'ibu', value: 62, min: 30, max: 50, status: 'above' },
  ],
};

function recipeWith(versions: Partial<Recipe>) {
  vi.mocked(getRecipe).mockResolvedValue(versions as Recipe);
}

function versionWith(styleId: string | null) {
  vi.mocked(getRecipeVersion).mockResolvedValue({ style_id: styleId } as RecipeVersion);
}

beforeEach(() => {
  recipeWith({ approved_version_id: null, draft_version_id: 'version-1' });
  versionWith('style-1');
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  document.documentElement.lang = '';
});

describe('StyleRanges', () => {
  it('shows the loading state while the request runs', async () => {
    mockedFit.mockResolvedValueOnce(fit);
    render(
      <StyleRanges workspaceId="w1" recipeId="r1" refreshKey="v1:1" text={text} labels={labels} />,
    );
    expect(screen.getByText(text.styleRangesLoading)).toBeTruthy();
    expect(await screen.findByText('1.056')).toBeTruthy();
  });

  it('shows each metric with the value, the range and the server status', async () => {
    mockedFit.mockResolvedValueOnce(fit);
    render(
      <StyleRanges workspaceId="w1" recipeId="r1" refreshKey="v1:1" text={text} labels={labels} />,
    );
    expect(await screen.findByText('OG')).toBeTruthy();
    expect(screen.getByText('1.056')).toBeTruthy();
    expect(screen.getByText('1.045–1.060')).toBeTruthy();
    expect(screen.getByText(text.styleWithin)).toBeTruthy();
    expect(screen.getByText('IBU')).toBeTruthy();
    expect(screen.getByText('62')).toBeTruthy();
    expect(screen.getByText('30–50')).toBeTruthy();
    expect(screen.getByText(text.styleAbove)).toBeTruthy();
  });

  it('marks a value out of range with a word and an icon', async () => {
    mockedFit.mockResolvedValueOnce({
      ...fit,
      metrics: [
        { key: 'og', value: 1.07, min: 1.045, max: 1.06, status: 'above' },
        { key: 'ibu', value: 40, min: 30, max: 50, status: 'within' },
      ],
    });
    render(
      <StyleRanges workspaceId="w1" recipeId="r1" refreshKey="v1:1" text={text} labels={labels} />,
    );
    const rows = await screen.findAllByRole('listitem');
    expect(rows).toHaveLength(2);
    const [above, within] = rows as [HTMLElement, HTMLElement];
    expect(above.dataset.status).toBe('above');
    expect(above.textContent).toContain(text.styleAbove);
    expect(above.querySelector('svg')).not.toBeNull();
    expect(within.dataset.status).toBe('within');
    expect(within.querySelector('svg')).toBeNull();
  });

  it('shows the mash pH row when the server sends that metric', async () => {
    mockedFit.mockResolvedValueOnce({
      ...fit,
      metrics: [{ key: 'mash_ph', value: 5.6, min: 5.2, max: 5.4, status: 'above' }],
    });
    render(
      <StyleRanges workspaceId="w1" recipeId="r1" refreshKey="v1:1" text={text} labels={labels} />,
    );
    expect(await screen.findByText(text.styleMetricPh)).toBeTruthy();
    expect(screen.getByText('5.2–5.4')).toBeTruthy();
    expect(screen.getByText(text.styleAbove)).toBeTruthy();
  });

  it('shows specific gravity values with three decimals', async () => {
    mockedFit.mockResolvedValueOnce({
      ...fit,
      metrics: [{ key: 'fg', value: 1.01, min: 1.008, max: 1.014, status: 'within' }],
    });
    render(
      <StyleRanges workspaceId="w1" recipeId="r1" refreshKey="v1:1" text={text} labels={labels} />,
    );
    expect(await screen.findByText('1.010')).toBeTruthy();
    expect(screen.getByText('1.008–1.014')).toBeTruthy();
  });

  it('formats specific gravity with the document language', async () => {
    document.documentElement.lang = 'tr';
    mockedFit.mockResolvedValueOnce({
      ...fit,
      metrics: [{ key: 'og', value: 1.06, min: 1.045, max: 1.06, status: 'within' }],
    });
    render(
      <StyleRanges workspaceId="w1" recipeId="r1" refreshKey="v1:1" text={text} labels={labels} />,
    );
    expect(await screen.findByText('1,060')).toBeTruthy();
    expect(screen.getByText('1,045–1,060')).toBeTruthy();
  });

  it('requests the style fit again when the refresh key changes', async () => {
    mockedFit.mockResolvedValueOnce(fit);
    mockedFit.mockResolvedValueOnce({
      ...fit,
      metrics: [{ key: 'og', value: 1.062, min: 1.045, max: 1.06, status: 'above' }],
    });
    const { rerender } = render(
      <StyleRanges workspaceId="w1" recipeId="r1" refreshKey="v1:1" text={text} labels={labels} />,
    );
    expect(await screen.findByText('1.056')).toBeTruthy();
    rerender(
      <StyleRanges workspaceId="w1" recipeId="r1" refreshKey="v1:2" text={text} labels={labels} />,
    );
    expect(await screen.findByText('1.062')).toBeTruthy();
    expect(screen.queryByText('1.056')).toBeNull();
    expect(mockedFit).toHaveBeenCalledTimes(2);
  });

  it('shows the empty state when the recipe has no style', async () => {
    mockedFit.mockRejectedValueOnce(new ApiError(404, null));
    render(
      <StyleRanges workspaceId="w1" recipeId="r1" refreshKey="v1:1" text={text} labels={labels} />,
    );
    expect(await screen.findByText(text.styleRangesNoStyle)).toBeTruthy();
  });

  it('sends the style of the published version, not of the draft', async () => {
    recipeWith({ approved_version_id: 'version-2', draft_version_id: 'version-3' });
    versionWith('style-2');
    mockedFit.mockResolvedValueOnce(fit);
    render(
      <StyleRanges workspaceId="w1" recipeId="r1" refreshKey="v1:1" text={text} labels={labels} />,
    );
    expect(await screen.findByText('1.056')).toBeTruthy();
    expect(getRecipeVersion).toHaveBeenCalledWith('w1', 'version-2', expect.any(AbortSignal));
    expect(mockedFit).toHaveBeenCalledWith('w1', 'r1', 'style-2', expect.any(AbortSignal));
  });

  it('does not ask for a style fit when the version declares no style', async () => {
    versionWith(null);
    render(
      <StyleRanges workspaceId="w1" recipeId="r1" refreshKey="v1:1" text={text} labels={labels} />,
    );
    expect(await screen.findByText(text.styleRangesNoStyle)).toBeTruthy();
    expect(mockedFit).not.toHaveBeenCalled();
  });

  it('shows the error state and loads again on retry', async () => {
    mockedFit.mockRejectedValueOnce(new ApiError(500, null));
    mockedFit.mockResolvedValueOnce(fit);
    render(
      <StyleRanges workspaceId="w1" recipeId="r1" refreshKey="v1:1" text={text} labels={labels} />,
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText('1.056')).toBeTruthy();
  });
});
