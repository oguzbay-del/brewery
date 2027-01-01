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

import type { Customer, FinishedLotDetail, PackagingOrder } from './api';
import { FillingForm } from './FillingForm';
import { TradeRoute, type TradeRouteProps } from './TradeRoute';

const OFFICE = ['sales.view', 'sales.manage', 'sales.approve'];
const FIELD = ['sales.view', 'sales.manage'];
const PACKAGING = ['packaging.view', 'packaging.manage'];
const QUALITY = ['packaging.view', 'release.approve'];

const customer: Customer = {
  id: 'c1',
  code: 'C-1',
  kind: 'bar',
  legal_name: 'Harbour Bar',
  city: 'Leeds',
  payment_term_days: 30,
  status: 'active',
  version: 3,
  contacts: [],
};
const visit = {
  id: 'v1',
  customer_id: 'c1',
  customer_name: 'Harbour Bar',
  assigned_to: 'me',
  status: 'planned',
  planned_on: '2027-01-12',
  follow_up: 'Send samples',
  follow_up_done: false,
  version: 1,
};
const lot: FinishedLotDetail = {
  id: 'f1',
  packaging_run_line_id: 'line1',
  finished_product_id: 'p1',
  product_name: 'IPA can',
  lot_code: 'LOT-7',
  packaged_at: '2027-01-10T09:00:00Z',
  expires_on: '2027-07-10',
  warehouse_id: 'w-1',
  quantity: 240,
  status: 'quarantine',
  version: 5,
  movements: [{ id: 'm1', kind: 'produce', quantity: 240, occurred_at: '2027-01-10T09:00:00Z' }],
  containers: [],
};
const product = { id: 'p1', code: 'P-1', name: 'IPA can', package_type_id: 'pt1', active: true };
const warehouse = { id: 'w-1', code: 'W-1', name: 'Main store', is_default: true, active: true };
const order: PackagingOrder = {
  id: 'o1',
  code: 'PO-1',
  finished_product_id: 'p1',
  product_name: 'IPA can',
  planned_quantity: 240,
  status: 'open',
  version: 2,
  materials: [{ purchase_item_id: 'i1', item_name: 'Can 33 cl', quantity: 250, unit: 'count' }],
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
  const known: Record<string, unknown> = {
    [`${T}/customers`]: page(customer),
    [`${T}/customers/c1`]: customer,
    [`${T}/customers/c1/delivery-points`]: [],
    [`${T}/customers/c1/order-templates`]: [],
    [`${T}/customer-visits`]: page(visit),
    [`${T}/finished-stock`]: [
      {
        finished_product_id: 'p1',
        product_name: 'IPA can',
        warehouse_id: 'w-1',
        sellable: 12,
        quarantine: 240,
        blocked: 0,
      },
    ],
    [`${T}/finished-lots`]: [lot],
    [`${T}/finished-lots/f1`]: lot,
    [`${T}/finished-products`]: page(product, {
      ...product,
      id: 'p2',
      code: 'P-2',
      package_type_id: 'keg',
    }),
    [`${T}/warehouses`]: page(warehouse),
    [`${T}/packaging-orders`]: [order],
    [`${T}/packaging-orders/o1`]: order,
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
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (name: string | RegExp, value: string) => {
  const field = screen.getByLabelText(name);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
async function choose(name: RegExp, option: string) {
  fireEvent.click(screen.getByRole('button', { name }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
});

describe('customers', () => {
  it('refuses a driver without a request', () => {
    show({ screen: 'E65', permissions: ['sales.view', 'delivery.perform'] });
    expect(screen.getByText('You do not have permission for this.')).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('gives a reader no visits, no contacts and no write action', async () => {
    answers();
    show({ screen: 'E65D', params: { customerId: 'c1' }, permissions: ['sales.view'] });
    expect(await screen.findByRole('heading', { name: 'Harbour Bar' })).toBeInTheDocument();
    expect(screen.getByText(/show only to the sales roles/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Contacts' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Visits' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(calls().some(([path]) => path.includes('customer-visits'))).toBe(false);
  });

  it('lists the customers and the open follow-up tasks', async () => {
    answers();
    show({ screen: 'E65', permissions: OFFICE });
    const table = await screen.findByRole('grid', { name: 'Customers' });
    expect(within(table).getByRole('link', { name: 'Harbour Bar' })).toHaveAttribute(
      'href',
      '#/sales/customers/c1',
    );
    expect(await screen.findByText('Send samples')).toBeInTheDocument();
  });

  it('sends only the changed fields with the version, and needs the reason of a block', async () => {
    answers(() => customer);
    show({ screen: 'E65D', params: { customerId: 'c1' }, permissions: OFFICE });
    await screen.findByRole('heading', { name: 'Harbour Bar' });
    press('Edit');
    await choose(/Status/, 'Blocked');
    type(/Reason of the block/, 'Licence missing');
    press('Save');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      method: 'PATCH',
      ifMatch: '"3"',
      body: { status: 'blocked', block_reason: 'Licence missing' },
    });
    expect(Object.keys(writes()[0]?.body ?? {})).toHaveLength(2);
  });

  it('keeps the kind and an existing block from field sales', async () => {
    answers(undefined, {
      [`${T}/customers/c1`]: { ...customer, status: 'blocked', block_reason: 'Unpaid' },
    });
    show({ screen: 'E65D', params: { customerId: 'c1' }, permissions: FIELD });
    expect(await screen.findByText('Unpaid')).toBeInTheDocument();
    press('Edit');
    expect(screen.getByRole('button', { name: /Kind/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Status/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Sales person/ })).toBeNull();
  });

  it('locks a new customer after a lost answer and retries with the same key', async () => {
    let tries = 0;
    answers(() => {
      tries += 1;
      if (tries === 1) throw new TypeError('network');
      return customer;
    });
    const go = show({ screen: 'E65', permissions: OFFICE });
    press('New customer');
    type(/^Code/, 'C-1');
    type(/^Legal name/, 'Harbour Bar');
    const form = screen.getByRole('form', { name: 'New customer' });
    fireEvent.click(within(form).getByRole('button', { name: /Kind$/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'Bar' }));
    press('Save');
    await waitFor(() => expect(screen.getByLabelText(/^Code/)).toBeDisabled());
    press('Try again');
    await waitFor(() => expect(go).toHaveBeenCalledWith('#/sales/customers/c1'));
    expect(writes()).toHaveLength(2);
    expect(writes()[1]?.idempotencyKey).toBe(writes()[0]?.idempotencyKey);
  });

  it('retries a visit after a lost answer with the same key and locked values', async () => {
    let tries = 0;
    answers(() => {
      tries += 1;
      if (tries === 1) throw new TypeError('network');
      return visit;
    });
    show({ screen: 'E65D', params: { customerId: 'c1' }, permissions: FIELD });
    await screen.findByText('To do: Send samples', { exact: false });
    press('New visit');
    type('Notes', 'Met the owner');
    press('Save');
    expect(await screen.findByText(/it is not saved twice/)).toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    press('Try again');
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    const [first, second] = writes();
    expect(first?.idempotencyKey).toBeTruthy();
    expect(second?.idempotencyKey).toBe(first?.idempotencyKey);
    expect(second?.body).toEqual(first?.body);
  });
});

describe('finished stock', () => {
  it('shows the stock and the lots', async () => {
    answers();
    show({ screen: 'E68', permissions: ['packaging.view'] });
    const stock = await screen.findByRole('grid', { name: 'Stock' });
    expect(within(stock).getByText('240')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'LOT-7' })).toHaveAttribute(
      'href',
      '#/sales/finished-stock/f1',
    );
    expect(screen.queryByRole('link', { name: 'Record a filling' })).toBeNull();
  });

  it('offers the release to quality only, and tells why the server refused it', async () => {
    answers(() => {
      throw problem(409, '/status', 'batch_not_released');
    });
    show({ screen: 'E78', params: { lotId: 'f1' }, permissions: QUALITY });
    await screen.findByRole('heading', { name: 'LOT-7' });
    expect(screen.queryByRole('button', { name: 'Adjust stock' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Destroy' })).toBeNull();
    press('Release for sale');
    press('Release for sale');
    expect(
      await screen.findByText('The batch has no "released" quality decision.'),
    ).toBeInTheDocument();
    expect(writes()[0]).toMatchObject({ ifMatch: '"5"', body: { status: 'sellable' } });
  });

  it('offers no release to packaging', async () => {
    answers();
    show({ screen: 'E78', params: { lotId: 'f1' }, permissions: PACKAGING });
    expect(await screen.findByRole('button', { name: 'Adjust stock' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Release for sale' })).toBeNull();
  });

  it('books a correction one time after a lost answer, also past a refusal by the gateway', async () => {
    let tries = 0;
    answers(() => {
      tries += 1;
      if (tries === 1) throw new TypeError('network');
      if (tries === 2) throw new ApiError(429, null);
      return lot;
    });
    show({ screen: 'E78', params: { lotId: 'f1' }, permissions: PACKAGING });
    await screen.findByRole('heading', { name: 'LOT-7' });
    press('Adjust stock');
    type(/Change in packages/, '-3');
    type(/Reason/, 'Broken');
    press('Adjust stock');
    await screen.findByText(/it is not saved twice/);
    press('Try again');
    await waitFor(() => expect(writes()).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled());
    expect(screen.getByLabelText(/Reason/)).toBeDisabled();
    press('Try again');
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(new Set(writes().map((call) => call.idempotencyKey)).size).toBe(1);
    expect(writes()[2]?.body).toEqual({ quantity: -3, reason: 'Broken' });
  });

  it('unlocks the correction when the server refuses it', async () => {
    answers(() => {
      throw problem(409, '/quantity', 'insufficient_stock');
    });
    show({ screen: 'E78', params: { lotId: 'f1' }, permissions: PACKAGING });
    await screen.findByRole('heading', { name: 'LOT-7' });
    press('Adjust stock');
    type(/Change in packages/, '-3');
    type(/Reason/, 'Broken');
    press('Adjust stock');
    await screen.findByRole('alert');
    expect(screen.getByLabelText(/Reason/)).toBeEnabled();
  });
});

describe('filling', () => {
  const run = { id: 'run1', batch_id: 'b1', package_type_id: 'pt1' } as never;
  const line = {
    id: 'line1',
    run_id: 'run1',
    batch_id: 'b1',
    package_type_id: 'pt1',
    lot_code: 'LOT-7',
    quantity: 240,
    volume_l: 79.2,
  };

  it('makes the lot of the recorded line with a product of the same package type', async () => {
    answers((path) => (path.endsWith('/lines') ? line : lot));
    const onFilled = vi.fn();
    render(<FillingForm workspaceId="w1" run={run} canMakeLot onFilled={onFilled} />);
    type(/^Packages/, '240');
    press('Save');
    await screen.findByRole('form', { name: 'Add to finished stock: LOT-7' });
    expect(onFilled).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: /Product/ }));
    expect(await screen.findAllByRole('option')).toHaveLength(1);
    fireEvent.click(screen.getByRole('option', { name: 'P-1 · IPA can' }));
    press('Save');
    expect(await screen.findByRole('link', { name: 'LOT-7' })).toHaveAttribute(
      'href',
      '#/sales/finished-stock/f1',
    );
    expect(writes()[1]?.body).toMatchObject({
      packaging_run_line_id: 'line1',
      finished_product_id: 'p1',
      warehouse_id: 'w-1',
      work_order_id: null,
    });
  });

  it('lets the user go on when no product fits, and tells while the lot is open', async () => {
    answers(() => ({ ...line, package_type_id: 'other' }));
    const onPending = vi.fn();
    render(
      <FillingForm
        workspaceId="w1"
        run={run}
        canMakeLot
        onFilled={vi.fn()}
        onPending={onPending}
      />,
    );
    type(/^Packages/, '240');
    press('Save');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(await screen.findByLabelText(/^Packages/)).toBeEnabled();
    expect(onPending.mock.calls.map(([pending]) => pending)).toEqual([false, true, false]);
  });

  it('records only the filling without the packaging permission', async () => {
    answers(() => line);
    render(<FillingForm workspaceId="w1" run={run} canMakeLot={false} onFilled={vi.fn()} />);
    type(/^Packages/, '240');
    press('Save');
    expect(await screen.findByText('The filling is recorded.')).toBeInTheDocument();
    expect(writes()).toHaveLength(1);
  });
});

describe('packaging orders', () => {
  it('makes an order and opens it', async () => {
    answers(() => order, {
      '/v1/workspaces/w1/batches': { items: [], next_cursor: null },
      '/v1/workspaces/w1/vessels': { items: [], next_cursor: null },
    });
    const go = show({ screen: 'E77', permissions: PACKAGING });
    press('New packaging order');
    await screen.findByRole('form', { name: 'New packaging order' });
    expect(screen.getByText(/purchasing view permission/)).toBeInTheDocument();
    type(/Order code/, 'PO-1');
    await choose(/Product/, 'P-1 · IPA can');
    type(/Planned packages/, '240');
    press('Save');
    await waitFor(() => expect(go).toHaveBeenCalledWith('#/production/packaging-orders/o1'));
    expect(writes()[0]?.body).toMatchObject({
      code: 'PO-1',
      planned_quantity: 240,
      batch_id: null,
      materials: [],
    });
  });

  it('completes an order with the used material and its version', async () => {
    answers(() => ({ ...order, status: 'done' }));
    show({ screen: 'E77D', params: { orderId: 'o1' }, permissions: PACKAGING });
    await screen.findByRole('heading', { name: 'PO-1' });
    press('Complete');
    type(/Filled packages/, '238');
    type(/Used: Can 33 cl/, '245');
    press('Complete');
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(writes()[0]).toMatchObject({
      ifMatch: '"2"',
      body: {
        action: 'complete',
        actual_quantity: 238,
        used: [{ purchase_item_id: 'i1', quantity: 245 }],
      },
    });
  });

  it('tells that the material is not in stock', async () => {
    answers(() => {
      throw problem(409, '/used', 'insufficient_stock');
    });
    show({ screen: 'E77D', params: { orderId: 'o1' }, permissions: PACKAGING });
    await screen.findByRole('heading', { name: 'PO-1' });
    press('Complete');
    type(/Filled packages/, '238');
    press('Complete');
    expect(
      await screen.findByText('There is not enough packaging material in stock.'),
    ).toBeInTheDocument();
  });

  it('gives a reader no step', async () => {
    answers();
    show({ screen: 'E77D', params: { orderId: 'o1' }, permissions: ['packaging.view'] });
    await screen.findByRole('heading', { name: 'PO-1' });
    expect(screen.queryByRole('button', { name: 'Complete' })).toBeNull();
  });
});

describe('the import of customers (E65)', () => {
  const choose = async () => {
    const file = new File(['code;kind;legal_name\nC-1;bar;Harbour'], 'customers.csv');
    fireEvent.change(screen.getByLabelText('CSV file'), { target: { files: [file] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Check the file' }));
  };

  it('checks the file first and then saves it', async () => {
    answers((_path, call) => ({ rows: 1, created: call.body?.dry_run ? 0 : 1 }));
    show({ screen: 'E65I', permissions: FIELD });
    await choose();
    fireEvent.click(await screen.findByRole('button', { name: 'Save the customers' }));
    expect(await screen.findByText('1 customers saved.')).toBeInTheDocument();
    const csv = 'code;kind;legal_name\nC-1;bar;Harbour';
    expect(writes()).toMatchObject([
      { path: `${T}/customers/import`, body: { csv, dry_run: true } },
      { path: `${T}/customers/import`, body: { csv, dry_run: false } },
    ]);
    expect(writes()[1]?.idempotencyKey).toBeTruthy();
    expect(writes()[1]?.idempotencyKey).not.toBe(writes()[0]?.idempotencyKey);
  });

  it('names the cell that the server refused and offers no save', async () => {
    answers(() => {
      throw problem(422, '/csv/2/kind', 'invalid_value');
    });
    show({ screen: 'E65I', permissions: FIELD });
    await choose();
    expect(
      await screen.findByText('Nothing was saved. Check: line 2, column kind.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save the customers' })).toBeNull();
  });

  it('is for the roles that manage customers only', async () => {
    answers();
    show({ screen: 'E65I', permissions: ['sales.view'] });
    expect(screen.getByText('You do not have permission for this.')).toBeInTheDocument();
    cleanup();
    show({ screen: 'E65I', permissions: FIELD, canWrite: false });
    expect(screen.getByText('You do not have permission for this.')).toBeInTheDocument();
    cleanup();
    show({ screen: 'E65', permissions: FIELD });
    expect(await screen.findByRole('link', { name: 'Import customers' })).toHaveAttribute(
      'href',
      '#/sales/customers/import',
    );
    cleanup();
    show({ screen: 'E65', permissions: ['sales.view'] });
    expect(screen.queryByRole('link', { name: 'Import customers' })).toBeNull();
  });
});
