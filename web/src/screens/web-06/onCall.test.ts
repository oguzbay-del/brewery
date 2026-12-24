import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/errors';
import type { Member, Role } from './api';
import { errorAt, fieldErrors, memberLabel, writeError } from './onCall';
import { web06Text } from './text';

const strings = web06Text();

type Issue = { field: string; code: string };

function apiError(status: number, issues: Issue[]): ApiError {
  const problem = { code: 'validation_failed', errors: issues };
  return new ApiError(status, problem as unknown as ApiError['problem']);
}

describe('fieldErrors', () => {
  it.each([
    ['/name', 'required', strings.errorRequired],
    ['/volume', 'out_of_range', strings.errorInvalid],
    ['/steps/0/after_minutes', 'out_of_range', strings.errorMinutes],
    ['/steps/0/after_minutes', 'invalid_value', strings.errorOrder],
    ['/quiet/end', 'invalid_value', strings.errorEnd],
    ['/quiet/start', 'invalid_value', strings.errorInvalid],
    ['/member_ids/2', 'reference_not_found', strings.errorNotFound],
    ['/display_name', 'length_out_of_range', strings.errorLength],
    ['/role_ids', 'duplicate', strings.errorDuplicate],
    ['/steps', 'too_many_items', strings.errorTooMany],
    ['/shifts', 'business_only', strings.businessOnly],
    ['/other', 'unknown_code', strings.errorInvalid],
  ])('maps %s with %s to a text', (field, code, expected) => {
    const cause = apiError(422, [{ field, code }]);
    expect(fieldErrors(strings, cause)[field]).toBe(expected);
  });

  it('collects the issues of one error by field', () => {
    const cause = apiError(422, [
      { field: '/name', code: 'required' },
      { field: '/steps/0/after_minutes', code: 'invalid_value' },
    ]);
    expect(fieldErrors(strings, cause)).toEqual({
      '/name': strings.errorRequired,
      '/steps/0/after_minutes': strings.errorOrder,
    });
  });

  it('returns no errors when the cause is not an API error', () => {
    expect(fieldErrors(strings, new Error('boom'))).toEqual({});
    expect(fieldErrors(strings, 'boom')).toEqual({});
  });

  it('returns no errors when the API error has no issue', () => {
    const cause = apiError(500, []);
    expect(fieldErrors(strings, cause)).toEqual({});
  });
});

describe('errorAt', () => {
  it('returns the error of the exact field', () => {
    const errors = { '/name': strings.errorRequired };
    expect(errorAt(errors, '/name')).toBe(strings.errorRequired);
  });

  it('returns the error of a list field from its item', () => {
    const errors = { '/member_ids/2': strings.errorNotFound };
    expect(errorAt(errors, '/member_ids')).toBe(strings.errorNotFound);
  });

  it('does not match another field name', () => {
    const errors = { '/name': strings.errorRequired };
    expect(errorAt(errors, '/names')).toBeUndefined();
  });

  it('does not match a field name that is only a prefix', () => {
    const errors = { '/member_ids/2': strings.errorNotFound };
    expect(errorAt(errors, '/member')).toBeUndefined();
  });

  it('returns nothing for an empty map', () => {
    expect(errorAt({}, '/name')).toBeUndefined();
  });
});

describe('writeError', () => {
  it('returns the business text for a business_only issue', () => {
    const issue = { field: '/shifts', code: 'business_only' };
    const text = writeError(strings, apiError(422, [issue]));
    expect(text).toBe(strings.businessOnly);
  });

  it('prefers the business text over the denied text', () => {
    const issue = { field: '/shifts', code: 'business_only' };
    const text = writeError(strings, apiError(403, [issue]));
    expect(text).toBe(strings.businessOnly);
  });

  it('returns the denied text for a 403 error', () => {
    const text = writeError(strings, apiError(403, []));
    expect(text).toBe(strings.denied);
  });

  it('returns the text of the first field issue', () => {
    const first = { field: '/steps/0/after_minutes', code: 'invalid_value' };
    const second = { field: '/name', code: 'required' };
    const text = writeError(strings, apiError(422, [first, second]));
    expect(text).toBe(strings.errorOrder);
  });

  it('returns the save text for an unknown cause', () => {
    expect(writeError(strings, new Error('boom'))).toBe(strings.saveError);
    expect(writeError(strings, apiError(500, []))).toBe(strings.saveError);
  });
});

const headRole = { id: 'role-head', name: 'Head Brewer' } as unknown as Role;
const cellarRole = { id: 'role-cellar', name: 'Cellar' } as unknown as Role;
const roles = [headRole, cellarRole];

describe('memberLabel', () => {
  it('uses the trimmed name of the member', () => {
    const item = {
      id: 'member-0001',
      user_id: 'user-1',
      display_name: '  Ayşe Yılmaz  ',
      assignments: [{ role_id: 'role-head' }],
    } as unknown as Member;
    expect(memberLabel(strings, item, roles)).toBe('Ayşe Yılmaz ···0001');
  });

  it('uses the role names when the name is not set', () => {
    const item = {
      id: 'member-1234',
      user_id: 'user-2',
      assignments: [
        { role_id: 'role-head' },
        { role_id: 'role-cellar' },
        { role_id: 'role-head' },
        { role_id: 'role-missing' },
      ],
    } as unknown as Member;
    const text = memberLabel(strings, item, roles);
    expect(text).toBe('Head Brewer, Cellar ···1234');
  });

  it('uses the role names when the name is blank', () => {
    const item = {
      id: 'member-5678',
      user_id: 'user-2',
      display_name: '   ',
      assignments: [{ role_id: 'role-cellar' }],
    } as unknown as Member;
    const text = memberLabel(strings, item, roles);
    expect(text).toBe('Cellar ···5678');
  });

  it('uses the member text when there is no name and no known role', () => {
    const item = {
      id: 'member-9999',
      user_id: 'user-2',
      assignments: [{ role_id: 'role-missing' }, { role_id: 'role-gone' }],
    } as unknown as Member;
    const text = memberLabel(strings, item, roles);
    expect(text).toBe(`${strings.member} ···9999`);
  });

  it('adds the you text only for the own user', () => {
    const item = {
      id: 'member-0002',
      user_id: 'user-1',
      display_name: 'Ayşe',
      assignments: [{ role_id: 'role-head' }],
    } as unknown as Member;
    const own = memberLabel(strings, item, roles, 'user-1');
    expect(own).toBe(`Ayşe ···0002 (${strings.you})`);
    const other = memberLabel(strings, item, roles, 'user-2');
    expect(other).toBe('Ayşe ···0002');
    const anonymous = memberLabel(strings, item, roles);
    expect(anonymous).toBe('Ayşe ···0002');
  });
});
