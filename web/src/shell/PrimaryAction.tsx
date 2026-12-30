import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { TextLink } from '../kit/Elements/Elements';

/** `undefined`: there is no shell. `null`: the shell has not mounted its slot yet. */
const PrimaryActionSlot = createContext<HTMLElement | null | undefined>(undefined);

export function PrimaryActionProvider({
  slot,
  children,
}: {
  slot: HTMLElement | null;
  children: ReactNode;
}) {
  return <PrimaryActionSlot.Provider value={slot}>{children}</PrimaryActionSlot.Provider>;
}

/**
 * The one primary action of a page: a link to another screen. It shows in the top bar of the
 * shell, and at its own place when the page has no shell around it. Use it one time on a page. The
 * submit button of a form stays in the form.
 */
export function PrimaryAction({ href, children }: { href: string; children: ReactNode }) {
  const slot = useContext(PrimaryActionSlot);
  if (slot === null) return null;
  const link = (
    <TextLink className="kit-button" data-variant="primary" href={href}>
      {children}
    </TextLink>
  );
  return slot ? createPortal(link, slot) : link;
}
