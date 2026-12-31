import { useState } from 'react';
import { Button, DataTable, StateView, TextField } from '../kit';
import type { DataTableColumn } from '../kit';
import { Heading } from '../kit/Elements/Elements';
import { searchWorkspaces, type WorkspaceSearchResult } from './api';
import { translate, type Locale } from './catalog';
import { describeSupportError } from './errorState';
import { formatTimestamp } from './format';
import { parseRequestNumber } from './forms';

interface SearchScreenProps {
  locale: Locale;
  onSelect: (workspaceId: string) => void;
  onOpenRequest?: (number: number) => void;
}

type ResultRow = WorkspaceSearchResult & { id: string };

export function SearchScreen({ locale, onSelect, onOpenRequest }: SearchScreenProps) {
  const [query, setQuery] = useState('');
  const [validation, setValidation] = useState<string | null>(null);
  const [results, setResults] = useState<ResultRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [requestNumber, setRequestNumber] = useState('');
  const [numberValidation, setNumberValidation] = useState<string | null>(null);

  const runSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed) {
      setValidation(translate(locale, 'validation.queryRequired'));
      return;
    }
    if (Array.from(trimmed).length > 100) {
      setValidation(translate(locale, 'validation.queryTooLong'));
      return;
    }
    setValidation(null);
    setError(null);
    setLoading(true);
    try {
      const found = await searchWorkspaces(trimmed);
      setResults(found.map((item) => ({ ...item, id: item.workspace_id })));
    } catch (caught) {
      setResults(null);
      setError(caught);
    } finally {
      setLoading(false);
    }
  };

  const openRequest = () => {
    if (!onOpenRequest) return;
    const parsed = parseRequestNumber(requestNumber);
    if (!parsed.ok) {
      setNumberValidation(translate(locale, parsed.key));
      return;
    }
    setNumberValidation(null);
    onOpenRequest(parsed.number);
  };

  const columns: DataTableColumn<ResultRow>[] = [
    {
      id: 'pseudonym',
      header: translate(locale, 'search.pseudonym'),
      isRowHeader: true,
      render: (row) => row.pseudonym,
    },
    {
      id: 'workspace_id',
      header: translate(locale, 'search.workspaceId'),
      render: (row) => row.workspace_id,
    },
    {
      id: 'mode',
      header: translate(locale, 'search.mode'),
      render: (row) => row.mode,
    },
    {
      id: 'region',
      header: translate(locale, 'search.region'),
      render: (row) => row.region,
    },
    {
      id: 'created_at',
      header: translate(locale, 'search.createdAt'),
      render: (row) => formatTimestamp(row.created_at, locale),
    },
    {
      id: 'open',
      header: '',
      render: (row) => (
        <Button size="sm" variant="secondary" onPress={() => onSelect(row.workspace_id)}>
          {translate(locale, 'search.openSummary')}
        </Button>
      ),
    },
  ];

  const errorCopy = error === null ? null : describeSupportError(error, locale);

  return (
    <section className="support-panel">
      <div>
        <Heading level={1}>{translate(locale, 'search.title')}</Heading>
        <p>{translate(locale, 'search.description')}</p>
      </div>

      <div className="support-field-row">
        <TextField
          label={translate(locale, 'search.queryLabel')}
          placeholder={translate(locale, 'search.queryPlaceholder')}
          value={query}
          onChange={(value) => {
            setQuery(value);
            setValidation(null);
          }}
          errorMessage={validation ?? undefined}
        />
        <Button onPress={() => void runSearch()} aria-busy={loading}>
          {translate(locale, 'search.submit')}
        </Button>
      </div>

      {onOpenRequest && (
        <div className="support-section">
          <Heading level={2}>{translate(locale, 'request.title')}</Heading>
          <p>{translate(locale, 'request.reasonNotice')}</p>
          <div className="support-field-row">
            <TextField
              label={translate(locale, 'request.numberLabel')}
              value={requestNumber}
              onChange={(value) => {
                setRequestNumber(value);
                setNumberValidation(null);
              }}
              errorMessage={numberValidation ?? undefined}
            />
            <Button variant="secondary" onPress={openRequest}>
              {translate(locale, 'request.open')}
            </Button>
          </div>
        </div>
      )}

      {loading && <StateView kind="loading" title={translate(locale, 'search.loading')} />}

      {errorCopy && (
        <StateView
          kind="error"
          title={errorCopy.title}
          description={errorCopy.description}
          action={
            errorCopy.retryable ? (
              <Button variant="secondary" onPress={() => void runSearch()}>
                {translate(locale, 'common.retry')}
              </Button>
            ) : undefined
          }
        />
      )}

      {!loading && !errorCopy && results !== null && results.length === 0 && (
        <StateView
          kind="empty"
          title={translate(locale, 'search.emptyTitle')}
          description={translate(locale, 'search.emptyDescription')}
        />
      )}

      {!loading && !errorCopy && results !== null && results.length > 0 && (
        <DataTable
          aria-label={translate(locale, 'search.resultsLabel')}
          columns={columns}
          rows={results}
          density="compact"
        />
      )}
    </section>
  );
}
