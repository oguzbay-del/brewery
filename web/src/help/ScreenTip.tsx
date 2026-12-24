import { useState } from 'react';

import { Button, Callout } from '../kit';
import { tipText, type TipId } from './text';

const key = (id: TipId) => `demleme.tip.${id}.closed`;

function isClosed(id: TipId): boolean {
  try {
    return globalThis.localStorage?.getItem(key(id)) === '1';
  } catch {
    // Storage can be disabled by browser privacy settings.
    return false;
  }
}

/** A short tip on a screen that is hard to use. The user closes it one time in this browser. */
export function ScreenTip({ id }: { id: TipId }) {
  const [closed, setClosed] = useState(() => isClosed(id));
  if (closed) return null;
  const text = tipText();

  const close = () => {
    setClosed(true);
    try {
      globalThis.localStorage?.setItem(key(id), '1');
    } catch {
      // The tip stays closed until the screen loads again.
    }
  };

  return (
    <Callout
      tone="info"
      title={text.title}
      action={
        <Button variant="secondary" onPress={close}>
          {text.close}
        </Button>
      }
    >
      {text.tips[id]}
    </Callout>
  );
}
