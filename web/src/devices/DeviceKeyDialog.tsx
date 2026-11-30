import { useEffect, useRef, useState } from 'react';
import type { DeviceKey } from './api';
import type { DevicesText } from './text';
import './devices.css';

export interface DeviceKeyDialogProps {
  deviceKey: DeviceKey;
  text: DevicesText;
  onClose: () => void;
}

type CopyState = 'idle' | 'copied' | 'failed';

export default function DeviceKeyDialog({ deviceKey, text, onClose }: DeviceKeyDialogProps) {
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const copyKey = async () => {
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
    if (!clipboard || typeof clipboard.writeText !== 'function') {
      setCopyState('failed');
      return;
    }
    try {
      await clipboard.writeText(deviceKey.key);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  return (
    <div className="devices-dialog__backdrop">
      <div
        className="devices-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="devices-key-dialog-title"
      >
        <h2 id="devices-key-dialog-title" className="devices-dialog__title">
          {text.keyDialogTitle}
        </h2>
        <p className="devices-dialog__body">{text.keyDialogBody(deviceKey.deviceName ?? '')}</p>
        <p className="devices-dialog__warning" role="alert">
          {text.keyWarning}
        </p>
        <div className="devices-dialog__key-row">
          <input
            className="devices-dialog__key"
            type="text"
            readOnly
            value={deviceKey.key}
            aria-label={text.keyDialogTitle}
            onFocus={(event) => event.currentTarget.select()}
          />
          <button type="button" className="devices-button" onClick={() => void copyKey()}>
            {copyState === 'copied' ? text.keyCopied : text.keyCopy}
          </button>
        </div>
        {copyState === 'failed' ? (
          <p className="devices-dialog__error" role="status">
            {text.keyCopyFailed}
          </p>
        ) : null}
        <div className="devices-dialog__actions">
          <button
            ref={closeRef}
            type="button"
            className="devices-button devices-button--primary"
            onClick={onClose}
          >
            {text.keyClose}
          </button>
        </div>
      </div>
    </div>
  );
}
