import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import type { RecipeStyleValues, Style, StyleGuide } from './api';
import { getRecipeStyleValues, getStyle, listGuideStyles, listStyleGuides } from './api';
import StyleComparison, { type StyleComparisonLabels } from './StyleComparison';

vi.mock('./api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api')>();
  return {
    ...actual,
    getRecipeStyleValues: vi.fn(),
    getStyle: vi.fn(),
    listGuideStyles: vi.fn(),
    listStyleGuides: vi.fn(),
  };
});

function guideFixture(id: string, name: string, year: number): StyleGuide {
  return {
    id,
    name,
    year,
    source: 'library',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    version: 1,
  };
}

function styleFixture(id: string, guideId: string, name: string, code: string): Style {
  return {
    id,
    guide_id: guideId,
    name,
    code,
    source: 'library',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    version: 1,
  };
}

const guides = [guideFixture('g1', 'Guide A', 2021), guideFixture('g2', 'Guide B', 2024)];
const styles: Record<string, Style[]> = {
  g1: [styleFixture('s1', 'g1', 'Pale A', 'A1'), styleFixture('s3', 'g1', 'Pale C', 'A3')],
  g2: [styleFixture('s2', 'g2', 'Pale B', 'B1')],
};
const values: RecipeStyleValues = {
  og_sg: 1.052,
  fg_sg: 1.012,
  ibu: 38,
  color_srm: 7,
  abv_pct: 5.4,
};
const details = {
  s1: {
    ...styles.g1![0]!,
    og_min_sg: 1.045,
    og_max_sg: 1.06,
    fg_min_sg: 1.01,
    fg_max_sg: 1.015,
    ibu_min: 30,
    ibu_max: 50,
    srm_min: 5,
    srm_max: 10,
    abv_min_pct: 4.5,
    abv_max_pct: 6.2,
    co2_min_vols: 2.2,
    co2_max_vols: 2.8,
  },
  s2: {
    ...styles.g2![0]!,
    og_min_sg: 1.044,
    og_max_sg: 1.05,
    fg_min_sg: 1.008,
    fg_max_sg: 1.014,
    ibu_min: 30,
    ibu_max: 50,
    srm_min: 8,
    srm_max: 12,
    abv_min_pct: 4.4,
    abv_max_pct: 5.4,
    co2_min_vols: null,
    co2_max_vols: null,
  },
  s3: { ...styles.g1![1]!, og_min_sg: 1.05, og_max_sg: 1.055 },
} as Record<string, Style>;

const labels: StyleComparisonLabels = {
  title: 'Style comparison',
  firstGuide: 'First guide',
  secondGuide: 'Second guide',
  firstStyle: 'First style',
  secondStyle: 'Second style',
  chooseGuide: 'Choose a guide',
  chooseStyle: 'Choose a style',
  loading: 'Loading',
  emptyGuides: 'No guides',
  emptyStyles: 'No styles',
  unavailableValues: 'Recipe values are unavailable.',
  error: 'Request failed',
  access: 'Access denied',
  retry: 'Retry',
  metric: 'Metric',
  recipe: 'Recipe',
  table: 'Style range table',
  missing: 'Unavailable',
  guide: (guide) => `${guide.name} ${guide.year ?? ''}`.trim(),
  style: (style) => (style.code ? `${style.code} · ${style.name}` : style.name),
  metricName: (metric) => metric.toUpperCase(),
  recipeValue: (metric, recipe) => {
    const field = {
      og: recipe.og_sg,
      fg: recipe.fg_sg,
      ibu: recipe.ibu,
      color: recipe.color_srm,
      abv: recipe.abv_pct,
      co2: null,
    }[metric];
    return field == null ? '' : String(field);
  },
  range: (metric, style) => {
    const fields = {
      og: [style.og_min_sg, style.og_max_sg],
      fg: [style.fg_min_sg, style.fg_max_sg],
      ibu: [style.ibu_min, style.ibu_max],
      color: [style.srm_min, style.srm_max],
      abv: [style.abv_min_pct, style.abv_max_pct],
      co2: [style.co2_min_vols, style.co2_max_vols],
    }[metric];
    return fields[0] == null || fields[1] == null ? '' : `${fields[0]} to ${fields[1]}`;
  },
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.mocked(listStyleGuides).mockReset().mockResolvedValue(guides);
  vi.mocked(getRecipeStyleValues).mockReset().mockResolvedValue(values);
  vi.mocked(listGuideStyles)
    .mockReset()
    .mockImplementation(async (_workspace, guideId) => styles[guideId] ?? []);
  vi.mocked(getStyle)
    .mockReset()
    .mockImplementation(async (_workspace, styleId) => details[styleId]!);
});

afterEach(cleanup);

