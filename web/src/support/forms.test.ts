import { describe, expect, it } from 'vitest';
import {
  CORRECTION_KINDS,
  toCorrectionInput,
  validateCorrection,
  validateDeviceRotate,
  validateEmergencyApprove,
  validateEmergencyOpen,
  validateReason,
  validateSessionRevoke,
} from './forms';

const NOW = Date.UTC(2026, 0, 1, 12, 0, 0);

describe('support forms', () => {
  it('requires a reason of at most 500 characters', () => {
    expect(validateReason('   ')?.key).toBe('validation.reasonRequired');
    expect(validateReason('a'.repeat(501))?.key).toBe('validation.reasonTooLong');
    expect(validateReason('a'.repeat(500))).toBeNull();
  });

  it('validates a deletion request by member id and the other kinds by date', () => {
    expect(
      validateCorrection(
        { kind: 'deletion_request', reason: 'asked', validUntil: '', userId: ' ' },
        NOW,
      )?.key,
    ).toBe('validation.userIdRequired');
    expect(
      validateCorrection(
        { kind: 'entitlement_grant', reason: 'asked', validUntil: 'not a date', userId: '' },
        NOW,
      )?.key,
    ).toBe('validation.validUntilInvalid');
    expect(
      validateCorrection(
        {
          kind: 'entitlement_grant',
          reason: 'asked',
          validUntil: '2000-01-01T00:00:00Z',
          userId: '',
        },
        NOW,
      )?.key,
    ).toBe('validation.validUntilFuture');
    expect(
      validateCorrection(
        { kind: 'subscription_reverify', reason: 'asked', validUntil: '', userId: '' },
        NOW,
      ),
    ).toBeNull();
  });

  it('builds the correction input for the API', () => {
    expect(
      toCorrectionInput({
        kind: 'deletion_request',
        reason: ' asked ',
        validUntil: '',
        userId: ' user-1 ',
      }),
    ).toEqual({ kind: 'deletion_request', reason: 'asked', user_id: 'user-1' });
    const dated = toCorrectionInput({
      kind: 'entitlement_grant',
      reason: 'asked',
      validUntil: '2030-01-01T00:00:00Z',
      userId: '',
    });
    expect(dated).toEqual({
      kind: 'entitlement_grant',
      reason: 'asked',
      valid_until: '2030-01-01T00:00:00.000Z',
    });
    expect(
      toCorrectionInput({
        kind: 'entitlement_revoke',
        reason: 'asked',
        validUntil: '',
        userId: '',
      }),
    ).toEqual({ kind: 'entitlement_revoke', reason: 'asked' });
  });

  it('needs an id for sessions, devices and the second approval', () => {
    expect(validateSessionRevoke('', 'why')?.key).toBe('validation.userIdRequired');
    expect(validateSessionRevoke('u', 'why')).toBeNull();
    expect(validateDeviceRotate('', 'why')?.key).toBe('validation.deviceIdRequired');
    expect(validateDeviceRotate('d', 'why')).toBeNull();
    expect(validateEmergencyApprove('', 'why')?.key).toBe('validation.requestIdRequired');
    expect(validateEmergencyApprove('e', 'why')).toBeNull();
    expect(validateEmergencyOpen('')).not.toBeNull();
    expect(validateEmergencyOpen('why')).toBeNull();
  });

  it('covers every correction kind once', () => {
    expect(new Set(CORRECTION_KINDS).size).toBe(CORRECTION_KINDS.length);
    expect(CORRECTION_KINDS).toContain('subscription_reverify');
  });
});
