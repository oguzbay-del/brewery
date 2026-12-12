import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SearchRoute } from './SearchRoute';
import { searchText } from './text';

const hit = {
  type: 'recipe',
  id: '0192f1c0-7a3b-7000-8000-000000000001',
  title: 'Citra Pale Ale',
  rank: 1,
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function search(query: string) {
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: query } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(250);
  });
}

it.each(['tr', 'en'] as const)(
  'renders complete %s labels without a workspace request',
  (locale) => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const text = searchText(locale);
    const { rerender } = render(
      <SearchRoute workspaceId={null} locale={locale} onSelect={vi.fn()} />,
    );
    expect(screen.getByText(text.workspaceRequired)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    rerender(<SearchRoute workspaceId="workspace-a" locale={locale} onSelect={vi.fn()} />);
    expect(screen.getByRole('heading', { name: text.title })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: text.query })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: text.categories.recipe })).toBeInTheDocument();
  },
);

it('uses the API client and passes the server result to shell navigation', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [hit] })));
  vi.stubGlobal('fetch', fetch);
  const onSelect = vi.fn();
  render(<SearchRoute workspaceId="workspace-a" locale="en" onSelect={onSelect} />);
  await search('  citra  ');
  expect(fetch).toHaveBeenCalledWith(
    '/v1/workspaces/workspace-a/search?q=citra',
    expect.objectContaining({ credentials: 'include', signal: expect.any(AbortSignal) }),
  );
  fireEvent.click(screen.getByRole('button', { name: hit.title }));
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining(hit));
});

it('clears results and the previous query when the workspace changes', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [hit] })));
  vi.stubGlobal('fetch', fetch);
  const { rerender } = render(
    <SearchRoute workspaceId="workspace-a" locale="en" onSelect={vi.fn()} />,
  );
  await search('citra');
  expect(screen.getByRole('button', { name: hit.title })).toBeInTheDocument();
  rerender(<SearchRoute workspaceId="workspace-b" locale="en" onSelect={vi.fn()} />);
  expect(screen.queryByRole('button', { name: hit.title })).not.toBeInTheDocument();
  expect(screen.getByRole('searchbox')).toHaveValue('');
  await act(async () => {
    await vi.advanceTimersByTimeAsync(250);
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('renders the real client permission response without retry or result navigation', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: 'forbidden', status: 403 }), {
        status: 403,
        headers: { 'Content-Type': 'application/problem+json' },
      }),
    ),
  );
  const onSelect = vi.fn();
  render(<SearchRoute workspaceId="workspace-a" locale="tr" onSelect={onSelect} />);
  await search('citra');
  expect(screen.getByText(searchText('tr').forbidden)).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(onSelect).not.toHaveBeenCalled();
});
