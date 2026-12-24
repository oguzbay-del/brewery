import { ApiError } from '../../api/errors';
import type { Member, Role } from './api';
import type { web06Text } from './text';

export type Strings = ReturnType<typeof web06Text>;

/** Field errors of a refused write, by the JSON Pointer of the request body. */
export type FieldErrors = Record<string, string>;

function fieldText(strings: Strings, field: string, code: string): string {
  switch (code) {
    case 'required':
      return strings.errorRequired;
    case 'out_of_range':
      return field.endsWith('/after_minutes') ? strings.errorMinutes : strings.errorInvalid;
    case 'invalid_value':
      if (field.endsWith('/after_minutes')) return strings.errorOrder;
      return field.endsWith('/end') ? strings.errorEnd : strings.errorInvalid;
    case 'reference_not_found':
      return strings.errorNotFound;
    case 'length_out_of_range':
      return strings.errorLength;
    case 'duplicate':
      return strings.errorDuplicate;
    case 'too_many_items':
      return strings.errorTooMany;
    case 'business_only':
      return strings.businessOnly;
    default:
      return strings.errorInvalid;
  }
}

export function fieldErrors(strings: Strings, cause: unknown): FieldErrors {
  if (!(cause instanceof ApiError)) return {};
  return Object.fromEntries(
    cause.errors.map((issue) => [issue.field, fieldText(strings, issue.field, issue.code)]),
  );
}

/** The error of a field or of one of its list items (`/member_ids/2`). */
export function errorAt(errors: FieldErrors, field: string): string | undefined {
  const key = Object.keys(errors).find((name) => name === field || name.startsWith(`${field}/`));
  return key === undefined ? undefined : errors[key];
}

/** Text for a refused write that no field shows. */
export function writeError(strings: Strings, cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.errors.some((issue) => issue.code === 'business_only')) return strings.businessOnly;
    if (cause.status === 403) return strings.denied;
    const first = cause.errors[0];
    if (first) return fieldText(strings, first.field, first.code);
  }
  return strings.saveError;
}

/**
 * The name of the member, or its roles when it has no name. The end of the id keeps two members
 * with the same name or roles apart.
 */
export function memberLabel(
  strings: Strings,
  member: Member,
  roles: readonly Role[],
  userId?: string,
): string {
  const names = member.assignments
    .map((assignment) => roles.find((role) => role.id === assignment.role_id)?.name)
    .filter((name): name is string => name !== undefined);
  const label = member.display_name?.trim() || [...new Set(names)].join(', ') || strings.member;
  const own = member.user_id === userId ? ` (${strings.you})` : '';
  return `${label} ···${member.id.slice(-4)}${own}`;
}
