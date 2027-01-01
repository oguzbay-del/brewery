import { useCallback, useState } from 'react';
import { formatDateTime, formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, TextField } from '../kit';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { complaintsHash, customerHash, finishedLotHash, returnHash } from '../shell/screenLinks';
import {
  compensateComplaint,
  getComplaint,
  listReturns,
  openDeviation,
  stepComplaint,
  type ComplaintDetail,
} from './api';
import { CompensationForm, compensationFacts, ReplacementLink } from './CompensationForm';
import { ComplaintForm } from './ComplaintForm';
import { useLoad, usePages, useSubmit } from './hooks';
import {
  Facts,
  FormFrame,
  LoadState,
  MoreButton,
  RecordStatus,
  SeverityBadge,
  StaleDraft,
  TradePage,
} from './parts';
import { usePeople } from './people';
import { RecordPhotos } from './RecordPhotos';
import { ReturnForm } from './ReturnForm';
import { COMPLAINT_STATUSES, localDay, seesCustomers, type TradeAccess } from './support';

type Action = 'step' | 'edit' | 'compensation' | 'deviation' | 'return';

function nextStatus(status: string): string | undefined {
  const at = COMPLAINT_STATUSES.findIndex((value) => value === status);
  return at < 0 ? undefined : COMPLAINT_STATUSES[at + 1];
}

/** The actions that the server allows now (`complaint_to_change` and the permissions). */
export function complaintActionsOf(complaint: ComplaintDetail, access: TradeAccess): Action[] {
  if (!access.canWrite || complaint.status === 'closed') return [];
  const actions: Action[] = [];
  if (access.can('complaints.manage')) {
    if (nextStatus(complaint.status)) actions.push('step');
    actions.push('edit');
    if (
      access.can('sales.approve') &&
      (complaint.status === 'decision' || complaint.status === 'applying')
    ) {
      actions.push('compensation');
    }
    // The deviation record belongs to the batch of the lot.
    if (complaint.lot_id && !complaint.deviation_id) actions.push('deviation');
  }
  if (access.can('complaints.return')) actions.push('return');
  return actions;
}

interface FormProps {
  workspaceId: string;
  complaint: ComplaintDetail;
  onDone: () => void;
  onCancel: () => void;
  onStale: () => void;
}

/** The next status, or the deviation record. */
function StepForm({
  workspaceId,
  complaint,
  next,
  onDone,
  onCancel,
  onStale,
}: FormProps & { next: string | null }) {
  const t = useTranslate();
  const submit = useSubmit();
  const [note, setNote] = useState('');
  const label = t(next ? `ui.complaint.step_${next}` : 'ui.complaint.deviation');
  const send = () =>
    void submit.save(
      () =>
        next
          ? stepComplaint(workspaceId, complaint, { status: next, note: note.trim() || null })
          : openDeviation(workspaceId, complaint),
      onDone,
      onStale,
    );
  return (
    <FormFrame
      title={label}
      saveLabel={label}
      submit={submit}
      unknownText={t('ui.sales.unknown_step')}
      onSubmit={send}
      onCancel={onCancel}
    >
      <p className="trade-muted">
        {t(next ? `ui.complaint.hint_${next}` : 'ui.complaint.hint_deviation')}
      </p>
      {next && (
        <TextField
          label={t(
            next === 'applying'
              ? 'ui.complaint.decision_note'
              : next === 'closed'
                ? 'ui.complaint.resolution'
                : 'ui.purchasing.notes',
          )}
          value={note}
          onChange={setNote}
          maxLength={2000}
          isRequired={next === 'applying' || next === 'closed'}
        />
      )}
    </FormFrame>
  );
}

function ComplaintReturns({
  workspaceId,
  complaintId,
}: {
  workspaceId: string;
  complaintId: string;
}) {
  const t = useTranslate();
  const returns = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listReturns(workspaceId, { complaint_id: complaintId, cursor }, signal),
      [workspaceId, complaintId],
    ),
  );
  return (
    <section className="trade-section">
      <Heading level={2}>{t('ui.customer_return.title')}</Heading>
      {returns.status !== 'ready' ? (
        <LoadState load={returns} />
      ) : returns.data.length === 0 ? (
        <p className="trade-muted">{t('ui.customer_return.empty')}</p>
      ) : (
        <List className="trade-lines">
          {returns.data.map((row) => (
            <ListItem key={row.id} className="trade-line">
              <TextLink href={returnHash(row.id)}>{row.number}</TextLink>
              <RecordStatus of="customer_return" status={row.status} />
            </ListItem>
          ))}
        </List>
      )}
      <MoreButton pages={returns} />
    </section>
  );
}

