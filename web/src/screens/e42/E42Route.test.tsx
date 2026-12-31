import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { E42Route } from './E42Route';
import { auditText } from './text';

const api = vi.hoisted(() => ({ getAuditEntries: vi.fn() }));
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  getAuditEntries: api.getAuditEntries,
}));
const entry = {
  id: 'entry-1',
  occurred_at: '2026-12-12T10:00:00Z',
  actor: { id: 'actor-1', display_name: 'Ada' },
  action: 'recipe.approve',
  resource_type: 'recipe',
  resource_id: 'recipe-1',
  summary: 'Recipe approved',
  request_id: 'request-1',
  via: 'app',
  client_name: null as string | null,
};

beforeEach(() => api.getAuditEntries.mockReset());
afterEach(cleanup);

it.each(['tr', 'en'] as const)('requires a workspace and loads %s text', async (locale) => {
  api.getAuditEntries.mockResolvedValue({ items: [] });
  const text = auditText(locale);
  const { rerender } = render(<E42Route workspaceId={null} locale={locale} />);
  expect(screen.getByText(text.workspace)).toBeInTheDocument();
  expect(api.getAuditEntries).not.toHaveBeenCalled();
  rerender(<E42Route workspaceId="ws-1" locale={locale} />);
  await screen.findByText(text.empty.title);
  expect(screen.getByRole('heading', { name: text.title })).toBeInTheDocument();
});

it.each(['tr', 'en'] as const)(
  'shows a localized fallback for empty and blank actor names (%s)',
  async (locale) => {
    const emptyName = {
      ...entry,
      id: 'entry-2',
      actor: { id: '11111111-2222-3333-4444-555555555555', display_name: '' },
      summary: 'Redacted entry',
    };
    const blankName = {
      ...entry,
      id: 'entry-3',
      actor: { id: '66666666-7777-8888-9999-000000000000', display_name: '   ' },
      summary: 'Whitespace entry',
    };
    api.getAuditEntries.mockResolvedValue({ items: [entry, emptyName, blankName] });
    const text = auditText(locale);
    render(<E42Route workspaceId="ws-1" locale={locale} />);
    await screen.findByText('Ada');
    expect(screen.getAllByText(text.unknownActor)).toHaveLength(2);
    expect(screen.queryByText(/11111111-2222-3333-4444-555555555555/)).not.toBeInTheDocument();
    expect(screen.queryByText(/66666666-7777-8888-9999-000000000000/)).not.toBeInTheDocument();
    expect(screen.queryByText('actor-1')).not.toBeInTheDocument();
    const headers = screen.getAllByRole('rowheader');
    expect(headers.length).toBeGreaterThan(0);
    for (const header of headers) expect(header.textContent?.trim()).not.toBe('');
    expect(screen.queryByText('Recipe approved')).not.toBeInTheDocument();
  },
);

it.each([
  ['tr', 'Tarif onayı'],
  ['en', 'Recipe approval'],
] as const)('names the audit action in %s and keeps an unknown code', async (locale, name) => {
  api.getAuditEntries.mockResolvedValue({
    items: [entry, { ...entry, id: 'entry-2', action: 'batch.new_event' }],
  });
  render(<E42Route workspaceId="ws-1" locale={locale} />);
  expect(await screen.findByRole('gridcell', { name })).toBeInTheDocument();
  expect(screen.getByRole('gridcell', { name: 'batch.new_event' })).toBeInTheDocument();
  expect(screen.queryByText(entry.occurred_at)).not.toBeInTheDocument();
});

