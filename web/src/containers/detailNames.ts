import { useEffect, useState } from 'react';
import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';
import { listMembers } from '../screens/web-06/api';

/**
 * The names that the keg detail shows for identifiers: the lot of the last fill and the users of
 * the history. A role without the permission to read a list sees no name.
 */
export function useDetailNames(workspaceId: string, lotId: string | null | undefined) {
  const [users, setUsers] = useState<Record<string, string>>({});
  const [lot, setLot] = useState<{ id: string; code: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listMembers(workspaceId, controller.signal).then(
      (members) => {
        if (controller.signal.aborted || !members) return;
        setUsers(
          Object.fromEntries(
            members.flatMap((m) => (m.display_name ? [[m.user_id, m.display_name]] : [])),
          ),
        );
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [workspaceId]);

  useEffect(() => {
    if (!lotId) return;
    const controller = new AbortController();
    apiFetch<components['schemas']['StockLot']>(
      `/v1/workspaces/${encodeURIComponent(workspaceId)}/stock/lots/${encodeURIComponent(lotId)}`,
      { signal: controller.signal },
    ).then(
      (found) => {
        if (!controller.signal.aborted && found?.lot_code) {
          setLot({ id: lotId, code: found.lot_code });
        }
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [workspaceId, lotId]);

  return { users, lotCode: lot && lot.id === lotId ? lot.code : undefined };
}
