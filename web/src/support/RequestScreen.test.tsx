import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '../api/errors';
import { RequestScreen } from './RequestScreen';
import * as api from './api';

const SAMPLE_REQUEST: api.SupportRequest = {
  workspace_id: 'ws-1',
  id: 'req-1',
  public_number: 42,
  topic: 'billing',
  kind: 'question',
  title: 'Tahsilat sorunu',
  status: 'open',
  github_issue_number: 7,
  messages: [
    {
      id: 'm-1',
      author_kind: 'customer',
      visibility: 'public',
      body: 'Merhaba',
      retracted: false,
      created_at: '2024-01-01T10:00:00Z',
    },
    {
      id: 'm-2',
      author_kind: 'staff',
      visibility: 'internal',
      body: 'İç not',
      retracted: false,
      created_at: '2024-01-01T11:00:00Z',
    },
  ],
};

describe('RequestScreen', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('asks for a reason before opening the request', async () => {
    const getSpy = vi.spyOn(api, 'getSupportRequest').mockResolvedValue(SAMPLE_REQUEST);
    render(<RequestScreen locale="en" number={42} onBack={() => {}} />);

    expect(screen.getByText('Support request')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open request' }));
    expect(await screen.findByText('A reason is required.')).toBeTruthy();
    expect(getSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'checking' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open request' }));

    await waitFor(() => expect(getSpy).toHaveBeenCalledWith(42, 'checking'));
    expect(await screen.findByText('Tahsilat sorunu')).toBeTruthy();
  });

  it('shows the timeline and the GitHub link when present', async () => {
    vi.spyOn(api, 'getSupportRequest').mockResolvedValue(SAMPLE_REQUEST);
    render(<RequestScreen locale="en" number={42} onBack={() => {}} />);

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'checking' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open request' }));

    expect(await screen.findByText('Merhaba')).toBeTruthy();
    expect(screen.getByText('İç not')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'GitHub #7' });
    expect(link.getAttribute('href')).toBe('https://github.com/gristora/gristora/issues/7');
  });

  it('shows a clear state on 403', async () => {
    vi.spyOn(api, 'getSupportRequest').mockRejectedValue(
      new ApiError(403, { code: 'forbidden', title: 'x', status: 403 } as never),
    );
    render(<RequestScreen locale="en" number={42} onBack={() => {}} />);

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'checking' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open request' }));

    expect(await screen.findByText('Access denied')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('sends an internal note and reloads the timeline', async () => {
    const getSpy = vi.spyOn(api, 'getSupportRequest').mockResolvedValue(SAMPLE_REQUEST);
    const postSpy = vi.spyOn(api, 'postSupportRequestMessage').mockResolvedValue({ id: 'new-msg' });
    render(<RequestScreen locale="en" number={42} onBack={() => {}} />);

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'checking' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open request' }));
    await screen.findByText('Tahsilat sorunu');

    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'internal note' } });
    fireEvent.click(screen.getByLabelText('Internal note (not shown to the customer)'));
    fireEvent.click(screen.getByRole('button', { name: 'Send internal note' }));

    await waitFor(() =>
      expect(postSpy).toHaveBeenCalledWith(42, {
        body: 'internal note',
        internal: true,
        reason: 'checking',
      }),
    );
    expect(getSpy).toHaveBeenCalledTimes(2);
    expect(await screen.findByText('Message sent.')).toBeTruthy();
  });
});
