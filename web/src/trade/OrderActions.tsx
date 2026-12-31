import { useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Button, TextField } from '../kit';
import { decideOrder, stepOrder, type PurchaseOrder } from './api';
import { useSubmit } from './hooks';
import { DayField, FormFrame, WriteError } from './parts';
import { errorKey, type TradeAccess } from './support';

export type OrderStep =
  'submit' | 'send' | 'confirm' | 'revise' | 'close' | 'cancel' | 'approve' | 'reject';

/**
 * The steps to offer for the status of an order. The server decides again (`check_step`): this
 * only keeps a button that it would refuse off the screen.
 */
export function stepsOf(order: PurchaseOrder, access: TradeAccess): OrderStep[] {
  if (!access.canWrite || !access.can('cost.view')) return [];
  const { status } = order;
  const received = order.lines.some((line) => line.received_quantity > 0);
  const steps: OrderStep[] = [];
  if (status === 'pending_approval' && access.can('purchasing.approve')) {
    steps.push('approve');
    // Nobody rejects an own order; the buyer revises or cancels it.
    if (!access.userId || order.created_by !== access.userId) steps.push('reject');
  }
  if (access.can('purchasing.manage')) {
    if (status === 'draft' || status === 'rejected') steps.push('submit');
    if (status === 'approved') steps.push('send');
    if (status === 'sent') steps.push('confirm');
    if (status === 'partially_received' || status === 'received') steps.push('close');
    if (!received && ['pending_approval', 'approved', 'sent', 'confirmed'].includes(status)) {
      steps.push('revise');
    }
    if (
      !received &&
      ['draft', 'pending_approval', 'approved', 'rejected', 'sent', 'confirmed'].includes(status)
    ) {
      steps.push('cancel');
    }
  }
  return steps;
}

const LABELS: Record<OrderStep, string> = {
  submit: 'ui.purchasing.step_submit',
  send: 'ui.purchasing.step_send',
  confirm: 'ui.purchasing.step_confirm',
  revise: 'ui.purchasing.step_revise',
  close: 'ui.purchasing.step_close',
  cancel: 'ui.purchasing.step_cancel',
  approve: 'ui.purchasing.approve',
  reject: 'ui.purchasing.reject',
};

/** The text under the title of a step that asks something first. */
const HINTS: Partial<Record<OrderStep, string>> = {
  approve: 'ui.purchasing.approve_hint',
  revise: 'ui.purchasing.revise_hint',
  close: 'ui.purchasing.close_hint',
  cancel: 'ui.purchasing.cancel_hint',
};

const PRIMARY: readonly OrderStep[] = ['approve', 'submit', 'send', 'confirm'];

/** The status steps and the approval of an order. */
export function OrderActions({
  workspaceId,
  order,
  access,
  onDone,
  onStale,
}: {
  workspaceId: string;
  order: PurchaseOrder;
  access: TradeAccess;
  onDone: () => void;
  /** `draft`: an open step keeps its values until the user loads the current version. */
  onStale: (draft: boolean) => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const [open, setOpen] = useState<OrderStep | null>(null);
  const [reason, setReason] = useState('');
  const [day, setDay] = useState('');
  const steps = stepsOf(order, access);
  if (steps.length === 0) return null;

  const send = (step: OrderStep) => {
    const text = reason.trim() || null;
    void submit.save(
      () =>
        step === 'approve' || step === 'reject'
          ? decideOrder(workspaceId, order, { decision: step, reason: text })
          : stepOrder(workspaceId, order, {
              action: step,
              reason: step === 'cancel' || step === 'revise' ? text : null,
              confirmed_date: step === 'confirm' ? day : null,
            }),
      () => {
        setOpen(null);
        onDone();
      },
      () => onStale(open !== null),
    );
  };

  if (open) {
    const hint = HINTS[open];
    // The server asks for a reason only when the approver wrote the order.
    const needsReason = errorKey(submit.error) === 'ui.purchasing.error_reason';
    return (
      <FormFrame
        title={t(LABELS[open])}
        saveLabel={t(LABELS[open])}
        submit={submit}
        onSubmit={() => send(open)}
        onCancel={() => setOpen(null)}
      >
        {hint && <p className="trade-muted">{t(hint)}</p>}
        {open === 'confirm' && (
          <DayField
            label={t('ui.purchasing.confirmed_date')}
            value={day}
            onChange={setDay}
            isRequired
          />
        )}
        {(open === 'approve' || open === 'reject' || open === 'cancel' || open === 'revise') && (
          <TextField
            label={t('ui.purchasing.reason')}
            value={reason}
            onChange={setReason}
            maxLength={500}
            isRequired={open !== 'approve' || needsReason}
          />
        )}
      </FormFrame>
    );
  }

  const press = (step: OrderStep) => {
    if (step === 'submit' || step === 'send') {
      send(step);
      return;
    }
    setReason('');
    setDay(order.expected_date ?? '');
    setOpen(step);
  };
  return (
    <div className="trade-section">
      <WriteError error={submit.error} />
      <div className="trade-actions">
        {steps.map((step) => (
          <Button
            key={step}
            variant={
              PRIMARY.includes(step) ? 'primary' : step === 'cancel' ? 'destructive' : 'secondary'
            }
            isDisabled={submit.busy}
            onPress={() => press(step)}
          >
            {t(LABELS[step])}
          </Button>
        ))}
      </div>
    </div>
  );
}
