import { useEffect, useState } from 'react';
import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';
import { useModuleAccess } from '../modules/ModulesProvider';

type Batch = components['schemas']['Batch'];
type Vessel = components['schemas']['Vessel'];

export interface PairingTarget {
  id: string;
  name: string;
  /** False for a closed batch: the server refuses a new pairing with it. */
  open: boolean;
}

export type PairingTargets =
  | { kind: 'loading' }
  | { kind: 'error'; retry: () => void }
  | { kind: 'ready'; batches: PairingTarget[]; vessels: PairingTarget[] };

/** Reads each page of a workspace list. */
async function listAll<T>(path: string, signal: AbortSignal): Promise<T[]> {
  const items: T[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ limit: '200' });
    if (cursor !== null) query.set('cursor', cursor);
    const page: { items: T[]; next_cursor?: string | null } = await apiFetch(`${path}?${query}`, {
      signal,
    });
    items.push(...page.items);
    cursor = page.next_cursor ?? null;
    if (cursor !== null && seen.has(cursor)) throw new Error('Invalid cursor');
    if (cursor !== null) seen.add(cursor);
  } while (cursor !== null);
  return items;
}

/** The batches and tanks that a device can pair with. Tanks belong to the production module. */
export function usePairingTargets(workspaceId: string, enabled: boolean): PairingTargets {
  const production = useModuleAccess('production');
  const [state, setState] = useState<PairingTargets>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const ready = enabled && production !== 'loading';
  const withTanks = production !== 'off';

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const { signal } = controller;
    const base = `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
    Promise.all([
      listAll<Batch>(`${base}/batches`, signal),
      withTanks ? listAll<Vessel>(`${base}/vessels`, signal) : [],
    ]).then(
      ([batches, vessels]) => {
        if (signal.aborted) return;
        setState({
          kind: 'ready',
          batches: batches.map((batch) => ({
            id: batch.id,
            name: `${batch.name} (${batch.code})`,
            open: batch.stage !== 'completed' && batch.stage !== 'cancelled',
          })),
          vessels: vessels.map((vessel) => ({
            id: vessel.id,
            name: vessel.name || vessel.code || vessel.id,
            open: true,
          })),
        });
      },
      () => {
        if (signal.aborted) return;
        setState({
          kind: 'error',
          retry: () => {
            setState({ kind: 'loading' });
            setAttempt((value) => value + 1);
          },
        });
      },
    );
    return () => controller.abort();
  }, [workspaceId, ready, withTanks, attempt]);

  return state;
}
