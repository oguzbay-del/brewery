import { useCallback, useState } from 'react';
import { formatDateTime, formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import {
  Button,
  Callout,
  DataTable,
  NumberField,
  SelectField,
  StateView,
  Tabs,
  TextField,
  type DataTableColumn,
  type Selection,
} from '../kit';
import { Heading, TextLink } from '../kit/Elements/Elements';
import { customerKegsHash } from '../shell/screenLinks';
import { usePages, useSubmit } from './hooks';
import { KegImportForm, KegSettingsForm } from './KegForms';
import { KegStatementView } from './KegStatementView';
import {
  decideKegLoss,
  listKegBalances,
  listKegLosses,
  listKegPositions,
  reportKegLoss,
  returnKegs,
  type KegBalance,
  type KegLoss,
  type KegPosition,
} from './operationsApi';
import { FormFrame, LoadState, MoreButton, ReasonForm, RecordStatus, TradePage } from './parts';
import { usePeople } from './people';
import { ContainerField, NONE } from './references';
import { invalid, LOSS_STATUSES, money, seesPersonal, type TradeAccess } from './support';

interface Props {
  workspaceId: string;
  access: TradeAccess;
}

/** The customers that have kegs, with the kegs by age and the open deposit. */
function Balances({ workspaceId, access }: Props) {
  const t = useTranslate();
  const balances = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listKegBalances(workspaceId, { cursor }, signal),
      [workspaceId],
    ),
  );
  if (balances.status !== 'ready') return <LoadState load={balances} />;
  // Every row has the same age bands: they come from the settings of the workspace.
  const bands = balances.data[0]?.bands ?? [];
  const columns: DataTableColumn<KegBalance & { id: string }>[] = [
    {
      id: 'customer',
      header: t('ui.customer.customer'),
      isRowHeader: true,
      render: (row) => (
        <TextLink href={customerKegsHash({ customer: row.customer_id })}>
          {row.customer_name}
        </TextLink>
      ),
    },
    {
      id: 'kegs',
      header: t('ui.keg_tracking.kegs'),
      numeric: true,
      render: (row) =>
        row.keg_limit == null
          ? formatNumber(row.kegs)
          : `${formatNumber(row.kegs)} / ${formatNumber(row.keg_limit)}`,
    },
    {
      id: 'oldest',
      header: t('ui.keg_tracking.oldest_days'),
      numeric: true,
      render: (row) => (row.oldest_days == null ? '—' : formatNumber(row.oldest_days)),
    },
    ...bands.map((band, index) => ({
      id: `band-${index}`,
      header:
        band.to_day == null
          ? t('ui.keg_tracking.band_open', { from: band.from_day })
          : t('ui.keg_tracking.band', { from: band.from_day, to: band.to_day }),
      numeric: true,
      render: (row: KegBalance) => formatNumber(row.bands[index]?.kegs ?? 0),
    })),
  ];
  if (seesPersonal(access)) {
    columns.push({
      id: 'deposits',
      header: t('ui.keg_tracking.deposit'),
      numeric: true,
      render: (row) =>
        (row.deposits ?? []).map((item) => money(item.amount, item.currency)).join(', ') || '—',
    });
  }
  return (
    <section className="trade-section">
      <DataTable
        aria-label={t('ui.keg_tracking.balances')}
        rows={balances.data.map((row) => ({ ...row, id: row.customer_id }))}
        emptyState={<StateView kind="empty" title={t('ui.keg_tracking.empty_balances')} />}
        columns={columns}
      />
      <MoreButton pages={balances} />
    </section>
  );
}

const CONDITIONS = ['good', 'damaged'] as const;

