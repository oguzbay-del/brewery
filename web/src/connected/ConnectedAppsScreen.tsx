import { useCallback, useEffect, useState } from 'react';
import {
  listConnectedApps,
  removeConnectedApp,
  type ConnectedApp,
  type ConnectedApps,
} from './api';
import './connected.css';

export interface ConnectedAppsLabels {
  title: string;
  loading: string;
  loadError: string;
  retry: string;
  empty: string;
  appName: string;
  workspace: string;
  scopes: string;
  lastUsed: string;
  neverUsed: string;
  remove: string;
  confirm: string;
  cancel: string;
  removing: string;
  removeError: string;
}

export interface ConnectedAppsScreenProps {
  labels: ConnectedAppsLabels;
  locale: string;
}

type ConnectedAppsPayload = ConnectedApps | ConnectedApp[];

type ConnectedAppFields = {
  grant_id?: string;
  id?: string;
  client_name?: string;
  workspace_name?: string;
  scopes?: unknown;
  last_used_at?: unknown;
};

function appFields(app: ConnectedApp): ConnectedAppFields {
  return app as unknown as ConnectedAppFields;
}

function getGrantId(app: ConnectedApp): string {
  const fields = appFields(app);
  return String(fields.grant_id ?? fields.id ?? '');
}

function getApps(payload: ConnectedAppsPayload): ConnectedApp[] {
  if (Array.isArray(payload)) {
    return payload;
  }

  const value = payload as unknown as {
    items?: ConnectedApp[];
    apps?: ConnectedApp[];
    connected_apps?: ConnectedApp[];
    data?: ConnectedApp[];
    grants?: ConnectedApp[];
  };

  return value.items ?? value.apps ?? value.connected_apps ?? value.data ?? value.grants ?? [];
}

function formatScopes(scopes: unknown): string {
  if (scopes == null) {
    return '';
  }

  if (Array.isArray(scopes)) {
    return scopes.map((scope) => String(scope)).join(', ');
  }

  return String(scopes);
}

function formatLastUsed(value: unknown, locale: string): string | null {
  if (value == null || value === '') {
    return null;
  }

  const text = String(value);
  const date = new Date(text);

  if (Number.isNaN(date.getTime())) {
    return text;
  }

  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function ConnectedAppsScreen({ labels, locale }: ConnectedAppsScreenProps) {
  const [loading, setLoading] = useState(true);
  const [apps, setApps] = useState<ConnectedApp[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const loadApps = useCallback(
    (signal?: AbortSignal) => {
      void listConnectedApps(signal)
        .then((payload) => {
          if (signal?.aborted) {
            return;
          }

          setApps(getApps(payload));
          setError(null);
          setLoading(false);
        })
        .catch((cause: unknown) => {
          if (signal?.aborted) {
            return;
          }

          if (cause instanceof Error && cause.name === 'AbortError') {
            return;
          }

          setError(labels.loadError);
          setLoading(false);
        });
    },
    [labels.loadError],
  );

  useEffect(() => {
    const controller = new AbortController();

    loadApps(controller.signal);

    return () => {
      controller.abort();
    };
  }, [loadApps]);

  const handleRetry = () => {
    setLoading(true);
    setError(null);
    loadApps();
  };

  const handleStartRemove = (grantId: string) => {
    setConfirmingId(grantId);
    setActionError(null);
  };

  const handleCancelRemove = () => {
    setConfirmingId(null);
  };

  const handleConfirmRemove = async (grantId: string) => {
    setRemovingId(grantId);
    setActionError(null);

    try {
      await removeConnectedApp(grantId);
      setApps((current) => current.filter((app) => getGrantId(app) !== grantId));
      setConfirmingId(null);
    } catch {
      setActionError(labels.removeError);
      setConfirmingId(null);
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <section className="connected-apps" aria-labelledby="connected-apps-title">
      <h1 className="connected-apps__title" id="connected-apps-title">
        {labels.title}
      </h1>

      {actionError ? (
        <p className="connected-apps__error" role="alert">
          {actionError}
        </p>
      ) : null}

      {loading ? (
        <p className="connected-apps__status" role="status">
          {labels.loading}
        </p>
      ) : null}

      {!loading && error ? (
        <div className="connected-apps__state">
          <p className="connected-apps__error" role="alert">
            {error}
          </p>
          <button className="connected-apps__button" type="button" onClick={handleRetry}>
            {labels.retry}
          </button>
        </div>
      ) : null}

      {!loading && !error && apps.length === 0 ? (
        <p className="connected-apps__empty">{labels.empty}</p>
      ) : null}

      {!loading && !error && apps.length > 0 ? (
        <table className="connected-apps__table">
          <thead>
            <tr>
              <th scope="col">{labels.appName}</th>
              <th scope="col">{labels.workspace}</th>
              <th scope="col">{labels.scopes}</th>
              <th scope="col">{labels.lastUsed}</th>
              <th scope="col">
                <span className="connected-apps__visually-hidden">{labels.remove}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {apps.map((app) => {
              const fields = appFields(app);
              const grantId = getGrantId(app);
              const lastUsed = formatLastUsed(fields.last_used_at, locale);
              const isConfirming = confirmingId === grantId;
              const isRemoving = removingId === grantId;

              return (
                <tr key={grantId}>
                  <td>{fields.client_name ?? ''}</td>
                  <td>{fields.workspace_name ?? ''}</td>
                  <td>{formatScopes(fields.scopes)}</td>
                  <td>{lastUsed ?? labels.neverUsed}</td>
                  <td>
                    <div className="connected-apps__actions">
                      {isConfirming ? (
                        <>
                          <button
                            className="connected-apps__button connected-apps__button--danger"
                            type="button"
                            disabled={isRemoving}
                            onClick={() => {
                              void handleConfirmRemove(grantId);
                            }}
                          >
                            {isRemoving ? labels.removing : labels.confirm}
                          </button>
                          <button
                            className="connected-apps__button"
                            type="button"
                            disabled={isRemoving}
                            onClick={handleCancelRemove}
                          >
                            {labels.cancel}
                          </button>
                        </>
                      ) : (
                        <button
                          className="connected-apps__button"
                          type="button"
                          onClick={() => handleStartRemove(grantId)}
                        >
                          {labels.remove}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}
