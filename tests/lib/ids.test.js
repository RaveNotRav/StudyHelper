import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createId,
  createDocumentId,
  createFileId,
  createQuizId,
  createQuestionId,
  createAttemptId,
} from '../../src/lib/ids.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createId', () => {
  it('creates a UUID when no prefix is given', () => {
    expect(createId()).toMatch(UUID_PATTERN);
  });

  it('prefixes the UUID when a prefix is given', () => {
    expect(createId('doc')).toMatch(new RegExp(`^doc_${UUID_PATTERN.source.slice(1, -1)}$`, 'i'));
  });

  it('rejects invalid prefixes', () => {
    expect(() => createId('doc id')).toThrow(TypeError);
    expect(() => createId('-doc')).toThrow(TypeError);
    expect(() => createId('doc.')).toThrow(TypeError);
  });

  it('generates unique IDs in a tight loop', () => {
    const ids = new Set(Array.from({ length: 500 }, () => createId('q')));
    expect(ids.size).toBe(500);
  });

  it('falls back when crypto is unavailable', () => {
    vi.stubGlobal('crypto', undefined);
    const ids = new Set(Array.from({ length: 100 }, () => createId('q')));
    expect(ids.size).toBe(100);
    for (const id of ids) {
      expect(id).toMatch(/^q_[a-z0-9]+-[a-z0-9]+-[a-z0-9]+$/);
    }
  });
});

describe('ID helpers', () => {
  it('uses distinct domain prefixes', () => {
    expect(createDocumentId()).toMatch(/^doc_/);
    expect(createFileId()).toMatch(/^file_/);
    expect(createQuizId()).toMatch(/^quiz_/);
    expect(createQuestionId()).toMatch(/^q_/);
    expect(createAttemptId()).toMatch(/^attempt_/);
  });
});
