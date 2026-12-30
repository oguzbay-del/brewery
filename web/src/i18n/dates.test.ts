import { describe, expect, it } from 'vitest';
import { formatDateTime, formatDay } from './dates';

describe('server date format', () => {
  it('writes a calendar day in the language of the user', () => {
    expect(formatDay('2026-11-28', 'tr')).toBe('28 Kas 2026');
    expect(formatDay('2026-11-28', 'en')).toBe('Nov 28, 2026');
  });

  it('writes a time stamp with the time of day', () => {
    expect(formatDateTime('2026-12-01T12:00:00Z', 'tr')).toMatch(/^1 Ara 2026 \d{2}:\d{2}$/);
    expect(formatDateTime('2026-12-01T12:00:00Z', 'tr')).not.toBe('2026-12-01T12:00:00Z');
  });

  it('writes a time stamp date in the Turkish language, not the English format', () => {
    expect(formatDay('2026-12-01T09:00:00Z', 'tr')).toBe('1 Ara 2026');
    expect(formatDay('2026-12-01T09:00:00Z', 'en')).toBe('Dec 1, 2026');
  });

  it('keeps a value that is not a date', () => {
    expect(formatDay('soon', 'tr')).toBe('soon');
    expect(formatDateTime('', 'en')).toBe('');
  });
});