function ReturnForm({
  workspaceId,
  kegs,
  onSaved,
  onCancel,
}: {
  workspaceId: string;
  kegs: KegPosition[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const [condition, setCondition] = useState<string>('good');
  const send = async () => {
    const body = { kegs: kegs.map((keg) => ({ container_id: keg.container_id, condition })) };
    if (await submit.run(() => returnKegs(workspaceId, body, submit.keyFor(body)))) onSaved();
  };
  return (
    <FormFrame
      title={t('ui.keg_tracking.take_back')}
      saveLabel={t('ui.keg_tracking.take_back')}
      once
      submit={submit}
      onSubmit={() => void send()}
      onCancel={onCancel}
    >
      <p className="trade-muted">{t('ui.keg_tracking.take_back_hint')}</p>
      <p>{kegs.map((keg) => keg.serial_number).join(', ')}</p>
      <SelectField
        label={t('ui.keg_tracking.condition')}
        value={condition}
        onChange={setCondition}
        options={CONDITIONS.map((value) => ({
          value,
          label: t(`ui.keg_tracking.condition_${value}`),
        }))}
      />
    </FormFrame>
  );
}

/** The stays of the kegs at the customers. */
export function Positions({
  workspaceId,
  access,
  customerId,
}: Props & { /** Only the kegs of this customer. */ customerId?: string }) {
  const t = useTranslate();
  const locale = useLocale();
  const [status, setStatus] = useState('with_customer');
  const [days, setDays] = useState(Number.NaN);
  const [selected, setSelected] = useState<Selection>(new Set());
  const [returning, setReturning] = useState<KegPosition[] | null>(null);
  const [saved, setSaved] = useState(false);
  const minDays = Number.isNaN(days) ? undefined : days;
  const kegs = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listKegPositions(
          workspaceId,
          { status, min_days: minDays, customer_id: customerId, cursor },
          signal,
        ),
      [workspaceId, status, minDays, customerId],
    ),
  );
  const canReturn = access.canWrite && access.can('container.manage') && status !== 'returned';
  const rows = kegs.status === 'ready' ? kegs.data : [];
  const chosen = rows.filter((row) => selected === 'all' || selected.has(row.id));
  const columns: DataTableColumn<KegPosition>[] = [
    {
      id: 'serial',
      header: t('ui.complaint.container_serial'),
      isRowHeader: true,
      render: (row) => row.serial_number,
    },
    {
      id: 'type',
      header: t('ui.purchasing.package_type'),
      render: (row) => row.package_type_name,
    },
  ];
  if (access.can('sales.view') && !customerId) {
    columns.push({
      id: 'customer',
      header: t('ui.customer.customer'),
      render: (row) => row.customer_name ?? '—',
    });
  }
  columns.push(
    {
      id: 'lot',
      header: t('ui.complaint.lot'),
      render: (row) => [row.product_name, row.lot_code].filter((text) => text).join(' · ') || '—',
    },
    {
      id: 'since',
      header: t('ui.keg_tracking.since'),
      render: (row) => formatDay(row.delivered_at, locale),
    },
    {
      id: 'days',
      header: t('ui.keg_tracking.days'),
      numeric: true,
      render: (row) => formatNumber(row.days),
    },
  );
  if (seesPersonal(access)) {
    columns.push({
      id: 'deposit',
      header: t('ui.keg_tracking.deposit'),
      numeric: true,
      render: (row) =>
        row.deposit_amount != null && row.deposit_currency
          ? money(row.deposit_amount, row.deposit_currency)
          : '—',
    });
  }
  const table = {
    'aria-label': t('ui.keg_tracking.positions'),
    rows,
    columns,
    emptyState: <StateView kind="empty" title={t('ui.keg_tracking.empty_positions')} />,
  };
  return (
    <section className="trade-section">
      {saved && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      <div className="trade-filters">
        <SelectField
          label={t('ui.purchasing.status')}
          value={status}
          onChange={(value) => {
            setStatus(value);
            setSelected(new Set());
          }}
          options={(['with_customer', 'returned', 'lost'] as const).map((value) => ({
            value,
            label: t(`ui.keg_tracking.position_${value}`),
          }))}
        />
        <NumberField
          label={t('ui.keg_tracking.min_days')}
          minValue={0}
          value={days}
          onChange={setDays}
          formatOptions={{ maximumFractionDigits: 0 }}
        />
      </div>
      {returning ? (
        <ReturnForm
          workspaceId={workspaceId}
          kegs={returning}
          onSaved={() => {
            setReturning(null);
            setSelected(new Set());
            setSaved(true);
            kegs.reload();
          }}
          onCancel={() => setReturning(null)}
        />
      ) : (
        canReturn &&
        rows.length > 0 && (
          <div className="trade-actions">
            <Button
              variant="secondary"
              isDisabled={chosen.length === 0}
              onPress={() => {
                setSaved(false);
                setReturning(chosen);
              }}
            >
              {t('ui.keg_tracking.take_back')}
            </Button>
          </div>
        )
      )}
      {kegs.status !== 'ready' ? (
        <LoadState load={kegs} />
      ) : canReturn && rows.length > 0 && !returning ? (
        <DataTable
          key="select"
          {...table}
          selectionMode="multiple"
          selectAllLabel={t('ui.keg_tracking.select_all')}
          selectRowLabel={(row) => t('ui.keg_tracking.select_row', { serial: row.serial_number })}
          selectedKeys={selected}
          onSelectionChange={setSelected}
        />
      ) : (
        <DataTable key="plain" {...table} />
      )}
      <MoreButton pages={kegs} />
    </section>
  );
}

function LossForm({
  workspaceId,
  onSaved,
  onCancel,
}: {
  workspaceId: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const [keg, setKeg] = useState(NONE);
  const [kind, setKind] = useState<string>('lost');
  const [reason, setReason] = useState('');
  const send = async () => {
    const body = { container_id: keg === NONE ? null : keg, kind, reason: reason.trim() };
    if (await submit.run(() => reportKegLoss(workspaceId, body, submit.keyFor(body)))) onSaved();
  };
  return (
    <FormFrame
      title={t('ui.keg_tracking.report_loss')}
      once
      submit={submit}
      onSubmit={() => void send()}
      onCancel={onCancel}
    >
      <p className="trade-muted">{t('ui.keg_tracking.report_hint')}</p>
      <ContainerField
        workspaceId={workspaceId}
        value={keg}
        onChange={setKeg}
        {...invalid(submit.error, '/container_id', t)}
      />
      <SelectField
        label={t('ui.keg_tracking.loss_kind')}
        value={kind}
        onChange={setKind}
        options={(['lost', 'damaged'] as const).map((value) => ({
          value,
          label: t(`ui.keg_tracking.loss_${value}`),
        }))}
      />
      <TextField
        label={t('ui.purchasing.reason')}
        value={reason}
        onChange={setReason}
        maxLength={500}
        isRequired
        {...invalid(submit.error, '/reason', t)}
      />
    </FormFrame>
  );
}

/** The loss and damage reports. A manager decides them. */
function Losses({ workspaceId, access }: Props) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const [status, setStatus] = useState('all');
  const [open, setOpen] = useState<'new' | { loss: KegLoss; action: 'approve' | 'reject' } | null>(
    null,
  );
  const [saved, setSaved] = useState(false);
  const losses = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listKegLosses(
          workspaceId,
          { status: status === 'all' ? undefined : status, cursor },
          signal,
        ),
      [workspaceId, status],
    ),
  );
  const close = (done: boolean) => {
    setOpen(null);
    setSaved(done);
    if (done) losses.reload();
  };
  const decides = access.canWrite && access.can('workspace.manage');
  const columns: DataTableColumn<KegLoss>[] = [
    {
      id: 'serial',
      header: t('ui.complaint.container_serial'),
      isRowHeader: true,
      render: (row) => row.serial_number,
    },
    {
      id: 'kind',
      header: t('ui.keg_tracking.loss_kind'),
      render: (row) => t(`ui.keg_tracking.loss_${row.kind}`),
    },
    {
      id: 'customer',
      header: t('ui.customer.customer'),
      render: (row) => row.customer_name ?? '—',
    },
    { id: 'reason', header: t('ui.purchasing.reason'), render: (row) => row.reason },
    {
      id: 'created',
      header: t('ui.complaint.reported_at'),
      render: (row) => `${formatDateTime(row.created_at, locale)} · ${people.name(row.created_by)}`,
    },
    {
      id: 'status',
      header: t('ui.purchasing.status'),
      render: (row) => (
        <>
          <RecordStatus of="keg_loss" status={row.status} />
          {row.decision_note && <p className="trade-muted">{row.decision_note}</p>}
        </>
      ),
    },
  ];
  if (decides) {
    columns.push({
      id: 'actions',
      header: t('ui.purchasing.actions'),
      render: (row) =>
        row.status === 'pending' ? (
          <div className="trade-actions">
            {(['approve', 'reject'] as const).map((action) => (
              <Button
                key={action}
                variant="secondary"
                size="sm"
                // Another form in place of an open one would lose its values and its key.
                isDisabled={open !== null}
                aria-label={`${t(`ui.purchasing.${action}`)}: ${row.serial_number}`}
                onPress={() => {
                  setSaved(false);
                  setOpen({ loss: row, action });
                }}
              >
                {t(`ui.purchasing.${action}`)}
              </Button>
            ))}
          </div>
        ) : null,
    });
  }
  return (
    <section className="trade-section">
      {saved && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      <div className="trade-filters">
        <SelectField
          label={t('ui.purchasing.status')}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: t('ui.purchasing.all') },
            ...LOSS_STATUSES.map((value) => ({ value, label: t(`ui.keg_loss.status_${value}`) })),
          ]}
        />
        {access.canWrite && access.can('container.status') && !open && (
          <Button
            variant="secondary"
            onPress={() => {
              setSaved(false);
              setOpen('new');
            }}
          >
            {t('ui.keg_tracking.report_loss')}
          </Button>
        )}
      </div>
      {open === 'new' ? (
        <LossForm
          workspaceId={workspaceId}
          onSaved={() => close(true)}
          onCancel={() => close(false)}
        />
      ) : (
        open && (
          <ReasonForm
            key={`${open.loss.id}:${open.action}`}
            title={`${t(`ui.purchasing.${open.action}`)}: ${open.loss.serial_number}`}
            hint={t(
              open.action === 'reject'
                ? 'ui.keg_tracking.hint_reject'
                : `ui.keg_tracking.hint_approve_${open.loss.kind}`,
            )}
            reason={open.action === 'reject' ? 'required' : 'optional'}
            reasonLabel={t('ui.keg_tracking.decision_note')}
            write={(note) => decideKegLoss(workspaceId, open.loss, { action: open.action, note })}
            onDone={() => close(true)}
            onStale={() => close(true)}
            onCancel={() => close(false)}
          />
        )
      )}
      {losses.status !== 'ready' ? (
        <LoadState load={losses} />
      ) : (
        <DataTable
          aria-label={t('ui.keg_tracking.losses')}
          rows={losses.data}
          emptyState={<StateView kind="empty" title={t('ui.keg_tracking.empty_losses')} />}
          columns={columns}
        />
      )}
      <MoreButton pages={losses} />
    </section>
  );
}

