import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import { ApiError } from '../../api/errors';
import { newIdempotencyKey } from '../../imports/api';

export type AccountDeletionView = components['schemas']['AccountDeletionView'];
type CeremonyStart = components['schemas']['CeremonyStart'];

export function getAccountDeletion(signal?: AbortSignal): Promise<AccountDeletionView | null> {
  return apiFetch('/v1/me/deletion', { method: 'GET', signal });
}

// The server requires an Idempotency-Key on this POST (428 without it). The key is kept
// while a retry may still reach the server, so a network failure does not start a second
// deletion request. A definite client error (4xx) or a success clears it.
let pendingDeletionKey: string | null = null;

export function requestAccountDeletion(): Promise<AccountDeletionView> {
  pendingDeletionKey ??= newIdempotencyKey();
  return apiFetch<AccountDeletionView>('/v1/me/deletion', {
    method: 'POST',
    idempotencyKey: pendingDeletionKey,
  }).then(
    (view) => {
      pendingDeletionKey = null;
      return view;
    },
    (error: unknown) => {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        pendingDeletionKey = null;
      }
      throw error;
    },
  );
}

export function cancelAccountDeletion(): Promise<AccountDeletionView> {
  return apiFetch('/v1/me/deletion', { method: 'DELETE' });
}

interface PasskeyApi {
  parseRequestOptionsFromJSON(options: unknown): PublicKeyCredentialRequestOptions;
}

/** Runs the passkey second step. The server decides if the step is valid. */
export async function runStepUp(): Promise<void> {
  const start = await apiFetch<CeremonyStart>('/v1/me/step-up/start', { method: 'POST' });
  const options = (start.options as unknown as { publicKey: unknown }).publicKey;
  const publicKey = (PublicKeyCredential as unknown as PasskeyApi).parseRequestOptionsFromJSON(
    options,
  );
  const credential = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential | null;
  if (!credential) throw new Error('step_up_cancelled');
  await apiFetch('/v1/me/step-up/finish', {
    method: 'POST',
    body: { challenge_id: start.challenge_id, credential: credential.toJSON() },
  });
}
