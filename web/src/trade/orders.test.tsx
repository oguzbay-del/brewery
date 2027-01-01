import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, StaleVersionError } from '../api/errors';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));
const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  apiFetch,
}));

import type { ComplaintDetail, CustomerReturn, SalesOrder } from './api';
import { TradeRoute, type TradeRouteProps } from './TradeRoute';

const OFFICE = [
  'sales.view',
  'sales.manage',
  'sales.approve',
  'packaging.view',
  'complaints.view',
  'complaints.create',
  'complaints.manage',
  'complaints.return',
];
const FIELD = ['sales.view', 'sales.manage', 'complaints.view', 'complaints.manage'];
const QUALITY = [
  'sales.view',
  'packaging.view',
  'release.approve',
  'complaints.view',
  'complaints.manage',
  'complaints.return',
];

const order: SalesOrder = {
  id: 'o1',
  order_number: 'SS-2027-00001',
  customer_id: 'c1',
  customer_name: 'Harbour Bar',
  delivery_point_id: null,
  order_date: '2027-01-05',
  requested_date: '2027-01-12',
  currency: 'GBP',
  status: 'draft',
  on_shortage: 'refuse',
  approval_reasons: [],
  warnings: [],
  revision: 1,
  subtotal: 190,
  discount_total: 0,
  tax_total: 38,
  total_amount: 228,
  deposit_total: 60,
  created_by: 'other',
  version: 4,
  lines: [
    {
      id: 'l1',
      line_no: 1,
      product_id: 'p1',
      product_name: 'IPA keg',
      quantity: 2,
      kind: 'sale',
      list_price: 95,
      unit_price: 95,
      discount_pct: 0,
      tax_rate: 20,
      line_total: 228,
      reserved_quantity: 0,
      delivered_quantity: 0,
      remaining_quantity: 2,
      available_quantity: 1,
    },
  ],
};
const complaint: ComplaintDetail = {
  id: 'k1',
  number: 'SK-2027-00001',
  customer_id: 'c1',
  customer_name: 'Harbour Bar',
  product_id: 'p1',
  product_name: 'IPA keg',
  lot_id: 'f1',
  lot_code: 'LOT-7',
  kind: 'carbonation',
  severity: 'high',
  status: 'new',
  description: 'The beer is flat',
  reported_at: '2027-01-10T10:00:00Z',
  same_lot_count: 1,
  compensation_kind: 'none',
  created_by: 'me',
  version: 2,
  events: [{ status: 'new', created_at: '2027-01-10T10:00:00Z', created_by: 'me' }],
};
const giveBack: CustomerReturn = {
  id: 'r1',
  number: 'IA-2027-00001',
  customer_id: 'c1',
  customer_name: 'Harbour Bar',
  complaint_id: 'k1',
  warehouse_id: 'w-1',
  status: 'received',
  compensation_kind: 'none',
  version: 3,
  lines: [
    {
      id: 'rl1',
      line_no: 1,
      product_id: 'p1',
      product_name: 'IPA keg',
      lot_id: 'f1',
      lot_code: 'LOT-7',
      quantity_expected: 2,
      quantity_received: 2,
      quantity_held: 2,
      movements: [
        { kind: 'receive', quantity: 2, occurred_at: '2027-01-11T10:00:00Z', created_by: 'me' },
      ],
    },
  ],
};
const template = {
  id: 't1',
  customer_id: 'c1',
  name: 'Weekly kegs',
  active: true,
  version: 1,
  lines: [{ product_id: 'p1', quantity: 10, tax_rate: 20 }],
};

interface Call {
  method?: string;
  body?: Record<string, unknown>;
  ifMatch?: string;
  idempotencyKey?: string;
}
const T = '/v1/workspaces/w1/trade';

