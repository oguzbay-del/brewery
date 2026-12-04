import { Tooltip as AriaTooltip, TooltipTrigger } from 'react-aria-components';
import type { ReactNode } from 'react';
import './Tooltip.css';

export interface TooltipProps {
  /** One focusable element. The tooltip never holds the only copy of information. */
  children: ReactNode;
  content: string;
  delay?: number;
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
}

export function Tooltip({ children, content, delay = 500, isOpen, onOpenChange }: TooltipProps) {
  return (
    <TooltipTrigger delay={delay} isOpen={isOpen} onOpenChange={onOpenChange}>
      {children}
      <AriaTooltip className="kit-tooltip" offset={8}>
        {content}
      </AriaTooltip>
    </TooltipTrigger>
  );
}