it.each([
  [
    'tr',
    'Bağlı uygulama kayıt yazdı · MCP üzerinden · Claude',
    'Bağlı uygulama kayıt yazdı · API üzerinden · Sync Tool',
    'Uygulama erişimi verildi · Claude',
  ],
  [
    'en',
    'Record written by a connected app · via MCP · Claude',
    'Record written by a connected app · via API · Sync Tool',
    'App access given · Claude',
  ],
] as const)('labels the channel and the app in %s', async (locale, mcp, open, grant) => {
  const write = { ...entry, action: 'oauth.write' };
  api.getAuditEntries.mockResolvedValue({
    items: [
      { ...write, id: 'entry-2', via: 'mcp', client_name: 'Claude' },
      { ...write, id: 'entry-3', via: 'api', client_name: 'Sync Tool' },
      { ...entry, id: 'entry-4', action: 'oauth.grant', client_name: 'Claude' },
      entry,
    ],
  });
  render(<E42Route workspaceId="ws-1" locale={locale} />);
  expect(await screen.findByRole('gridcell', { name: mcp })).toBeInTheDocument();
  expect(screen.getByRole('gridcell', { name: open })).toBeInTheDocument();
  expect(screen.getByRole('gridcell', { name: grant })).toBeInTheDocument();
  // An entry of the app itself has no channel label.
  const plain = locale === 'tr' ? 'Tarif onayı' : 'Recipe approval';
  expect(screen.getByRole('gridcell', { name: plain })).toBeInTheDocument();
});

it.each([
  ['tr', 'Tarif'],
  ['en', 'Recipe'],
] as const)('names the resource in %s and keeps an unknown code', async (locale, name) => {
  api.getAuditEntries.mockResolvedValue({
    items: [entry, { ...entry, id: 'entry-2', resource_type: 'new_thing' }],
  });
  render(<E42Route workspaceId="ws-1" locale={locale} />);
  expect(await screen.findByRole('gridcell', { name })).toBeInTheDocument();
  expect(screen.getByRole('gridcell', { name: 'new_thing' })).toBeInTheDocument();
});

it('applies server filters explicitly and resets the cursor when filters change', async () => {
  api.getAuditEntries.mockResolvedValue({ items: [entry], next_cursor: 'next-page' });
  render(<E42Route workspaceId="ws-1" locale="en" />);
  await screen.findByText('Ada');
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
  await waitFor(() =>
    expect(api.getAuditEntries).toHaveBeenLastCalledWith(
      'ws-1',
      { cursor: 'next-page' },
      expect.any(AbortSignal),
    ),
  );
  await screen.findByText('Ada');
  fireEvent.change(screen.getByRole('textbox', { name: 'Actor ID' }), {
    target: { value: '  actor-2  ' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
  await waitFor(() =>
    expect(api.getAuditEntries).toHaveBeenLastCalledWith(
      'ws-1',
      { actor_id: 'actor-2', action: undefined },
      expect.any(AbortSignal),
    ),
  );
});

it('shows permission failures without retry and allows failed filters to be cleared', async () => {
  api.getAuditEntries.mockRejectedValueOnce(
    new ApiError(403, { code: 'forbidden', status: 403 } as never),
  );
  const { rerender } = render(<E42Route workspaceId="ws-1" locale="en" />);
  await screen.findByText(auditText('en').permission.title);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  api.getAuditEntries.mockRejectedValueOnce(new Error('HTTP 400'));
  rerender(<E42Route workspaceId="ws-2" locale="en" />);
  await screen.findByText(auditText('en').error.title);
  api.getAuditEntries.mockResolvedValue({ items: [] });
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  await screen.findByText(auditText('en').empty.title);
});

it('aborts and ignores a previous workspace response', async () => {
  let resolve!: (page: { items: (typeof entry)[] }) => void;
  api.getAuditEntries.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  api.getAuditEntries.mockResolvedValue({ items: [] });
  const { rerender } = render(<E42Route workspaceId="ws-1" locale="en" />);
  const signal = api.getAuditEntries.mock.calls[0]![2] as AbortSignal;
  rerender(<E42Route workspaceId="ws-2" locale="en" />);
  expect(signal.aborted).toBe(true);
  await screen.findByText(auditText('en').empty.title);
  resolve({ items: [entry] });
  await waitFor(() => expect(screen.queryByText('Ada')).not.toBeInTheDocument());
});
