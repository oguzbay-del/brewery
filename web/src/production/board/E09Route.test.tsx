import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { productionBoardLabels } from '../../i18n/productScreenLabels';

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('../../api/client', () => api);
vi.mock('../../i18n/useText', () => ({ useTranslate: () => (key: string) => key }));

import { E09Route } from './E09Route';

const labels = productionBoardLabels((key) => key);

const vessel = { id: 'v1', name: 'Kettle 1', code: 'K-001', cleaning_status: 'clean' };
const batch = { id: 'b1', name: 'Batch 1', code: 'B-001', stage: 'brewing' };

function mockLists(): void {
  api.apiFetch.mockImplementation((url: string) =>
    Promise.resolve(url.includes('/vessels') ? { items: [vessel] } : { items: [batch] }),
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E09Route', () => {
  it('shows the vessel and batch lists when allowed', async () => {
    mockLists();
    render(<E09Route workspaceId="w" allowed />);
    expect(await screen.findByText('Kettle 1')).toBeInTheDocument();
    expect(await screen.findByText('Batch 1')).toBeInTheDocument();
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