/** E23: the kegs at the customers, or the statement of one customer. */
export function KegsScreen({
  workspaceId,
  access,
  customerId,
}: Props & { /** The `customer` query parameter. */ customerId?: string }) {
  const t = useTranslate();
  const common = { workspaceId, access };
  // A driver sees the customers of the own open stops, so the sales right is enough here.
  const seesCustomer = access.can('sales.view');
  if (customerId && seesCustomer) {
    return (
      <TradePage
        title={t('ui.keg_tracking.statement')}
        actions={<TextLink href={customerKegsHash()}>{t('ui.keg_tracking.title')}</TextLink>}
      >
        <KegStatementView {...common} customerId={customerId} />
        <section className="trade-section">
          <Heading level={2}>{t('ui.keg_tracking.positions')}</Heading>
          <Positions {...common} customerId={customerId} />
        </section>
      </TradePage>
    );
  }
  const tabs = [
    ...(seesCustomer
      ? [
          {
            id: 'balances',
            label: t('ui.keg_tracking.balances'),
            content: <Balances {...common} />,
          },
        ]
      : []),
    {
      id: 'positions',
      label: t('ui.keg_tracking.positions'),
      content: <Positions {...common} />,
    },
    { id: 'losses', label: t('ui.keg_tracking.losses'), content: <Losses {...common} /> },
  ];
  if (access.canWrite && access.can('container.manage')) {
    tabs.push({
      id: 'import',
      label: t('ui.keg_tracking.import'),
      content: <KegImportForm workspaceId={workspaceId} />,
    });
  }
  if (access.canWrite && access.can('workspace.manage')) {
    tabs.push({
      id: 'settings',
      label: t('ui.keg_tracking.settings'),
      content: <KegSettingsForm workspaceId={workspaceId} />,
    });
  }
  return (
    <TradePage title={t('ui.keg_tracking.title')}>
      <Tabs label={t('ui.keg_tracking.title')} tabs={tabs} />
    </TradePage>
  );
}
