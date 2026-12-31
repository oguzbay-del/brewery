import { apiUrl } from '../api/client';

export type SignInProvider = 'apple' | 'google';

/**
 * `auth_web_start`: the address that starts the Apple or Google redirect flow. The browser
 * must open it as a page; the server answers 303 to the provider. `returnHash` is the page
 * that opens after sign-in.
 */
export function providerSignInUrl(provider: SignInProvider, returnHash: string): string {
  const query = new URLSearchParams({ return_to: `/${returnHash}`, remember: 'true' });
  return apiUrl(`/v1/auth/${provider}/start?${query.toString()}`);
}
