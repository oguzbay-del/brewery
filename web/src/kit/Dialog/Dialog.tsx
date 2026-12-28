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
  trigger?: ReactNode;
  /** False: a press outside the dialog does not close it. Escape still closes it. */
  isDismissable?: boolean;
  placement?: 'center' | 'inline-start';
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
  const { children, isOpen, onOpenChange, title, trigger, placement = 'center' } = props;
  const { isDismissable = true } = props;
  const overlay = (
    <ModalOverlay
      className="kit-dialog-overlay"
      data-placement={placement}
      isDismissable={isDismissable}
      {...(trigger === undefined ? { isOpen, onOpenChange } : {})}
    >
      {/* `data-overlay`: the hidden dismiss button is outside the dialog element (UIQ geometry). */}
      <Modal className="kit-dialog-modal" data-placement={placement} data-overlay>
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
  );

  if (trigger === undefined) return overlay;
  return (
    <DialogTrigger isOpen={isOpen} onOpenChange={onOpenChange}>
      <Button variant="secondary">{trigger}</Button>
      {overlay}
    </DialogTrigger>
  );
}
