import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { productionBoardLabels } from '../../i18n/productScreenLabels';

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('../../api/client', () => api);
vi.mock('../../i18n/useText', () => ({ useTranslate: () => (key: string) => key }));

import { E09Route } from './E09Route';

const labels = productionBoardLabels((key) => key);

const vessel = { id: 'v1', name: 'Kettle 1' };
const batch = { batch_id: 'b1', recipe_name: 'Batch 1', day: 1 };

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E09Route', () => {
  it('shows the aggregate production board when allowed', async () => {
    api.apiFetch.mockResolvedValue({
      columns: [{ stage: 'brewing', batches: [batch] }],
      unassigned_vessels: [vessel],
    });
    render(<E09Route workspaceId="w" allowed />);
    expect(await screen.findByRole('link', { name: 'Kettle 1' })).toHaveAttribute(
      'href',
      '#/vessels/v1',
    );
    expect(await screen.findByText('Batch 1')).toBeInTheDocument();
    expect(api.apiFetch).toHaveBeenCalledTimes(1);
    expect(api.apiFetch).toHaveBeenCalledWith('/v1/workspaces/w/production/board', {
      signal: expect.any(AbortSignal),
    });
  });

  it('shows the denied state and does not fetch when not allowed', () => {
    render(<E09Route workspaceId="w" allowed={false} />);
    expect(screen.getByText(labels.denied)).toBeInTheDocument();
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  it('shows the retry button when the load fails', async () => {
    api.apiFetch.mockRejectedValue(new ApiError(500, null));
    render(<E09Route workspaceId="w" allowed />);
    expect((await screen.findAllByRole('button', { name: labels.retry })).length).toBeGreaterThan(
      0,
    );
  });
});
