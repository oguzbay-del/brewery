import { useCallback, useEffect, useRef, useState } from 'react';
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
type FocusTarget =
  | { type: 'cancel' }
  | { type: 'remove'; grantId: string }
  | { type: 'removed'; preferredGrantId: string | null }
  | { type: 'heading' };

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
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const removeButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const focusTargetRef = useRef<FocusTarget | null>(null);
  const removalInProgressRef = useRef(false);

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

  useEffect(() => {
    const target = focusTargetRef.current;

    if (!target) {
      return;
    }

    focusTargetRef.current = null;

    queueMicrotask(() => {
      if (target.type === 'cancel') {
        cancelButtonRef.current?.focus();
      } else if (target.type === 'heading') {
        headingRef.current?.focus();
      } else if (target.type === 'removed') {
        const preferredApp = apps.find((app) => getGrantId(app) === target.preferredGrantId);
        const focusApp = preferredApp ?? apps[0];
        const focusButton = focusApp ? removeButtonRefs.current.get(getGrantId(focusApp)) : null;

        (focusButton ?? headingRef.current)?.focus();
      } else {
        removeButtonRefs.current.get(target.grantId)?.focus();
      }
    });
  }, [apps, confirmingId]);

  const handleRetry = () => {
    setLoading(true);
    setError(null);
    loadApps();
  };

  const handleStartRemove = (grantId: string) => {
    if (removalInProgressRef.current) {
      return;
    }

    focusTargetRef.current = { type: 'cancel' };
    setConfirmingId(grantId);
    setActionError(null);
  };

  const handleCancelRemove = (grantId: string) => {
    if (removalInProgressRef.current) {
      return;
    }

    focusTargetRef.current = { type: 'remove', grantId };
    setConfirmingId(null);
  };

  const handleConfirmRemove = async (grantId: string) => {
    if (removalInProgressRef.current) {
      return;
    }

    const removedIndex = apps.findIndex((app) => getGrantId(app) === grantId);
    const preferredApp = apps[removedIndex + 1] ?? apps[removedIndex - 1];
    const preferredGrantId = preferredApp ? getGrantId(preferredApp) : null;

    removalInProgressRef.current = true;
    setRemovingId(grantId);
    setActionError(null);

    try {
      await removeConnectedApp(grantId);
      focusTargetRef.current = { type: 'removed', preferredGrantId };
      setApps((current) => current.filter((app) => getGrantId(app) !== grantId));
      setConfirmingId(null);
    } catch {
      focusTargetRef.current = { type: 'remove', grantId };
      setActionError(labels.removeError);
      setConfirmingId(null);
    } finally {
      removalInProgressRef.current = false;
      setRemovingId(null);
    }
  };

  return (
    <section className="connected-apps" aria-labelledby="connected-apps-title">
      <h2
        className="connected-apps__title"
        id="connected-apps-title"
        ref={headingRef}
        tabIndex={-1}
      >
        {labels.title}
      </h2>

      {actionError ? (
        <p className="connected-apps__error" role="alert">
          {actionError}
        </p>
      ) : null}

      {removingId ? (
        <p className="connected-apps__status" role="status" aria-live="polite">
          {labels.removing}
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
                            ref={cancelButtonRef}
                            onClick={() => handleCancelRemove(grantId)}
                          >
                            {labels.cancel}
                          </button>
                        </>
                      ) : (
                        <button
                          className="connected-apps__button"
                          type="button"
                          disabled={removingId !== null}
                          ref={(element) => {
                            if (element) {
                              removeButtonRefs.current.set(grantId, element);
                            } else {
                              removeButtonRefs.current.delete(grantId);
                            }
                          }}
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
