import type { ReactNode } from 'react';
import { Button, Callout, StateView } from '../../kit';
import { web06Text } from './text';

export function ApiState({
  kind,
  onRetry,
}: {
  kind: 'loading' | 'error' | 'empty';
  onRetry?: () => void;
}) {
  const strings = web06Text();
  if (kind === 'loading') return <StateView kind="loading" title={strings.loading} />;
  if (kind === 'empty') return <StateView kind="empty" title={strings.empty} />;
  return (
    <Callout
      tone="error"
      title={strings.loadError}
      action={
        onRetry && (
          <Button variant="secondary" type="button" onClick={onRetry}>
            {strings.retry}
          </Button>
        )
      }
    />
  );
}

export function FormError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="web06-error">
      {children}
    </p>
  );
}

/** Another write came first: the draft stays until the user decides. */
export function StaleNotice({
  busy,
  ready,
  removed = [],
  onLoad,
  onSaveAgain,
  onRetry,
}: {
  busy: boolean;
  /** The new record was read. */
  ready: boolean;
  /** Names of the stored shifts that the draft does not hold; a save on the new version removes them. */
  removed?: string[];
  onLoad: () => void;
  onSaveAgain: () => void;
  onRetry: () => void;
}) {
  const strings = web06Text();
  return (
    <div>
      <FormError>{strings.changedElsewhere}</FormError>
      {ready && <p>{strings.saveAgainReplaces}</p>}
      {ready && removed.length > 0 && (
        <p>{strings.shiftsRemoved.replace('{names}', () => removed.join(', '))}</p>
      )}
      <div className="web06-actions">
        {ready ? (
          <>
            <Button variant="secondary" isDisabled={busy} onPress={onLoad}>
              {strings.loadCurrent}
            </Button>
            <Button variant="secondary" isDisabled={busy} onPress={onSaveAgain}>
              {strings.saveAgain}
            </Button>
          </>
        ) : (
          <Button variant="secondary" isDisabled={busy} onPress={onRetry}>
            {strings.retry}
          </Button>
        )}
      </div>
    </div>
  );
}
