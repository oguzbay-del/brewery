import {
  Dialog as AriaDialog,
  DialogTrigger,
  Heading,
  Modal,
  ModalOverlay,
} from 'react-aria-components';
import type { ReactNode } from 'react';
import { Button } from '../Button/Button';
import './Dialog.css';

interface DialogBaseProps {
  children: ReactNode;
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
  title: string;
  trigger: ReactNode;
}

export type DialogProps = DialogBaseProps &
  (
    | {
        cancelLabel: string;
        confirmLabel: string;
        onConfirm: () => void;
        variant: 'confirmation';
      }
    | {
        closeLabel: string;
        variant?: 'standard';
      }
  );

export function Dialog(props: DialogProps) {
  const { children, isOpen, onOpenChange, title, trigger } = props;

  return (
    <DialogTrigger isOpen={isOpen} onOpenChange={onOpenChange}>
      <Button variant="secondary">{trigger}</Button>
      <ModalOverlay className="kit-dialog-overlay" isDismissable>
        <Modal className="kit-dialog-modal">
          <AriaDialog className="kit-dialog">
            <Heading slot="title" className="kit-dialog-title">
              {title}
            </Heading>
            <div className="kit-dialog-content">{children}</div>
            <div className="kit-dialog-actions">
              {props.variant === 'confirmation' ? (
                <>
                  <Button slot="close" variant="secondary">
                    {props.cancelLabel}
                  </Button>
                  <Button slot="close" variant="destructive" onPress={props.onConfirm}>
                    {props.confirmLabel}
                  </Button>
                </>
              ) : (
                <Button slot="close" variant="secondary">
                  {props.closeLabel}
                </Button>
              )}
            </div>
          </AriaDialog>
        </Modal>
      </ModalOverlay>
    </DialogTrigger>
  );
}
