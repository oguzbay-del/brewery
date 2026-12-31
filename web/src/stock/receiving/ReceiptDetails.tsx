import { useId } from 'react';
import { useTranslate } from '../../i18n/useText';
import { Input, Label } from '../../kit/Elements/Elements';
import { useOptionalWorkspace } from '../../workspace/useWorkspace';
import type { StockReceipt } from './api';

export interface ReceiptDetailValues {
  lotCode: string;
  expiresOn: string;
  supplier: string;
  unitCost: string;
  currency: string;
}

export const NO_RECEIPT_DETAILS: ReceiptDetailValues = {
  lotCode: '',
  expiresOn: '',
  supplier: '',
  unitCost: '',
  currency: '',
};

/** The optional fields of the receipt that have a value. */
export function receiptDetails(values: ReceiptDetailValues): Partial<StockReceipt> {
  const cost = values.unitCost.trim();
  return {
    ...(values.expiresOn ? { expires_on: values.expiresOn } : {}),
    ...(values.supplier.trim() ? { supplier: values.supplier.trim() } : {}),
    ...(cost
      ? { unit_cost: Number(cost), cost_currency: values.currency.trim().toUpperCase() }
      : {}),
  };
}

/**
 * E31: lot code, best-before day, supplier and unit cost of a goods receipt. Home mode asks only
 * for the ingredient and the amount (`pane-rcv`). The cost needs `cost.view`.
 */
export function ReceiptDetails({
  lotCodeLabel,
  values,
  onChange,
}: {
  lotCodeLabel: string;
  values: ReceiptDetailValues;
  onChange: (values: ReceiptDetailValues) => void;
}) {
  const id = useId();
  const translate = useTranslate();
  const workspace = useOptionalWorkspace();
  const ready = workspace?.status === 'ready' ? workspace : undefined;
  if (ready?.mode === 'home') return null;
  const showCost = ready?.permissions === undefined || ready.permissions.includes('cost.view');
  const field = (name: keyof ReceiptDetailValues) => ({
    id: `${id}-${name}`,
    value: values[name],
    onChange: (event: { target: { value: string } }) =>
      onChange({ ...values, [name]: event.target.value }),
  });
  return (
    <>
      <Label htmlFor={`${id}-lotCode`}>{lotCodeLabel}</Label>
      <Input {...field('lotCode')} />
      <Label htmlFor={`${id}-expiresOn`}>{translate('ui.stock_receipt.best_before')}</Label>
      <Input {...field('expiresOn')} type="date" />
      <Label htmlFor={`${id}-supplier`}>{translate('ui.stock_receipt.supplier')}</Label>
      <Input {...field('supplier')} />
      {showCost && (
        <>
          <Label htmlFor={`${id}-unitCost`}>{translate('ui.stock_receipt.unit_cost')}</Label>
          <Input {...field('unitCost')} type="number" min="0" step="any" inputMode="decimal" />
          <Label htmlFor={`${id}-currency`}>{translate('ui.stock_receipt.currency')}</Label>
          <Input
            {...field('currency')}
            maxLength={3}
            pattern="[A-Za-z]{3}"
            required={values.unitCost.trim() !== ''}
          />
        </>
      )}
    </>
  );
}
