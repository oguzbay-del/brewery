import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({ getContainer: vi.fn(), printLabels: vi.fn() }));
vi.mock('../../containers/api', () => api);

import { defaultPaper, E44Route } from './E44Route';
import { e44Text } from './text';

const text = e44Text('en');

const container = {
  id: 'c-1',
  serial_number: 'K-0042',
  package_type_id: 'pt-1',
  package_type_name: '20 L keg',
  package_kind: 'keg',
  volume_l: 20,
  status: 'filled',
  last_lot_id: 'lot-7',
  created_at: '2026-12-01T08:00:00Z',
  updated_at: '2026-12-02T08:00:00Z',
  version: 3,
};

function renderRoute(canWrite = true, onDownload = vi.fn()) {
  render(
    <E44Route
      workspaceId="w"
      containerId="c-1"
      canWrite={canWrite}
      locale="en"
      paper="a4"
      onDownload={onDownload}
    />,
  );
  return onDownload;
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E44Route', () => {
  it('shows the label fields of the container and does not print on render', async () => {
    api.getContainer.mockResolvedValue({ container, events: [] });
    renderRoute();
    expect(await screen.findByText('K-0042')).toBeInTheDocument();
    expect(screen.getByText('20 L keg')).toBeInTheDocument();
    expect(screen.getByText('20 L')).toBeInTheDocument();
    expect(screen.getByText('Filled')).toBeInTheDocument();
    expect(screen.getByText('lot-7')).toBeInTheDocument();
    expect(screen.getByText(text.printNoticeTitle)).toBeInTheDocument();
    expect(api.getContainer).toHaveBeenCalledWith('w', 'c-1', expect.anything());
    expect(api.printLabels).not.toHaveBeenCalled();
  });

  it('prints only on press and saves the PDF', async () => {
    api.getContainer.mockResolvedValue({ container, events: [] });
    const blob = new Blob(['%PDF']);
    api.printLabels.mockResolvedValue(blob);
    const onDownload = renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: text.printLabel }));
    await waitFor(() => expect(onDownload).toHaveBeenCalledWith(blob, 'label-K-0042.pdf'));
    expect(api.printLabels).toHaveBeenCalledWith('w', ['c-1'], 'a4');
    expect(await screen.findByText(text.printDoneTitle)).toBeInTheDocument();
  });

  it('shows a print permission error for 403', async () => {
    api.getContainer.mockResolvedValue({ container, events: [] });
    api.printLabels.mockRejectedValue(new ApiError(403, null));
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: text.printLabel }));
    expect(await screen.findByText(text.printForbiddenTitle)).toBeInTheDocument();
  });

  it('disables print without write access', async () => {
    api.getContainer.mockResolvedValue({ container, events: [] });
    renderRoute(false);
    expect(await screen.findByRole('button', { name: text.printLabel })).toBeDisabled();
  });

  it('shows loading first', () => {
    api.getContainer.mockReturnValue(new Promise(() => undefined));
    renderRoute();
    expect(screen.getByText(text.loadingTitle)).toBeInTheDocument();
  });

  it('shows not found for 404', async () => {
    api.getContainer.mockRejectedValue(new ApiError(404, null));
    renderRoute();
    expect(await screen.findByText(text.notFoundTitle)).toBeInTheDocument();
  });

  it('shows forbidden for 403', async () => {
    api.getContainer.mockRejectedValue(new ApiError(403, null));
    renderRoute();
    expect(await screen.findByText(text.forbiddenTitle)).toBeInTheDocument();
  });

  it('shows an error and retries', async () => {
    api.getContainer.mockRejectedValueOnce(new ApiError(500, null));
    api.getContainer.mockResolvedValue({ container, events: [] });
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: text.retry }));
    expect(await screen.findByText('K-0042')).toBeInTheDocument();
    expect(api.getContainer).toHaveBeenCalledTimes(2);
  });

  it('picks US Letter for US and Canada only', () => {
    expect(defaultPaper('en-US')).toBe('letter');
    expect(defaultPaper('en-CA')).toBe('letter');
    expect(defaultPaper('en-GB')).toBe('a4');
    expect(defaultPaper('tr')).toBe('a4');
    expect(defaultPaper(undefined)).toBe('a4');
  });

  it('has Turkish text', () => {
    expect(e44Text('tr').title).toBe('Etiket bilgisi');
  });
  it('hides and cannot print the old container while the new container loads', async () => {
    api.getContainer.mockResolvedValueOnce({ container, events: [] });
    const view = render(
      <E44Route workspaceId="w" containerId="c-1" canWrite locale="en" paper="a4" />,
    );
    expect(await screen.findByText('K-0042')).toBeInTheDocument();

    api.getContainer.mockReturnValue(new Promise(() => undefined));
    view.rerender(<E44Route workspaceId="w" containerId="c-2" canWrite locale="en" paper="a4" />);

    expect(screen.queryByText('K-0042')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.printLabel })).not.toBeInTheDocument();
    expect(api.getContainer).toHaveBeenLastCalledWith('w', 'c-2', expect.anything());
    expect(api.printLabels).not.toHaveBeenCalled();
  });
});
