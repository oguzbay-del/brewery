import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, StaleVersionError } from '../api/errors';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));
const apiFetch = vi.hoisted(() => vi.fn());
const apiFetchResponse = vi.hoisted(() => vi.fn());
const apiFetchBlob = vi.hoisted(() => vi.fn());
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  apiFetch,
  apiFetchResponse,
  apiFetchBlob,
}));

import { navGateAllows, TRADE_GATES } from '../shell/navigation';
import type {
  CustomerEquipment,
  PurchaseRequest,
  Shipment,
  ShipmentStop,
  TicketDetail,
} from './operationsApi';
import { TradeRoute, type TradeRouteProps } from './TradeRoute';

const BUYER = [
  'purchasing.view',
  'purchasing.manage',
  'purchasing.approve',
  'purchasing.request',
  'cost.view',
];
const OFFICE = [
  'sales.view',
  'sales.manage',
  'sales.approve',
  'delivery.perform',
  'field.view',
  'planning.view',
  'service.view',
];
const DRIVER = ['sales.view', 'delivery.perform', 'field.view', 'container.status'];
const TECHNICIAN = ['field.view', 'service.view', 'service.manage'];

const request: PurchaseRequest = {
  id: 'q1',
  request_number: 'ST-2027-00001',
  title: 'Malt for February',
  status: 'submitted',
  requested_by: 'other',
  orders: [],
  version: 2,
  lines: [
    {
      id: 'ql1',
      line_no: 1,
      item_id: 'i1',
      item_name: 'Pale malt',
      description: '',
      quantity: 50,
      unit: 'kg',
    },
  ],
};
const stop: ShipmentStop = {
  id: 's1',
  seq: 1,
  order_id: 'o1',
  order_number: 'SS-2027-00001',
  customer_id: 'c1',
  customer_name: 'Harbour Bar',
  collected: [],
  lines: [],
  loads: [
    {
      id: 'ld1',
      lot_id: 'f1',
      lot_code: 'LOT-7',
      order_line_id: 'l1',
      product_id: 'p1',
      product_name: 'IPA keg',
      quantity: 2,
      delivered_quantity: 0,
      returned_quantity: 0,
      can_ship: true,
      kegs: [
        { id: 'sk1', container_id: 'k1', serial_number: 'KEG-1', status: 'loaded' },
        { id: 'sk2', container_id: 'k2', serial_number: 'KEG-2', status: 'loaded' },
      ],
    },
  ],
};
const trip: Shipment = {
  id: 't1',
  number: 'SVK-2027-00001',
  planned_on: '2027-01-12',
  status: 'returned',
  cargo: { kegs: 2, packages: 2, volume_l: 60, weight_kg: 80, weight_unknown: false },
  difference: 0,
  warnings: [],
  version: 5,
  stops: [stop],
};
const equipment: CustomerEquipment = {
  id: 'e1',
  code: 'COOL-1',
  name: 'Cooler',
  kind: 'cooler',
  qr_code: 'EQ-1',
  status: 'assigned',
  version: 3,
  place: {
    assignment_id: 'a1',
    assigned_at: '2027-01-02T10:00:00Z',
    customer_id: 'c1',
    customer_name: 'Harbour Bar',
  },
};
const ticket: TicketDetail = {
  id: 'n1',
  ticket_number: 'SR-2027-00001',
  customer_id: 'c1',
  customer_name: 'Harbour Bar',
  subject: 'Foam',
  status: 'visited',
  created_at: '2027-01-10T10:00:00Z',
  version: 4,
  events: [],
  visits: [],
};
const week = {
  week_start: '2027-01-04',
  order_quantity: 12,
  standing_quantity: 0,
  supply_quantity: 0,
  free_quantity: 0,
  promisable_quantity: 0,
  missing_quantity: 7,
  below_minimum: true,
};
const product = {
  product_id: 'p1',
  product_code: 'P-1',
  product_name: 'IPA keg',
  min_quantity: 5,
  sellable_quantity: 5,
  undated_quantity: 3,
  unassigned_volume_l: 0,
  weeks: [week],
};

interface Call {
  method?: string;
  body?: Record<string, unknown>;
  ifMatch?: string;
  idempotencyKey?: string;
}
const T = '/v1/workspaces/w1/trade';
const page = (...items: unknown[]) => ({ items, next_cursor: null });

