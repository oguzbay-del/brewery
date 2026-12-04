import { Dialog, DialogTrigger, Popover as AriaPopover } from 'react-aria-components';
import type { ReactNode } from 'react';
import { Button } from '../Button/Button';
import './Popover.css';

export interface PopoverProps {
  /** Visible label of the trigger button. */
  trigger: ReactNode;
  /** Accessible name of the popover dialog. */
  label: string;
  children: ReactNode;
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
}

export function Popover({ trigger, label, children, isOpen, onOpenChange }: PopoverProps) {
  return (
    <DialogTrigger isOpen={isOpen} onOpenChange={onOpenChange}>
      <Button variant="secondary">{trigger}</Button>
      <AriaPopover className="kit-popover" placement="bottom start" shouldFlip>
        <Dialog className="kit-popover-dialog" aria-label={label}>
          {children}
        </Dialog>
      </AriaPopover>
    </DialogTrigger>
  );
}
