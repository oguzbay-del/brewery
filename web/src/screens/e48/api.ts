import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type AccountDeletionView = components['schemas']['AccountDeletionView'];
type CeremonyStart = components['schemas']['CeremonyStart'];

export function getAccountDeletion(signal?: AbortSignal): Promise<AccountDeletionView | null> {
  return apiFetch('/v1/me/deletion', { signal });
}

export function requestAccountDeletion(): Promise<AccountDeletionView> {
  return apiFetch('/v1/me/deletion', { method: 'POST' });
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