function answers(
  write: (path: string, call: Call) => unknown = () => undefined,
  reads: Record<string, unknown> = {},
) {
  const customer = { id: 'c1', code: 'C-1', legal_name: 'Harbour Bar', status: 'active' };
  const known: Record<string, unknown> = {
    [`${T}/customers`]: page(customer),
    [`${T}/customers/c1/delivery-points`]: [],
    [`${T}/finished-products`]: page({ id: 'p1', code: 'P-1', name: 'IPA keg', active: true }),
    [`${T}/suppliers`]: page({ id: 'v1', legal_name: 'Malt Co', status: 'approved' }),
    [`${T}/warehouses`]: page(),
    [`${T}/purchase-items`]: page(),
    [`${T}/purchase-requests`]: page(request),
    [`${T}/purchase-requests/q1`]: request,
    [`${T}/reorder-suggestions`]: [],
    [`${T}/vehicles`]: [{ id: 'car', plate: '34 AB 1', active: true, version: 1 }],
    [`${T}/shippable-orders`]: ['o1', 'o2'].map((id) => ({
      order_id: id,
      order_number: id.toUpperCase(),
      customer_id: 'c1',
      customer_name: 'Harbour Bar',
      packages: 2,
      reserved: 2,
      status: 'approved',
      volume_l: 60,
      weight_kg: 80,
    })),
    [`${T}/shipments`]: page(trip),
    [`${T}/shipments/t1`]: trip,
    [`${T}/keg-positions`]: page({
      id: 'kp1',
      container_id: 'k9',
      serial_number: 'KEG-9',
      package_type_name: 'Keg 30 L',
      customer_id: 'c1',
      customer_name: 'Harbour Bar',
      ownership: 'own',
      volume_l: 30,
      days: 40,
      delivered_at: '2026-12-01T10:00:00Z',
      deposit_amount: 30,
      deposit_currency: 'GBP',
      status: 'with_customer',
    }),
    [`${T}/keg-balances`]: page({
      customer_id: 'c1',
      customer_name: 'Harbour Bar',
      kegs: 4,
      keg_limit: 10,
      oldest_days: 40,
      bands: [
        { from_day: 0, to_day: 30, kegs: 1 },
        { from_day: 31, to_day: null, kegs: 3 },
      ],
      deposits: [{ amount: 120, currency: 'GBP' }],
    }),
    [`${T}/keg-losses`]: page({
      id: 'kl1',
      container_id: 'k9',
      serial_number: 'KEG-9',
      kind: 'lost',
      reason: 'Not found',
      status: 'pending',
      created_at: '2027-01-10T10:00:00Z',
      version: 1,
    }),
    [`${T}/planning/board`]: page(product),
    [`${T}/planning/products/p1`]: {
      ...product,
      demand: [],
      supply: [],
      forecast: { method: 'mean_of_weeks', weeks: 12, weeks_with_deliveries: 1 },
    },
    [`${T}/planning/earliest-delivery`]: {
      product_id: 'p1',
      quantity: 40,
      date: null,
      basis: 'not_calculated',
      undated_quantity: 3,
    },
    [`${T}/planning/brew-suggestions`]: [
      {
        product_id: 'p1',
        product_name: 'IPA keg',
        recipe_version_id: 'rv1',
        quantity: 7,
        volume_l: 210,
        needed_on: '2027-02-01',
        brew_on: '2027-01-08',
        ready_on: '2027-02-01',
        late: false,
        reasons: ['no_free_vessel'],
        undated_quantity: 3,
      },
    ],
    [`${T}/planning/affected-orders`]: {
      orders: [
        {
          kind: 'open_order',
          product_id: 'p1',
          product_name: 'IPA keg',
          order_id: 'o1',
          order_number: 'SS-2027-00001',
          customer_name: 'Harbour Bar',
          needed_on: '2027-01-12',
          quantity: 10,
          short_quantity: 4,
        },
      ],
      late: [],
    },
    [`${T}/planning/standing-orders`]: page(),
    [`${T}/service/calendar`]: [
      {
        id: 'n1',
        kind: 'ticket',
        day: '2027-01-12',
        title: 'Foam',
        customer_id: 'c1',
        customer_name: 'Harbour Bar',
        overdue: true,
      },
    ],
    [`${T}/service/equipment`]: page(equipment),
    [`${T}/service/equipment/e1`]: { ...equipment, assignments: [], handovers: [] },
    [`${T}/service/tickets`]: page(ticket),
    [`${T}/service/tickets/n1`]: ticket,
    [`${T}/service/cleaning-plans`]: page({
      id: 'cp1',
      name: 'Line 1',
      customer_id: 'c1',
      customer_name: 'Harbour Bar',
      interval_days: 14,
      starts_on: '2027-01-01',
      next_due_on: '2027-01-15',
      overdue: true,
      active: true,
      version: 1,
    }),
    [`${T}/accounting/exports`]: page({
      id: 'x1',
      kind: 'delivery',
      from: '2026-12-01',
      to: '2026-12-31',
      records: 8,
      corrections: 1,
      created_at: '2027-01-01T10:00:00Z',
    }),
    [`${T}/reports/sales`]: {
      group_by: 'customer',
      rows: [{ id: 'c1', name: 'Harbour Bar', packages: 10, volume_l: 300 }],
    },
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
const reads = () => calls().flatMap(([path, call]) => (call?.method ? [] : [path]));

function problem(status: number, field: string, code: string): ApiError {
  const body = { code: 'conflict', status, errors: [{ field, code }] } as never;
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
  apiFetchResponse.mockReset();
  apiFetchBlob.mockReset();
});

describe('purchase requests', () => {
  it('lets a requester without the cards write free text, and keeps the key after a lost answer', async () => {
    let tries = 0;
    answers(() => {
      tries += 1;
      if (tries === 1) throw new TypeError('network');
      return request;
    });
    const go = show({ screen: 'E74N', permissions: ['purchasing.request'] });
    await screen.findByLabelText('Subject');
    expect(reads()).toEqual([]);
    type('Subject', 'Gloves');
    type('Description', 'Box of gloves');
    type('Quantity', '2');
    type('Unit', 'box');
    await press('Save');
    await press('Try again');
    await waitFor(() => expect(go).toHaveBeenCalledWith('#/purchasing/requests/q1'));
    const [first, second] = writes();
    expect(first?.idempotencyKey).toBeTruthy();
    expect(second).toEqual(first);
    expect(first?.body).toMatchObject({
      title: 'Gloves',
      lines: [{ item_id: null, description: 'Box of gloves', quantity: 2, unit: 'box' }],
    });
  });

  it('makes one request from the selected suggestions', async () => {
    answers(() => request, {
      [`${T}/reorder-suggestions`]: [
        {
          item_id: 'i1',
          item_code: 'M-1',
          item_name: 'Pale malt',
          unit: 'kg',
          suggested_quantity: 75,
          batch_need: 100,
          shopping_need: 0,
          min_stock: 25,
          on_hand: 50,
          on_order: 0,
          in_preparation: 0,
          unit_mismatch: false,
        },
      ],
    });
    const go = show({ screen: 'E74', permissions: BUYER });
    fireEvent.click(await screen.findByRole('checkbox', { name: /Select: Pale malt/ }));
    await press('Create request from selection');
    await waitFor(() => expect(go).toHaveBeenCalledWith('#/purchasing/requests/q1'));
    expect(writes()[0]?.body).toMatchObject({
      lines: [{ item_id: 'i1', quantity: 75, unit: 'kg' }],
    });
  });

  it('shows no suggestion and no approval to a requester', async () => {
    answers();
    show({ screen: 'E74', permissions: ['purchasing.request'] });
    expect(await screen.findByText('ST-2027-00001')).toBeInTheDocument();
    expect(screen.getByText('You see your own requests.')).toBeInTheDocument();
    expect(reads().some((path) => path.includes('reorder-suggestions'))).toBe(false);
    cleanup();
    show({ screen: 'E74D', params: { requestId: 'q1' }, permissions: ['purchasing.request'] });
    expect(await screen.findByText('Malt for February')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });

  it('asks for the exchange rate that the server names', async () => {
    let tries = 0;
    answers(
      () => {
        tries += 1;
        if (tries === 1) throw problem(422, '/exchange_rates/EUR', 'required');
        return { request, orders: [] };
      },
      { [`${T}/purchase-requests/q1`]: { ...request, status: 'approved' } },
    );
    show({ screen: 'E74D', params: { requestId: 'q1' }, permissions: BUYER });
    await press('Create orders');
    await screen.findByLabelText('Unit price');
    await press('Create orders');
    await screen.findByLabelText('Exchange rate (EUR)');
    type('Exchange rate (EUR)', '0.85');
    await press('Create orders');
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]).toMatchObject({
      path: `${T}/purchase-requests/q1/orders`,
      ifMatch: '"2"',
      body: { lines: [], exchange_rates: { EUR: 0.85 } },
    });
  });
});

