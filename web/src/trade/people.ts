import { useCallback } from 'react';
import { listMembers } from '../screens/web-06/api';
import { useLoad } from './hooks';
import type { TradeAccess, Translate } from './support';

export interface People {
  /** The active members, or none when the user may not read the member list. */
  options: { value: string; label: string }[];
  name: (userId: string | null | undefined) => string;
}

/**
 * The names of the users on a record. Only a user with `users.manage` can read the member list;
 * for the others an unknown person is "another user".
 */
export function usePeople(workspaceId: string, access: TradeAccess, t: Translate): People {
  const canRead = access.can('users.manage');
  const members = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        // The names are a help: without them the screen still works.
        canRead ? listMembers(workspaceId, signal).catch(() => []) : Promise.resolve([]),
      [workspaceId, canRead],
    ),
  );
  const rows = members.status === 'ready' ? members.data : [];
  const name: People['name'] = (userId) => {
    if (!userId) return t('ui.customer.nobody');
    if (userId === access.userId) return t('ui.customer.me');
    return rows.find((row) => row.user_id === userId)?.display_name ?? t('ui.customer.other_user');
  };
  const active = rows.filter((row) => row.status === 'active');
  const options = active.map((row) => ({ value: row.user_id, label: name(row.user_id) }));
  if (access.userId && !active.some((row) => row.user_id === access.userId)) {
    options.unshift({ value: access.userId, label: name(access.userId) });
  }
  return { options, name };
}