function answers(
  write: (path: string, call: Call) => unknown = () => undefined,
  reads: Record<string, unknown> = {},
) {
  const page = (...items: unknown[]) => ({ items, next_cursor: null });
  const customer = {
    id: 'c1',
    code: 'C-1',
    kind: 'bar',
    legal_name: 'Harbour Bar',
    payment_term_days: 30,
    status: 'active',
    version: 3,
    contacts: [],
  };
  const known: Record<string, unknown> = {
    [`${T}/customers`]: page(customer, {
      ...customer,
      id: 'c2',
      code: 'C-2',
      legal_name: 'New Place',
      status: 'candidate',
    }),
    [`${T}/customers/c1`]: customer,
    [`${T}/customers/c1/delivery-points`]: [],
    [`${T}/customers/c1/order-templates`]: [template],
    [`${T}/customer-visits`]: page(),
    [`${T}/finished-products`]: page({ id: 'p1', code: 'P-1', name: 'IPA keg', active: true }),
    [`${T}/finished-lots`]: [
      {
        id: 'f1',
        finished_product_id: 'p1',
        product_name: 'IPA keg',
        lot_code: 'LOT-7',
        quantity: 10,
      },
    ],
    [`${T}/warehouses`]: page({ id: 'w-1', code: 'W', name: 'Store', active: true }),
    [`${T}/sales-orders`]: page(order),
    [`${T}/sales-orders/o1`]: order,
    [`${T}/complaints`]: page(complaint),
    [`${T}/complaints/k1`]: complaint,
    [`${T}/complaints/report`]: [
      { key: 'carbonation', label: 'carbonation', total: 3, open: 1, mean_resolution_hours: 52.5 },
    ],
    [`${T}/customer-returns`]: page(giveBack),
    [`${T}/customer-returns/r1`]: giveBack,
    '/v1/workspaces/w1/attachments': page(),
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
const calls = () => apiFetch.mock.calls as [string, Call | undefined][];
const writes = () => calls().flatMap(([path, call]) => (call?.method ? [{ path, ...call }] : []));

function problem(status: number, field: string, code: string, params?: object): ApiError {
  const body = { code: 'conflict', status, errors: [{ field, code, params }] } as never;
  return status === 412 ? new StaleVersionError(412, body) : new ApiError(status, body);
}
function show(props: Partial<TradeRouteProps> & Pick<TradeRouteProps, 'screen' | 'permissions'>) {
  const go = vi.fn();
  render(
    <TradeRoute
      params={{}}
      workspaceId="w1"
      mode="business"
      userId="me"
      canWrite
      go={go}
      {...props}
    />,
  );
  return go;
}
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const press = async (name: string | RegExp) => fireEvent.click(await button(name));
const type = (name: string | RegExp, value: string) => {
  const field = screen.getByLabelText(name);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
async function choose(name: RegExp, option: string) {
  fireEvent.click(await screen.findByRole('button', { name }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
});

describe('sales orders', () => {
  it('shows no price and no write action to a reader', async () => {
    answers();
    show({ screen: 'E67D', params: { orderId: 'o1' }, permissions: ['sales.view'] });
    expect(await screen.findByRole('grid', { name: 'Lines' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Unit price' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    cleanup();
    show({ screen: 'E67', permissions: ['sales.view'] });
    expect(await screen.findByText('SS-2027-00001')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Total' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New order' })).not.toBeInTheDocument();
  });

  it('refuses a driver, and a new order of a reader, without a request', () => {
    show({ screen: 'E67', permissions: ['sales.view', 'delivery.perform'] });
    expect(screen.getByText('You do not have permission for this.')).toBeInTheDocument();
    cleanup();
    show({ screen: 'E67N', permissions: ['sales.view'] });
    expect(screen.getByText('You do not have permission for this.')).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('keeps the values and the key of a new order after a lost answer', async () => {
    let tries = 0;
    let lose: (error: unknown) => void = () => undefined;
    answers(() => {
      tries += 1;
      if (tries === 1) return new Promise((_, reject) => (lose = reject));
      return order;
    });
    const go = show({ screen: 'E67N', permissions: OFFICE, params: { customer: 'c1' } });
    await choose(/Product/, 'P-1 · IPA keg');
    type('Packages', '2');
    await press('Save');
    // No edit while the write runs: other content would get a new key.
    await waitFor(() => expect(screen.getByLabelText('Packages')).toBeDisabled());
    lose(new TypeError('network'));
    await press('Try again');
    await waitFor(() => expect(go).toHaveBeenCalledWith('#/sales/orders/o1'));
    const [first, second] = writes();
    expect(first?.idempotencyKey).toBeTruthy();
    expect(second?.idempotencyKey).toBe(first?.idempotencyKey);
    expect(second?.body).toEqual(first?.body);
    // Without a typed price the server takes the list price.
    expect(first?.body).toMatchObject({
      customer_id: 'c1',
      currency: null,
      lines: [{ product_id: 'p1', quantity: 2, kind: 'sale', unit_price: null }],
    });
  });

  it('does not send the lines when only the note changes', async () => {
    answers(() => order);
    show({ screen: 'E67D', params: { orderId: 'o1' }, permissions: OFFICE });
    await press('Edit');
    await screen.findByLabelText('Notes');
    type('Notes', 'Ring the bell');
    await press('Save');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ method: 'PATCH', ifMatch: '"4"' });
    expect(writes()[0]?.body).toEqual({ notes: 'Ring the bell' });
  });

  it('names the products that the stock does not cover', async () => {
    answers(() => {
      throw problem(409, '/lines/0/quantity', 'insufficient_stock', { missing: 1 });
    });
    show({ screen: 'E67D', params: { orderId: 'o1' }, permissions: OFFICE });
    await press('Submit');
    await press('Submit');
    expect(
      await screen.findByText('The stock is not enough. IPA keg: 1 missing'),
    ).toBeInTheDocument();
    expect(writes()[0]).toMatchObject({
      path: `${T}/sales-orders/o1/status`,
      ifMatch: '"4"',
      body: { action: 'submit', reason: null },
    });
  });

  it('offers the decision to the approver only, and no rejection of an own order', async () => {
    const waiting = { ...order, status: 'pending_approval', created_by: 'me' };
    answers(() => undefined, { [`${T}/sales-orders/o1`]: waiting });
    show({ screen: 'E67D', params: { orderId: 'o1' }, permissions: OFFICE });
    expect(await button('Approve')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
    cleanup();
    show({ screen: 'E67D', params: { orderId: 'o1' }, permissions: FIELD });
    expect(await button('Take back to draft')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });

  it('repeats an order as a new draft', async () => {
    answers(() => ({ ...order, id: 'o2' }));
    const go = show({ screen: 'E67D', params: { orderId: 'o1' }, permissions: FIELD });
    await press('Repeat order');
    await press('Create draft');
    await waitFor(() => expect(go).toHaveBeenCalledWith('#/sales/orders/o2'));
    expect(writes()[0]?.path).toBe(`${T}/sales-orders/o1/repeat`);
    expect(writes()[0]?.idempotencyKey).toBeTruthy();
  });

  it('makes a draft from a template of the customer', async () => {
    answers(() => ({ ...order, id: 'o3' }));
    const go = show({ screen: 'E65D', params: { customerId: 'c1' }, permissions: FIELD });
    expect(await screen.findByText('10 × IPA keg')).toBeInTheDocument();
    await press('Create draft: Weekly kegs');
    await press('Create draft');
    await waitFor(() => expect(go).toHaveBeenCalledWith('#/sales/orders/o3'));
    expect(writes()[0]?.path).toBe(`${T}/order-templates/t1/orders`);
  });
});

describe('complaints', () => {
  it('needs a note to record the decision, and sends the next status', async () => {
    const deciding = { ...complaint, status: 'decision' };
    answers(() => deciding, { [`${T}/complaints/k1`]: deciding });
    show({ screen: 'E85D', params: { complaintId: 'k1' }, permissions: OFFICE });
    await press('Record decision');
    expect(screen.getByRole('textbox', { name: /Decision/ })).toBeRequired();
    type(/Decision/, 'Replace the keg');
    await press('Record decision');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: `${T}/complaints/k1/status`,
      ifMatch: '"2"',
      body: { status: 'applying', note: 'Replace the keg' },
    });
  });

  it('warns about the same lot and hides the customer and the credit from technical service', async () => {
    answers(() => undefined, {
      [`${T}/complaints/k1`]: {
        ...complaint,
        customer_name: null,
        compensation_kind: 'credit',
        compensation_amount: null,
        compensation_currency: 'GBP',
      },
    });
    show({ screen: 'E85D', params: { complaintId: 'k1' }, permissions: ['complaints.view'] });
    expect(
      await screen.findByText('Other complaints about lot LOT-7: 1. Check the lot.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Hidden for your role')).toBeInTheDocument();
    expect(screen.queryByText('Credit amount')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start review' })).not.toBeInTheDocument();
  });

  it('creates a complaint once after a lost answer', async () => {
    let tries = 0;
    answers(() => {
      tries += 1;
      if (tries === 1) throw new TypeError('network');
      return complaint;
    });
    const go = show({ screen: 'E85', permissions: OFFICE });
    await press('New complaint');
    await choose(/Customer/, 'C-1 · Harbour Bar');
    const form = screen.getByRole('form', { name: 'New complaint' });
    fireEvent.click(within(form).getByRole('button', { name: /Kind/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'Leak' }));
    await choose(/^Lot|Lot$/, 'LOT-7 · IPA keg');
    await press('Save');
    await press('Try again');
    await waitFor(() => expect(go).toHaveBeenCalledWith('#/sales/complaints/k1'));
    const [first, second] = writes();
    expect(second?.idempotencyKey).toBe(first?.idempotencyKey);
    expect(first?.body).toMatchObject({
      customer_id: 'c1',
      product_id: 'p1',
      lot_id: 'f1',
      kind: 'leak',
      severity: 'medium',
    });
  });

  it('shows the report by kind', async () => {
    answers();
    show({ screen: 'E85R', permissions: QUALITY });
    expect(await screen.findByText('Carbonation')).toBeInTheDocument();
    expect(screen.getByText('52.5')).toBeInTheDocument();
  });
});

describe('customer returns', () => {
  it('lets only quality put goods back on sale', async () => {
    answers(() => giveBack);
    show({ screen: 'E87D', params: { returnId: 'r1' }, permissions: OFFICE });
    await press('Decide: IPA keg · LOT-7');
    fireEvent.click(await button(/^(?!Decide).*Decision/));
    expect(await screen.findByRole('option', { name: 'Destroy' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Sellable again' })).not.toBeInTheDocument();
    cleanup();

    show({ screen: 'E87D', params: { returnId: 'r1' }, permissions: QUALITY });
    await press('Decide: IPA keg · LOT-7');
    await choose(/^(?!Decide).*Decision/, 'Sellable again');
    await press('Decide');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: `${T}/customer-returns/r1/decisions`,
      ifMatch: '"3"',
      body: { line_id: 'rl1', decision: 'resellable', quantity: 2, lot_id: null, reason: null },
    });
  });

  it('sends only the lines that arrived, and keeps the form when the return changed', async () => {
    const expected = { ...giveBack, status: 'expected' };
    answers(
      () => {
        throw problem(412, '/version', 'stale');
      },
      { [`${T}/customer-returns/r1`]: expected },
    );
    show({ screen: 'E87D', params: { returnId: 'r1' }, permissions: QUALITY });
    await press('Record arrival');
    await screen.findByLabelText('Received packages');
    await press('Record arrival');
    expect(writes()).toHaveLength(0);
    type('Received packages', '1');
    await press('Record arrival');
    expect(await button('Load current version')).toBeInTheDocument();
    expect(writes()[0]?.body).toEqual({
      warehouse_id: 'w-1',
      lines: [{ line_id: 'rl1', quantity: 1, lot_id: 'f1' }],
    });
  });
});
