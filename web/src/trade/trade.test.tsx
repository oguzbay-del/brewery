import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, StaleVersionError } from '../api/errors';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));
const apiFetch = vi.hoisted(() => vi.fn());
const apiFetchBlob = vi.hoisted(() => vi.fn());
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  apiFetch,
  apiFetchBlob,
}));

import type {
  ExpectedOrder,
  GoodsReceipt,
  PurchaseOrder,
  Supplier,
  SupplierPerformance,
} from './api';
import { TradeRoute, type TradeRouteProps } from './TradeRoute';

const ALL = [
  'purchasing.view',
  'purchasing.manage',
  'purchasing.approve',
  'cost.view',
  'stock.move',
  'warehouse.manage',
  'packaging.view',
  'packaging.manage',
  'workspace.manage',
];

const supplier: Supplier = {
  id: 's1',
  code: 'S-1',
  legal_name: 'Malt Ltd',
  trade_name: null,
  city: 'Leeds',
  currency: 'GBP',
  payment_term_days: 30,
  status: 'approved',
  version: 4,
  contacts: [],
};
const item = {
  id: 'i1',
  code: 'I-1',
  name: 'Pale malt',
  category: null,
  ingredient_id: null,
  base_unit: 'kg',
  min_stock: 100,
  active: true,
  notes: null,
  version: 2,
  units: [{ unit: 'bag', factor: 25, is_purchase_default: true }],
};
const warehouse = {
  id: 'w-1',
  code: 'W-1',
  name: 'Main store',
  address: null,
  is_default: true,
  active: true,
  notes: null,
  version: 7,
};
const performance: SupplierPerformance = {
  from_date: '2026-01-12',
  finished_orders: 8,
  dated_orders: 4,
  on_time_orders: 3,
  on_time_pct: 75,
  complete_orders: 7,
  complete_pct: 87.5,
  price_variance_pct: 2.4,
};
const order: PurchaseOrder = {
  id: 'o1',
  order_number: 'SA-2027-00001',
  supplier_id: 's1',
  supplier_name: 'Malt Ltd',
  warehouse_id: null,
  order_date: '2027-01-05',
  expected_date: '2027-01-12',
  confirmed_date: null,
  currency: 'GBP',
  base_currency: 'GBP',
  exchange_rate: 1,
  subtotal: 250,
  tax_total: 50,
  total_amount: 300,
  base_amount: 300,
  status: 'pending_approval',
  approval_level: 'manager',
  approved_by: null,
  approved_at: null,
  rejection_reason: null,
  payment_terms: null,
  delivery_terms: null,
  notes: null,
  created_by: 'other',
  version: 3,
  lines: [
    {
      id: 'l1',
      line_no: 1,
      item_id: 'i1',
      description: 'Pale malt',
      quantity: 10,
      unit: 'bag',
      unit_price: 25,
      discount_pct: 0,
      tax_rate: 20,
      line_subtotal: 250,
      line_tax: 50,
      line_total: 300,
      received_quantity: 0,
    },
  ],
};
const expected: ExpectedOrder = {
  order_id: 'o1',
  order_number: 'SA-2027-00001',
  supplier_name: 'Malt Ltd',
  status: 'sent',
  expected_date: '2027-01-12',
  confirmed_date: null,
  lines: [
    {
      order_line_id: 'l1',
      item_id: 'i1',
      description: 'Pale malt',
      quantity: 10,
      received_quantity: 4,
      unit: 'bag',
    },
  ],
};
const receipt: GoodsReceipt = {
  id: 'r1',
  order_id: 'o1',
  client_receipt_id: 'c1',
  warehouse_id: null,
  received_at: '2027-01-12T09:00:00Z',
  notes: null,
  lines: [
    {
      id: 'rl1',
      order_line_id: 'l1',
      quantity: 4,
      reversed_quantity: 0,
      unit: 'bag',
      lot_id: null,
      over_tolerance: false,
    },
  ],
};

interface Call {
  method?: string;
  body?: Record<string, unknown>;
  ifMatch?: string;
  idempotencyKey?: string;
  contentType?: string;
}

const T = '/v1/workspaces/w1/trade';

