import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber, withUnit } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, Checkbox, DataTable, NumberField, StateView } from '../kit';
import { Heading, TextLink } from '../kit/Elements/Elements';
import { purchaseRequestHash } from '../shell/screenLinks';
import { useLoad, useSubmit } from './hooks';
import {
  acceptSuggestion,
  listBrewSuggestions,
  requestPlanMaterials,
  type AcceptSuggestion,
  type BrewSuggestion,
} from './operationsApi';
import { DayField, FormFrame, LoadState, WriteError } from './parts';
import { invalid, optionalNumber, today, type TradeAccess } from './support';

function AcceptForm({
  workspaceId,
  suggestion,
  onSaved,
  onCancel,
}: {
  workspaceId: string;
  suggestion: BrewSuggestion;
  onSaved: (batchCode: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [day, setDay] = useState(suggestion.brew_on ?? today());
  const [quantity, setQuantity] = useState(suggestion.quantity);
  const [volume, setVolume] = useState(Number.NaN);
  const [useVessel, setUseVessel] = useState(Boolean(suggestion.vessel_id));
  const send = async () => {
    const body: AcceptSuggestion = {
      product_id: suggestion.product_id,
      quantity,
      brew_on: day,
      volume_l: optionalNumber(volume),
      vessel_id: useVessel ? (suggestion.vessel_id ?? null) : null,
    };
    const done = await submit.run(() => acceptSuggestion(workspaceId, body, submit.keyFor(body)));
    if (done) onSaved(done.value.batch.code);
  };
  return (
    <FormFrame
      title={t('ui.planning.accept_named', { name: suggestion.product_name })}
      saveLabel={t('ui.planning.create_batch')}
      once
      submit={submit}
      onSubmit={() => void send()}
      onCancel={onCancel}
    >
      <p className="trade-muted">{t('ui.planning.accept_hint')}</p>
      <DayField
        label={t('ui.planning.brew_on')}
        value={day}
        onChange={setDay}
        isRequired
        {...invalid(error, '/brew_on', t)}
      />
      <NumberField
        label={t('ui.finished_stock.quantity')}
        minValue={1}
        isRequired
        value={quantity}
        onChange={setQuantity}
        formatOptions={{ maximumFractionDigits: 0 }}
        {...invalid(error, '/quantity', t)}
      />
      <NumberField
        label={t('ui.planning.batch_volume')}
        description={t('ui.planning.volume_hint')}
        minValue={0}
        value={volume}
        onChange={setVolume}
        {...invalid(error, '/volume_l', t)}
      />
      {suggestion.vessel_id && (
        <Checkbox
          label={t('ui.planning.use_vessel', { name: suggestion.vessel_name ?? '' })}
          isSelected={useVessel}
          onChange={setUseVessel}
        />
      )}
    </FormFrame>
  );
}

/** What to brew. A person accepts a suggestion; that makes a planned batch and starts nothing. */
export function BrewSuggestions({
  workspaceId,
  access,
  weeks,
  onAccepted,
}: {
  workspaceId: string;
  access: TradeAccess;
  weeks: number;
  onAccepted: () => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const materials = useSubmit();
  const [open, setOpen] = useState<BrewSuggestion | null>(null);
  const [batch, setBatch] = useState<string | null>(null);
  const [request, setRequest] = useState<{ id: string; number: string } | null>(null);
  const rows = useLoad(
    useCallback(
      (signal: AbortSignal) => listBrewSuggestions(workspaceId, weeks, signal),
      [workspaceId, weeks],
    ),
  );
  const manages = access.canWrite && access.can('planning.manage');
  const canAccept = manages && access.can('batch.plan');
  const askMaterials = async () => {
    setRequest(null);
    const done = await materials.run(() =>
      requestPlanMaterials(workspaceId, materials.keyFor('materials')),
    );
    if (done) setRequest({ id: done.value.id, number: done.value.request_number });
  };
  const day = (value: string | null | undefined) => (value ? formatDay(value, locale) : '—');
  return (
    <section className="trade-section">
      <Heading level={2}>{t('ui.planning.suggestions')}</Heading>
      <p className="trade-muted">{t('ui.planning.suggestions_hint')}</p>
      {batch && (
        <Callout
          tone="success"
          role="status"
          title={t('ui.planning.batch_created', { code: batch })}
        />
      )}
      {manages && access.can('purchasing.request') && (
        <div className="trade-actions">
          <Button
            variant="secondary"
            isDisabled={materials.busy}
            onPress={() => void askMaterials()}
          >
            {t('ui.planning.request_materials')}
          </Button>
          {request && (
            <TextLink href={purchaseRequestHash(request.id)}>
              {t('ui.planning.request_created', { number: request.number })}
            </TextLink>
          )}
        </div>
      )}
      <WriteError error={materials.error} unknownText={t('ui.sales.unknown_once')} />
      {open && (
        <AcceptForm
          key={open.product_id}
          workspaceId={workspaceId}
          suggestion={open}
          onSaved={(code) => {
            setOpen(null);
            setBatch(code);
            rows.reload();
            onAccepted();
          }}
          onCancel={() => setOpen(null)}
        />
      )}
      {rows.status !== 'ready' ? (
        <LoadState load={rows} />
      ) : (
        <DataTable
          aria-label={t('ui.planning.suggestions')}
          rows={rows.data.map((row) => ({ ...row, id: row.product_id }))}
          emptyState={<StateView kind="empty" title={t('ui.planning.empty_suggestions')} />}
          columns={[
            {
              id: 'product',
              header: t('ui.finished_stock.product'),
              isRowHeader: true,
              render: (row) => (
                <>
                  {row.product_name}
                  {row.late && <p className="trade-muted">{t('ui.planning.late')}</p>}
                  {row.reasons.map((reason) => (
                    <p key={reason} className="trade-muted">
                      {t(`ui.planning.reason_${reason}`)}
                    </p>
                  ))}
                </>
              ),
            },
            {
              id: 'quantity',
              header: t('ui.finished_stock.quantity'),
              numeric: true,
              render: (row) => formatNumber(row.quantity),
            },
            {
              id: 'volume',
              header: t('ui.planning.volume'),
              numeric: true,
              render: (row) =>
                withUnit(formatNumber(row.volume_l, { maximumFractionDigits: 1 }), 'L'),
            },
            {
              id: 'needed',
              header: t('ui.planning.needed_on'),
              render: (row) => day(row.needed_on),
            },
            { id: 'brew', header: t('ui.planning.brew_on'), render: (row) => day(row.brew_on) },
            { id: 'ready', header: t('ui.planning.ready_on'), render: (row) => day(row.ready_on) },
            {
              id: 'vessel',
              header: t('ui.planning.vessel'),
              render: (row) => row.vessel_name ?? '—',
            },
            ...(canAccept
              ? [
                  {
                    id: 'actions',
                    header: t('ui.purchasing.actions'),
                    // The server makes no batch without an approved recipe version.
                    render: (row: BrewSuggestion) =>
                      row.recipe_version_id ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          // Another form in place of an open one would lose its values and its key.
                          isDisabled={open !== null}
                          aria-label={t('ui.planning.accept_named', { name: row.product_name })}
                          onPress={() => {
                            setBatch(null);
                            setOpen(row);
                          }}
                        >
                          {t('ui.planning.accept')}
                        </Button>
                      ) : null,
                  },
                ]
              : []),
          ]}
        />
      )}
    </section>
  );
}
