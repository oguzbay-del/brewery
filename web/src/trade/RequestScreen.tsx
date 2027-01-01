import { useCallback, useState } from 'react';
import { ApiError } from '../api/errors';
import { formatDateTime, formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, DataTable, FieldGroup, NumberField, SelectField } from '../kit';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { PURCHASE_REQUESTS_HASH, purchaseOrderHash } from '../shell/screenLinks';
import { listSuppliers, readAll } from './api';
import { useLoad, useSubmit } from './hooks';
import {
  convertRequest,
  decideRequest,
  getRequest,
  stepRequest,
  type ConvertRequest,
  type PurchaseRequest,
} from './operationsApi';
import {
  Facts,
  FormFrame,
  LoadState,
  OrderStatus,
  ReasonForm,
  RecordStatus,
  StaleDraft,
  TradePage,
} from './parts';
import { usePeople } from './people';
import { RecordPhotos } from './RecordPhotos';
import { NONE } from './references';
import { RequestForm } from './RequestForm';
import { amount, invalid, optionalNumber, type TradeAccess } from './support';

type Action = 'approve' | 'reject' | 'convert' | 'submit' | 'edit' | 'cancel';

/** The steps to offer. The server decides again. */
export function requestActions(request: PurchaseRequest, access: TradeAccess): Action[] {
  if (!access.canWrite) return [];
  const { status } = request;
  const manages = access.can('purchasing.manage');
  const own = Boolean(access.userId) && request.requested_by === access.userId;
  const writes = manages || (own && access.can('purchasing.request'));
  const editable = status === 'draft' || status === 'rejected';
  const actions: Action[] = [];
  if (status === 'submitted' && access.can('purchasing.approve')) {
    actions.push('approve');
    // Nobody rejects an own request; the requester cancels it.
    if (!own) actions.push('reject');
  }
  // The orders have prices, so the server asks for `cost.view` too.
  if (status === 'approved' && manages && access.can('cost.view')) actions.push('convert');
  if (writes && editable) actions.push('submit', 'edit');
  if (writes && (editable || status === 'submitted' || status === 'approved')) {
    actions.push('cancel');
  }
  return actions;
}

/** Makes one draft order for each supplier and currency. */
function ConvertForm({
  workspaceId,
  request,
  onDone,
  onStale,
  onCancel,
}: {
  workspaceId: string;
  request: PurchaseRequest;
  onDone: () => void;
  onStale: () => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [chosen, setChosen] = useState<Record<string, { supplier: string; price: number }>>({});
  const [rates, setRates] = useState<Record<string, number>>({});
  const suppliers = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        readAll((cursor) => listSuppliers(workspaceId, { limit: 200, cursor }, signal)),
      [workspaceId],
    ),
  );
  if (suppliers.status !== 'ready') return <LoadState load={suppliers} />;
  // The server names the currencies that need a rate; the form then asks for them.
  const asked =
    error instanceof ApiError
      ? error.errors.flatMap(
          (issue) => /^\/exchange_rates\/([A-Z]{3})$/.exec(issue.field)?.[1] ?? [],
        )
      : [];
  const currencies = [...new Set([...Object.keys(rates), ...asked])];
  const of = (id: string) => chosen[id] ?? { supplier: NONE, price: Number.NaN };
  const send = () => {
    const body: ConvertRequest = {
      lines: request.lines
        .filter((line) => of(line.id).supplier !== NONE || !Number.isNaN(of(line.id).price))
        .map((line) => ({
          line_id: line.id,
          supplier_id: of(line.id).supplier === NONE ? null : of(line.id).supplier,
          unit_price: optionalNumber(of(line.id).price),
        })),
      exchange_rates: Object.fromEntries(
        Object.entries(rates).filter(([, rate]) => !Number.isNaN(rate)),
      ),
    };
    void submit.save(() => convertRequest(workspaceId, request, body), onDone, onStale);
  };
  return (
    <FormFrame
      title={t('ui.request.step_convert')}
      saveLabel={t('ui.request.step_convert')}
      submit={submit}
      unknownText={t('ui.sales.unknown_step')}
      onSubmit={send}
      onCancel={onCancel}
    >
      <p className="trade-muted">{t('ui.request.hint_convert')}</p>
      {request.lines.map((line) => {
        const value = of(line.id);
        const field = (name: string) => invalid(error, `/lines/${line.line_no - 1}/${name}`, t);
        const change = (next: Partial<typeof value>) =>
          setChosen((now) => ({ ...now, [line.id]: { ...value, ...next } }));
        return (
          <FieldGroup
            key={line.id}
            legend={`${line.item_name ?? line.description} · ${amount(line.quantity, line.unit, t)}`}
          >
            <SelectField
              label={t('ui.purchasing.supplier')}
              value={value.supplier}
              onChange={(supplier) => change({ supplier })}
              options={[
                {
                  value: NONE,
                  label: request.supplier_name ?? t('ui.request.usual_supplier'),
                },
                ...suppliers.data
                  .filter((item) => item.status !== 'suspended' && item.status !== 'passive')
                  .map((item) => ({ value: item.id, label: item.legal_name })),
              ]}
              {...field('supplier_id')}
            />
            <NumberField
              label={t('ui.purchasing.unit_price')}
              description={t('ui.request.price_hint')}
              minValue={0}
              value={value.price}
              onChange={(price) => change({ price })}
              formatOptions={{ maximumFractionDigits: 4 }}
              {...field('unit_price')}
            />
          </FieldGroup>
        );
      })}
      {currencies.map((currency) => (
        <NumberField
          key={currency}
          label={t('ui.request.rate_named', { currency })}
          description={t('ui.request.rate_hint', { currency })}
          minValue={0}
          isRequired
          value={rates[currency] ?? Number.NaN}
          onChange={(rate) => setRates((now) => ({ ...now, [currency]: rate }))}
          formatOptions={{ maximumFractionDigits: 6 }}
        />
      ))}
    </FormFrame>
  );
}