/** `write` answers the writes; the reads give one record of each kind. */
function answers(
  write: (path: string, call: Call) => unknown = () => undefined,
  reads: Record<string, unknown> = {},
) {
  const page = (...items: unknown[]) => ({ items, next_cursor: null });
  const known: Record<string, unknown> = {
    [`${T}/suppliers`]: page(supplier),
    [`${T}/suppliers/s1`]: supplier,
    [`${T}/suppliers/s1/prices`]: page(),
    [`${T}/suppliers/s1/performance`]: performance,
    [`${T}/suppliers/s1/documents`]: [],
    [`${T}/supplier-documents`]: [],
    [`${T}/purchase-items`]: page(item),
    [`${T}/warehouses`]: page(warehouse),
    [`${T}/purchase-orders`]: page(order),
    [`${T}/purchase-orders/o1`]: order,
    [`${T}/receiving/open-orders`]: [expected],
    [`${T}/receipts`]: [receipt],
    [`${T}/purchase-approval-settings`]: null,
    ...reads,
  };
  apiFetch.mockImplementation((path: string, call: Call = {}) => {
    if (call.method) return Promise.resolve().then(() => write(path, call));
    const answer = known[path.split('?')[0] ?? ''];
    return answer === undefined
      ? Promise.reject(new Error(`No answer for ${path}`))
      : Promise.resolve(structuredClone(answer));
  });
}

const writes = (): [string, Call][] =>
  (apiFetch.mock.calls as [string, Call | undefined][]).flatMap(([path, call]) =>
    call?.method ? [[path, call]] : [],
  );
const reads = (): string[] =>
  (apiFetch.mock.calls as [string, Call | undefined][]).flatMap(([path, call]) =>
    call?.method ? [] : [path],
  );

function problem(status: number, field: string, code: string): ApiError {
  const body = { code: 'conflict', status, errors: [{ field, code }] } as never;
  return status === 412 ? new StaleVersionError(412, body) : new ApiError(status, body);
}