describe('StyleComparison', () => {
  it('shows actual guide ranges beside the stored recipe values', async () => {
    render(<StyleComparison workspaceId="ws" recipeVersionId="v1" labels={labels} />);
    expect(await screen.findByRole('table')).toHaveTextContent('1.052');
    expect(screen.getByRole('table')).toHaveTextContent('1.045 to 1.06');
    expect(screen.getByRole('table')).toHaveTextContent('1.044 to 1.05');
    expect(screen.getByRole('region', { name: 'Style range table' })).toHaveAttribute(
      'tabindex',
      '0',
    );
    expect(getRecipeStyleValues).toHaveBeenCalledWith('ws', 'v1', expect.any(AbortSignal));
  });

  it('lists every guide and compares the first two by default', async () => {
    render(<StyleComparison workspaceId="ws" recipeVersionId="v1" labels={labels} />);
    await screen.findByRole('table');
    expect(screen.getAllByRole('option', { name: 'Guide A 2021' })).toHaveLength(2);
    expect(screen.getAllByRole('option', { name: 'Guide B 2024' })).toHaveLength(2);
    expect(screen.getAllByRole('option', { name: 'Choose a guide' })).toHaveLength(2);
    expect((screen.getByLabelText('First guide') as HTMLSelectElement).value).toBe('g1');
    expect((screen.getByLabelText('Second guide') as HTMLSelectElement).value).toBe('g2');
    expect(screen.getByRole('columnheader', { name: 'A1 · Pale A' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'B1 · Pale B' })).toBeInTheDocument();
    expect(listStyleGuides).toHaveBeenCalledWith('ws', expect.any(AbortSignal));
  });

  it('shows the loading state until the guide list arrives', async () => {
    const pending = deferred<StyleGuide[]>();
    vi.mocked(listStyleGuides).mockReturnValue(pending.promise);
    render(<StyleComparison workspaceId="ws" recipeVersionId="v1" labels={labels} />);
    expect(screen.getByText('Loading')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await act(async () => pending.resolve(guides));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('uses host recipe values without reading the version', async () => {
    render(
      <StyleComparison
        workspaceId="ws"
        recipeVersionId="v1"
        recipeValues={values}
        labels={labels}
      />,
    );
    await screen.findByRole('table');
    expect(getRecipeStyleValues).not.toHaveBeenCalled();
  });

  it('changes guide and style selections', async () => {
    render(<StyleComparison workspaceId="ws" recipeVersionId="v1" labels={labels} />);
    await screen.findByRole('table');
    fireEvent.change(screen.getByLabelText('First guide'), { target: { value: 'g2' } });
    await waitFor(() =>
      expect(listGuideStyles).toHaveBeenCalledWith('ws', 'g2', expect.any(AbortSignal)),
    );
    fireEvent.change(screen.getByLabelText('First style'), { target: { value: 's1' } });
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('compares the first guide with itself when only one guide exists', async () => {
    vi.mocked(listStyleGuides).mockResolvedValue([guides[0]!]);
    render(<StyleComparison workspaceId="ws" recipeVersionId="v1" labels={labels} />);
    await screen.findByRole('table');
    expect((screen.getByLabelText('Second guide') as HTMLSelectElement).value).toBe('g1');
    expect(screen.getAllByRole('columnheader', { name: 'A1 · Pale A' })).toHaveLength(2);
  });

  it('aborts a stale detail request and does not restore it', async () => {
    const pending = deferred<Style>();
    vi.mocked(getStyle).mockImplementation((_workspace, id) => {
      if (id === 's1') return pending.promise;
      return Promise.resolve(details[id]!);
    });
    render(<StyleComparison workspaceId="ws" recipeVersionId="v1" labels={labels} />);
    await waitFor(() => expect(getStyle).toHaveBeenCalledWith('ws', 's1', expect.any(AbortSignal)));
    const signal = vi.mocked(getStyle).mock.calls.find((call) => call[1] === 's1')?.[2];
    fireEvent.change(await screen.findByLabelText('First style'), { target: { value: 's3' } });
    expect(signal?.aborted).toBe(true);
    expect(await screen.findByRole('table')).toHaveTextContent('1.05 to 1.055');
    await act(async () => pending.resolve(details.s1!));
    expect(screen.queryByText('1.045 to 1.06')).not.toBeInTheDocument();
  });

  it('shows missing recipe values and missing ranges without a fit claim', async () => {
    vi.mocked(getRecipeStyleValues).mockResolvedValue({
      og_sg: null,
      fg_sg: null,
      ibu: null,
      color_srm: null,
      abv_pct: null,
    });
    render(<StyleComparison workspaceId="ws" recipeVersionId="v1" labels={labels} />);
    await screen.findByRole('table');
    expect(screen.getByText('Recipe values are unavailable.')).toBeInTheDocument();
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThan(0);
  });

  it('shows access errors and retries', async () => {
    vi.mocked(listStyleGuides)
      .mockRejectedValueOnce(new ApiError(403, null))
      .mockResolvedValueOnce(guides);
    render(<StyleComparison workspaceId="ws" recipeVersionId="v1" labels={labels} />);
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('shows a request error and retries the guide list', async () => {
    vi.mocked(listStyleGuides)
      .mockRejectedValueOnce(new ApiError(500, null))
      .mockResolvedValueOnce(guides);
    render(<StyleComparison workspaceId="ws" recipeVersionId="v1" labels={labels} />);
    expect(await screen.findByText('Request failed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('shows a request error and retries the style list', async () => {
    let failGuide = true;
    vi.mocked(listGuideStyles).mockImplementation(async (_workspace, guideId) => {
      if (guideId === 'g1' && failGuide) {
        failGuide = false;
        throw new ApiError(500, null);
      }
      return styles[guideId] ?? [];
    });
    render(<StyleComparison workspaceId="ws" recipeVersionId="v1" labels={labels} />);
    expect(await screen.findByText('Request failed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('shows the empty state when no guide exists', async () => {
    vi.mocked(listStyleGuides).mockResolvedValue([]);
    render(<StyleComparison workspaceId="ws" recipeVersionId="v1" labels={labels} />);
    expect(await screen.findByText('No guides')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows the empty state when no guide styles exist', async () => {
    vi.mocked(listGuideStyles).mockResolvedValue([]);
    render(<StyleComparison workspaceId="ws" recipeVersionId="v1" labels={labels} />);
    expect(await screen.findByText('No styles')).toBeInTheDocument();
  });
});
