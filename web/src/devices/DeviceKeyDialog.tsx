import { useState } from 'react';
import type { DeviceText } from './text';
import { Dialog } from '../kit/Dialog/Dialog';
import { Button } from '../kit/Button/Button';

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
    <Dialog
      title={strings.keyTitle}
      closeLabel={strings.close}
      isOpen
      // The key shows only one time: a press outside must not lose it.
      isDismissable={false}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <p role="alert">{strings.keyWarning}</p>
      {ingestUrl && <p>{ingestUrl}</p>}
      <output>{deviceKey}</output>
      <div>
        <Button variant="secondary" type="button" onClick={() => void copyKey()}>
          {copied ? strings.copied : strings.copy}
        </Button>
      </div>
    </Dialog>
  );
}
