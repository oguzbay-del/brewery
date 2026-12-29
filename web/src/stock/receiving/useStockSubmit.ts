import { useEffect, useRef, useState } from 'react';
import { ApiError, type ApiFieldIssue } from '../../api/errors';
import type { StockMovementResult } from './api';

export type SubmitState =
  | 'idle'
  | 'submitting'
  | 'error'
  | 'validation'
  | 'invalidQuantity'
  | 'conflict'
  | 'alreadyCommitted'
  | 'staleWorkspace'
  | 'denied'
  | 'readOnly'
  | 'success';

interface Intent<T> {
  signature: string;
  body: T;
  key: string;
}

export interface StockSubmit<T> {
  state: SubmitState;
  issues: ApiFieldIssue[];
  invalidQuantity: boolean;
  result: StockMovementResult | null;
  /** Sends the body that `readBody` returns. `null` means that the quantity is not valid. */
  submit: (readBody: () => T | null) => Promise<void>;
  /** Clears the input errors after the user edits a field. The intent key stays. */
  changed: () => void;
  /** Starts a new operation: the next submit gets a new intent key. */
  reset: () => void;
}

/**
 * Submit flow of one stock write. One intent has one idempotency key. The key stays the same
 * until the server confirms that it rejected the input, or until `reset`. A new key after an
 * unclear result (for example a network error) can make a second stock movement.
 */
export function useStockSubmit<T>(
  send: (body: T, idempotencyKey: string) => Promise<StockMovementResult>,
  onSaved: (result: StockMovementResult) => void,
): StockSubmit<T> {
  const [state, setState] = useState<SubmitState>('idle');
  const [issues, setIssues] = useState<ApiFieldIssue[]>([]);
  const [invalidQuantity, setInvalidQuantity] = useState(false);
  const [result, setResult] = useState<StockMovementResult | null>(null);
  const intent = useRef<Intent<T> | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function submit(readBody: () => T | null): Promise<void> {
    if (inFlight.current || submitBlocked(state)) return;
    const body = readBody();
    if (body === null) {
      setInvalidQuantity(true);
      setState('invalidQuantity');
      return;
    }

    const currentIntent = getIntent(intent, body);
    if (!currentIntent) {
      setState('alreadyCommitted');
      return;
    }
    inFlight.current = true;
    setState('submitting');
    setIssues([]);
    setInvalidQuantity(false);
    let saved: StockMovementResult;
    try {
      saved = await send(currentIntent.body, currentIntent.key);
    } catch (error) {
      inFlight.current = false;
      if (!mounted.current) return;
      if (isConfirmedValidationRejection(error)) intent.current = null;
      setIssues(error instanceof ApiError ? error.errors : []);
      setState(submitError(error));
      return;
    }
    inFlight.current = false;
    if (!mounted.current) return;
    setResult(saved);
    setState('success');
    onSaved(saved);
  }

  function changed(): void {
    if (state === 'validation' || state === 'invalidQuantity') setState('idle');
    setIssues([]);
    setInvalidQuantity(false);
  }

  function reset(): void {
    intent.current = null;
    setResult(null);
    setIssues([]);
    setInvalidQuantity(false);
    setState('idle');
  }

  return { state, issues, invalidQuantity, result, submit, changed, reset };
}

export function submitBlocked(state: SubmitState): boolean {
  return (
    state === 'submitting' ||
    state === 'success' ||
    state === 'alreadyCommitted' ||
    state === 'staleWorkspace' ||
    state === 'denied' ||
    state === 'readOnly'
  );
}

function getIntent<T>(ref: { current: Intent<T> | null }, body: T): Intent<T> | null {
  const signature = JSON.stringify(body);
  if (ref.current === null) {
    ref.current = { signature, body, key: crypto.randomUUID() };
  }
  if (ref.current.signature !== signature) return null;
  return ref.current;
}

function submitError(
  error: unknown,
): Extract<
  SubmitState,
  | 'error'
  | 'validation'
  | 'conflict'
  | 'alreadyCommitted'
  | 'staleWorkspace'
  | 'denied'
  | 'readOnly'
> {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return error.code === 'entitlement_required' ? 'readOnly' : 'denied';
    }
    if (error.status === 422 && String(error.code) === 'validation_failed') return 'validation';
    if (error.status === 422 && String(error.code) === 'idempotency_mismatch') {
      return 'alreadyCommitted';
    }
    if (
      error.status === 409 &&
      error.errors.some(
        (issue) => issue.field === 'Idempotency-Key' && issue.code === 'work_already_committed',
      )
    ) {
      return 'alreadyCommitted';
    }
    if (error.status === 404 || error.status === 410 || error.status === 412) {
      return 'staleWorkspace';
    }
    if (error.status === 409) return 'conflict';
  }
  return 'error';
}

function isConfirmedValidationRejection(error: unknown): boolean {
  return error instanceof ApiError && error.status === 422 && error.code === 'validation_failed';
}
