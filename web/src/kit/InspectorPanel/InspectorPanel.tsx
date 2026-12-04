import type { ReactNode } from 'react';
import { Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { Button } from '../Button/Button';
import './InspectorPanel.css';

interface InspectorPanelContent {
  title: string;
  children: ReactNode;
  mode: 'persistent' | 'sheet';
  closeLabel: string;
}

type InspectorPanelProps = InspectorPanelContent &
  (
    | { triggerLabel: string; sheet?: never }
    | {
        triggerLabel?: never;
        sheet: { isOpen: boolean; onOpenChange: (open: boolean) => void };
      }
  );

export function InspectorPanel({
  title,
  children,
  mode,
  triggerLabel,
  closeLabel,
  sheet,
}: InspectorPanelProps) {
  if (mode === 'persistent') {
    return (
      <aside className="kit-inspector-panel" aria-label={title}>
        <h2 className="kit-inspector-title">{title}</h2>
        {children}
      </aside>
    );
  }

  const overlay = (
    <ModalOverlay className="kit-inspector-overlay" isDismissable {...sheet}>
      <Modal className="kit-inspector-sheet">
        <Dialog className="kit-inspector-dialog">
          <Heading slot="title" className="kit-inspector-title">
            {title}
          </Heading>
          <div className="kit-inspector-content">{children}</div>
          <Button slot="close" variant="secondary">
            {closeLabel}
          </Button>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );

  if (sheet) return overlay;
  return (
    <DialogTrigger>
      <Button variant="secondary">{triggerLabel}</Button>
      {overlay}
    </DialogTrigger>
  );
}