/** E85: one complaint with its history, photos, returns and compensation. */
export function ComplaintScreen({
  workspaceId,
  complaintId,
  access,
  onReturn,
}: {
  workspaceId: string;
  complaintId: string;
  access: TradeAccess;
  /** Opens the return that was made from the complaint. */
  onReturn: (returnId: string) => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const [open, setOpen] = useState<Action | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const load = useLoad(
    useCallback(
      (signal: AbortSignal) => getComplaint(workspaceId, complaintId, signal),
      [workspaceId, complaintId],
    ),
  );
  const back = <TextLink href={complaintsHash()}>{t('ui.complaint.title')}</TextLink>;
  if (load.status !== 'ready') {
    return (
      <TradePage title={t('ui.complaint.complaint')} actions={back}>
        <LoadState load={load} />
      </TradePage>
    );
  }
  const complaint = load.data;
  const next = nextStatus(complaint.status) ?? null;
  const close = (result: 'saved' | null, reload = result !== null) => {
    setOpen(null);
    setNotice(result);
    if (reload) load.reload();
  };
  const form: FormProps = {
    workspaceId,
    complaint,
    onDone: () => close('saved'),
    onCancel: () => close(null, true),
    onStale: () => setNotice('stale'),
  };
  const lotLabel = complaint.lot_code ?? t('ui.complaint.unknown');
  // Who opened the complaint adds photos while it is new.
  const canAddPhotos =
    access.canWrite &&
    complaint.status !== 'closed' &&
    (access.can('complaints.manage') ||
      (access.can('complaints.create') &&
        complaint.status === 'new' &&
        complaint.created_by === access.userId));
  return (
    <TradePage title={complaint.number} actions={back}>
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {complaint.lot_id && complaint.same_lot_count > 0 && (
        <Callout
          tone="warning"
          title={t('ui.complaint.same_lot', { count: complaint.same_lot_count, lot: lotLabel })}
        >
          <TextLink href={complaintsHash({ lot: complaint.lot_id })}>
            {t('ui.complaint.same_lot_link')}
          </TextLink>
        </Callout>
      )}
      {open === null ? (
        <div className="trade-actions">
          {complaintActionsOf(complaint, access).map((action) => (
            <Button
              key={action}
              variant={action === 'step' ? 'primary' : 'secondary'}
              onPress={() => {
                setNotice(null);
                setOpen(action);
              }}
            >
              {t(
                action === 'edit'
                  ? 'ui.purchasing.edit'
                  : action === 'step'
                    ? `ui.complaint.step_${next}`
                    : action === 'return'
                      ? 'ui.customer_return.new'
                      : `ui.complaint.${action}`,
              )}
            </Button>
          ))}
          <ReplacementLink record={complaint} customerId={complaint.customer_id} access={access} />
        </div>
      ) : open === 'edit' ? (
        <ComplaintForm
          workspaceId={workspaceId}
          complaint={complaint}
          access={access}
          onSaved={() => close('saved')}
          onCancel={() => close(null, true)}
          onStale={() => setNotice('stale')}
        />
      ) : open === 'compensation' ? (
        <CompensationForm
          record={complaint}
          write={(body) => compensateComplaint(workspaceId, complaint, body)}
          onDone={form.onDone}
          onCancel={form.onCancel}
          onStale={form.onStale}
        />
      ) : open === 'return' ? (
        <ReturnForm
          workspaceId={workspaceId}
          record={null}
          complaint={complaint}
          access={access}
          onSaved={(row) => onReturn(row.id)}
          onCancel={() => close(null)}
          onStale={() => close(null, true)}
        />
      ) : (
        <StepForm key={open} {...form} next={open === 'step' ? next : null} />
      )}
      <Facts
        fields={[
          [
            t('ui.purchasing.status'),
            <RecordStatus key="status" of="complaint" status={complaint.status} />,
          ],
          [
            t('ui.complaint.severity'),
            <SeverityBadge key="severity" severity={complaint.severity} />,
          ],
          [t('ui.complaint.kind'), t(`ui.complaint.kind_${complaint.kind}`)],
          [
            t('ui.customer.customer'),
            complaint.customer_name && seesCustomers(access) ? (
              <TextLink key="customer" href={customerHash(complaint.customer_id)}>
                {complaint.customer_name}
              </TextLink>
            ) : (
              (complaint.customer_name ?? t('ui.complaint.customer_hidden'))
            ),
          ],
          [t('ui.finished_stock.product'), complaint.product_name],
          [
            t('ui.complaint.lot'),
            complaint.lot_id &&
              (access.can('packaging.view') ? (
                <TextLink key="lot" href={finishedLotHash(complaint.lot_id)}>
                  {lotLabel}
                </TextLink>
              ) : (
                lotLabel
              )),
          ],
          [t('ui.complaint.container'), complaint.container_serial],
          [t('ui.purchasing.description'), complaint.description],
          [
            t('ui.complaint.occurred_on'),
            complaint.occurred_at && formatDay(localDay(complaint.occurred_at), locale),
          ],
          [t('ui.complaint.reported_at'), formatDateTime(complaint.reported_at, locale)],
          [t('ui.complaint.created_by'), people.name(complaint.created_by)],
          [
            t('ui.complaint.resolved_at'),
            complaint.resolved_at && formatDateTime(complaint.resolved_at, locale),
          ],
          [t('ui.complaint.resolution'), complaint.resolution],
          [
            t('ui.complaint.deviation_record'),
            complaint.deviation_id && t('ui.complaint.deviation_opened'),
          ],
          ...compensationFacts(complaint, t),
        ]}
      />
      <RecordPhotos
        workspaceId={workspaceId}
        recordKind="complaint"
        recordId={complaintId}
        canAdd={canAddPhotos}
      />
      <ComplaintReturns workspaceId={workspaceId} complaintId={complaintId} />
      <section className="trade-section">
        <Heading level={2}>{t('ui.complaint.history')}</Heading>
        <List className="trade-lines">
          {complaint.events.map((event, index) => (
            <ListItem key={index} className="trade-line">
              <RecordStatus of="complaint" status={event.status} />
              <span>{formatDateTime(event.created_at, locale)}</span>
              <span>{people.name(event.created_by)}</span>
              {event.note && <span>{event.note}</span>}
            </ListItem>
          ))}
        </List>
      </section>
    </TradePage>
  );
}
