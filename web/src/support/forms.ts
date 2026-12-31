import type { CorrectionInput } from './api';
import type { MessageKey } from './catalog';

export type CorrectionKind =
  'entitlement_grant' | 'entitlement_revoke' | 'subscription_reverify' | 'deletion_request';

export const CORRECTION_KINDS: readonly CorrectionKind[] = [
  'entitlement_grant',
  'entitlement_revoke',
  'subscription_reverify',
  'deletion_request',
];

export type FormField = 'reason' | 'userId' | 'validUntil' | 'deviceId' | 'requestId';

export interface FormViolation {
  field: FormField;
  key: MessageKey;
}

export interface CorrectionValues {
  kind: CorrectionKind;
  reason: string;
  validUntil: string;
  userId: string;
}

const MAX_REASON = 500;

/** Every support action needs a reason (the API limit is 500 characters). */
export function validateReason(reason: string): FormViolation | null {
  const trimmed = reason.trim();
  if (trimmed.length === 0) {
    return { field: 'reason', key: 'validation.reasonRequired' };
  }
  if (Array.from(trimmed).length > MAX_REASON) {
    return { field: 'reason', key: 'validation.reasonTooLong' };
  }
  return null;
}

/** A deletion request names a member; the other kinds take an optional future end time. */
export function validateCorrection(values: CorrectionValues, nowMs: number): FormViolation | null {
  const reason = validateReason(values.reason);
  if (reason) return reason;
  if (values.kind === 'deletion_request') {
    if (values.userId.trim().length === 0) {
      return { field: 'userId', key: 'validation.userIdRequired' };
    }
    return null;
  }
  const raw = values.validUntil.trim();
  if (raw.length === 0) return null;
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) {
    return { field: 'validUntil', key: 'validation.validUntilInvalid' };
  }
  if (parsed <= nowMs) {
    return { field: 'validUntil', key: 'validation.validUntilFuture' };
  }
  return null;
}

export function toCorrectionInput(values: CorrectionValues): CorrectionInput {
  const reason = values.reason.trim();
  if (values.kind === 'deletion_request') {
    return { kind: 'deletion_request', reason, user_id: values.userId.trim() };
  }
  const raw = values.validUntil.trim();
  if (raw.length === 0) return { kind: values.kind, reason };
  return { kind: values.kind, reason, valid_until: new Date(raw).toISOString() };
}

export function validateSessionRevoke(userId: string, reason: string): FormViolation | null {
  const invalid = validateReason(reason);
  if (invalid) return invalid;
  if (userId.trim().length === 0) {
    return { field: 'userId', key: 'validation.userIdRequired' };
  }
  return null;
}

export function validateDeviceRotate(deviceId: string, reason: string): FormViolation | null {
  const invalid = validateReason(reason);
  if (invalid) return invalid;
  if (deviceId.trim().length === 0) {
    return { field: 'deviceId', key: 'validation.deviceIdRequired' };
  }
  return null;
}

export function validateEmergencyOpen(reason: string): FormViolation | null {
  return validateReason(reason);
}

export function validateEmergencyApprove(requestId: string, reason: string): FormViolation | null {
  const invalid = validateReason(reason);
  if (invalid) return invalid;
  if (requestId.trim().length === 0) {
    return { field: 'requestId', key: 'validation.requestIdRequired' };
  }
  return null;
}

export function correctionKindMessageKey(kind: CorrectionKind): MessageKey {
  switch (kind) {
    case 'entitlement_grant':
      return 'actions.correction.kind.entitlement_grant';
    case 'entitlement_revoke':
      return 'actions.correction.kind.entitlement_revoke';
    case 'subscription_reverify':
      return 'actions.correction.kind.subscription_reverify';
    case 'deletion_request':
      return 'actions.correction.kind.deletion_request';
  }
}

export type RequestNumberResult = { ok: true; number: number } | { ok: false; key: MessageKey };

export function parseRequestNumber(value: string): RequestNumberResult {
  const trimmed = value.trim();
  if (!trimmed) return { ok: false, key: 'validation.requestNumberRequired' };
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return { ok: false, key: 'validation.requestNumberInvalid' };
  }
  return { ok: true, number: parsed };
}
