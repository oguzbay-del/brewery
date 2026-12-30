import { useState } from 'react';
import { Button, DataTable, StateView, TextField } from '../kit';
import type { DataTableColumn } from '../kit';
import { DescList, Detail, Heading, Term } from '../kit/Elements/Elements';
import { getWorkspaceSummary, type WorkspaceSubscription, type WorkspaceSummary } from './api';
import { translate, type Locale } from './catalog';
import { describeSupportError } from './errorState';
import { formatTimestamp, yesNo } from './format';

interface SummaryScreenProps {
  locale: Locale;
  workspaceId: string;
  onBack: () => void;
}

type SubscriptionRow = WorkspaceSubscription & { id: string };

export function SummaryScreen({ locale, workspaceId, onBack }: SummaryScreenProps) {
  const [reason, setReason] = useState('');
  const [validation, setValidation] = useState<string | null>(null);
  const [summary, setSummary] = useState<WorkspaceSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const loadSummary = async () => {
    const trimmed = reason.trim();
    if (!trimmed) {
      setValidation(translate(locale, 'validation.reasonRequired'));
      return;
    }
    if (Array.from(trimmed).length > 500) {
      setValidation(translate(locale, 'validation.reasonTooLong'));
      return;
    }
    setValidation(null);
    setError(null);
    setLoading(true);
    try {
      const loaded = await getWorkspaceSummary(workspaceId, trimmed);
      setSummary(loaded);
    } catch (caught) {
      setSummary(null);
      setError(caught);
    } finally {
      setLoading(false);
    }
  };

  const subscriptionColumns: DataTableColumn<SubscriptionRow>[] = [
    {
      id: 'source',
      header: translate(locale, 'summary.source'),
      isRowHeader: true,
      render: (row) => row.source,
    },
    {
      id: 'product_key',
      header: translate(locale, 'summary.productKey'),
      render: (row) => row.product_key,
    },
    {
      id: 'status',
      header: translate(locale, 'summary.status'),
      render: (row) => row.status,
    },
    {
      id: 'period_ends_at',
      header: translate(locale, 'summary.periodEndsAt'),
      render: (row) => formatTimestamp(row.period_ends_at, locale),
    },
  ];

  const errorCopy = error === null ? null : describeSupportError(error, locale);
  const subscriptionRows: SubscriptionRow[] = summary
    ? summary.subscriptions.map((subscription, index) => ({
        ...subscription,
        id: `${subscription.source}-${subscription.product_key}-${index}`,
      }))
    : [];

  return (
    <section className="support-panel">
      <div className="support-field-row">
        <Button variant="secondary" onPress={onBack}>
          {translate(locale, 'summary.backToSearch')}
        </Button>
      </div>

      <div>
        <Heading level={1}>{translate(locale, 'summary.title')}</Heading>
        <p>{translate(locale, 'summary.description')}</p>
        <p>{translate(locale, 'summary.workspaceContext', { name: '', id: workspaceId })}</p>
      </div>

      <div className="support-field-row">
        <TextField
          label={translate(locale, 'summary.reasonLabel')}
          placeholder={translate(locale, 'summary.reasonPlaceholder')}
          value={reason}
          onChange={setReason}
          errorMessage={validation ?? undefined}
          description={translate(locale, 'summary.readOnlyNote')}
        />
        <Button onPress={() => void loadSummary()} aria-busy={loading}>
          {translate(locale, 'summary.load')}
        </Button>
      </div>

      {loading && <StateView kind="loading" title={translate(locale, 'summary.loading')} />}

      {errorCopy && (
        <StateView
          kind="error"
          title={errorCopy.title}
          description={errorCopy.description}
          action={
            errorCopy.retryable ? (
              <Button variant="secondary" onPress={() => void loadSummary()}>
                {translate(locale, 'common.retry')}
              </Button>
            ) : undefined
          }
        />
      )}

      {!loading && !errorCopy && summary && (
        <>
          <section className="support-panel">
            <Heading level={2}>{translate(locale, 'summary.workspaceHeading')}</Heading>
            <DescList>
              <Term>{translate(locale, 'summary.name')}</Term>
              <Detail>{summary.workspace.name}</Detail>
              <Term>{translate(locale, 'summary.id')}</Term>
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
              <Detail>{summary.members}</Detail>
              <Term>{translate(locale, 'summary.openRequests')}</Term>
              <Detail>{summary.open_requests}</Detail>
            </DescList>
          </section>

          <section className="support-panel">
            <Heading level={2}>{translate(locale, 'summary.accessHeading')}</Heading>
            <DescList>
              <Term>{translate(locale, 'summary.readOnly')}</Term>
              <Detail>{yesNo(summary.access.read_only, locale)}</Detail>
              <Term>{translate(locale, 'summary.validUntil')}</Term>
              <Detail>{formatTimestamp(summary.access.valid_until, locale)}</Detail>
              <Term>{translate(locale, 'summary.trialEndsAt')}</Term>
              <Detail>{formatTimestamp(summary.access.trial_ends_at, locale)}</Detail>
              <Term>{translate(locale, 'summary.grantActive')}</Term>
              <Detail>{yesNo(summary.grant_active, locale)}</Detail>
            </DescList>
          </section>

          <section className="support-panel">
            <Heading level={2}>{translate(locale, 'summary.subscriptionsHeading')}</Heading>
            {subscriptionRows.length === 0 ? (
              <div>{translate(locale, 'summary.subscriptionsEmpty')}</div>
            ) : (
              <DataTable
                aria-label={translate(locale, 'summary.subscriptionsHeading')}
                columns={subscriptionColumns}
                rows={subscriptionRows}
                density="compact"
              />
            )}
          </section>

          <section className="support-panel">
            <Heading level={2}>{translate(locale, 'summary.sessionsDevicesHeading')}</Heading>
            <div>{translate(locale, 'summary.sessionsDevicesNotIncluded')}</div>
          </section>
        </>
      )}
    </section>
  );
}
