import { useState } from 'react';
import { Button, Callout, StateView, TextField } from '../kit';
import { Detail, DescList, Heading, Term } from '../kit/Elements/Elements';
import { getWorkspaceSummary, type WorkspaceSummary } from './api';
import { translate, type Locale } from './catalog';
import { describeSupportError } from './errorState';
import { formatTimestamp } from './format';
import { validateReason } from './forms';

interface SummaryScreenProps {
  locale: Locale;
  workspaceId: string;
  onBack: () => void;
}

export function SummaryScreen({ locale, workspaceId, onBack }: SummaryScreenProps) {
  const [reason, setReason] = useState('');
  const [summary, setSummary] = useState<WorkspaceSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);

  const load = async () => {
    const problem = validateReason(reason, locale);
    if (problem) {
      setReasonError(problem);
      return;
    }
    setReasonError(null);
    setError(null);
    setLoading(true);
    try {
      const found = await getWorkspaceSummary(workspaceId, reason.trim());
      setSummary(found);
    } catch (caught) {
      setSummary(null);
      setError(caught);
    } finally {
      setLoading(false);
    }
  };

  const errorCopy = error === null ? null : describeSupportError(error, locale);

  return (
    <section className="support-panel">
      <div className="support-header">
        <Heading level={1}>{translate(locale, 'summary.title')}</Heading>
        <Button variant="secondary" onPress={onBack}>
          {translate(locale, 'common.back')}
        </Button>
      </div>
      {!summary && (
        <div className="support-field-row">
          <TextField
            label={translate(locale, 'common.reasonLabel')}
            placeholder={translate(locale, 'common.reasonPlaceholder')}
            value={reason}
            onChange={(value) => {
              setReason(value);
              setReasonError(null);
            }}
            errorMessage={reasonError ?? undefined}
          />
          <Button onPress={() => void load()} aria-busy={loading}>
            {translate(locale, 'summary.load')}
          </Button>
        </div>
      )}
      {loading && <StateView kind="loading" title={translate(locale, 'summary.loading')} />}
      {errorCopy && (
        <StateView
          kind="error"
          title={errorCopy.title}
          description={errorCopy.description}
          action={
            errorCopy.retryable ? (
              <Button variant="secondary" onPress={() => void load()}>
                {translate(locale, 'common.retry')}
              </Button>
            ) : undefined
          }
        />
      )}
      {summary && (
        <>
          <Callout tone="info" title={translate(locale, 'summary.grantLabel')}>
            {summary.grant_active
              ? translate(locale, 'summary.grantYes')
              : translate(locale, 'summary.grantNo')}
          </Callout>
          <DescList>
            <Term>{translate(locale, 'summary.nameLabel')}</Term>
            <Detail>{summary.workspace.name}</Detail>
            <Term>{translate(locale, 'summary.idLabel')}</Term>
            <Detail>{summary.workspace.id}</Detail>
            <Term>{translate(locale, 'summary.modeLabel')}</Term>
            <Detail>{summary.workspace.mode}</Detail>
            <Term>{translate(locale, 'summary.regionLabel')}</Term>
            <Detail>{summary.workspace.region}</Detail>
            <Term>{translate(locale, 'summary.countryLabel')}</Term>
            <Detail>{summary.workspace.country}</Detail>
            <Term>{translate(locale, 'summary.createdAtLabel')}</Term>
            <Detail>{formatTimestamp(summary.workspace.created_at, locale)}</Detail>
            <Term>{translate(locale, 'summary.membersLabel')}</Term>
            <Detail>{summary.members}</Detail>
            <Term>{translate(locale, 'summary.openRequestsLabel')}</Term>
            <Detail>{summary.open_requests}</Detail>
          </DescList>
        </>
      )}
    </section>
  );
}