/** E74: one purchase request with its approval and the orders that came from it. */
export function RequestScreen({
  workspaceId,
  requestId,
  access,
}: {
  workspaceId: string;
  requestId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const [open, setOpen] = useState<Action | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const load = useLoad(
    useCallback(
      (signal: AbortSignal) => getRequest(workspaceId, requestId, signal),
      [workspaceId, requestId],
    ),
  );
  const back = <TextLink href={PURCHASE_REQUESTS_HASH}>{t('ui.request.title')}</TextLink>;
  if (load.status !== 'ready') {
    return (
      <TradePage title={t('ui.request.request')} actions={back}>
        <LoadState load={load} />
      </TradePage>
    );
  }
  const request = load.data;
  const actions = requestActions(request, access);
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) load.reload();
  };
  const form = {
    workspaceId,
    request,
    onCancel: () => close(null, notice === 'stale'),
    onStale: () => setNotice('stale'),
  };
  const seesOrders = access.can('purchasing.view') && access.can('cost.view');
  return (
    <TradePage title={request.request_number} actions={back}>
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {request.status === 'rejected' && request.rejection_reason && (
        <Callout tone="error" title={t('ui.purchasing.rejection_reason')}>
          {request.rejection_reason}
        </Callout>
      )}
      {open === 'edit' ? (
        <RequestForm {...form} access={access} onSaved={() => close('saved')} />
      ) : open === 'convert' ? (
        <ConvertForm {...form} onDone={() => close('saved')} />
      ) : open ? (
        <ReasonForm
          key={open}
          title={t(`ui.request.step_${open}`)}
          hint={t(`ui.request.hint_${open}`)}
          reason={open === 'approve' ? 'optional' : open === 'reject' ? 'required' : undefined}
          write={(reason) =>
            open === 'approve' || open === 'reject'
              ? decideRequest(workspaceId, request, { decision: open, reason })
              : stepRequest(workspaceId, request, open)
          }
          onDone={() => close('saved')}
          onStale={form.onStale}
          onCancel={form.onCancel}
        />
      ) : (
        actions.length > 0 && (
          <div className="trade-actions">
            {actions.map((action) => (
              <Button
                key={action}
                variant={
                  action === 'cancel'
                    ? 'destructive'
                    : action === 'edit' || action === 'reject'
                      ? 'secondary'
                      : 'primary'
                }
                onPress={() => {
                  setNotice(null);
                  setOpen(action);
                }}
              >
                {t(action === 'edit' ? 'ui.purchasing.edit' : `ui.request.step_${action}`)}
              </Button>
            ))}
          </div>
        )
      )}
      {open !== 'edit' && (
        <>
          <Facts
            fields={[
              [
                t('ui.purchasing.status'),
                <RecordStatus key="status" of="request" status={request.status} />,
              ],
              [t('ui.request.subject'), request.title],
              [
                t('ui.request.needed_by'),
                request.needed_by && formatDay(request.needed_by, locale),
              ],
              [t('ui.purchasing.supplier'), request.supplier_name],
              [t('ui.request.requested_by'), people.name(request.requested_by)],
              [
                t('ui.request.submitted_at'),
                request.submitted_at && formatDateTime(request.submitted_at, locale),
              ],
              [
                t('ui.request.approved_at'),
                request.approved_at &&
                  `${formatDateTime(request.approved_at, locale)} · ${people.name(request.approved_by)}`,
              ],
              [t('ui.purchasing.notes'), request.notes],
            ]}
          />
          <section className="trade-section">
            <Heading level={2}>{t('ui.purchasing.lines')}</Heading>
            <DataTable
              aria-label={t('ui.purchasing.lines')}
              rows={request.lines}
              columns={[
                {
                  id: 'item',
                  header: t('ui.purchasing.item'),
                  isRowHeader: true,
                  render: (line) =>
                    [line.item_name, line.description].filter((text) => text).join(' · '),
                },
                {
                  id: 'quantity',
                  header: t('ui.purchasing.quantity'),
                  numeric: true,
                  render: (line) => amount(line.quantity, line.unit, t),
                },
              ]}
            />
          </section>
        </>
      )}
      {request.orders.length > 0 && (
        <section className="trade-section">
          <Heading level={2}>{t('ui.request.orders')}</Heading>
          <List className="trade-lines">
            {request.orders.map((order) => (
              <ListItem key={order.id} className="trade-line">
                {seesOrders ? (
                  <TextLink href={purchaseOrderHash(order.id)}>{order.order_number}</TextLink>
                ) : (
                  <span>{order.order_number}</span>
                )}
                <OrderStatus status={order.status} />
              </ListItem>
            ))}
          </List>
        </section>
      )}
      <RecordPhotos
        workspaceId={workspaceId}
        recordKind="purchase_request"
        recordId={requestId}
        canAdd={actions.includes('edit')}
      />
    </TradePage>
  );
}
