import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import {
  Button,
  Callout,
  Checkbox,
  DataTable,
  SelectField,
  StateView,
  type Selection,
} from '../kit';
import { Heading, TextLink } from '../kit/Elements/Elements';
import { NEW_PURCHASE_REQUEST_HASH, purchaseRequestHash } from '../shell/screenLinks';
import { useLoad, usePages, useSubmit } from './hooks';
import {
  createRequest,
  listReorderSuggestions,
  listRequests,
  type NewPurchaseRequest,
  type ReorderSuggestion,
} from './operationsApi';
import { LoadState, MoreButton, RecordStatus, TradePage, WriteError } from './parts';
import { amount, REQUEST_STATUSES, today, type TradeAccess } from './support';

/** What to buy: the server computes the need. The user selects rows and makes one draft request. */
function Suggestions({
  workspaceId,
  canRequest,
  onOpen,
}: {
  workspaceId: string;
  canRequest: boolean;
  onOpen: (requestId: string) => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const submit = useSubmit();
  const [selected, setSelected] = useState<Selection>(new Set());
  const rows = useLoad(
    useCallback(
      (signal: AbortSignal) => listReorderSuggestions(workspaceId, signal),
      [workspaceId],
    ),
  );
  if (rows.status !== 'ready') return <LoadState load={rows} />;
  const all = rows.data.map((row) => ({ ...row, id: row.item_id }));
  const chosen = all.filter(
    (row) => row.suggested_quantity > 0 && (selected === 'all' || selected.has(row.id)),
  );
  const send = async () => {
    const body: NewPurchaseRequest = {
      title: t('ui.request.suggested_title', { date: formatDay(today(), locale) }),
      lines: chosen.map((row) => ({
        item_id: row.item_id,
        quantity: row.suggested_quantity,
        unit: row.unit,
      })),
    };
    const done = await submit.run(() => createRequest(workspaceId, body, submit.keyFor(body)));
    if (done) onOpen(done.value.id);
  };
  const quantity = (id: string, header: string, value: (row: ReorderSuggestion) => number) => ({
    id,
    header,
    numeric: true,
    render: (row: ReorderSuggestion) => amount(value(row), row.unit, t),
  });
  const table = {
    'aria-label': t('ui.request.suggestions'),
    rows: all,
    emptyState: <StateView kind="empty" title={t('ui.request.empty_suggestions')} />,
    columns: [
      {
        id: 'item',
        header: t('ui.purchasing.item'),
        isRowHeader: true,
        render: (row: ReorderSuggestion) => (
          <>
            {row.item_name}
            {row.unit_mismatch && <p className="trade-muted">{t('ui.request.unit_mismatch')}</p>}
          </>
        ),
      },
      quantity('suggested', t('ui.request.suggested'), (row) => row.suggested_quantity),
      quantity('need', t('ui.request.need'), (row) => row.batch_need + row.shopping_need),
      quantity('min', t('ui.purchasing.min_stock'), (row) => row.min_stock),
      quantity('hand', t('ui.request.on_hand'), (row) => row.on_hand),
      quantity('order', t('ui.request.on_order'), (row) => row.on_order),
      quantity('draft', t('ui.request.in_preparation'), (row) => row.in_preparation),
      {
        id: 'supplier',
        header: t('ui.purchasing.supplier'),
        render: (row: ReorderSuggestion) => row.supplier_name ?? '—',
      },
    ],
  };
  return (
    <section className="trade-section">
      <Heading level={2}>{t('ui.request.suggestions')}</Heading>
      <p className="trade-muted">{t('ui.request.suggestions_hint')}</p>
      {submit.error != null && (
        <WriteError error={submit.error} unknownText={t('ui.sales.unknown_once')} />
      )}
      {canRequest && all.length > 0 ? (
        <>
          <DataTable
            key="select"
            {...table}
            selectionMode="multiple"
            selectAllLabel={t('ui.request.select_all')}
            selectRowLabel={(row) => t('ui.request.select_row', { name: row.item_name })}
            selectedKeys={selected}
            onSelectionChange={(next) => {
              // After a lost answer the same rows must go again with the same key.
              if (!submit.busy && !submit.unknown) setSelected(next);
            }}
          />
          <div className="trade-actions">
            <Button
              variant="secondary"
              isDisabled={chosen.length === 0 || submit.busy}
              onPress={() => void send()}
            >
              {t(submit.unknown ? 'ui.purchasing.retry' : 'ui.request.from_suggestions')}
            </Button>
          </div>
        </>
      ) : (
        <DataTable key="plain" {...table} />
      )}
    </section>
  );
}

/** E74: the purchase requests, newest first, and the reorder suggestions. */
export function RequestsScreen({
  workspaceId,
  access,
  onOpen,
}: {
  workspaceId: string;
  access: TradeAccess;
  onOpen: (requestId: string) => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [status, setStatus] = useState('all');
  const [mine, setMine] = useState(false);
  const readsAll = ['purchasing.view', 'purchasing.manage', 'purchasing.approve'].some((code) =>
    access.can(code),
  );
  const requests = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listRequests(
          workspaceId,
          { status: status === 'all' ? undefined : status, mine: mine || undefined, cursor },
          signal,
        ),
      [workspaceId, status, mine],
    ),
  );
  const canRequest =
    access.canWrite && (access.can('purchasing.request') || access.can('purchasing.manage'));
  return (
    <TradePage
      title={t('ui.request.title')}
      actions={
        canRequest && (
          <TextLink look="button" href={NEW_PURCHASE_REQUEST_HASH}>
            {t('ui.request.new')}
          </TextLink>
        )
      }
    >
      {!readsAll && <Callout tone="info" title={t('ui.request.own_only')} />}
      <div className="trade-filters">
        <SelectField
          label={t('ui.purchasing.status')}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: t('ui.purchasing.all') },
            ...REQUEST_STATUSES.map((value) => ({ value, label: t(`ui.request.status_${value}`) })),
          ]}
        />
        {readsAll && <Checkbox label={t('ui.request.mine')} isSelected={mine} onChange={setMine} />}
      </div>
      {requests.status !== 'ready' ? (
        <LoadState load={requests} />
      ) : (
        <DataTable
          aria-label={t('ui.request.title')}
          rows={requests.data}
          emptyState={<StateView kind="empty" title={t('ui.request.empty')} />}
          columns={[
            {
              id: 'number',
              header: t('ui.request.number'),
              isRowHeader: true,
              render: (row) => (
                <TextLink href={purchaseRequestHash(row.id)}>{row.request_number}</TextLink>
              ),
            },
            { id: 'title', header: t('ui.request.subject'), render: (row) => row.title },
            {
              id: 'needed',
              header: t('ui.request.needed_by'),
              render: (row) => (row.needed_by ? formatDay(row.needed_by, locale) : '—'),
            },
            {
              id: 'status',
              header: t('ui.purchasing.status'),
              render: (row) => <RecordStatus of="request" status={row.status} />,
            },
          ]}
        />
      )}
      <MoreButton pages={requests} />
      {access.can('purchasing.view') && (
        <Suggestions workspaceId={workspaceId} canRequest={canRequest} onOpen={onOpen} />
      )}
    </TradePage>
  );
}
