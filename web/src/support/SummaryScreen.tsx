import { useState } from 'react';
import { Button, DataTable, Dialog, StateView, TextField } from '../kit';
import type { DataTableColumn } from '../kit';
import { DescList, Detail, Heading, Term } from '../kit/Elements/Elements';
import {
  approveEmergencyAccess,
  createCorrection,
  getWorkspaceContent,
  getWorkspaceSummary,
  listCorrections,
  openEmergencyAccess,
  revokeUserSessions,
  rotateDeviceKey,
  type ContentKind,
  type CorrectionInput,
  type CorrectionListRow,
  type WorkspaceSubscription,
  type WorkspaceSummary,
} from './api';
import { translate, type Locale, type MessageKey } from './catalog';
import { describeSupportError } from './errorState';
import {
  CORRECTION_KINDS,
  correctionKindMessageKey,
  toCorrectionInput,
  validateCorrection,
  validateDeviceRotate,
  validateEmergencyApprove,
  validateEmergencyOpen,
  validateReason,
  validateSessionRevoke,
  type CorrectionKind,
  type FormField,
  type FormViolation,
} from './forms';
import { formatTimestamp } from './format';

interface SummaryScreenProps {
  locale: Locale;
  workspaceId: string;
  onBack: () => void;
}

type PendingAction =
  | { type: 'correction'; confirmKey: MessageKey; input: CorrectionInput; reason: string }
  | { type: 'sessions'; confirmKey: MessageKey; userId: string; reason: string }
  | { type: 'device'; confirmKey: MessageKey; deviceId: string; reason: string }
  | { type: 'emergencyOpen'; confirmKey: MessageKey; reason: string }
  | { type: 'emergencyApprove'; confirmKey: MessageKey; requestId: string; reason: string };

interface ContentRow {
  id: string;
  values: Record<string, string | null>;
}

type SubscriptionRow = WorkspaceSubscription & { id: string };

function textOrDash(value: string | null | undefined, locale: Locale): string {
  if (value === null || value === undefined || value === '') {
    return translate(locale, 'common.notAvailable');
  }
  return value;
}

function violationMessage(
  violation: FormViolation | null,
  field: FormField,
  locale: Locale,
): string | undefined {
  if (violation === null || violation.field !== field) return undefined;
  return translate(locale, violation.key);
}

function contentColumns(kind: ContentKind, locale: Locale): DataTableColumn<ContentRow>[] {
  const idColumn: DataTableColumn<ContentRow> = {
    id: 'id',
    header: translate(locale, 'content.id'),
    render: (row) => textOrDash(row.values.id, locale),
  };
  const nameColumn: DataTableColumn<ContentRow> = {
    id: 'name',
    header: translate(locale, 'content.name'),
    render: (row) => textOrDash(row.values.name, locale),
  };
  if (kind === 'batches') {
    return [
      idColumn,
      {
        id: 'code',
        header: translate(locale, 'content.code'),
        render: (row) => textOrDash(row.values.code, locale),
      },
      nameColumn,
      {
        id: 'stage',
        header: translate(locale, 'content.stage'),
        render: (row) => textOrDash(row.values.stage, locale),
      },
    ];
  }
  return [idColumn, nameColumn];
}

