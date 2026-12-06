import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DeviceKeyDialog from './DeviceKeyDialog';
import type { DeviceText } from './text';

const DEVICE_KEY = 'test-device-key-123';

const strings = {
  keyTitle: 'Device key',
  keyWarning: 'This key is shown only one time.',
  copy: 'Copy',
  copied: 'Copied',
  close: 'Close',
} as unknown as DeviceText;

function RemovingHost({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(true);

  if (!open) return <p>dialog closed</p>;

  return (
    <DeviceKeyDialog
      deviceKey={DEVICE_KEY}
      ingestUrl={null}
      strings={strings}
      onClose={() => {
        onClose();
        setOpen(false);
      }}
    />
  );
}

describe('DeviceKeyDialog escape behavior', () => {
  it('calls onClose exactly once when Escape is pressed from a control inside the dialog', async () => {
    const onClose = vi.fn();

    render(
      <DeviceKeyDialog
        deviceKey={DEVICE_KEY}
        ingestUrl={null}
        strings={strings}
        onClose={onClose}
      />,
    );

    const copyButton = screen.getByRole('button', { name: strings.copy });
    copyButton.focus();
    expect(document.activeElement).toBe(copyButton);

    fireEvent.keyDown(copyButton, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('removes the key when the host closes the dialog on Escape', async () => {
    const onClose = vi.fn();

    render(<RemovingHost onClose={onClose} />);
    expect(screen.getByText(DEVICE_KEY)).toBeTruthy();

    const copy = screen.getByRole('button', { name: strings.copy });
    copy.focus();
    fireEvent.keyDown(copy, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(DEVICE_KEY)).toBeNull();
  });

  it('keeps the close button behavior', async () => {
    const onClose = vi.fn();

    render(
      <DeviceKeyDialog
        deviceKey={DEVICE_KEY}
        ingestUrl={null}
        strings={strings}
        onClose={onClose}
      />,
    );

    expect(screen.getByText(DEVICE_KEY)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: strings.close }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
