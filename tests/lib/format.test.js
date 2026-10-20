import { describe, expect, it } from 'vitest';
import {
  formatFileSize,
  formatDate,
  formatDateTime,
  formatDuration,
  truncate,
} from '../../src/lib/format.js';

describe('formatFileSize', () => {
  it('formats byte counts with binary units', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(1023)).toBe('1023 B');
    expect(formatFileSize(1024)).toBe('1 KB');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(1024 ** 2)).toBe('1 MB');
    expect(formatFileSize(1.5 * 1024 ** 3)).toBe('1.5 GB');
  });

  it('supports custom bases and decimals', () => {
    expect(formatFileSize(1500, { base: 1000 })).toBe('1.5 KB');
    expect(formatFileSize(1536, { decimals: 0 })).toBe('2 KB');
    expect(formatFileSize(1536, { decimals: 2 })).toBe('1.5 KB');
  });

  it('falls back to zero for invalid sizes', () => {
    expect(formatFileSize(-1)).toBe('0 B');
    expect(formatFileSize(Number.NaN)).toBe('0 B');
    expect(formatFileSize('nope')).toBe('0 B');
  });

  it('rejects invalid options', () => {
    expect(() => formatFileSize(1024, { base: 1 })).toThrow(TypeError);
    expect(() => formatFileSize(1024, { decimals: 1.5 })).toThrow(TypeError);
    expect(() => formatFileSize(1024, { decimals: -1 })).toThrow(TypeError);
  });
});

describe('formatDate', () => {
  it('formats a date with the requested locale and time zone', () => {
    const value = new Date('2026-10-21T12:34:56Z');

    expect(formatDate(value, { locale: 'en-US', timeZone: 'UTC' })).toBe('Oct 21, 2026');
  });

  it('supports date style overrides', () => {
    const value = new Date('2026-10-21T12:34:56Z');

    expect(
      formatDate(value, { locale: 'en-US', timeZone: 'UTC', dateStyle: 'long' }),
    ).toBe('October 21, 2026');
  });

  it('returns an empty string for invalid dates', () => {
    expect(formatDate('not-a-date', { locale: 'en-US' })).toBe('');
    expect(formatDate(null)).toBe('');
    expect(formatDate(undefined)).toBe('');
  });
});

describe('formatDateTime', () => {
  it('includes both date and time', () => {
    const formatted = formatDateTime(new Date('2026-10-21T12:34:56Z'), {
      locale: 'en-US',
      timeZone: 'UTC',
    });

    expect(formatted).toContain('Oct 21, 2026');
    expect(formatted).toContain('12:34');
  });

  it('returns an empty string for invalid dates', () => {
    expect(formatDateTime('nope')).toBe('');
  });
});

describe('formatDuration', () => {
  it('formats minutes and seconds', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(5)).toBe('0:05');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3599)).toBe('59:59');
  });

  it('formats hours', () => {
    expect(formatDuration(3600)).toBe('1:00:00');
    expect(formatDuration(3661)).toBe('1:01:01');
  });

  it('clamps invalid values', () => {
    expect(formatDuration(-10)).toBe('0:00');
    expect(formatDuration(Number.NaN)).toBe('0:00');
    expect(formatDuration('nope')).toBe('0:00');
  });
});

describe('truncate', () => {
  it('returns short text unchanged', () => {
    expect(truncate('short', 10)).toBe('short');
  });

  it('truncates long text with the suffix inside the limit', () => {
    expect(truncate('hello world', 8)).toBe('hello w\u2026');
    expect(truncate('hello world', 8, '...')).toBe('hello...');
  });

  it('handles tiny limits', () => {
    expect(truncate('abcdef', 0)).toBe('');
    expect(truncate('abcdef', 3, '...')).toBe('...');
    expect(truncate('abcdef', 2, '...')).toBe('..');
  });

  it('coerces non-strings and validates the limit', () => {
    expect(truncate(null, 5)).toBe('');
    expect(truncate(12345, 3)).toBe('12\u2026');
    expect(() => truncate('abc', -1)).toThrow(TypeError);
    expect(() => truncate('abc', 1.5)).toThrow(TypeError);
  });
});