describe('shipments', () => {
  it('plans a trip with the stops in the chosen order', async () => {
    answers(() => trip);
    const go = show({ screen: 'E70N', permissions: OFFICE });
    await press('Add to trip: O1');
    await press('Add to trip: O2');
    await press('Move up: O2 · Harbour Bar');
    await press('Save');
    await waitFor(() => expect(go).toHaveBeenCalledWith('#/sales/shipments/t1'));
    expect(writes()[0]).toMatchObject({ method: 'POST', body: { order_ids: ['o2', 'o1'] } });
    expect(writes()[0]?.idempotencyKey).toBeTruthy();
  });

  it('gives a driver no plan form, and quality no trips', () => {
    answers();
    show({ screen: 'E70N', permissions: DRIVER });
    expect(screen.getByText('You do not have permission for this.')).toBeInTheDocument();
    const allows = (permissions: string[]) =>
      navGateAllows(TRADE_GATES.E70, { mode: 'business', permissions });
    expect(allows(DRIVER)).toBe(true);
    expect(allows(['sales.view', 'quality.record'])).toBe(false);
  });

  it('records a partial delivery from paper with the delivered keg', async () => {
    answers(() => trip);
    show({ screen: 'E70D', params: { shipmentId: 't1' }, permissions: OFFICE });
    await press('Record delivery: Harbour Bar');
    await screen.findByLabelText('IPA keg · LOT-7');
    type('IPA keg · LOT-7', '1');
    fireEvent.click(screen.getByRole('checkbox', { name: 'KEG-2' }));
    await choose(/Reason/, 'Refused');
    type('Received by', 'Ada');
    await choose(/Empty keg KEG-9/, 'Damaged');
    await press('Save');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: `${T}/shipments/t1/stops/s1/delivery`,
      body: {
        from_paper: true,
        lines: [{ load_line_id: 'ld1', quantity: 1 }],
        kegs: [{ container_id: 'k2' }],
        collected: [{ container_id: 'k9', condition: 'damaged' }],
        reason_code: 'refused',
        receiver_name: 'Ada',
      },
    });
  });

  it('keeps the day of a delivery that the office types later', async () => {
    answers(() => trip, {
      [`${T}/shipments/t1`]: {
        ...trip,
        departed_at: new Date('2026-12-28T15:00:00').toISOString(),
        returned_at: new Date('2026-12-28T18:00:00').toISOString(),
      },
    });
    show({ screen: 'E70D', params: { shipmentId: 't1' }, permissions: OFFICE });
    await press('Record delivery: Harbour Bar');
    await screen.findByLabelText('IPA keg · LOT-7');
    type('Received by', 'Ada');
    await press('Save');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.body).toMatchObject({
      delivered_at: new Date('2026-12-28T15:00:00').toISOString(),
    });
  });

  it('asks for a reason when packages did not come back', async () => {
    answers(() => trip);
    show({ screen: 'E70D', params: { shipmentId: 't1' }, permissions: OFFICE });
    await press('Close trip');
    await screen.findByLabelText('Harbour Bar · IPA keg · LOT-7');
    expect(screen.queryByLabelText('Reason of the difference')).not.toBeInTheDocument();
    type('Harbour Bar · IPA keg · LOT-7', '1');
    fireEvent.click(await screen.findByRole('checkbox', { name: 'KEG-1' }));
    type('Reason of the difference', 'Fell off');
    await press('Close trip');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: `${T}/shipments/t1/close`,
      ifMatch: '"5"',
      body: {
        returned: [{ load_line_id: 'ld1', quantity: 1 }],
        missing_kegs: [{ container_id: 'k1' }],
        reason: 'Fell off',
      },
    });
  });

  it('loads what the order holds, and shows the text of a refused departure', async () => {
    answers(
      (path) => {
        if (path.endsWith('/status')) throw problem(409, '/stops/0', 'kegs_not_scanned');
        return trip;
      },
      {
        [`${T}/shipments/t1`]: {
          ...trip,
          status: 'loading',
          stops: [
            {
              ...stop,
              loads: [],
              lines: [
                {
                  order_line_id: 'l1',
                  product_id: 'p1',
                  product_name: 'IPA keg',
                  quantity: 2,
                  loaded_quantity: 0,
                  picks: [{ lot_id: 'f1', lot_code: 'LOT-7', quantity: 2 }],
                },
              ],
            },
          ],
        },
      },
    );
    show({ screen: 'E70D', params: { shipmentId: 't1' }, permissions: DRIVER });
    await press('Load: IPA keg · LOT-7');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: `${T}/shipments/t1/stops/s1/loads`,
      body: { lot_id: 'f1', quantity: 2 },
    });
    await press('Depart');
    await press('Depart');
    expect(
      await screen.findByText('A stop has filled kegs that are not scanned.'),
    ).toBeInTheDocument();
  });

  it('sends only the same load again after a lost answer', async () => {
    const pick = { lot_id: 'f1', lot_code: 'LOT-7', quantity: 2 };
    const line = { order_line_id: 'l1', product_id: 'p1', product_name: 'IPA keg' };
    let lost = true;
    answers(
      () => {
        if (!lost) return trip;
        lost = false;
        throw new TypeError('network');
      },
      {
        [`${T}/shipments/t1`]: {
          ...trip,
          status: 'loading',
          stops: [
            { ...stop, lines: [{ ...line, quantity: 4, loaded_quantity: 2, picks: [pick] }] },
          ],
        },
      },
    );
    show({ screen: 'E70D', params: { shipmentId: 't1' }, permissions: DRIVER });
    await press('Load: IPA keg · LOT-7');
    await button('Try again');
    expect(await button('Load: IPA keg · LOT-7')).toBeDisabled();
    expect(await button(/LOT-7.*unload|unload.*LOT-7/i)).toBeDisabled();
    await press('Try again');
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]).toEqual(writes()[0]);
  });

  it('lists the vehicles without an edit for a driver', async () => {
    answers();
    show({ screen: 'E08V', permissions: DRIVER });
    expect(await screen.findByText('34 AB 1')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    cleanup();
    show({ screen: 'E70', permissions: DRIVER });
    expect(await screen.findByText('SVK-2027-00001')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New trip' })).not.toBeInTheDocument();
  });
});

