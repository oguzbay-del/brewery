import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({
  addSupportMessage: vi.fn(),
  createSupportRequest: vi.fn(),
  getSupportRequest: vi.fn(),
  listSupportRequests: vi.fn(),
  resolveSupportRequest: vi.fn(),
}));
const grantsApi = vi.hoisted(() => ({
  createSupportGrant: vi.fn(),
  listSupportAccessHistory: vi.fn(),
  revokeSupportGrant: vi.fn(),
}));
vi.mock('./api', () => api);
vi.mock('./grantsApi', () => grantsApi);

import { E63Route, titleFromMessage } from './E63Route';
import { e63Text } from './text';

const text = e63Text('en');

const request = {
  id: 'r-1',
  public_number: 4182,
  topic: 'recipes',
  title: 'Cannot publish a version',
  status: 'answered',
  created_at: '2026-12-01T08:00:00Z',
  updated_at: '2026-12-02T08:00:00Z',
  version: 2,
};
const detail = {
  request,
  messages: [
    {
      id: 'm-1',
      author: 'customer',
      body: 'Publish fails',
      retracted: false,
      attachment_count: 0,
      created_at: '2026-12-01T08:00:00Z',
      version: 1,
    },
    {
      id: 'm-2',
      author: 'staff',
      body: 'We look at it',
      retracted: false,
      attachment_count: 0,
      created_at: '2026-12-01T09:00:00Z',
      version: 1,
    },
  ],
};
const grant = {
  id: 'g-1',
  request_id: 'r-1',
  starts_at: '2026-12-01T08:00:00Z',
  ends_at: '2026-12-04T08:00:00Z',
  emergency: false,
  revoked_at: null,
  version: 1,
};

function stub({ grants = [grant] as unknown[] | null } = {}) {
  api.listSupportRequests.mockResolvedValue({ items: [request], next_cursor: null });
  api.getSupportRequest.mockResolvedValue(detail);
  if (grants === null)
    grantsApi.listSupportAccessHistory.mockRejectedValue(new ApiError(403, null));
  else grantsApi.listSupportAccessHistory.mockResolvedValue({ grants, actions: [] });
}

