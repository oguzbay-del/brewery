import { describe, expect, it } from 'vitest';
import type { StyleGuide } from '../../recipes/style-comparison/api';
import { findGuidePair } from './StyleGuideCompareRoute';

function guide(id: string, name: string, year: number | null = null): StyleGuide {
  return {
    id,
    name,
    year,
    source: 'library',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    version: 1,
  };
}

describe('findGuidePair', () => {
  it('takes the newest BJCP and Brewers Association guides', () => {
    expect(
      findGuidePair([
        guide('b15', 'BJCP 2015', 2015),
        guide('ba', 'Brewers Association Beer Style Guidelines', 2024),
        guide('b21', 'BJCP 2021', 2021),
        guide('x', 'House styles'),
      ]),
    ).toEqual({ bjcp: 'b21', ba: 'ba' });
  });

  it('accepts the short BA name', () => {
    expect(findGuidePair([guide('b', 'BJCP'), guide('a', 'BA 2023')])).toEqual({
      bjcp: 'b',
      ba: 'a',
    });
  });

  it('returns null when one of the guides is missing', () => {
    expect(findGuidePair([guide('b', 'BJCP 2021')])).toBeNull();
    expect(findGuidePair([])).toBeNull();
  });
});