describe('kegs at the customers', () => {
  it('shows the age bands, and the deposits only to the sales roles', async () => {
    answers();
    show({ screen: 'E23C', permissions: OFFICE });
    expect(await screen.findByText('4 / 10')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '31 days or more' })).toBeInTheDocument();
    expect(screen.getByText('£120.00')).toBeInTheDocument();
    cleanup();
    show({ screen: 'E23C', permissions: DRIVER });
    expect(await screen.findByText('4 / 10')).toBeInTheDocument();
    expect(screen.queryByText('£120.00')).not.toBeInTheDocument();
  });

  it('takes selected kegs back with one key', async () => {
    answers(() => []);
    show({ screen: 'E23C', permissions: ['field.view', 'container.manage'] });
    fireEvent.click(await screen.findByRole('checkbox', { name: /Select keg KEG-9/ }));
    await press('Take back');
    await choose(/Condition/, 'Damaged');
    await press('Take back');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: `${T}/keg-returns`,
      body: { kegs: [{ container_id: 'k9', condition: 'damaged' }] },
    });
    expect(writes()[0]?.idempotencyKey).toBeTruthy();
  });

  it('lets a manager decide a loss report', async () => {
    answers(() => ({}));
    show({ screen: 'E23C', permissions: ['field.view', 'workspace.manage'] });
    fireEvent.click(await screen.findByRole('tab', { name: 'Loss reports' }));
    await press('Reject: KEG-9');
    await screen.findByLabelText('Note');
    type('Note', 'It is in the cellar');
    const form = screen.getByRole('form', { name: 'Reject: KEG-9' });
    fireEvent.click(within(form).getByRole('button', { name: 'Reject: KEG-9' }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: `${T}/keg-losses/kl1/decision`,
      body: { action: 'reject', note: 'It is in the cellar' },
    });
  });

  it('sends the version of the header with the age bands', async () => {
    answers(() => ({ aging_days: [30, 60] }));
    apiFetchResponse.mockImplementation(() =>
      Promise.resolve(Response.json({ aging_days: [30, 60, 90] }, { headers: { ETag: '"7"' } })),
    );
    show({ screen: 'E23C', permissions: ['field.view', 'workspace.manage'] });
    fireEvent.click(await screen.findByRole('tab', { name: 'Age bands' }));
    await screen.findByLabelText('Limits in days');
    type('Limits in days', '30, 60');
    await press('Save');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      method: 'PUT',
      ifMatch: '"7"',
      body: { aging_days: [30, 60] },
    });
  });
});

