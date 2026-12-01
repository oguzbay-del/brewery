import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listSupportRequests: vi.fn(),
  createSupportRequest: vi.fn(),
  getSupportRequest: vi.fn(),
  resolveSupportRequest: vi.fn(),
}));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

import SupportScreen from './SupportScreen';

const request = {
  id: 'r-1',
  public_number: 4182,
  topic: 'recipes',
  title: 'Recipe is missing',
  status: 'answered',
  created_at: '2026-11-30T09:00:00Z',
  updated_at: '2026-11-30T10:00:00Z',
  version: 1,
};
const detail = {
  request,
  messages: [
    {
      id: 'm-1',
      author: 'staff',
      body: 'The recipe was restored.',
      retracted: false,
      attachment_count: 0,
      created_at: '2026-11-30T10:00:00Z',
      version: 1,
    },
  ],
};

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.listSupportRequests.mockResolvedValue({ items: [], next_cursor: null });
  api.getSupportRequest.mockResolvedValue(detail);
  api.createSupportRequest.mockResolvedValue(detail);
  api.resolveSupportRequest.mockResolvedValue({
    ...detail,
    request: { ...request, status: 'resolved' },
  });
});

afterEach(cleanup);

describe('SupportScreen', () => {
  it('shows a safe empty state', async () => {
    render(<SupportScreen workspaceId="ws-1" />);
    expect(await screen.findByText('No support requests.')).toBeInTheDocument();
    expect(screen.getByText(/does not grant support access/i)).toBeInTheDocument();
  });

  it('loads request details with the existing contract', async () => {
    api.listSupportRequests.mockResolvedValue({ items: [request], next_cursor: null });
    render(<SupportScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /Recipe is missing/ }));

    expect(await screen.findByText('The recipe was restored.')).toBeInTheDocument();
    expect(api.getSupportRequest).toHaveBeenCalledWith('ws-1', 'r-1', expect.any(AbortSignal));
  });

  it('creates only documented request fields', async () => {
    render(<SupportScreen workspaceId="ws-1" />);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Cannot find recipe' } });
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'The recipe is missing from my list.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    await waitFor(() =>
      expect(api.createSupportRequest).toHaveBeenCalledWith('ws-1', {
        topic: 'other',
        title: 'Cannot find recipe',
        body: 'The recipe is missing from my list.',
      }),
    );
  });

  it('does not submit blank fields', () => {
    render(<SupportScreen workspaceId="ws-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(api.createSupportRequest).not.toHaveBeenCalled();
  });
});
