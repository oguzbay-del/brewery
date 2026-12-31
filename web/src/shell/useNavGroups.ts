import { useState } from 'react';
import type { NavGroup } from './navigation';

export const NAV_GROUPS_STORAGE_KEY = 'demleme.nav.groups';

/** The long groups that start closed, so that the other groups show without a scroll. */
const CLOSED_BY_DEFAULT: ReadonlySet<NavGroup['id']> = new Set(['production', 'purchasing']);

type Choices = Partial<Record<NavGroup['id'], boolean>>;

function readStored(): Choices {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(NAV_GROUPS_STORAGE_KEY) ?? '{}');
    if (typeof value !== 'object' || value === null) return {};
    return Object.fromEntries(
      Object.entries(value).filter((pair) => typeof pair[1] === 'boolean'),
    ) as Choices;
  } catch {
    return {};
  }
}

/**
 * Which sidebar groups are open. The choice of the user wins and the browser keeps it. Without
 * a choice, a long group opens only while it holds the current screen.
 */
export function useNavGroups() {
  const [choices, setChoices] = useState(readStored);
  const isOpen = (id: NavGroup['id'], holdsCurrent: boolean): boolean =>
    choices[id] ?? (holdsCurrent || !CLOSED_BY_DEFAULT.has(id));
  const setOpen = (id: NavGroup['id'], open: boolean) => {
    const next = { ...choices, [id]: open };
    setChoices(next);
    try {
      window.localStorage.setItem(NAV_GROUPS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage is blocked: the choice stays for this page only.
    }
  };
  return { isOpen, setOpen };
}