describe('planning', () => {
  it('shows the missing packages, and accepts a brew only with the right', async () => {
    answers(() => ({ batch: { code: 'B-0009' } }));
    show({ screen: 'E79', permissions: ['planning.view'] });
    expect(await screen.findByText('7 missing')).toBeInTheDocument();
    expect(
      await screen.findByText('No fermenter is large enough and free on these days.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Accept brew/ })).not.toBeInTheDocument();
    cleanup();
    show({ screen: 'E79', permissions: ['planning.view', 'planning.manage', 'batch.plan'] });
    await press('Accept brew: IPA keg');
    await press('Open planned batch');
    expect(await screen.findByText('Batch B-0009 is planned.')).toBeInTheDocument();
    expect(writes()[0]?.body).toEqual({
      product_id: 'p1',
      quantity: 7,
      brew_on: '2027-01-08',
      volume_l: null,
      vessel_id: null,
    });
  });

  it('invents no delivery day', async () => {
    answers();
    show({ screen: 'E80', params: { productId: 'p1' }, permissions: ['planning.view'] });
    await screen.findByLabelText('Packages for a customer');
    expect(screen.getByText('Not enough sales data')).toBeInTheDocument();
    type('Packages for a customer', '40');
    await press('Earliest delivery');
    expect(await screen.findByText(/^Not calculated.*3 packages/)).toBeInTheDocument();
  });

  it('lists the affected orders and saves a weekly order', async () => {
    answers(() => ({}));
    show({ screen: 'E81', permissions: ['planning.view', 'sales.view'] });
    expect(await screen.findByRole('link', { name: /SS-2027-00001/ })).toHaveAttribute(
      'href',
      '#/sales/orders/o1',
    );
    cleanup();
    show({ screen: 'E79S', permissions: ['planning.view', 'planning.manage', 'packaging.view'] });
    await press('New weekly order');
    await screen.findByLabelText('Name');
    type('Name', 'Friday kegs');
    await choose(/Product/, 'P-1 · IPA keg');
    type('Packages in a week', '4');
    await choose(/Day of the week/, 'Friday');
    await press('Save');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.body).toMatchObject({
      name: 'Friday kegs',
      product_id: 'p1',
      customer_id: null,
      quantity: 4,
      weekday: 5,
    });
  });
});

describe('tap service', () => {
  it('links the calendar to the ticket', async () => {
    answers();
    show({ screen: 'E83', permissions: TECHNICIAN });
    const row = (await screen.findByRole('link', { name: 'Foam' })).closest('[role="row"]');
    expect(within(row as HTMLElement).getByText('Overdue')).toBeInTheDocument();
  });

  it('offers a technician the customers that have equipment', async () => {
    answers(() => ticket);
    const go = show({ screen: 'E83T', permissions: TECHNICIAN });
    await press('New ticket');
    await choose(/^(?!.*Equipment).*Customer/, 'Harbour Bar');
    await choose(/Equipment/, 'COOL-1 · Cooler');
    type('Subject', 'Foam');
    await press('Save');
    await waitFor(() => expect(go).toHaveBeenCalledWith('#/service/tickets/n1'));
    expect(reads().some((path) => path.includes('/customers'))).toBe(false);
    expect(writes()[0]?.body).toMatchObject({
      customer_id: 'c1',
      equipment_id: 'e1',
      subject: 'Foam',
    });
  });

  it('keeps the solution when the ticket changed in the meantime', async () => {
    answers(() => {
      throw problem(412, '/version', 'stale');
    });
    show({ screen: 'E83D', params: { ticketId: 'n1' }, permissions: TECHNICIAN });
    await press('Mark as resolved');
    await screen.findByLabelText('Solution');
    type('Solution', 'New seal');
    await press('Mark as resolved');
    expect(await button('Load current version')).toBeInTheDocument();
    expect(screen.getByLabelText('Solution')).toHaveValue('New seal');
    expect(writes()[0]).toMatchObject({ ifMatch: '"4"', body: { status: 'resolved' } });
  });

  it('takes equipment back with a reason in place of a signature', async () => {
    answers(() => ({ ...equipment, assignments: [], handovers: [] }));
    show({ screen: 'E82', permissions: TECHNICIAN });
    expect(await screen.findByRole('link', { name: 'COOL-1' })).toBeInTheDocument();
    cleanup();
    show({ screen: 'E82D', params: { equipmentId: 'e1' }, permissions: TECHNICIAN });
    await press('Take back');
    await screen.findByLabelText('Reason without a signature');
    type('Reason without a signature', 'Bar is closed');
    await press('Take back');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: `${T}/service/equipment/e1/return`,
      ifMatch: '"3"',
      body: { status: 'in_stock', unsigned_reason: 'Bar is closed', signature_file_id: null },
    });
  });

  it('locks the day and the other rows after a lost answer', async () => {
    answers(() => {
      throw new TypeError('network');
    });
    show({
      screen: 'E83P',
      permissions: [...TECHNICIAN],
    });
    await press(/^Record/);
    await press('Save');
    await button('Try again');
    expect(await button(/^Edit/)).toBeDisabled();
    for (const part of screen.getAllByRole('spinbutton')) {
      expect(part).toHaveAttribute('aria-disabled', 'true');
    }
  });

  it('records a cleaning', async () => {
    answers(() => ({}));
    show({ screen: 'E83P', permissions: TECHNICIAN });
    await press('Record cleaning: Line 1');
    await press('Save');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.path).toBe(`${T}/service/cleaning-plans/cp1/cleanings`);
  });
});

