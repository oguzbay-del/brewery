import { useState } from 'react';

export const SIDEBAR_STORAGE_KEY = 'demleme.sidebar';

function readStored(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'collapsed';
  } catch {
    return false;
  }
}

/** Whether the user collapsed the sidebar. The browser keeps the choice. */
export function useSidebarCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(readStored);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? 'collapsed' : 'open');
    } catch {
      // Storage is blocked: the choice stays for this page only.
    }
  };
  return [collapsed, toggle];
}
