import { useCallback, useState } from 'react';
import { formatDateTime, formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, DataTable, SelectField, StateView } from '../kit';
import { listSuppliers, readAll } from './api';
import { DownloadButton } from './files';
import { useLoad, usePages, useSubmit } from './hooks';
import { MappingForm } from './MappingForm';
import {
  createAccountingExport,
  getAccountingFile,
  listAccountingExports,
  type NewAccountingExport,
} from './operationsApi';
import { DayField, FormFrame, LoadState, MoreButton, TradePage } from './parts';
import { usePeople } from './people';
import { CustomerField, NONE } from './references';
import { dayFromToday, invalid, ownOnly, seesCustomers, today, type TradeAccess } from './support';

/** The kinds that the user can export: an export has the records of everybody. */
export function exportKinds(access: TradeAccess): string[] {
  return [
    ...(seesCustomers(access) && !ownOnly(access) ? ['delivery', 'return', 'deposit'] : []),
    ...(access.can('purchasing.view') && access.can('cost.view') ? ['purchase'] : []),
  ];
}

function ExportForm({
  workspaceId,
  access,
  kinds,
  onSaved,
  onCancel,
}: {
  workspaceId: string;
  access: TradeAccess;
  kinds: string[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [kind, setKind] = useState(kinds[0] ?? '');
  const [from, setFrom] = useState(() => dayFromToday(-30));
  const [to, setTo] = useState(today);
  const [customer, setCustomer] = useState(NONE);
  const [supplier, setSupplier] = useState(NONE);
  const purchase = kind === 'purchase';
  const suppliers = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        purchase
          ? readAll((cursor) => listSuppliers(workspaceId, { limit: 200, cursor }, signal))
          : Promise.resolve([]),
      [workspaceId, purchase],
    ),
  );
  const send = async () => {
    const body: NewAccountingExport = {
      kind,
      from,
      to,
      customer_id: purchase || customer === NONE ? null : customer,
      supplier_id: !purchase || supplier === NONE ? null : supplier,
    };
    const done = await submit.run(() =>
      createAccountingExport(workspaceId, body, submit.keyFor(body)),
    );
    if (done) onSaved();
  };
  return (
    <FormFrame
      title={t('ui.accounting.new')}
      saveLabel={t('ui.accounting.create')}
      once
      submit={submit}
      onSubmit={() => void send()}
      onCancel={onCancel}
    >
      <p className="trade-muted">{t('ui.accounting.new_hint')}</p>
      <SelectField
        label={t('ui.accounting.kind')}
        value={kind}
        onChange={setKind}
        options={kinds.map((value) => ({ value, label: t(`ui.accounting.kind_${value}`) }))}
      />
      <DayField
        label={t('ui.complaint.from')}
        value={from}
        onChange={setFrom}
        isRequired
        {...invalid(error, '/from', t)}
      />
      <DayField
        label={t('ui.complaint.until')}
        value={to}
        onChange={setTo}
        isRequired
        {...invalid(error, '/to', t)}
      />
      {!purchase ? (
        <CustomerField
          workspaceId={workspaceId}
          access={access}
          value={customer}
          onChange={setCustomer}
          emptyLabel={t('ui.accounting.all_customers')}
          {...invalid(error, '/customer_id', t)}
        />
      ) : suppliers.status !== 'ready' ? (
        <LoadState load={suppliers} />
      ) : (
        <SelectField
          label={t('ui.purchasing.supplier')}
          value={supplier}
          onChange={setSupplier}
          options={[
            { value: NONE, label: t('ui.accounting.all_suppliers') },
            ...suppliers.data.map((item) => ({ value: item.id, label: item.legal_name })),
          ]}
          {...invalid(error, '/supplier_id', t)}
        />
      )}
    </FormFrame>
  );
}

/** The export to the accounting (#2272): a record goes out one time; a change gives a correction. */
export function AccountingScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const kinds = exportKinds(access);
  const [kind, setKind] = useState('all');
  const [open, setOpen] = useState<'export' | 'mapping' | null>(null);
  const [saved, setSaved] = useState(false);
  const exports = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listAccountingExports(
          workspaceId,
          { kind: kind === 'all' ? undefined : kind, cursor },
          signal,
        ),
      [workspaceId, kind],
    ),
  );
  const start = (next: 'export' | 'mapping') => {
    setSaved(false);
    setOpen(next);
  };
  const close = (done: boolean) => {
    setOpen(null);
    setSaved(done);
    if (done) exports.reload();
  };
  return (
    <TradePage
      title={t('ui.accounting.title')}
      description={t('ui.accounting.body')}
      actions={
        access.canWrite &&
        kinds.length > 0 &&
        !open && (
          <>
            <Button variant="secondary" onPress={() => start('mapping')}>
              {t('ui.accounting.mapping')}
            </Button>
            <Button onPress={() => start('export')}>{t('ui.accounting.new')}</Button>
          </>
        )
      }
    >
      {saved && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {open === 'export' && (
        <ExportForm
          workspaceId={workspaceId}
          access={access}
          kinds={kinds}
          onSaved={() => close(true)}
          onCancel={() => close(false)}
        />
      )}
      {open === 'mapping' && (
        <MappingForm
          workspaceId={workspaceId}
          kinds={kinds}
          onSaved={() => close(true)}
          onCancel={() => close(false)}
        />
      )}
      <div className="trade-filters">
        <SelectField
          label={t('ui.accounting.kind')}
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: t('ui.purchasing.all') },
            ...kinds.map((value) => ({ value, label: t(`ui.accounting.kind_${value}`) })),
          ]}
        />
      </div>
      {exports.status !== 'ready' ? (
        <LoadState load={exports} />
      ) : (
        <DataTable
          aria-label={t('ui.accounting.title')}
          rows={exports.data}
          emptyState={<StateView kind="empty" title={t('ui.accounting.empty')} />}
          columns={[
            {
              id: 'period',
              header: t('ui.accounting.period'),
              isRowHeader: true,
              render: (row) => `${formatDay(row.from, locale)} – ${formatDay(row.to, locale)}`,
            },
            {
              id: 'kind',
              header: t('ui.accounting.kind'),
              render: (row) => t(`ui.accounting.kind_${row.kind}`),
            },
            {
              id: 'party',
              header: t('ui.accounting.party'),
              render: (row) => row.party_name ?? t('ui.purchasing.all'),
            },
            {
              id: 'records',
              header: t('ui.accounting.records'),
              numeric: true,
              render: (row) => formatNumber(row.records),
            },
            {
              id: 'corrections',
              header: t('ui.accounting.corrections'),
              numeric: true,
              render: (row) => formatNumber(row.corrections),
            },
            {
              id: 'created',
              header: t('ui.accounting.created'),
              render: (row) =>
                `${formatDateTime(row.created_at, locale)} · ${people.name(row.created_by)}`,
            },
            {
              id: 'files',
              header: t('ui.accounting.files'),
              render: (row) => (
                <div className="trade-actions">
                  {(['xlsx', 'csv'] as const).map((format) => (
                    <DownloadButton
                      key={format}
                      label={t(`ui.accounting.download_${format}`)}
                      name={`accounting-${row.kind}-${row.from}-${row.to}.${format}`}
                      load={() => getAccountingFile(workspaceId, row.id, format)}
                    />
                  ))}
                </div>
              ),
            },
          ]}
        />
      )}
      <MoreButton pages={exports} />
    </TradePage>
  );
}