describe('accounting export and reports', () => {
  const ACCOUNTING = ['sales.view', 'purchasing.view', 'cost.view', 'accounting.export'];

  it('creates an export and says when there is nothing to export', async () => {
    answers(() => {
      throw problem(409, '/', 'nothing_to_export');
    });
    show({ screen: 'E26A', permissions: ACCOUNTING });
    expect(await button('CSV')).toBeInTheDocument();
    await press('New export');
    await press('Create export');
    expect(await screen.findByText('No new or changed record in this period.')).toBeInTheDocument();
    expect(writes()[0]?.body).toMatchObject({
      kind: 'delivery',
      customer_id: null,
      supplier_id: null,
    });
  });

  it('saves the columns with the version of the header', async () => {
    answers(() => ({}));
    apiFetchResponse.mockImplementation(() =>
      Promise.resolve(
        Response.json(
          {
            kind: 'delivery',
            columns: [{ header: 'date', field: 'date' }],
            fields: ['date', 'currency'],
            date_format: 'iso',
            decimal_separator: 'dot',
            saved: false,
          },
          { headers: { ETag: '"0"' } },
        ),
      ),
    );
    show({ screen: 'E26A', permissions: ACCOUNTING });
    await press('File columns');
    await screen.findByLabelText('Heading');
    type('Heading', 'Day');
    await press('Save');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      method: 'PUT',
      ifMatch: '"0"',
      body: { columns: [{ header: 'Day', field: 'date', constant: null }] },
    });
  });

  it('shows no amount to a role that only reads', async () => {
    answers();
    show({ screen: 'E26S', permissions: ['sales.view'] });
    expect(await screen.findByText('Harbour Bar')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Amount before tax' })).toBeNull();
    cleanup();
    show({ screen: 'E26S', permissions: OFFICE });
    expect(
      await screen.findByRole('columnheader', { name: 'Amount before tax' }),
    ).toBeInTheDocument();
  });
});