const renderRoute = () => render(<E63Route workspaceId="w" locale="en" newKey={() => 'key-1'} />);

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E63Route', () => {
  it('lists the requests and opens a thread with its access time limit', async () => {
    stub();
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: 'Cannot publish a version' }));
    expect(await screen.findByText('We look at it')).toBeInTheDocument();
    expect(screen.getByText('#4182 · Recipes')).toBeInTheDocument();
    expect(screen.getByText(text.accessUntil)).toBeInTheDocument();
    expect(api.getSupportRequest).toHaveBeenCalledWith('w', 'r-1');
  });

  it('sends a reply with an idempotency key', async () => {
    stub();
    api.addSupportMessage.mockResolvedValue({});
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: 'Cannot publish a version' }));
    fireEvent.change(await screen.findByRole('textbox', { name: text.reply }), {
      target: { value: 'Thanks' },
    });
    fireEvent.click(screen.getByRole('button', { name: text.replySend }));
    await waitFor(() =>
      expect(api.addSupportMessage).toHaveBeenCalledWith('w', 'r-1', { body: 'Thanks' }, 'key-1'),
    );
  });

  it.each([
    [409, text.failure['409'].title],
    [429, text.failure['429'].title],
    [403, text.failure['403'].title],
  ])('shows a visible state for a %s reply answer', async (status, title) => {
    stub();
    api.addSupportMessage.mockRejectedValue(new ApiError(status, null));
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: 'Cannot publish a version' }));
    fireEvent.change(await screen.findByRole('textbox', { name: text.reply }), {
      target: { value: 'Thanks' },
    });
    fireEvent.click(screen.getByRole('button', { name: text.replySend }));
    expect(await screen.findByText(title)).toBeInTheDocument();
  });

  it('resolves a request and revokes the grant', async () => {
    stub();
    api.resolveSupportRequest.mockResolvedValue({
      ...detail,
      request: { ...request, status: 'resolved' },
    });
    grantsApi.revokeSupportGrant.mockResolvedValue(undefined);
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: 'Cannot publish a version' }));
    fireEvent.click(await screen.findByRole('button', { name: text.resolve }));
    await waitFor(() => expect(api.resolveSupportRequest).toHaveBeenCalledWith('w', 'r-1'));
    expect(await screen.findByText('Resolved', { selector: '*:not(button)' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: text.revokeAccess }));
    await waitFor(() => expect(grantsApi.revokeSupportGrant).toHaveBeenCalledWith('w', 'g-1'));
  });

  it('opens a request with a grant when the user turns access on', async () => {
    stub({ grants: [] });
    api.createSupportRequest.mockResolvedValue({
      request: { ...request, id: 'r-2', status: 'open' },
      messages: [],
    });
    grantsApi.createSupportGrant.mockResolvedValue(grant);
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: text.newRequest }));
    fireEvent.change(screen.getByRole('textbox', { name: text.message }), {
      target: { value: 'Brew day sync' },
    });
    fireEvent.click(screen.getByRole('switch', { name: new RegExp(text.access) }));
    fireEvent.click(screen.getByRole('button', { name: text.send }));
    await waitFor(() =>
      expect(api.createSupportRequest).toHaveBeenCalledWith(
        'w',
        { topic: 'other', title: 'Brew day sync', body: 'Brew day sync' },
        'key-1',
      ),
    );
    await waitFor(() =>
      expect(grantsApi.createSupportGrant).toHaveBeenCalledWith(
        'w',
        { request_id: 'r-2' },
        'key-1',
      ),
    );
  });

  it('hides the access toggle without the grant permission', async () => {
    stub({ grants: null });
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: text.newRequest }));
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('shows the empty state of the request list', async () => {
    stub();
    api.listSupportRequests.mockResolvedValue({ items: [], next_cursor: null });
    renderRoute();
    expect(await screen.findByText(text.requestsEmpty)).toBeInTheDocument();
  });

  it('drops the requests, thread and grants of the old workspace on a workspace change', async () => {
    stub();
    const view = render(<E63Route workspaceId="a" locale="en" newKey={() => 'key-1'} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cannot publish a version' }));
    expect(await screen.findByText('We look at it')).toBeInTheDocument();

    api.listSupportRequests.mockReturnValue(new Promise(() => undefined));
    grantsApi.listSupportAccessHistory.mockReturnValue(new Promise(() => undefined));
    api.getSupportRequest.mockClear();
    view.rerender(<E63Route workspaceId="b" locale="en" newKey={() => 'key-1'} />);

    expect(screen.getByText(text.loadingTitle)).toBeInTheDocument();
    expect(screen.queryByText('We look at it')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Cannot publish a version' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(text.accessUntil)).not.toBeInTheDocument();
    expect(api.listSupportRequests).toHaveBeenLastCalledWith('b');
    expect(api.getSupportRequest).not.toHaveBeenCalled();
  });

  it('shows loading first', () => {
    stub();
    api.listSupportRequests.mockReturnValue(new Promise(() => undefined));
    renderRoute();
    expect(screen.getByText(text.loadingTitle)).toBeInTheDocument();
  });

  it('shows the permission state for 403', async () => {
    stub();
    api.listSupportRequests.mockRejectedValue(new ApiError(403, null));
    renderRoute();
    expect(await screen.findByText(text.permissionTitle)).toBeInTheDocument();
  });

  it('shows an error and retries', async () => {
    stub();
    api.listSupportRequests.mockRejectedValueOnce(new ApiError(500, null));
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: text.retry }));
    expect(
      await screen.findByRole('button', { name: 'Cannot publish a version' }),
    ).toBeInTheDocument();
  });

  it('makes the title from the first non-empty line', () => {
    expect(titleFromMessage('\n  First line \nsecond')).toBe('First line');
    expect(titleFromMessage('   ')).toBe('');
    expect(titleFromMessage('x'.repeat(250))).toHaveLength(200);
  });

  it('has Turkish text', () => {
    expect(e63Text('tr').title).toBe('Yardım ve destek');
  });
});
