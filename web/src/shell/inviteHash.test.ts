import { describe, expect, it } from 'vitest';
import { matchInviteHash } from './routes';

describe('matchInviteHash', () => {
  it('returns the decoded token for an invite hash', () => {
    expect(matchInviteHash('#/invite/abc%20123')).toBe('abc 123');
  });

  it('returns null for other hashes', () => {
    expect(matchInviteHash('#/settings/invite')).toBeNull();
    expect(matchInviteHash('#/invite/')).toBeNull();
    expect(matchInviteHash('#/invite/a/b')).toBeNull();
    expect(matchInviteHash('#/')).toBeNull();
  });

  it('returns null for a malformed escape', () => {
    expect(matchInviteHash('#/invite/%E0%A4%A')).toBeNull();
  });
});
