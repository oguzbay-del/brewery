import { describe, expect, it } from 'vitest';

import { StaleVersionError, type ApiProblem } from './errors';

function problemWithCurrent(current: unknown): ApiProblem {
  return { code: 'stale_version', current } as unknown as ApiProblem;
}

function readConflictingFields(problem: ApiProblem): string[] {
  return new StaleVersionError(412, problem).current.conflicting_fields;
}

describe('StaleVersionError', () => {
  it('drops conflicting_fields entries that are not strings', () => {
    const problem = problemWithCurrent({
      conflicting_fields: ['name', 3, null, { nested: true }, ['x'], 'version'],
    });

    expect(readConflictingFields(problem)).toEqual(['name', 'version']);
  });

  it('returns an empty list when problem.current is missing', () => {
    const problem = { code: 'stale_version' } as unknown as ApiProblem;

    expect(readConflictingFields(problem)).toEqual([]);
  });

  it('returns an empty list when problem.current is not an object', () => {
    expect(readConflictingFields(problemWithCurrent('stale'))).toEqual([]);
    expect(readConflictingFields(problemWithCurrent(42))).toEqual([]);
    expect(readConflictingFields(problemWithCurrent(null))).toEqual([]);
  });
});
