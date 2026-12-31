import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_RECEIPT_DETAILS, ReceiptDetails, receiptDetails } from './ReceiptDetails';

const workspace = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../../workspace/useWorkspace', () => ({
  useOptionalWorkspace: () => workspace.current,
}));

afterEach(() => {
  cleanup();
  workspace.current = null;
});

function view(onChange = vi.fn()) {
  render(<ReceiptDetails lotCodeLabel="Lot" values={NO_RECEIPT_DETAILS} onChange={onChange} />);
  return onChange;
}

describe('ReceiptDetails', () => {
  it('sends only the fields that have a value', () => {
    expect(receiptDetails(NO_RECEIPT_DETAILS)).toEqual({});
    expect(
      receiptDetails({
        lotCode: 'L1',
        expiresOn: '2027-08-31',
        supplier: ' Yakima ',
        unitCost: '11.5',
        currency: 'usd',
      }),
    ).toEqual({
      expires_on: '2027-08-31',
      supplier: 'Yakima',
      unit_cost: 11.5,
      cost_currency: 'USD',
    });
  });

  it('asks for the lot code, the best-before day, the supplier and the cost', () => {
    const onChange = view();
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    fireEvent.change(screen.getByLabelText('Lot'), { target: { value: 'L-1' } });
    expect(onChange).toHaveBeenCalledWith({ ...NO_RECEIPT_DETAILS, lotCode: 'L-1' });
    expect(screen.getByRole('spinbutton')).toBeInTheDocument();
  });

  it('shows nothing in Home mode', () => {
    workspace.current = { status: 'ready', mode: 'home' };
    view();
    expect(screen.queryByLabelText('Lot')).toBeNull();
  });

  it('hides the cost without `cost.view`', () => {
    workspace.current = { status: 'ready', mode: 'business', permissions: ['stock.move'] };
    view();
    expect(screen.queryByRole('spinbutton')).toBeNull();
  });
});
