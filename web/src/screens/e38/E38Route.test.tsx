import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({ listGuideStyles: vi.fn(), listStyleMappings: vi.fn() }));
vi.mock('./api', () => api);

import { E38Route } from './E38Route';
import { e38Text } from './text';

const text = e38Text('en');
const bjcp = {
  items: [
    { id: 's1', name: 'Pale Ale', og_min_sg: 1.045, og_max_sg: 1.06, ibu_min: 30, ibu_max: 50 },
    { id: 's2', name: 'Stout', og_min_sg: 1.05, og_max_sg: 1.07 },
  ],
};
const ba = { items: [{ id: 'b1', name: 'American Pale', og_min_sg: 1.044, og_max_sg: 1.056 }] };
const mappings = { items: [{ from_style_id: 's1', to_style_id: 'b1' }] };

function mockOk(): void {
  api.listGuideStyles.mockImplementation((_w: string, guide: string) =>
    Promise.resolve(guide === 'g1' ? bjcp : ba),
  );
  api.listStyleMappings.mockResolvedValue(mappings);
}

function view() {
  return render(<E38Route workspaceId="w" bjcpGuideId="g1" baGuideId="g2" />);
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E38Route', () => {
  it('shows server ranges of both guides without computing fit', async () => {
    mockOk();
    view();
    expect(screen.getByText(text.loading)).toBeInTheDocument();
    expect(await screen.findByText('1.045–1.060')).toBeInTheDocument();
    expect(screen.getByText('1.044–1.056')).toBeInTheDocument();
    expect(api.listStyleMappings).toHaveBeenCalledWith('w', 'g1', 'g2', expect.anything());
  });

  it('leaves the second guide empty when a style has no mapping', async () => {
    mockOk();
    view();
    await screen.findByText('1.045–1.060');
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.style) }));
    fireEvent.click(await screen.findByRole('option', { name: 'Stout' }));
    expect(await screen.findByText('1.050–1.070')).toBeInTheDocument();
    expect(screen.queryByText('1.044–1.056')).toBeNull();
  });

  it('shows an empty state when the guide has no styles', async () => {
    api.listGuideStyles.mockResolvedValue({ items: [] });
    api.listStyleMappings.mockResolvedValue({ items: [] });
    view();
    expect(await screen.findByText(text.emptyTitle)).toBeInTheDocument();
  });

  it('shows an error and retries', async () => {
    api.listGuideStyles.mockRejectedValue(new ApiError(500, null));
    api.listStyleMappings.mockRejectedValue(new ApiError(500, null));
    view();
    expect(await screen.findByText(text.errorTitle)).toBeInTheDocument();
    mockOk();
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    await waitFor(() => expect(screen.getByText('1.045–1.060')).toBeInTheDocument());
  });

  it('clears the old comparison and ignores a late response after a guide change', async () => {
    let resolveOld!: (value: typeof bjcp) => void;
    const oldResponse = new Promise<typeof bjcp>((resolve) => {
      resolveOld = resolve;
    });
    api.listGuideStyles.mockImplementation((_w: string, guide: string) => {
      if (guide === 'pending') return oldResponse;
      if (guide === 'g1') return Promise.resolve(bjcp);
      if (guide === 'g3') {
        return Promise.resolve({
          items: [{ id: 'new', name: 'New', og_min_sg: 1.1, og_max_sg: 1.2 }],
        });
      }
      return Promise.resolve(ba);
    });
    api.listStyleMappings.mockResolvedValue({ items: [] });
    const { rerender } = view();
    expect(await screen.findByText('1.045–1.060')).toBeInTheDocument();
    rerender(<E38Route workspaceId="w" bjcpGuideId="pending" baGuideId="g2" />);
    expect(screen.getByText(text.loading)).toBeInTheDocument();
    expect(screen.queryByText('1.045–1.060')).toBeNull();
    rerender(<E38Route workspaceId="w" bjcpGuideId="g3" baGuideId="g2" />);
    expect(screen.getByText(text.loading)).toBeInTheDocument();
    expect(await screen.findByText('1.100–1.200')).toBeInTheDocument();
    await act(async () => {
      resolveOld(bjcp);
      await oldResponse;
    });
    expect(screen.getByText('1.100–1.200')).toBeInTheDocument();
    expect(screen.queryByText('1.045–1.060')).toBeNull();
  });

  it('shows a forbidden state on 403', async () => {
    api.listGuideStyles.mockRejectedValue(new ApiError(403, null));
    api.listStyleMappings.mockRejectedValue(new ApiError(403, null));
    view();
    expect(await screen.findByText(text.forbiddenTitle)).toBeInTheDocument();
  });
});
