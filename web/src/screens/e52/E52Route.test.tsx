import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { E52Route } from './E52Route';

const request = vi.fn<typeof fetch>();

beforeEach(() => {
  localStorage.setItem('demleme.locale', 'en');
  request.mockReset();
  vi.stubGlobal('fetch', request);
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

function mount() {
  return render(<E52Route workspaceId="ws" onCancel={vi.fn()} />);
}

describe('E52 route', () => {
  it('connects the screen to the API', async () => {
    request.mockResolvedValueOnce(Response.json({ items: [] }));
    request.mockResolvedValueOnce(Response.json({ id: 'i', name: 'Nelson' }));
    mount();
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), {
      target: { value: 'Nelson' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(request.mock.calls[1]?.[1]).toMatchObject({
        method: 'POST',
        body: expect.stringContaining('Nelson'),
      }),
    );
  });

  it.each([
    [500, 'The request failed'],
    [403, 'Access denied'],
    [204, 'No results'],
  ] as const)('maps HTTP %s to the screen state', async (status, label) => {
    request.mockImplementation(async () => new Response(null, { status }));
    mount();
    expect(await screen.findByText(label)).toBeVisible();
  });
});
