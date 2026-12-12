import { describe, expect, it, vi } from 'vitest';
import { inviteHashFromLocation, redirectInviteLink } from './inviteLink';

describe('inviteHashFromLocation', () => {
  it('maps the e-mailed invite path and token to the hash route', () => {
    expect(inviteHashFromLocation('/invite', '?token=abc123')).toBe('#/invite/abc123');
  });

  it('keeps special characters in the token encoded', () => {
    expect(inviteHashFromLocation('/invite', '?token=a%2Fb%20c')).toBe('#/invite/a%2Fb%20c');
  });

  it('returns null for other paths and for a missing token', () => {
    expect(inviteHashFromLocation('/', '?token=abc')).toBeNull();
    expect(inviteHashFromLocation('/invite', '')).toBeNull();
    expect(inviteHashFromLocation('/invite', '?token=')).toBeNull();
    expect(inviteHashFromLocation('/settings/invite', '?token=abc')).toBeNull();
    expect(inviteHashFromLocation('/app/invite', '?token=abc')).toBeNull();
  });
});

describe('redirectInviteLink', () => {
  it('replaces the invite path with the hash route', () => {
    const replaceState = vi.fn();
    const done = redirectInviteLink({ pathname: '/invite', search: '?token=t1' }, { replaceState });
    expect(done).toBe(true);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/#/invite/t1');
  });

  it('does nothing for other locations', () => {
    const replaceState = vi.fn();
    expect(redirectInviteLink({ pathname: '/', search: '' }, { replaceState })).toBe(false);
    expect(replaceState).not.toHaveBeenCalled();
  });
});
