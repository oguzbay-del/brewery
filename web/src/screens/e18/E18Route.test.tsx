import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({ compareRecipeVersions: vi.fn() }));
vi.mock('./api', () => api);

import { E18Route, mapRows } from './E18Route';
import { e18Text } from './text';

const text = e18Text('en');
const brief = (number: number) => ({ id: `v${number}`, recipe_id: 'r', number });
const ui = <E18Route workspaceId="w" versionId="v1" otherVersionId="v2" />;

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E18Route', () => {
  it('maps header, summary and line diffs to rows', async () => {
    api.compareRecipeVersions.mockResolvedValue({
      a: brief(1),
      b: brief(2),
      fields: [{ field: 'name', a: 'Old', b: 'New' }],
      summary: [
        { field: 'og_sg', a: 1.05, b: 1.055 },
        { field: 'ibu', a: 38.127456, b: 40 },
        { field: 'color_srm', a: 7.2549, b: null },
      ],
      lines: {
        fermentables: {
          added: [{ name: 'Munich' }],
          removed: [],
          changed: [{ key: 'Pale#1', fields: [{ field: 'amount', a: 4, b: 5 }] }],
        },
      },
    });
    render(ui);
    expect(await screen.findByText('New')).toBeInTheDocument();
    expect(screen.getByText('Original gravity')).toBeInTheDocument();
    // Gravity has three decimals, IBU and colour one (#1890).
    expect(screen.getByText('1.050')).toBeInTheDocument();
    expect(screen.getByText('38.1')).toBeInTheDocument();
    expect(screen.getByText('7.3')).toBeInTheDocument();
    expect(screen.getByText('fermentables/Munich')).toBeInTheDocument();
    expect(screen.getByText('Pale#1/amount')).toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: `${text.versionPrefix} 2` }),
    ).toBeInTheDocument();
    expect(api.compareRecipeVersions).toHaveBeenCalledWith('w', 'v1', 'v2', expect.anything());
  });

  it('formats each numeric summary field and keeps close values apart', async () => {
    api.compareRecipeVersions.mockResolvedValue({
      a: brief(1),
      b: brief(2),
      fields: [],
      summary: [
        { field: 'ibu', a: 38.12, b: 38.14 },
        { field: 'abv_pct', a: 5.2345, b: 6.04 },
        { field: 'honey_pct', a: 12.3456, b: null },
        { field: 'est_cells_ml', a: 1234.5678, b: 9.96 },
      ],
      lines: {},
    });
    render(ui);
    // Both IBU values round to 38.1: they are shown with more decimals.
    expect(await screen.findByText('38.12')).toBeInTheDocument();
    expect(screen.getByText('38.14')).toBeInTheDocument();
    expect(screen.getByText('5.2')).toBeInTheDocument();
    expect(screen.getByText('6')).toBeInTheDocument();
    expect(screen.getByText('12.3')).toBeInTheDocument();
    expect(screen.getByText('1,234.6')).toBeInTheDocument();
    expect(screen.getByText('10')).toBeInTheDocument();
  });

  it('hides a change below the shown precision', async () => {
    api.compareRecipeVersions.mockResolvedValue({
      a: brief(1),
      b: brief(2),
      fields: [],
      summary: [{ field: 'og_sg', a: 1.0501, b: 1.0504 }],
      lines: {},
    });
    render(ui);
    expect(await screen.findByText(text.empty)).toBeInTheDocument();
    expect(screen.queryByText('1.050')).not.toBeInTheDocument();
  });

  it('formats the numbers of fields and lines in the locale', () => {
    const data = {
      a: brief(1),
      b: brief(2),
      fields: [{ field: 'efficiency_pct', a: 72.5, b: 75 }],
      summary: [],
      lines: {
        hops: {
          added: [],
          removed: [],
          changed: [{ key: 'Saaz#1', fields: [{ field: 'amount', a: 4.5, b: 0.0284 }] }],
        },
      },
    };
    const rows = mapRows(data, e18Text('tr'), 'tr-TR');
    expect(rows.map((row) => [row.left, row.right])).toEqual([
      ['72,5', '75'],
      ['4,5', '0,0284'],
    ]);
  });

  it('shows the empty table state when there are no differences', async () => {
    api.compareRecipeVersions.mockResolvedValue({
      a: brief(1),
      b: brief(2),
      fields: [],
      summary: [],
      lines: { fermentables: { added: [], removed: [], changed: [] } },
    });
    render(ui);
    expect(await screen.findByText(text.empty)).toBeInTheDocument();
  });

  it('shows loading first', () => {
    api.compareRecipeVersions.mockReturnValue(new Promise(() => undefined));
    render(ui);
    expect(screen.getByText(text.loading)).toBeInTheDocument();
  });

  it('shows a server error and retries', async () => {
    api.compareRecipeVersions.mockRejectedValueOnce(new ApiError(500, null));
    api.compareRecipeVersions.mockResolvedValue({
      a: brief(1),
      b: brief(2),
      fields: [],
      summary: [],
      lines: {},
    });
    render(ui);
    fireEvent.click(await screen.findByRole('button', { name: text.retry }));
    await waitFor(() => expect(api.compareRecipeVersions).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(text.empty)).toBeInTheDocument();
  });

  it('clears old rows and ignores an obsolete response after a pair change', async () => {
    let resolveOld!: (value: unknown) => void;
    let resolveNew!: (value: unknown) => void;
    api.compareRecipeVersions
      .mockResolvedValueOnce({
        a: brief(1),
        b: brief(2),
        fields: [{ field: 'name', a: 'Initial', b: 'Initial result' }],
        summary: [],
        lines: {},
      })
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveNew = resolve;
        }),
      );
    const { rerender } = render(ui);
    expect(await screen.findByText('Initial result')).toBeInTheDocument();
    rerender(<E18Route workspaceId="w" versionId="v1" otherVersionId="v3" />);
    expect(screen.queryByText('Initial result')).not.toBeInTheDocument();
    rerender(<E18Route workspaceId="w" versionId="v1" otherVersionId="v4" />);
    await act(async () => {
      resolveNew({
        a: brief(1),
        b: brief(4),
        fields: [{ field: 'name', a: 'New', b: 'Latest result' }],
        summary: [],
        lines: {},
      });
    });
    expect(await screen.findByText('Latest result')).toBeInTheDocument();
    await act(async () => {
      resolveOld({
        a: brief(1),
        b: brief(3),
        fields: [{ field: 'name', a: 'Old', b: 'Obsolete result' }],
        summary: [],
        lines: {},
      });
    });
    expect(screen.getByText('Latest result')).toBeInTheDocument();
    expect(screen.queryByText('Obsolete result')).not.toBeInTheDocument();
  });

  it('shows forbidden for 403', async () => {
    api.compareRecipeVersions.mockRejectedValue(new ApiError(403, null));
    render(ui);
    expect(await screen.findByText(text.forbiddenTitle)).toBeInTheDocument();
  });

  it('shows not found for 404', async () => {
    api.compareRecipeVersions.mockRejectedValue(new ApiError(404, null));
    render(ui);
    expect(await screen.findByText(text.notFoundTitle)).toBeInTheDocument();
  });
});
