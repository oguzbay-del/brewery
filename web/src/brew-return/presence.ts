import { useSyncExternalStore } from 'react';

// The batch whose brew day is on the screen now. The return strip hides for that batch.
let openBatchId: string | null = null;
const listeners = new Set<() => void>();

export function setOpenBrewDay(batchId: string | null): void {
  if (openBatchId === batchId) return;
  openBatchId = batchId;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOpenBrewDay(): string | null {
  return useSyncExternalStore(subscribe, () => openBatchId);
}
