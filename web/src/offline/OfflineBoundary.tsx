import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { useOpenBrewDay } from '../brew-return/presence';
import { useTranslate } from '../i18n/useText';
import { Callout } from '../kit/Callout/Callout';
import { StateView } from '../kit/StateView/StateView';
import './offline.css';
import { Button } from '../kit/Button/Button';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

function subscribeHash(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

/**
 * E34: the state without a connection. The screen stays mounted under it, so typed input is not
 * lost. An open brew day stays visible, because it works with its downloaded package. A screen
 * that the user opens without a connection does not mount: its code chunk cannot load, and a
 * failed chunk stays failed until a reload.
 */
export function OfflineBoundary({ children }: { children: ReactNode }) {
  const translate = useTranslate();
  const online = useSyncExternalStore(subscribe, () => navigator.onLine);
  const brewDayOpen = useOpenBrewDay() !== null;
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash);
  const [onlineHash, setOnlineHash] = useState(online ? hash : null);
  if (online && onlineHash !== hash) setOnlineHash(hash);
  const mounted = online || hash === onlineHash;
  const covered = !online && (!brewDayOpen || !mounted);
  const [, setAttempt] = useState(0);
  const title = translate('ui.offline.title');
  const message = translate('ui.offline.message');
  return (
    <>
      {!online && !covered && <Callout tone="warning" title={title} />}
      {covered && (
        <StateView
          kind="error"
          title={title}
          description={message}
          action={
            // A new render reads the connection state again.
            <Button
              variant="secondary"
              type="button"
              className="offline-retry"
              onClick={() => setAttempt((n) => n + 1)}
            >
              {translate('ui.search.retry')}
            </Button>
          }
        />
      )}
      <div className="offline-content" hidden={covered}>
        {mounted && children}
      </div>
    </>
  );
}
