import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { ApiError } from '../api/errors';
import { apiFetch, setCsrfToken } from '../api/client';

export type EmailStartRequest = components['schemas']['EmailStartRequest'];
export type EmailStartResponse = components['schemas']['EmailStartResponse'];
export type EmailVerifyRequest = components['schemas']['EmailVerifyRequest'];
export type LoginResponse = components['schemas']['LoginResponse'];
export type IdentitySummary = components['schemas']['IdentitySummary'];
export type IdentityList = components['schemas']['Page_IdentitySummary'];
export type LinkIdentityRequest = components['schemas']['LinkIdentityRequest'];
export type LinkResponse = components['schemas']['LinkResponse'];

export function startEmailSignIn(
  request: EmailStartRequest,
  signal?: AbortSignal,
): Promise<EmailStartResponse> {
  return apiFetch('/v1/auth/email/start', { body: request, signal });
}

export function verifyEmailSignIn(
  request: EmailVerifyRequest,
  signal?: AbortSignal,
): Promise<LoginResponse> {
  return apiFetch('/v1/auth/email/verify', { body: request, signal });
}

export function listIdentities(signal?: AbortSignal): Promise<IdentityList> {
  return apiFetch('/v1/me/identities', { signal });
}

export function linkIdentity(
  request: LinkIdentityRequest,
  signal?: AbortSignal,
): Promise<LinkResponse> {
  return apiFetch('/v1/me/identities', { body: request, signal });
}

/** `me_session_delete`: ends this session. A 401 means that it has already ended. */
export async function signOut(): Promise<void> {
  try {
    await apiFetch('/v1/me/session', { method: 'DELETE' });
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  }
  setCsrfToken(null);
}

export { listPasskeys } from '../security/api';
export type { PasskeySummary } from '../security/api';