export function SummaryScreen({ locale, workspaceId, onBack }: SummaryScreenProps) {
  const [summaryReasonInput, setSummaryReasonInput] = useState('');
  const [summaryReason, setSummaryReason] = useState<string | null>(null);
  const [summary, setSummary] = useState<WorkspaceSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<unknown>(null);
  const [summaryViolation, setSummaryViolation] = useState<FormViolation | null>(null);

  const [contentKind, setContentKind] = useState<ContentKind>('batches');
  const [contentLoadedKind, setContentLoadedKind] = useState<ContentKind | null>(null);
  const [contentReason, setContentReason] = useState('');
  const [contentViolation, setContentViolation] = useState<FormViolation | null>(null);
  const [contentRows, setContentRows] = useState<ContentRow[] | null>(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState<unknown>(null);

  const [correctionsReason, setCorrectionsReason] = useState('');
  const [correctionsViolation, setCorrectionsViolation] = useState<FormViolation | null>(null);
  const [corrections, setCorrections] = useState<CorrectionListRow[] | null>(null);
  const [correctionsLoading, setCorrectionsLoading] = useState(false);
  const [correctionsError, setCorrectionsError] = useState<unknown>(null);

  const [correctionKind, setCorrectionKind] = useState<CorrectionKind>('entitlement_grant');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionValidUntil, setCorrectionValidUntil] = useState('');
  const [correctionUserId, setCorrectionUserId] = useState('');
  const [correctionViolation, setCorrectionViolation] = useState<FormViolation | null>(null);

  const [sessionUserId, setSessionUserId] = useState('');
  const [sessionReason, setSessionReason] = useState('');
  const [sessionViolation, setSessionViolation] = useState<FormViolation | null>(null);

  const [deviceId, setDeviceId] = useState('');
  const [deviceReason, setDeviceReason] = useState('');
  const [deviceViolation, setDeviceViolation] = useState<FormViolation | null>(null);
  const [rotatedDeviceId, setRotatedDeviceId] = useState<string | null>(null);

  const [emergencyReason, setEmergencyReason] = useState('');
  const [emergencyViolation, setEmergencyViolation] = useState<FormViolation | null>(null);

  const [approveRequestId, setApproveRequestId] = useState('');
  const [approveReason, setApproveReason] = useState('');
  const [approveViolation, setApproveViolation] = useState<FormViolation | null>(null);

  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);
  const [actionResult, setActionResult] = useState<string | null>(null);

  const loadSummary = async (reasonValue: string) => {
    const violation = validateReason(reasonValue);
    setSummaryViolation(violation);
    if (violation) return;
    const why = reasonValue.trim();
    setSummaryError(null);
    setSummaryLoading(true);
    try {
      const data = await getWorkspaceSummary(workspaceId, why);
      setSummary(data);
      setSummaryReason(why);
    } catch (caught) {
      setSummary(null);
      setSummaryError(caught);
    } finally {
      setSummaryLoading(false);
    }
  };

  const loadContent = async (kind: ContentKind, reasonValue: string) => {
    const violation = validateReason(reasonValue);
    setContentViolation(violation);
    if (violation) return;
    setContentError(null);
    setContentLoading(true);
    try {
      const response = await getWorkspaceContent(workspaceId, kind, reasonValue.trim());
      setContentRows(
        response.items.map((item, index) => ({
          id: item.id ?? `content-${String(index)}`,
          values: item,
        })),
      );
      setContentLoadedKind(kind);
    } catch (caught) {
      setContentRows(null);
      setContentLoadedKind(null);
      setContentError(caught);
    } finally {
      setContentLoading(false);
    }
  };

  const loadCorrections = async (reasonValue: string) => {
    const violation = validateReason(reasonValue);
    setCorrectionsViolation(violation);
    if (violation) return;
    setCorrectionsError(null);
    setCorrectionsLoading(true);
    try {
      const rows = await listCorrections(workspaceId, reasonValue.trim());
      setCorrections(rows);
    } catch (caught) {
      setCorrections(null);
      setCorrectionsError(caught);
    } finally {
      setCorrectionsLoading(false);
    }
  };

  const selectContentKind = (kind: ContentKind) => {
    setContentKind(kind);
    setContentRows(null);
    setContentLoadedKind(null);
    setContentError(null);
  };

  const submitCorrection = () => {
    const values = {
      kind: correctionKind,
      reason: correctionReason,
      validUntil: correctionValidUntil,
      userId: correctionUserId,
    };
    const violation = validateCorrection(values, Date.now());
    setCorrectionViolation(violation);
    if (violation) return;
    setPending({
      type: 'correction',
      confirmKey: 'actions.correction.confirmMessage',
      input: toCorrectionInput(values),
      reason: values.reason.trim(),
    });
  };

  const submitSessions = () => {
    const violation = validateSessionRevoke(sessionUserId, sessionReason);
    setSessionViolation(violation);
    if (violation) return;
    setPending({
      type: 'sessions',
      confirmKey: 'actions.sessions.confirmMessage',
      userId: sessionUserId.trim(),
      reason: sessionReason.trim(),
    });
  };

  const submitDevice = () => {
    const violation = validateDeviceRotate(deviceId, deviceReason);
    setDeviceViolation(violation);
    if (violation) return;
    setPending({
      type: 'device',
      confirmKey: 'actions.device.confirmMessage',
      deviceId: deviceId.trim(),
      reason: deviceReason.trim(),
    });
  };

  const submitEmergencyOpen = () => {
    const violation = validateEmergencyOpen(emergencyReason);
    setEmergencyViolation(violation);
    if (violation) return;
    setPending({
      type: 'emergencyOpen',
      confirmKey: 'actions.emergency.openConfirmMessage',
      reason: emergencyReason.trim(),
    });
  };

  const submitEmergencyApprove = () => {
    const violation = validateEmergencyApprove(approveRequestId, approveReason);
    setApproveViolation(violation);
    if (violation) return;
    setPending({
      type: 'emergencyApprove',
      confirmKey: 'actions.emergency.approveConfirmMessage',
      requestId: approveRequestId.trim(),
      reason: approveReason.trim(),
    });
  };

  const executeAction = async (action: PendingAction) => {
    setBusy(true);
    setActionError(null);
    setActionResult(null);
    setRotatedDeviceId(null);
    try {
      switch (action.type) {
        case 'correction': {
          const created = await createCorrection(workspaceId, action.input);
          setActionResult(`${translate(locale, 'actions.correction.result')} ${created.id}`);
          if (corrections !== null) {
            const listReason =
              correctionsReason.trim().length > 0 ? correctionsReason : action.reason;
            void loadCorrections(listReason);
          }
          break;
        }
        case 'sessions': {
          const revoked = await revokeUserSessions(workspaceId, action.userId, action.reason);
          setActionResult(
            `${translate(locale, 'actions.sessions.result')} ${String(revoked.revoked)}`,
          );
          break;
        }
        case 'device': {
          await rotateDeviceKey(workspaceId, action.deviceId, action.reason);
          setRotatedDeviceId(action.deviceId);
          setActionResult(translate(locale, 'actions.device.result'));
          break;
        }
        case 'emergencyOpen': {
          const created = await openEmergencyAccess(workspaceId, action.reason);
          setActionResult(`${translate(locale, 'actions.emergency.openResult')} ${created.id}`);
          break;
        }
        case 'emergencyApprove': {
          const approved = await approveEmergencyAccess(
            workspaceId,
            action.requestId,
            action.reason,
          );
          setActionResult(
            `${translate(locale, 'actions.emergency.approveResult')} ${approved.grant_id}`,
          );
          if (summaryReason !== null) {
            void loadSummary(summaryReason);
          }
          break;
        }
      }
    } catch (caught) {
      setActionError(caught);
    } finally {
      setBusy(false);
    }
  };

  const summaryErrorCopy =
    summaryError === null ? null : describeSupportError(summaryError, locale);
  const contentErrorCopy =
    contentError === null ? null : describeSupportError(contentError, locale);
  const correctionsErrorCopy =
    correctionsError === null ? null : describeSupportError(correctionsError, locale);
  const actionErrorCopy = actionError === null ? null : describeSupportError(actionError, locale);

  const subscriptionRows: SubscriptionRow[] =
    summary === null
      ? []
      : summary.subscriptions.map((subscription, index) => ({
          ...subscription,
          id: `${String(index)}-${subscription.source}`,
        }));

  const subscriptionColumns: DataTableColumn<SubscriptionRow>[] = [
    {
      id: 'source',
      header: translate(locale, 'summary.subscriptionSource'),
      isRowHeader: true,
      render: (row) => row.source,
    },
    {
      id: 'product',
      header: translate(locale, 'summary.subscriptionProduct'),
      render: (row) => row.product_key,
    },
    {
      id: 'status',
      header: translate(locale, 'summary.subscriptionStatus'),
      render: (row) => row.status,
    },
    {
      id: 'period',
      header: translate(locale, 'summary.subscriptionPeriodEnds'),
      render: (row) => formatTimestamp(row.period_ends_at, locale),
    },
  ];

  const correctionColumns: DataTableColumn<CorrectionListRow>[] = [
    {
      id: 'kind',
      header: translate(locale, 'actions.correction.column.kind'),
      isRowHeader: true,
      render: (row) => row.kind,
    },
    {
      id: 'status',
      header: translate(locale, 'actions.correction.column.status'),
      render: (row) => row.status,
    },
    {
      id: 'reason',
      header: translate(locale, 'actions.correction.column.reason'),
      render: (row) => row.reason,
    },
    {
      id: 'result',
      header: translate(locale, 'actions.correction.column.result'),
      render: (row) => textOrDash(row.result, locale),
    },
  ];

  return (
    <section className="support-panel">
      <div className="support-header">
        <div>
          <Heading level={1}>{translate(locale, 'summary.title')}</Heading>
          <p>{translate(locale, 'summary.description')}</p>
        </div>
        <Button variant="secondary" onPress={onBack}>
          {translate(locale, 'common.back')}
        </Button>
      </div>

      <div className="support-field-row">
        <TextField
          label={translate(locale, 'summary.reasonLabel')}
          placeholder={translate(locale, 'summary.reasonPlaceholder')}
          value={summaryReasonInput}
          onChange={setSummaryReasonInput}
          errorMessage={violationMessage(summaryViolation, 'reason', locale)}
        />
        <Button onPress={() => void loadSummary(summaryReasonInput)} aria-busy={summaryLoading}>
          {translate(locale, 'summary.load')}
        </Button>
      </div>

      {summaryLoading && <StateView kind="loading" title={translate(locale, 'summary.loading')} />}

      {summaryErrorCopy && (
        <StateView
          kind="error"
          title={summaryErrorCopy.title}
          description={summaryErrorCopy.description}
          action={
            summaryErrorCopy.retryable ? (
              <Button variant="secondary" onPress={() => void loadSummary(summaryReasonInput)}>
                {translate(locale, 'common.retry')}
              </Button>
            ) : undefined
          }
        />
      )}

      {actionErrorCopy && (
        <StateView
          kind="error"
          title={actionErrorCopy.title}
          description={actionErrorCopy.description}
        />
      )}

      {actionResult !== null && (
        <div className="support-notice" role="status">
          <p>{actionResult}</p>
          {rotatedDeviceId !== null && (
            <>
              <p>{`${translate(locale, 'actions.device.oneTimeNotice')} ${rotatedDeviceId}`}</p>
              <div className="support-inline-actions">
                <Button size="sm" variant="secondary" onPress={() => setRotatedDeviceId(null)}>
                  {translate(locale, 'common.close')}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {!summaryLoading && !summaryErrorCopy && summary === null && (
        <StateView
          kind="empty"
          title={translate(locale, 'summary.emptyTitle')}
          description={translate(locale, 'summary.emptyDescription')}
        />
      )}

      {!summaryLoading && !summaryErrorCopy && summary !== null && (
        <>
          <section className="support-section">
            <Heading level={2}>{translate(locale, 'summary.section.workspace')}</Heading>
            <DescList>
              <Term>{translate(locale, 'summary.name')}</Term>
              <Detail>{summary.workspace.name}</Detail>
              <Term>{translate(locale, 'summary.workspaceId')}</Term>
              <Detail>{summary.workspace.id}</Detail>
              <Term>{translate(locale, 'summary.mode')}</Term>
              <Detail>{summary.workspace.mode}</Detail>
              <Term>{translate(locale, 'summary.region')}</Term>
              <Detail>{summary.workspace.region}</Detail>
              <Term>{translate(locale, 'summary.country')}</Term>
              <Detail>{summary.workspace.country}</Detail>
              <Term>{translate(locale, 'summary.createdAt')}</Term>
              <Detail>{formatTimestamp(summary.workspace.created_at, locale)}</Detail>
              <Term>{translate(locale, 'summary.members')}</Term>
              <Detail>{String(summary.members)}</Detail>
              <Term>{translate(locale, 'summary.openRequests')}</Term>
              <Detail>{String(summary.open_requests)}</Detail>
            </DescList>
          </section>

          <section className="support-section">
            <Heading level={2}>{translate(locale, 'summary.section.access')}</Heading>
            <DescList>
              <Term>{translate(locale, 'summary.accessReadOnly')}</Term>
              <Detail>
                {summary.access.read_only
                  ? translate(locale, 'common.yes')
                  : translate(locale, 'common.no')}
              </Detail>
              <Term>{translate(locale, 'summary.accessValidUntil')}</Term>
              <Detail>{formatTimestamp(summary.access.valid_until, locale)}</Detail>
              <Term>{translate(locale, 'summary.trialEndsAt')}</Term>
              <Detail>{formatTimestamp(summary.access.trial_ends_at, locale)}</Detail>
              <Term>{translate(locale, 'summary.grantActive')}</Term>
              <Detail>
                {summary.grant_active
                  ? translate(locale, 'common.yes')
                  : translate(locale, 'common.no')}
              </Detail>
            </DescList>
          </section>

          <section className="support-section">
            <Heading level={2}>{translate(locale, 'summary.section.subscriptions')}</Heading>
            <DataTable
              aria-label={translate(locale, 'summary.subscriptionsLabel')}
              columns={subscriptionColumns}
              rows={subscriptionRows}
              density="compact"
              emptyState={
                <StateView kind="empty" title={translate(locale, 'summary.noSubscriptions')} />
              }
            />
          </section>

          <section className="support-section">
            <Heading level={2}>{translate(locale, 'summary.contentTitle')}</Heading>
            <p>{translate(locale, 'summary.contentDescription')}</p>
            {!summary.grant_active ? (
              <StateView
                kind="empty"
                title={translate(locale, 'summary.contentGrantRequired')}
                description={translate(locale, 'summary.contentGrantRequiredDescription')}
              />
            ) : (
              <>
                <div
                  className="support-inline-actions"
                  role="group"
                  aria-label={translate(locale, 'summary.contentTitle')}
                >
                  <Button
                    size="sm"
                    variant={contentKind === 'batches' ? 'primary' : 'secondary'}
                    onPress={() => selectContentKind('batches')}
                  >
                    {translate(locale, 'summary.contentBatches')}
                  </Button>
                  <Button
                    size="sm"
                    variant={contentKind === 'recipes' ? 'primary' : 'secondary'}
                    onPress={() => selectContentKind('recipes')}
                  >
                    {translate(locale, 'summary.contentRecipes')}
                  </Button>
                </div>
                <div className="support-field-row">
                  <TextField
                    label={translate(locale, 'summary.contentReasonLabel')}
                    value={contentReason}
                    onChange={setContentReason}
                    errorMessage={violationMessage(contentViolation, 'reason', locale)}
                  />
                  <Button
                    variant="secondary"
                    onPress={() => void loadContent(contentKind, contentReason)}
                    aria-busy={contentLoading}
                  >
                    {translate(locale, 'summary.contentLoad')}
                  </Button>
                </div>
                {contentLoading && (
                  <StateView kind="loading" title={translate(locale, 'summary.contentLoading')} />
                )}
                {contentErrorCopy && (
                  <StateView
                    kind="error"
                    title={contentErrorCopy.title}
                    description={contentErrorCopy.description}
                  />
                )}
                {!contentLoading &&
                  !contentErrorCopy &&
                  contentRows !== null &&
                  contentLoadedKind !== null && (
                    <DataTable
                      aria-label={translate(locale, 'summary.contentReadOnly')}
                      columns={contentColumns(contentLoadedKind, locale)}
                      rows={contentRows}
                      density="compact"
                      emptyState={
                        <StateView kind="empty" title={translate(locale, 'summary.contentEmpty')} />
                      }
                    />
                  )}
              </>
            )}
          </section>
        </>
      )}

      <section className="support-section">
        <Heading level={2}>{translate(locale, 'actions.correction.title')}</Heading>
        <p>{translate(locale, 'actions.correction.description')}</p>
        <div
          className="support-inline-actions"
          role="group"
          aria-label={translate(locale, 'actions.correction.kind')}
        >
          {CORRECTION_KINDS.map((kind) => (
            <Button
              key={kind}
              size="sm"
              variant={correctionKind === kind ? 'primary' : 'secondary'}
              onPress={() => setCorrectionKind(kind)}
            >
              {translate(locale, correctionKindMessageKey(kind))}
            </Button>
          ))}
        </div>
        <div className="support-field-row">
          <TextField
            label={translate(locale, 'actions.correction.reasonLabel')}
            placeholder={translate(locale, 'actions.correction.reasonPlaceholder')}
            value={correctionReason}
            onChange={setCorrectionReason}
            errorMessage={violationMessage(correctionViolation, 'reason', locale)}
          />
          {correctionKind === 'deletion_request' ? (
            <TextField
              label={translate(locale, 'actions.correction.userIdLabel')}
              value={correctionUserId}
              onChange={setCorrectionUserId}
              errorMessage={violationMessage(correctionViolation, 'userId', locale)}
            />
          ) : (
            <TextField
              label={translate(locale, 'actions.correction.validUntilLabel')}
              description={translate(locale, 'actions.correction.validUntilHelp')}
              value={correctionValidUntil}
              onChange={setCorrectionValidUntil}
              errorMessage={violationMessage(correctionViolation, 'validUntil', locale)}
            />
          )}
          <Button onPress={submitCorrection}>
            {translate(locale, 'actions.correction.submit')}
          </Button>
        </div>
      </section>

      <section className="support-section">
        <Heading level={2}>{translate(locale, 'actions.correction.listTitle')}</Heading>
        <div className="support-field-row">
          <TextField
            label={translate(locale, 'actions.correction.listReasonLabel')}
            value={correctionsReason}
            onChange={setCorrectionsReason}
            errorMessage={violationMessage(correctionsViolation, 'reason', locale)}
          />
          <Button
            variant="secondary"
            onPress={() => void loadCorrections(correctionsReason)}
            aria-busy={correctionsLoading}
          >
            {translate(locale, 'actions.correction.listLoad')}
          </Button>
        </div>
        {correctionsLoading && (
          <StateView kind="loading" title={translate(locale, 'actions.correction.listLoading')} />
        )}
        {correctionsErrorCopy && (
          <StateView
            kind="error"
            title={correctionsErrorCopy.title}
            description={correctionsErrorCopy.description}
          />
        )}
        {!correctionsLoading && !correctionsErrorCopy && corrections !== null && (
          <DataTable
            aria-label={translate(locale, 'actions.correction.listTitle')}
            columns={correctionColumns}
            rows={corrections}
            density="compact"
            emptyState={
              <StateView kind="empty" title={translate(locale, 'actions.correction.listEmpty')} />
            }
          />
        )}
      </section>

      <section className="support-section">
        <Heading level={2}>{translate(locale, 'actions.sessions.title')}</Heading>
        <p>{translate(locale, 'actions.sessions.description')}</p>
        <div className="support-field-row">
          <TextField
            label={translate(locale, 'actions.sessions.userIdLabel')}
            value={sessionUserId}
            onChange={setSessionUserId}
            errorMessage={violationMessage(sessionViolation, 'userId', locale)}
          />
          <TextField
            label={translate(locale, 'actions.sessions.reasonLabel')}
            value={sessionReason}
            onChange={setSessionReason}
            errorMessage={violationMessage(sessionViolation, 'reason', locale)}
          />
          <Button variant="destructive" onPress={submitSessions}>
            {translate(locale, 'actions.sessions.submit')}
          </Button>
        </div>
      </section>

      <section className="support-section">
        <Heading level={2}>{translate(locale, 'actions.device.title')}</Heading>
        <p>{translate(locale, 'actions.device.description')}</p>
        <div className="support-field-row">
          <TextField
            label={translate(locale, 'actions.device.deviceIdLabel')}
            value={deviceId}
            onChange={setDeviceId}
            errorMessage={violationMessage(deviceViolation, 'deviceId', locale)}
          />
          <TextField
            label={translate(locale, 'actions.device.reasonLabel')}
            value={deviceReason}
            onChange={setDeviceReason}
            errorMessage={violationMessage(deviceViolation, 'reason', locale)}
          />
          <Button variant="destructive" onPress={submitDevice}>
            {translate(locale, 'actions.device.submit')}
          </Button>
        </div>
      </section>

      <section className="support-section">
        <Heading level={2}>{translate(locale, 'actions.emergency.title')}</Heading>
        <p>{translate(locale, 'actions.emergency.description')}</p>
        <Heading level={3}>{translate(locale, 'actions.emergency.openTitle')}</Heading>
        <div className="support-field-row">
          <TextField
            label={translate(locale, 'actions.emergency.openReasonLabel')}
            value={emergencyReason}
            onChange={setEmergencyReason}
            errorMessage={violationMessage(emergencyViolation, 'reason', locale)}
          />
          <Button onPress={submitEmergencyOpen}>
            {translate(locale, 'actions.emergency.openSubmit')}
          </Button>
        </div>
        <Heading level={3}>{translate(locale, 'actions.emergency.approveTitle')}</Heading>
        <div className="support-field-row">
          <TextField
            label={translate(locale, 'actions.emergency.approveRequestIdLabel')}
            value={approveRequestId}
            onChange={setApproveRequestId}
            errorMessage={violationMessage(approveViolation, 'requestId', locale)}
          />
          <TextField
            label={translate(locale, 'actions.emergency.approveReasonLabel')}
            value={approveReason}
            onChange={setApproveReason}
            errorMessage={violationMessage(approveViolation, 'reason', locale)}
          />
          <Button variant="destructive" onPress={submitEmergencyApprove} aria-busy={busy}>
            {translate(locale, 'actions.emergency.approveSubmit')}
          </Button>
        </div>
      </section>

      <Dialog
        variant="confirmation"
        isOpen={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={translate(locale, 'dialog.confirmTitle')}
        cancelLabel={translate(locale, 'dialog.cancel')}
        confirmLabel={translate(locale, 'dialog.confirm')}
        onConfirm={() => {
          if (pending === null) return;
          const action = pending;
          setPending(null);
          void executeAction(action);
        }}
      >
        {pending !== null && (
          <div>
            <p>{translate(locale, pending.confirmKey)}</p>
            <p>{`${translate(locale, 'dialog.reasonLabel')}: ${pending.reason}`}</p>
          </div>
        )}
      </Dialog>
    </section>
  );
}
