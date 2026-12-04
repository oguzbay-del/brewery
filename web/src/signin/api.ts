import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type EmailStartRequest = components['schemas']['EmailStartRequest'];
export type EmailStartResponse = components['schemas']['EmailStartResponse'];
export type EmailVerifyRequest = components['schemas']['EmailVerifyRequest'];
export type LoginResponse = components['schemas']['LoginResponse'];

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
