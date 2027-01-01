import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const kegId = '22222222-2222-4222-8222-222222222222';
const packageTypeId = '33333333-3333-4333-8333-333333333333';

const container = {
  id: kegId,
  serial_number: 'KEG-0001',
  package_type_id: packageTypeId,
  package_type_name: 'Keg 30 L',
  package_kind: 'keg',
  volume_l: 30,
  status: 'filled',
  version: 1,
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-02T10:00:00Z',
};

const packageType = { id: packageTypeId, name: 'Keg 30 L' };

const list = {
  items: [container],
  next_cursor: null,
  status_counts: [
    { status: 'clean', count: 4 },
    { status: 'filled', count: 1 },
    { status: 'out', count: 0 },
    { status: 'dirty', count: 2 },
    { status: 'maintenance', count: 0 },
    { status: 'retired', count: 0 },
  ],
};

const detail = {
  container,
  events: [
    {
      id: 'e1',
      event_type: 'status_changed',
      old_status: 'clean',
      new_status: 'filled',
      note: 'BBT1',
      occurred_at: '2026-11-02T10:00:00Z',
    },
  ],
};

const scanResult = {
  kind: 'container',
  id: kegId,
  scan_code_id: '0192f1c0-7a3b-7000-8000-000000000001',
  label: 'KEG-0001',
  actions: ['view', 'change_status'],
  container,
  lot: null,
  vessel: null,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

interface ApiOptions {
  production?: { enabled: boolean; read_only: boolean };
  labels?: () => Response;
  containers?: () => Response | Promise<Response>;
  scan?: () => Response | Promise<Response>;
  packageTypes?: () => Response | Promise<Response>;
  create?: (init?: RequestInit) => Response | Promise<Response>;
  retire?: (init?: RequestInit) => Response | Promise<Response>;
}

function stubApi(options: ApiOptions = {}) {
  const production = options.production ?? { enabled: true, read_only: false };
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url.includes('/v1/me/session')) {
      return Promise.resolve(json({ workspaces: [{ id: workspaceId }] }));
    }
    if (url.includes('/v1/meta')) {
      return Promise.resolve(json({ modules: [{ id: 'production', ...production }] }));
    }
    if (url.includes('/labels')) {
      return Promise.resolve(
        options.labels?.() ??
          new Response('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } }),
      );
    }
    if (url.includes('/scan/status')) {
      return Promise.resolve(json({ ...container, status: 'dirty' }));
    }
    if (url.includes('/scan/resolve')) {
      return Promise.resolve(options.scan?.() ?? json(scanResult));
    }
    if (url.includes('/package-types')) {
      return Promise.resolve(options.packageTypes?.() ?? json({ items: [] }));
    }
    if (url.includes('/retire')) {
      return Promise.resolve(options.retire?.(init) ?? json(container));
    }
    if (url.includes('/containers') && init?.method === 'POST') {
      return Promise.resolve(options.create?.(init) ?? json({ items: [] }));
    }
    if (url.includes('/maintenance')) return Promise.resolve(json([]));
    if (url.includes(`/containers/${kegId}`)) return Promise.resolve(json(detail));
    if (url.includes('/containers')) {
      return Promise.resolve(options.containers?.() ?? json(list));
    }
    return Promise.resolve(json({ code: 'not_found', status: 404, title: 'x', type: 'x' }, 404));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function findScanRequest(fetchMock: ReturnType<typeof stubApi>) {
  return fetchMock.mock.calls.find(([url]) => String(url).includes('/scan/resolve'));
}

beforeEach(() => {
  localStorage.setItem('demleme.locale', 'en');
  sessionStorage.clear();
  window.location.hash = '#/containers';
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe('containers screen', () => {
  it('shows the lot, the fill, the last cleaning and the users of a keg', async () => {
    const at = '2026-10-30T11:02:00Z';
    const base = stubApi();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/members')) {
          return Promise.resolve(json({ items: [{ user_id: 'u1', display_name: 'Elif S.' }] }));
        }
        if (url.includes('/stock/lots/lot-1')) {
          return Promise.resolve(json({ id: 'lot-1', lot_code: 'P10-261031' }));
        }
        if (url.endsWith(`/containers/${kegId}`)) {
          return Promise.resolve(
            json({
              container: { ...container, last_lot_id: 'lot-1' },
              events: [
                { id: 'e2', event_type: 'fill', new_status: 'filled', occurred_at: at },
                {
                  id: 'e1',
                  event_type: 'status_changed',
                  new_status: 'clean',
                  user_id: 'u1',
                  occurred_at: at,
                },
              ],
            }),
          );
        }
        return base(url, init);
      }),
    );
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'KEG-0001' }));
    expect(await screen.findByText('P10-261031')).toBeInTheDocument();
    expect(screen.getByText('Filled on')).toBeInTheDocument();
    expect(screen.getByText('Last cleaned').nextElementSibling).toHaveTextContent(/ · Elif S\./);
    expect(screen.getByRole('columnheader', { name: 'By' })).toBeInTheDocument();
  });

  it('lists kegs with status counts', async () => {
    stubApi();
    render(<App />);
    expect(await screen.findByRole('button', { name: 'KEG-0001' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Dirty\s*2/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Clean\s*4/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Kegs' })).toBeInTheDocument();
  });

  it('shows the empty state when there is no keg', async () => {
    stubApi({ containers: () => json({ ...list, items: [] }) });
    render(<App />);
    expect(await screen.findByText('No kegs yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Dirty\s*2/ })).toBeInTheDocument();
  });

  it('filters the keg list by status through the API', async () => {
    const dirtyKeg = {
      ...container,
      id: '77777777-7777-4777-8777-777777777777',
      serial_number: 'KEG-0007',
      status: 'dirty',
    };
    let containerRequests = 0;
    const fetchMock = stubApi({
      containers: () => {
        containerRequests += 1;
        return json(containerRequests === 1 ? list : { ...list, items: [dirtyKeg] });
      },
    });
    render(<App />);
    await screen.findByRole('button', { name: 'KEG-0001' });

    fireEvent.click(screen.getByRole('button', { name: /Dirty\s*2/ }));

    expect(await screen.findByRole('button', { name: 'KEG-0007' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'KEG-0001' })).not.toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes('/containers?status=dirty')),
    ).toBe(true);
  });

  it('shows the detail with the event log', async () => {
    stubApi();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'KEG-0001' }));
    const section = await screen.findByRole('region', { name: 'Keg detail' });
    expect(
      await within(section).findByText(/Status changed \(Clean → Filled\)/),
    ).toBeInTheDocument();
    expect(within(section).getByText('BBT1')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'Label information' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^#\/containers\/[^/]+\/label$/),
    );
  });

  it('changes the status from the detail, without a scan', async () => {
    const fetchMock = stubApi();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'KEG-0001' }));
    const section = await screen.findByRole('region', { name: 'Keg detail' });
    fireEvent.click(await within(section).findByRole('button', { name: 'Change status' }));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([url]) =>
        String(url).includes(`/containers/${kegId}/status`),
      );
      expect(call).toBeDefined();
      expect(JSON.parse(String(call?.[1]?.body))).toHaveProperty('status');
    });
  });

  it('retires a keg with a note', async () => {
    const fetchMock = stubApi();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'KEG-0001' }));
    const section = await screen.findByRole('region', { name: 'Keg detail' });
    const retireForm = await waitFor(() => {
      const form = section.querySelector<HTMLElement>('.containers__retire');
      expect(form).not.toBeNull();
      return form;
    });
    const note = within(retireForm!).getByRole('textbox');

    fireEvent.change(note, { target: { value: '  Dented bottom  ' } });
    fireEvent.click(within(retireForm!).getByRole('button'));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/retire'));
      expect(call).toBeDefined();
      expect(String(call?.[0])).toContain(`/containers/${kegId}/retire`);
      expect(JSON.parse(String(call?.[1]?.body))).toEqual({ note: 'Dented bottom' });
    });
  });

  it('keeps the typed retire note when the API refuses the request', async () => {
    stubApi({ retire: () => json({ code: 'internal', status: 500, title: 'x', type: 'x' }, 500) });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'KEG-0001' }));
    const section = await screen.findByRole('region', { name: 'Keg detail' });
    const retireForm = await waitFor(() => {
      const form = section.querySelector<HTMLElement>('.containers__retire');
      expect(form).not.toBeNull();
      return form;
    });
    const note = within(retireForm!).getByRole('textbox');

    fireEvent.change(note, { target: { value: 'Dented bottom' } });
    fireEvent.click(within(retireForm!).getByRole('button'));

    expect(await within(retireForm!).findByRole('alert')).toBeInTheDocument();
    expect(note).toHaveValue('Dented bottom');
    expect(within(retireForm!).getByRole('button')).toBeInTheDocument();
  });

  it('removes the previous filter result while the next filter loads', async () => {
    let containerRequests = 0;
    stubApi({
      containers: () => {
        containerRequests += 1;
        if (containerRequests === 1) return json(list);
        return new Promise<Response>(() => {});
      },
    });
    render(<App />);
    await screen.findByRole('button', { name: 'KEG-0001' });

    const dirty = screen.getByRole('button', { name: /Dirty\s*2/ });
    dirty.focus();
    fireEvent.click(dirty);

    expect(screen.getByRole('status')).toHaveTextContent('Loading kegs');
    expect(screen.queryByRole('button', { name: 'KEG-0001' })).not.toBeInTheDocument();
    expect(dirty).toHaveFocus();
  });

  it.each(['success', 'failure'])(
    'ignores stale pagination %s after A to B to A',
    async (result) => {
      let calls = 0;
      let finish!: (response: Response) => void;
      stubApi({
        containers: () => {
          calls += 1;
          if (calls === 2)
            return new Promise<Response>((resolve) => {
              finish = resolve;
            });
          return json({ ...list, items: [], next_cursor: calls === 1 ? 'cursor' : null });
        },
      });
      render(<App />);
      fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
      fireEvent.click(screen.getByRole('button', { name: /Dirty\s*2/ }));
      await waitFor(() => expect(calls).toBe(3));
      fireEvent.click(screen.getByRole('button', { name: 'All' }));
      await waitFor(() => expect(calls).toBe(4));
      finish(result === 'success' ? json(list) : json({ code: 'error' }, 500));
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: 'KEG-0001' })).not.toBeInTheDocument(),
      );
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    },
  );

  it('keeps focus on the filter button after the filtered list loads', async () => {
    let containerRequests = 0;
    stubApi({
      containers: () => {
        containerRequests += 1;
        if (containerRequests === 1) return json(list);
        return json({ ...list, items: [], status_counts: list.status_counts });
      },
    });
    render(<App />);
    await screen.findByRole('button', { name: 'KEG-0001' });

    const dirty = screen.getByRole('button', { name: /Dirty\s*2/ });
    dirty.focus();
    fireEvent.click(dirty);

    await screen.findByText('No kegs yet');
    expect(dirty).toHaveFocus();
  });

  it('keeps the filter group usable after a filter request fails', async () => {
    let containerRequests = 0;
    stubApi({
      containers: () => {
        containerRequests += 1;
        if (containerRequests === 1) return json(list);
        if (containerRequests === 2) return json({ code: 'error' }, 500);
        return json(list);
      },
    });
    render(<App />);
    await screen.findByRole('button', { name: 'KEG-0001' });

    const dirty = screen.getByRole('button', { name: /Dirty\s*2/ });
    dirty.focus();
    fireEvent.click(dirty);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(dirty).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(await screen.findByRole('button', { name: 'KEG-0001' })).toBeInTheDocument();
  });

  it('labels each row checkbox with its own keg after a page is appended', async () => {
    const second = {
      ...container,
      id: '44444444-4444-4444-8444-444444444444',
      serial_number: 'KEG-0002',
    };
    let containerRequests = 0;
    stubApi({
      containers: () => {
        containerRequests += 1;
        if (containerRequests === 1) return json({ ...list, next_cursor: 'cursor' });
        return json({ items: [second], next_cursor: null, status_counts: list.status_counts });
      },
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));

    expect(
      await screen.findByRole('checkbox', { name: 'Select for label: KEG-0002' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'Select for label: KEG-0001' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  });

  it('sends one request for two presses on "Show more" and keeps the rows when it fails', async () => {
    let containerRequests = 0;
    stubApi({
      containers: () => {
        containerRequests += 1;
        if (containerRequests === 1) return json({ ...list, next_cursor: 'cursor' });
        return json({ code: 'internal' }, 500);
      },
    });
    render(<App />);
    const more = await screen.findByRole('button', { name: 'Show more' });
    fireEvent.click(more);
    fireEvent.click(more);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(containerRequests).toBe(2);
    expect(screen.getByRole('button', { name: 'KEG-0001' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show more' })).toBeEnabled();
  });

  it('requests the label PDF for the selected kegs', async () => {
    const fetchMock = stubApi();
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }),
    );
    render(<App />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /KEG-0001/ }));
    fireEvent.change(screen.getByLabelText('Paper'), { target: { value: 'letter' } });
    fireEvent.click(screen.getByRole('button', { name: 'Print labels' }));
    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/labels'));
      expect(call).toBeDefined();
      expect(String(call?.[0])).toContain('paper=letter');
      const init = call?.[1];
      expect(JSON.parse(String(init?.body))).toEqual({
        targets: [{ kind: 'container', id: kegId }],
      });
    });
  });

  it('sends the create form values in the create request body', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => '00000000-0000-4000-8000-000000000000' });
    const fetchMock = stubApi({
      packageTypes: () => json({ items: [packageType] }),
      create: () => json({ items: [container] }),
    });
    render(<App />);
    await screen.findByRole('button', { name: 'KEG-0001' });
    const createForm = screen.getByRole('region', { name: 'Add kegs' });
    await waitFor(() =>
      expect(within(createForm).getByRole('combobox')).toHaveValue(packageTypeId),
    );

    fireEvent.change(within(createForm).getByRole('textbox'), { target: { value: 'KEG-B' } });
    fireEvent.change(within(createForm).getByRole('spinbutton'), { target: { value: '2' } });
    fireEvent.click(within(createForm).getByRole('button'));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(
        ([url, init]) => String(url).endsWith('/containers') && init?.method === 'POST',
      );
      expect(call).toBeDefined();
      expect(JSON.parse(String(call?.[1]?.body))).toEqual({
        package_type_id: packageTypeId,
        prefix: 'KEG-B',
        count: 2,
      });
    });
  });

  it('does not print a selected keg after a filter hides it', async () => {
    let containerRequests = 0;
    const fetchMock = stubApi({
      containers: () => {
        containerRequests += 1;
        return json(containerRequests === 1 ? list : { ...list, items: [] });
      },
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /KEG-0001/ }));

    fireEvent.click(screen.getByRole('button', { name: /Dirty\s*2/ }));
    await screen.findByRole('button', { name: 'Print labels' });
    fireEvent.click(screen.getByRole('button', { name: 'Print labels' }));

    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/labels'))).toBe(false);
  });

  it('hides manage actions after the API answers 403 forbidden', async () => {
    stubApi({
      labels: () =>
        json(
          { code: 'forbidden', status: 403, title: 'Forbidden', type: '/errors/forbidden' },
          403,
        ),
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /KEG-0001/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Print labels' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Print labels' })).toBeNull());
    expect(screen.queryByRole('region', { name: 'Add kegs' })).toBeNull();
  });

  it('shows the upgrade message and no navigation entry when Production is off', async () => {
    stubApi({ production: { enabled: false, read_only: false } });
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'The Production module is off' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Kegs' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'KEG-0001' })).toBeNull();
  });

  it('disables write actions with a text reason when Production is read only', async () => {
    stubApi({ production: { enabled: true, read_only: true } });
    render(<App />);
    await screen.findByRole('button', { name: 'KEG-0001' });
    const print = await screen.findByRole('button', { name: 'Print labels' });
    await waitFor(() => expect(print).toHaveAttribute('aria-disabled', 'true'));
    expect(screen.getAllByText(/Read only: the Production module/).length).toBeGreaterThan(0);
  });

  it('opens the container card for a scanned code', async () => {
    const fetchMock = stubApi();
    render(<App />);
    const input = await screen.findByLabelText('Text of the QR code');
    fireEvent.change(input, { target: { value: ' KEG-0001 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));

    const card = await screen.findByRole('region', { name: 'Scanned item' });
    expect(within(card).getByText('KEG-0001')).toBeInTheDocument();
    expect(within(card).getByText('Keg 30 L')).toBeInTheDocument();

    const call = findScanRequest(fetchMock);
    expect(call).toBeDefined();
    expect(String(call?.[0])).toContain(`/v1/workspaces/${workspaceId}/scan/resolve`);
    expect(call?.[1]?.method).toBe('POST');
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ code: 'KEG-0001' });
  });

  it('changes the status of the scanned keg with the scanned code', async () => {
    const fetchMock = stubApi();
    render(<App />);
    const input = await screen.findByLabelText('Text of the QR code');
    fireEvent.change(input, { target: { value: ' QR-TOKEN ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
    const card = await screen.findByRole('region', { name: 'Scanned item' });
    fireEvent.change(within(card).getByLabelText('New status'), { target: { value: 'dirty' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Change status' }));

    expect(await within(card).findByText('The status is changed.')).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/scan/status'));
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ code: 'QR-TOKEN', status: 'dirty' });
  });

  it('shows no status form without the server action', async () => {
    stubApi({ scan: () => json({ ...scanResult, actions: ['view'] }) });
    render(<App />);
    const input = await screen.findByLabelText('Text of the QR code');
    fireEvent.change(input, { target: { value: 'QR-TOKEN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
    await screen.findByRole('region', { name: 'Scanned item' });
    expect(screen.queryByLabelText('New status')).not.toBeInTheDocument();
  });

  it('looks up the code when the user presses Enter', async () => {
    const fetchMock = stubApi();
    render(<App />);
    const input = await screen.findByLabelText('Text of the QR code');
    fireEvent.change(input, { target: { value: 'KEG-0001' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await screen.findByRole('region', { name: 'Scanned item' })).toBeInTheDocument();
    expect(findScanRequest(fetchMock)).toBeDefined();
  });

  it('sends no request for an empty code', async () => {
    const fetchMock = stubApi();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Look up' }));

    expect(await screen.findByText('Enter a code.')).toBeInTheDocument();
    expect(findScanRequest(fetchMock)).toBeUndefined();
  });

  it('ignores a pending scan response after an empty submit', async () => {
    let resolveScan!: (response: Response) => void;
    stubApi({
      scan: () =>
        new Promise<Response>((resolve) => {
          resolveScan = resolve;
        }),
    });
    render(<App />);
    const input = await screen.findByLabelText('Text of the QR code');
    fireEvent.change(input, { target: { value: 'KEG-0001' } });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findByText('Looking up the code')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findByText('Enter a code.')).toBeInTheDocument();

    resolveScan(json(scanResult));

    await waitFor(() => {
      expect(screen.getByText('Enter a code.')).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Scanned item' })).toBeNull();
    });
  });

  it('reports a code that matches no record', async () => {
    stubApi({
      scan: () =>
        json(
          { code: 'not_found', status: 404, title: 'Not found', type: '/errors/not_found' },
          404,
        ),
    });
    render(<App />);
    fireEvent.change(await screen.findByLabelText('Text of the QR code'), {
      target: { value: 'NOPE' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));

    expect(await screen.findByText('No item matches this code.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Scanned item' })).toBeNull();
  });

  it('reports a code that points to a vessel or a stock lot', async () => {
    stubApi({
      scan: () =>
        json({
          ...scanResult,
          kind: 'vessel',
          id: '55555555-5555-4555-8555-555555555555',
          label: 'FV-1',
          container: null,
          vessel: { id: '55555555-5555-4555-8555-555555555555', name: 'FV-1' },
        }),
    });
    render(<App />);
    fireEvent.change(await screen.findByLabelText('Text of the QR code'), {
      target: { value: 'FV-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));

    expect(
      await screen.findByText('The code points to a vessel or a stock lot.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Scanned item' })).toBeNull();
  });

  it('reports a failed lookup', async () => {
    stubApi({ scan: () => json({ code: 'internal', status: 500, title: 'x', type: 'x' }, 500) });
    render(<App />);
    fireEvent.change(await screen.findByLabelText('Text of the QR code'), {
      target: { value: 'KEG-0001' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));

    expect(await screen.findByText('The lookup failed.')).toBeInTheDocument();
  });

  it('prints one label for the scanned container', async () => {
    const fetchMock = stubApi();
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }),
    );
    render(<App />);
    fireEvent.change(await screen.findByLabelText('Text of the QR code'), {
      target: { value: 'KEG-0001' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Print label' }));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/labels'));
      expect(call).toBeDefined();
      expect(String(call?.[0])).toContain('paper=a4');
      expect(JSON.parse(String(call?.[1]?.body))).toEqual({
        targets: [{ kind: 'container', id: kegId }],
      });
    });
  });
});

describe('the card and the maintenance of a keg (#2271)', () => {
  const card = { ...container, status: 'dirty', ownership: 'own', connection_type: 's' };
  const record = {
    id: 'm1',
    container_id: kegId,
    kind: 'repair',
    description: 'Valve leaks',
    opened_at: '2026-11-03T10:00:00Z',
    closed_at: null as string | null,
    version: 1,
  };

  async function openDetail(
    records: unknown[] = [],
    permissions?: string[],
    write?: () => Response,
  ) {
    const base = stubApi();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.includes('/v1/me/session')) {
        return Promise.resolve(json({ workspaces: [{ id: workspaceId, permissions }] }));
      }
      if (init?.method === 'PATCH' || (url.includes('/maintenance') && init?.method === 'POST')) {
        return Promise.resolve(write?.() ?? json(record));
      }
      if (url.includes('/maintenance')) return Promise.resolve(json(records));
      if (url.includes(`/containers/${kegId}`)) {
        return Promise.resolve(json({ container: card, events: [] }));
      }
      return base(url, init);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'KEG-0001' }));
    const section = await screen.findByRole('region', { name: 'Keg detail' });
    await within(section).findByRole('heading', { name: 'Maintenance history' });
    const sent = () =>
      fetchMock.mock.calls
        .filter(([, init]) => init?.method === 'PATCH' || init?.method === 'POST')
        .map(([url, init]) => ({ url, body: JSON.parse(String(init?.body)) as unknown }));
    return { section: within(section), sent };
  }

  it('sends only the changed fields of the card', async () => {
    const { section, sent } = await openDetail();
    expect(section.getByText('Type S')).toBeInTheDocument();
    fireEvent.click(section.getByRole('button', { name: 'Edit keg card' }));
    fireEvent.change(section.getByLabelText('Ownership'), { target: { value: 'leased' } });
    fireEvent.change(section.getByLabelText('Purchase date'), { target: { value: '2026-05-04' } });
    fireEvent.click(section.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]?.body).toEqual({ ownership: 'leased', purchased_on: '2026-05-04' });
    expect(await section.findByRole('button', { name: 'Edit keg card' })).toBeInTheDocument();
  });

  it('starts a maintenance with a description', async () => {
    const { section, sent } = await openDetail();
    expect(await section.findByText('No maintenance yet')).toBeInTheDocument();
    fireEvent.click(section.getByRole('button', { name: 'Start maintenance' }));
    expect(section.getByText('Write a short text.')).toBeInTheDocument();
    expect(sent()).toHaveLength(0);
    fireEvent.change(section.getByLabelText('Kind of maintenance'), {
      target: { value: 'repair' },
    });
    fireEvent.change(section.getByLabelText('What is wrong or what to do'), {
      target: { value: 'Valve leaks' },
    });
    fireEvent.click(section.getByRole('button', { name: 'Start maintenance' }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]?.url).toContain(`/containers/${kegId}/maintenance`);
    expect(sent()[0]?.body).toEqual({ kind: 'repair', description: 'Valve leaks' });
  });

  it('ends the open maintenance with the result', async () => {
    const { section, sent } = await openDetail([record]);
    expect(await section.findByText('Valve leaks')).toBeInTheDocument();
    expect(section.queryByRole('button', { name: 'Start maintenance' })).toBeNull();
    fireEvent.change(section.getByLabelText('What was done'), { target: { value: 'New valve' } });
    fireEvent.click(section.getByRole('button', { name: 'End maintenance' }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]?.url).toContain('/maintenance/close');
    expect(sent()[0]?.body).toEqual({ result: 'New valve' });
  });

  it('shows the history without actions to a role that only reads', async () => {
    const closed = { ...record, closed_at: '2026-11-04T10:00:00Z', result: 'New valve' };
    const { section } = await openDetail([closed], ['field.view']);
    expect(await section.findByText('Done: New valve')).toBeInTheDocument();
    expect(section.queryByRole('button', { name: 'Edit keg card' })).toBeNull();
    expect(section.queryByRole('button', { name: 'Start maintenance' })).toBeNull();
  });

  it('keeps the text and shows the reason when the server refuses', async () => {
    const { section } = await openDetail([record], undefined, () =>
      json({ code: 'conflict', status: 409, title: 'x', type: 'x' }, 409),
    );
    fireEvent.change(await section.findByLabelText('What was done'), { target: { value: 'Done' } });
    fireEvent.click(section.getByRole('button', { name: 'End maintenance' }));
    expect(await section.findByRole('alert')).toBeInTheDocument();
    expect(section.getByLabelText('What was done')).toHaveValue('Done');
  });
});
