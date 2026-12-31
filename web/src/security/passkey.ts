import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

type CeremonyStart = components['schemas']['CeremonyStart'];

interface CreationParser {
  parseCreationOptionsFromJSON(options: unknown): PublicKeyCredentialCreationOptions;
}

/** Whether this browser can create a passkey from the JSON options of the server. */
export function canRegisterPasskey(): boolean {
  return (
    typeof PublicKeyCredential !== 'undefined' &&
    'parseCreationOptionsFromJSON' in PublicKeyCredential
  );
}

/** Creates a passkey with the authenticator. The server checks the answer and stores it. */
export async function registerPasskey(name: string): Promise<void> {
  const start = await apiFetch<CeremonyStart>('/v1/me/passkeys/registration/start', {
    method: 'POST',
  });
  const options = (start.options as unknown as { publicKey: unknown }).publicKey;
  const publicKey = (PublicKeyCredential as unknown as CreationParser).parseCreationOptionsFromJSON(
    options,
  );
  const credential = (await navigator.credentials.create({
    publicKey,
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error('passkey_cancelled');
  await apiFetch('/v1/me/passkeys/registration/finish', {
    method: 'POST',
    body: {
      challenge_id: start.challenge_id,
      credential: credential.toJSON(),
      name: name || null,
    },
  });
}
