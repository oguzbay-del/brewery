import type { ReactNode } from 'react';
import { Callout, StateView } from '../../kit';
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
          <button type="button" onClick={onRetry}>
            {strings.retry}
          </button>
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
