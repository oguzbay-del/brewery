import { useState } from 'react';
import type { DeviceText } from './text';

interface Props {
  deviceKey: string;
  ingestUrl: string | null;
  strings: DeviceText;
  onClose: () => void;
}

export default function DeviceKeyDialog({ deviceKey, ingestUrl, strings, onClose }: Props) {
  const [copied, setCopied] = useState(false);

  async function copyKey() {
    await navigator.clipboard.writeText(deviceKey);
    setCopied(true);
  }

  return (
    <dialog
      open
      aria-label={strings.keyTitle}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onClose();
      }}
    >
      <h2>{strings.keyTitle}</h2>
      <p role="alert">{strings.keyWarning}</p>
      {ingestUrl && <p>{ingestUrl}</p>}
      <output>{deviceKey}</output>
      <div>
        <button type="button" onClick={() => void copyKey()}>
          {copied ? strings.copied : strings.copy}
        </button>
        <button type="button" onClick={onClose}>
          {strings.close}
        </button>
      </div>
    </dialog>
  );
}