function show(props: Partial<TradeRouteProps> & Pick<TradeRouteProps, 'screen'>) {
  const go = vi.fn();
  render(
    <TradeRoute
      params={{}}
      workspaceId="w1"
      mode="business"
      permissions={ALL}
      userId="me"
      canWrite
      go={go}
      {...props}
    />,
  );
  return go;
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (name: string | RegExp, value: string, root: HTMLElement = document.body) => {
  const field = within(root).getByLabelText(name);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
/** Types `YYYY-MM-DD` into the parts of a Kit date picker. */
const typeDay = (name: string, value: string, root: HTMLElement) => {
  const [year, month, day] = value.split('-');
  for (const [part, digits] of Object.entries({ year, month, day })) {
    const segment = within(root).getByRole('spinbutton', {
      name: new RegExp(`${part}.*${name}`),
    });
    act(() => segment.focus());
    for (const data of digits!) {
      // The segment reads digits from the native `beforeinput` event.
      fireEvent(segment, new InputEvent('beforeinput', { data, bubbles: true, cancelable: true }));
    }
  }
};
/** Opens a kit select and takes an option. */
async function choose(name: RegExp, option: string, root: HTMLElement = document.body) {
  fireEvent.click(within(root).getByRole('button', { name }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
});

describe('access', () => {
  it('shows nothing and asks nothing in Home mode', () => {
    show({ screen: 'E73', mode: 'home' });
    expect(screen.getByText('Purchasing is for Business workspaces only.')).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('refuses the orders without the cost permission', () => {
    show({ screen: 'E75', permissions: ['purchasing.view'] });
    expect(screen.getByText('You do not have permission for this.')).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('hides the write actions and the prices from a reader', async () => {
    answers();
    show({
      screen: 'E73D',
      params: { supplierId: 's1' },
      permissions: ['purchasing.view'],
    });
    expect(await screen.findByRole('heading', { name: 'Malt Ltd' })).toBeInTheDocument();
    expect(await screen.findByText('No documents')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Prices' })).toBeNull();
    expect(reads().some((path) => path.includes('/prices'))).toBe(false);
  });

  it('hides the write actions in a read-only module', async () => {
    answers();
    show({ screen: 'E76', canWrite: false });
    expect(await screen.findByText('Malt Ltd')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Receive goods/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Reverse/ })).toBeNull();
  });
});

describe('the file of a purchase order (E75)', () => {
  const open = (status: string) => {
    answers(undefined, { [`${T}/purchase-orders/o1`]: { ...order, status } });
    show({ screen: 'E75D', params: { orderId: 'o1' } });
  };

  it('downloads the approved order in the language of the user', async () => {
    const createObjectURL = vi.fn(() => 'blob:order');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    apiFetchBlob.mockResolvedValue(new Blob(['%PDF-1.4']));
    open('sent');
    fireEvent.click(await screen.findByRole('button', { name: 'Download PDF' }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(apiFetchBlob).toHaveBeenCalledWith(
      `${T}/purchase-orders/o1/pdf?lang=en`,
      {},
      'application/pdf',
    );
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it.each(['draft', 'pending_approval', 'rejected', 'cancelled'])(
    'gives no file for the status %s',
    async (status) => {
      open(status);
      expect(await screen.findByRole('heading', { name: 'SA-2027-00001' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Download PDF' })).toBeNull();
    },
  );
});

describe('the performance of a supplier (E73)', () => {
  const open = (values: Partial<SupplierPerformance>, permissions?: string[]) => {
    answers(undefined, { [`${T}/suppliers/s1/performance`]: { ...performance, ...values } });
    show({
      screen: 'E73D',
      params: { supplierId: 's1' },
      ...(permissions && { permissions }),
    });
    return screen.findByRole('heading', { name: 'Performance' });
  };

  it('shows the shares and the price difference', async () => {
    await open({});
    expect(await screen.findByText('75% (3 of 4 orders)')).toBeInTheDocument();
    expect(screen.getByText('87.5% (7 of 8 orders)')).toBeInTheDocument();
    expect(screen.getByText('+2.4%')).toBeInTheDocument();
  });

  it('hides the price difference from a role without the cost permission', async () => {
    await open({ price_variance_pct: null }, ['purchasing.view']);
    expect(await screen.findByText('75% (3 of 4 orders)')).toBeInTheDocument();
    expect(screen.queryByText('Price against the price list')).toBeNull();
  });

  it('says when there is no finished order or no value', async () => {
    await open({ finished_orders: 0 });
    expect(
      await screen.findByText('No received or closed order in the last 365 days.'),
    ).toBeInTheDocument();
    cleanup();
    await open({ dated_orders: 0, on_time_orders: 0, on_time_pct: null });
    expect(await screen.findByText('Not enough data')).toBeInTheDocument();
  });
});

describe('suppliers (E73)', () => {
  it('lists the suppliers and searches on the server', async () => {
    answers();
    show({ screen: 'E73' });
    expect(await screen.findByRole('link', { name: 'Malt Ltd' })).toHaveAttribute(
      'href',
      '#/purchasing/suppliers/s1',
    );
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: 'malt' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    await waitFor(() => expect(reads()).toContain(`${T}/suppliers?q=malt`));
  });

  it('keeps the values after a refused code, and a retry works', async () => {
    let tries = 0;
    answers(() => {
      tries += 1;
      if (tries === 1) throw problem(409, '/code', 'duplicate');
      return { ...supplier, id: 's2' };
    });
    const go = show({ screen: 'E73' });
    press('New supplier');
    type(/^Code/, 'S-1');
    type('Legal name', 'New Hops');
    type('Currency', 'gbp');
    press('Save');
    expect((await screen.findAllByText('Another record already uses this value.')).length).toBe(2);
    type(/^Code/, 'S-2');
    press('Save');
    await waitFor(() => expect(go).toHaveBeenCalledWith('#/purchasing/suppliers/s2'));
    const [first, second] = writes();
    expect(first?.[1].body).toMatchObject({ code: 'S-1', currency: 'GBP', tax_number: null });
    expect(second?.[1].body).toMatchObject({ code: 'S-2', legal_name: 'New Hops' });
    // Other content gets another key.
    expect(first?.[1].idempotencyKey).toBeTruthy();
    expect(second?.[1].idempotencyKey).not.toBe(first?.[1].idempotencyKey);
  });

  it('sends only the changed fields with the version', async () => {
    answers(() => ({ ...supplier, city: 'York', version: 5 }));
    show({ screen: 'E73D', params: { supplierId: 's1' } });
    await screen.findByRole('heading', { name: 'Malt Ltd' });
    press('Edit');
    type('City', 'York');
    press('Save');
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(writes()).toEqual([
      [
        `${T}/suppliers/s1`,
        {
          method: 'PATCH',
          body: { city: 'York' },
          contentType: 'application/merge-patch+json',
          ifMatch: '"4"',
        },
      ],
    ]);
  });

  it('keeps the draft after a version conflict and offers the current version', async () => {
    answers(() => {
      throw problem(412, '/', 'stale');
    });
    show({ screen: 'E73D', params: { supplierId: 's1' } });
    await screen.findByRole('heading', { name: 'Malt Ltd' });
    press('Edit');
    type('City', 'York');
    press('Save');
    expect(await screen.findByText(/The record changed in the meantime/)).toBeInTheDocument();
    expect(screen.getByLabelText('City')).toHaveValue('York');
    press('Load current version');
    expect(screen.queryByLabelText('City')).toBeNull();
    await waitFor(() =>
      expect(reads().filter((path) => path === `${T}/suppliers/s1`)).toHaveLength(2),
    );
  });

  it('records a price and a document', async () => {
    answers(() => ({ id: 'new' }));
    show({ screen: 'E73D', params: { supplierId: 's1' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Add price' }));
    const form = screen.getByRole('form', { name: 'Add price' });
    await choose(/Item/, 'I-1 · Pale malt', form);
    type(/^Price/, '1.25', form);
    typeDay('Valid from', '2027-01-01', form);
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual([
      `${T}/suppliers/s1/prices`,
      expect.objectContaining({
        body: {
          item_id: 'i1',
          price: 1.25,
          currency: 'GBP',
          valid_from: '2027-01-01',
          valid_to: null,
          min_quantity: null,
          lead_time_days: null,
        },
      }),
    ]);

    press('Add document');
    const document = screen.getByRole('form', { name: 'Add document' });
    type('Title', 'Contract 2027', document);
    fireEvent.click(within(document).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]?.[1].body).toMatchObject({ kind: 'contract', title: 'Contract 2027' });
  });
});

describe('purchase orders (E75)', () => {
  it('filters the list by the query of the link', async () => {
    answers();
    show({ screen: 'E75', params: { supplier: 's1', status: 'pending_approval' } });
    expect(await screen.findByRole('link', { name: 'SA-2027-00001' })).toHaveAttribute(
      'href',
      '#/purchasing/orders/o1',
    );
    expect(reads()).toEqual([`${T}/purchase-orders?status=pending_approval&supplier_id=s1`]);
    expect(screen.getByText('£300.00')).toBeInTheDocument();
  });

  it('creates a draft with the unit of the item and the default warehouse', async () => {
    answers(() => ({ ...order, id: 'o2' }));
    const go = show({ screen: 'E75N', params: { supplier: 's1' } });
    const line = await screen.findByRole('group', { name: 'Line 1' });
    await choose(/Item/, 'I-1 · Pale malt', line);
    type('Quantity', '10', line);
    type('Unit price', '25.5', line);
    press('Save');
    await waitFor(() => expect(go).toHaveBeenCalledWith('#/purchasing/orders/o2'));
    expect(writes()[0]?.[1].idempotencyKey).toBeTruthy();
    expect(writes()[0]?.[1].body).toMatchObject({
      supplier_id: 's1',
      warehouse_id: 'w-1',
      currency: 'GBP',
      exchange_rate: 1,
      expected_date: null,
      lines: [
        {
          item_id: 'i1',
          description: 'Pale malt',
          quantity: 10,
          unit: 'bag',
          unit_price: 25.5,
          discount_pct: 0,
          tax_rate: 0,
        },
      ],
    });
  });

  it('clears the rate with the currency and asks for one in a foreign currency', async () => {
    answers(() => ({ ...order, id: 'o2' }), {
      [`${T}/purchase-approval-settings`]: { base_currency: 'GBP', auto_approve_limit: 0 },
    });
    const go = show({ screen: 'E75N', params: { supplier: 's1' } });
    const line = await screen.findByRole('group', { name: 'Line 1' });
    await choose(/Item/, 'I-1 · Pale malt', line);
    type('Quantity', '10', line);
    type('Unit price', '25.5', line);
    const rate = () => screen.getByRole('textbox', { name: /^Exchange rate/ });
    expect(rate()).toHaveValue('1');
    type('Currency', 'EUR');
    expect(rate()).toHaveValue('');
    press('Save');
    await waitFor(() => expect(rate()).toBeInvalid());
    expect(writes()).toHaveLength(0);
    type(/^Exchange rate/, '0.85');
    press('Save');
    await waitFor(() => expect(go).toHaveBeenCalledWith('#/purchasing/orders/o2'));
    expect(writes()[0]?.[1].body).toMatchObject({ currency: 'EUR', exchange_rate: 0.85 });
  });

  it('keeps the reason of a step after a version conflict', async () => {
    answers(() => {
      throw problem(412, '/', 'stale');
    });
    show({ screen: 'E75D', params: { orderId: 'o1' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    type('Reason', 'Too expensive');
    press('Reject');
    expect(await screen.findByText(/Your entries are still here/)).toBeInTheDocument();
    expect(screen.getByLabelText('Reason')).toHaveValue('Too expensive');
  });

  it('approves with the version of the order', async () => {
    answers(() => ({ ...order, status: 'approved', version: 4 }));
    show({ screen: 'E75D', params: { orderId: 'o1' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    press('Approve');
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(writes()).toEqual([
      [
        `${T}/purchase-orders/o1/decision`,
        { method: 'POST', body: { decision: 'approve', reason: null }, ifMatch: '"3"' },
      ],
    ]);
  });

  it('asks for a reason when the approver wrote the order', async () => {
    answers((_path, call) => {
      if (!call.body?.reason) throw problem(422, '/reason', 'required');
      return order;
    });
    show({ screen: 'E75D', params: { orderId: 'o1' }, userId: 'other' });
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    // Nobody rejects an own order.
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
    press('Approve');
    expect(await screen.findByText('Enter a reason.')).toBeInTheDocument();
    type('Reason', 'Only manager');
    press('Approve');
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]?.[1].body).toEqual({ decision: 'approve', reason: 'Only manager' });
  });

  it('loads the order again when a step meets a newer version', async () => {
    answers(
      () => {
        throw problem(412, '/', 'stale');
      },
      { [`${T}/purchase-orders/o1`]: { ...order, status: 'approved' } },
    );
    show({ screen: 'E75D', params: { orderId: 'o1' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as sent' }));
    expect(await screen.findByText(/The record changed in the meantime/)).toBeInTheDocument();
    expect(writes()[0]?.[1]).toMatchObject({ body: { action: 'send' }, ifMatch: '"3"' });
  });

  it('offers no decision and no step to a reader', async () => {
    answers();
    show({
      screen: 'E75D',
      params: { orderId: 'o1' },
      permissions: ['purchasing.view', 'cost.view'],
    });
    await screen.findByRole('heading', { name: 'SA-2027-00001' });
    for (const name of ['Approve', 'Reject', 'Revise', 'Cancel order', 'Edit']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });
});

describe('receiving (E76)', () => {
  it('books the entered lines and keeps the receipt id on a retry', async () => {
    let tries = 0;
    answers(() => {
      tries += 1;
      if (tries === 1) throw new Error('network');
      return { ...receipt, lines: [{ ...receipt.lines[0], over_tolerance: true }] };
    });
    show({ screen: 'E76', params: { order: 'o1' } });
    const form = await screen.findByRole('form', { name: 'Receive goods: SA-2027-00001' });
    const send = () => fireEvent.click(within(form).getByRole('button', { name: 'Receive goods' }));
    send();
    expect(await screen.findByText('Enter a quantity for at least one line.')).toBeInTheDocument();
    expect(writes()).toHaveLength(0);

    type(/^Received quantity/, '6', form);
    type('Supplier lot code', 'L-9', form);
    send();
    expect(await screen.findByText(/No answer came/)).toBeInTheDocument();
    type('Supplier lot code', 'L-10', form);
    send();
    // The server does not compare the lot code, so the receipt can be the one of the first try.
    expect(await screen.findByText(/can hold the values of your first try/)).toBeInTheDocument();
    expect(screen.queryByText(/goods receipt is booked/)).toBeNull();

    const [first, second] = writes().map(([, call]) => call);
    expect(first?.body).toMatchObject({
      order_id: 'o1',
      warehouse_id: null,
      lines: [{ order_line_id: 'l1', quantity: 6, lot_code: 'L-9', expires_on: null }],
    });
    // The same receipt: a lost first answer must not book the goods two times.
    expect(second?.body?.client_receipt_id).toBe(first?.body?.client_receipt_id);
    expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey);
  });

  it('keeps the receipt id when the form closes after a lost answer', async () => {
    let tries = 0;
    answers(() => {
      tries += 1;
      if (tries === 1) throw new Error('network');
      return receipt;
    });
    show({ screen: 'E76', params: { order: 'o1' } });
    const name = 'Receive goods: SA-2027-00001';
    const send = async () => {
      const form = await screen.findByRole('form', { name });
      type(/^Received quantity/, '6', form);
      fireEvent.click(within(form).getByRole('button', { name: 'Receive goods' }));
    };
    const loads = () => reads().filter((path) => path === `${T}/receipts`).length;
    await send();
    await screen.findByText(/No answer came/);
    await waitFor(() => expect(loads()).toBe(2));
    press('Cancel');
    await waitFor(() => expect(loads()).toBe(3));
    press(name);
    await send();
    expect(await screen.findByText('The goods receipt is booked.')).toBeInTheDocument();
    const [first, second] = writes().map(([, call]) => call.body?.client_receipt_id);
    expect(first).toBeTruthy();
    expect(second).toBe(first);
  });

  it('shows a receipt that was booked although its answer got lost', async () => {
    const booked: GoodsReceipt[] = [];
    answers(
      (_path, call) => {
        booked.push({ ...receipt, client_receipt_id: String(call.body?.client_receipt_id) });
        throw new Error('network');
      },
      { [`${T}/receipts`]: booked },
    );
    show({ screen: 'E76', params: { order: 'o1' } });
    const form = await screen.findByRole('form', { name: /Receive goods/ });
    type(/^Received quantity/, '6', form);
    fireEvent.click(within(form).getByRole('button', { name: 'Receive goods' }));
    expect(await screen.findByText(/earlier receipt of this order is booked/)).toBeInTheDocument();
    expect(screen.queryByRole('form')).toBeNull();
    press('Enter another receipt');
    expect(await screen.findByRole('form', { name: /Receive goods/ })).toBeInTheDocument();
  });

  it('loads the receipts again after a reversal without an answer', async () => {
    answers(() => {
      throw new Error('network');
    });
    show({ screen: 'E76' });
    fireEvent.click(await screen.findByRole('button', { name: 'Reverse: Pale malt' }));
    const form = screen.getByRole('form', { name: 'Reverse: Pale malt' });
    type(/^Quantity to reverse/, '2', form);
    type('Reason', 'Wrong count', form);
    const before = reads().length;
    fireEvent.click(within(form).getByRole('button', { name: 'Reverse' }));
    expect(await screen.findByText(/the reversal can be booked already/)).toBeInTheDocument();
    expect(screen.queryByRole('form')).toBeNull();
    expect(reads().slice(before)).toContain(`${T}/receipts`);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Reverse: Pale malt' })).toBeEnabled(),
    );
  });

  it('reverses a line with a reason and shows the limit of the server', async () => {
    let tries = 0;
    answers(() => {
      tries += 1;
      if (tries === 1) throw problem(409, '/quantity', 'exceeds_received');
      return receipt;
    });
    show({ screen: 'E76' });
    fireEvent.click(await screen.findByRole('button', { name: 'Reverse: Pale malt' }));
    const form = screen.getByRole('form', { name: 'Reverse: Pale malt' });
    const send = () => fireEvent.click(within(form).getByRole('button', { name: 'Reverse' }));
    type(/^Quantity to reverse/, '9', form);
    type('Reason', 'Wrong count', form);
    send();
    expect((await screen.findAllByText(/more than the received quantity/)).length).toBe(2);
    type(/^Quantity to reverse/, '2', form);
    send();
    expect(await screen.findByText('The goods receipt is reversed.')).toBeInTheDocument();
    expect(writes()[1]).toEqual([
      `${T}/receipts/r1/reversals`,
      expect.objectContaining({
        body: { receipt_line_id: 'rl1', quantity: 2, reason: 'Wrong count' },
      }),
    ]);
  });

  it('works without the cost permission and does not read the orders', async () => {
    answers();
    show({ screen: 'E76', permissions: ['purchasing.view', 'stock.move'] });
    expect(
      await screen.findByRole('button', { name: 'Receive goods: SA-2027-00001' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'SA-2027-00001' })).toBeNull();
    expect(reads().some((path) => path.includes('/purchase-orders'))).toBe(false);
  });
});

describe('settings', () => {
  it('changes a warehouse with its version', async () => {
    answers(() => warehouse);
    show({ screen: 'E08W' });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit: Main store' }));
    type('Name', 'Cold store');
    press('Save');
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(writes()[0]).toEqual([
      `${T}/warehouses/w-1`,
      expect.objectContaining({ body: { name: 'Cold store' }, ifMatch: '"7"' }),
    ]);
  });

  it('keeps the draft of a card and opens the current version on request', async () => {
    const current = { ...warehouse, name: 'Dry store', version: 8 };
    answers(() => {
      throw new StaleVersionError(412, { code: 'conflict', status: 412, current } as never);
    });
    show({ screen: 'E08W' });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit: Main store' }));
    type('Name', 'Cold store');
    press('Save');
    expect(await screen.findByText(/Your entries are still here/)).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Cold store');
    press('Load current version');
    expect(screen.getByLabelText('Name')).toHaveValue('Dry store');
    press('Save');
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]?.[1].ifMatch).toBe('"8"');
  });

  it('creates an item with a purchase unit', async () => {
    answers(() => item, {
      '/v1/workspaces/w1/ingredients': { items: [], next_cursor: null },
    });
    show({ screen: 'E08I' });
    await screen.findByText('Pale malt');
    press('New item');
    fireEvent.click(await screen.findByRole('button', { name: 'Add purchase unit' }));
    type(/^Code/, 'I-2');
    type('Name', 'Wheat malt');
    type('Unit', 'bag');
    type(/^Conversion/, '25');
    press('Save');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.[1].body).toMatchObject({
      code: 'I-2',
      name: 'Wheat malt',
      base_unit: 'kg',
      units: [{ unit: 'bag', factor: 25, is_purchase_default: false }],
    });
  });

  it('creates a product card and leaves the deposit empty', async () => {
    answers(() => ({ id: 'p1' }), {
      [`${T}/finished-products`]: { items: [], next_cursor: null },
      '/v1/workspaces/w1/package-types': { items: [{ id: 'pt1', name: 'Can 33 cl' }] },
      '/v1/workspaces/w1/recipes': { items: [], next_cursor: null },
    });
    show({ screen: 'E08F' });
    await screen.findByText('No records');
    press('New finished product');
    const form = await screen.findByRole('form', { name: 'New finished product' });
    type(/^Code/, 'P-1', form);
    type('Name', 'IPA can', form);
    await choose(/Package type/, 'Can 33 cl', form);
    press('Save');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.[1].body).toMatchObject({
      package_type_id: 'pt1',
      recipe_id: null,
      deposit_amount: null,
      deposit_currency: null,
    });
  });

  it('saves the approval limit', async () => {
    answers(() => ({ base_currency: 'GBP', auto_approve_limit: 500 }));
    show({ screen: 'E08L' });
    expect(await screen.findByText('Every order needs approval now.')).toBeInTheDocument();
    const limit = screen.getByRole('textbox', { name: /Automatic approval limit/ });
    fireEvent.change(limit, { target: { value: '500' } });
    fireEvent.blur(limit);
    type('Currency', 'GBP');
    press('Save');
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(writes()[0]?.[1].body).toEqual({ auto_approve_limit: 500, base_currency: 'GBP' });
  });
});
