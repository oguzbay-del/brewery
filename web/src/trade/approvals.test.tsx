import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setSessionLocale } from '../i18n/catalog';

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  ...api,
}));

import { E20Route } from '../screens/e20';
import { PriceListsScreen } from './PriceListsScreen';

const SALES = ['sales.view', 'sales.manage', 'sales.approve'];
const LIST = {
  id: 'p-1',
  code: 'A',
  name: 'Bars 2027',
  customer_id: null,
  customer_kind: 'bar',
  currency: 'GBP',
  valid_from: '2027-01-01',
  valid_until: null,
  max_discount_pct: 10,
  active: true,
  version: 4,
};
const DETAIL = { ...LIST, items: [{ product_id: 'f-1', min_quantity: 1, unit_price: 90 }] };
const calls = (method: string) =>
  api.apiFetch.mock.calls.filter(([, options]) => options?.method === method);

beforeEach(() => setSessionLocale('en'));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setSessionLocale(null);
});

describe('approval box of the purchasing and sales documents', () => {
  const item = {
    kind: 'sales_order',
    id: 'o-1',
    number: 'SS-2027-00012',
    party_name: 'Example Bar',
    reasons: ['discount_over_limit', 'customer_blocked'],
    requested_by: 'u-1',
    requested_by_name: 'Ada',
    requested_at: '2027-01-02T09:00:00Z',
  };

  it('shows the reasons and opens the document, without the recipe list', async () => {
    api.apiFetch.mockResolvedValue({ items: [item] });
    const go = vi.fn();
    render(<E20Route workspaceId="w" permissions={SALES} go={go} />);
    expect(
      await screen.findByText('Discount is over the limit, Customer is blocked for delivery'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open SS-2027-00012' }));
    expect(go).toHaveBeenCalledWith('#/sales/orders/o-1');
    expect(api.apiFetch).toHaveBeenCalledTimes(1);
  });

  it('does not ask for the documents in Home or without a decision right', async () => {
    api.apiFetch.mockResolvedValue({ items: [] });
    render(<E20Route workspaceId="w" home permissions={SALES} go={vi.fn()} />);
    render(<E20Route workspaceId="w" permissions={['recipe.approve']} go={vi.fn()} />);
    await waitFor(() => expect(api.apiFetch).toHaveBeenCalledTimes(2));
    for (const [url] of api.apiFetch.mock.calls) expect(url).toContain('/recipe-reviews');
  });
});

describe('price lists', () => {
  const show = (permissions: string[]) => {
    api.apiFetch.mockImplementation((url: string, options?: { method?: string }) => {
      if (options?.method) return Promise.resolve(DETAIL);
      if (url.includes('/price-lists/')) return Promise.resolve(DETAIL);
      if (url.includes('/price-lists')) return Promise.resolve({ items: [LIST] });
      if (url.includes('/finished-products')) {
        return Promise.resolve({ items: [{ id: 'f-1', name: 'Pale keg' }] });
      }
      return Promise.resolve({ items: [] });
    });
    render(
      <PriceListsScreen
        workspaceId="w"
        access={{ can: (code) => permissions.includes(code), canWrite: true, userId: 'u-1' }}
      />,
    );
  };

  it('lets field sales and the sales office read the prices only', async () => {
    show(SALES);
    fireEvent.click(await screen.findByRole('button', { name: 'Show the prices of Bars 2027' }));
    const table = await screen.findByRole('grid', { name: 'Prices of Bars 2027' });
    // The product names come with a second request, after the table shows.
    expect(await within(table).findByText('Pale keg')).toBeInTheDocument();
    expect(within(table).getByText('£90.00')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New price list' })).not.toBeInTheDocument();
  });

  it('lets an administrator send only the change with the version', async () => {
    show([...SALES, 'workspace.manage']);
    fireEvent.click(await screen.findByRole('button', { name: /edit.*Bars 2027/i }));
    const name = await screen.findByRole('textbox', { name: /^name/i });
    fireEvent.change(name, { target: { value: 'Bars' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Edit the price list' }));
    await waitFor(() => expect(calls('PATCH')).toHaveLength(1));
    expect(calls('PATCH')[0]![1]).toMatchObject({ body: { name: 'Bars' }, ifMatch: '"4"' });
  });
});
