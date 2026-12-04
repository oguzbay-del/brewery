import type { ReactNode } from 'react';
import { Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { Button } from '../Button/Button';
import './InspectorPanel.css';

interface InspectorPanelProps {
  title: string;
  children: ReactNode;
  mode: 'persistent' | 'sheet';
  triggerLabel: string;
  closeLabel: string;
}

export function InspectorPanel({
  title,
  children,
  mode,
  triggerLabel,
  closeLabel,
}: InspectorPanelProps) {
  if (mode === 'persistent') {
    return (
      <aside className="kit-inspector-panel" aria-label={title}>
        <h2 className="kit-inspector-title">{title}</h2>
        {children}
      </aside>
    );
  }

  return (
    <DialogTrigger>
      <Button variant="secondary">{triggerLabel}</Button>
      <ModalOverlay className="kit-inspector-overlay" isDismissable>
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
    </DialogTrigger>
  );
}
