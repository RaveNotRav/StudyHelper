// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DB_NAME, closeDatabase, openDatabase } from '../../src/db/schema.js';
import { saveDocument } from '../../src/db/documents.js';
import {
  deleteQuizResultsByDoc,
  getQuizResult,
  listQuizResults,
  saveQuizResult,
} from '../../src/db/quizzes.js';
import { DbError } from '../../src/db/errors.js';

const DOC_A = 'doc_quiz_a';
const DOC_B = 'doc_quiz_b';

function deleteDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Database deletion blocked'));
  });
}

function getAll(storeName) {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const request = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }),
  );
}

async function seedDocuments() {
  await saveDocument({
    id: DOC_A,
    title: 'Document A',
    uploadDate: '2026-03-01T00:00:00.000Z',
    parsedText: 'A',
    slides: [],
  });
  await saveDocument({
    id: DOC_B,
    title: 'Document B',
    uploadDate: '2026-03-01T00:00:00.000Z',
    parsedText: 'B',
    slides: [],
  });
}

beforeEach(async () => {
  await closeDatabase();
  await deleteDatabase();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await closeDatabase();
  await deleteDatabase();
});

describe('saveQuizResult', () => {
  it('stores the real score, maxScore, percentage, and actual mode', async () => {
    await seedDocuments();

    const first = await saveQuizResult({
      id: 'quiz_fill_blank',
      docId: DOC_A,
      mode: 'fill_blank',
      score: 7,
      maxScore: 10,
      percentage: 100,
      createdDate: '2026-03-02T01:00:00.000Z',
    });
    const second = await saveQuizResult({
      id: 'quiz_matchmaking',
      docId: DOC_A,
      quizType: 'matchmaking',
      score: 2,
      maxScore: 3,
      createdDate: '2026-03-02T02:00:00.000Z',
    });

    expect(first).toMatchObject({
      id: 'quiz_fill_blank',
      docId: DOC_A,
      mode: 'fill_blank',
      quizType: 'fill_blank',
      score: 7,
      maxScore: 10,
      percentage: 70,
    });
    expect(second).toMatchObject({
      id: 'quiz_matchmaking',
      mode: 'matchmaking',
      quizType: 'matchmaking',
      score: 2,
      maxScore: 3,
      percentage: 67,
    });
    expect(second.quizType).not.toBe('random_mixed_50');

    const stored = await getAll('quizzes');
    expect(stored.find((result) => result.id === 'quiz_fill_blank')).toMatchObject({
      score: 7,
      maxScore: 10,
      percentage: 70,
      quizType: 'fill_blank',
    });
    expect(stored.find((result) => result.id === 'quiz_matchmaking')).toMatchObject({
      score: 2,
      maxScore: 3,
      percentage: 67,
      quizType: 'matchmaking',
    });
  });

  it('rejects a non-existent document without writing a result', async () => {
    await expect(
      saveQuizResult({
        docId: 'doc_missing',
        mode: 'multiple_choice',
        score: 1,
        maxScore: 1,
      }),
    ).rejects.toMatchObject({
      name: 'DbError',
      code: 'NOT_FOUND',
    });

    expect(await getAll('quizzes')).toEqual([]);
  });

  it('rejects with DbError when the write fails', async () => {
    await seedDocuments();
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new Error('forced write failure');
    });

    const error = await saveQuizResult({
      docId: DOC_A,
      mode: 'true_false',
      score: 1,
      maxScore: 2,
    }).catch((failure) => failure);

    expect(error).toBeInstanceOf(DbError);
    expect(error.cause.message).toBe('forced write failure');
    vi.restoreAllMocks();
    expect(await getAll('quizzes')).toEqual([]);
  });
});

describe('listQuizResults', () => {
  async function seedResults() {
    await seedDocuments();
    const rows = [
      ['quiz_a_old', DOC_A, '2026-03-03T01:00:00.000Z'],
      ['quiz_a_new', DOC_A, '2026-03-03T03:00:00.000Z'],
      ['quiz_a_mid', DOC_A, '2026-03-03T02:00:00.000Z'],
      ['quiz_b_old', DOC_B, '2026-03-03T04:00:00.000Z'],
      ['quiz_b_new', DOC_B, '2026-03-03T05:00:00.000Z'],
    ];
    for (const [id, docId, createdDate] of rows) {
      await saveQuizResult({
        id,
        docId,
        mode: 'identification',
        score: 1,
        maxScore: 2,
        createdDate,
      });
    }
  }

  it('returns results newest first across documents with an optional limit', async () => {
    await seedResults();

    expect((await listQuizResults()).map((result) => result.id)).toEqual([
      'quiz_b_new',
      'quiz_b_old',
      'quiz_a_new',
      'quiz_a_mid',
      'quiz_a_old',
    ]);
    expect((await listQuizResults({ limit: 2 })).map((result) => result.id)).toEqual([
      'quiz_b_new',
      'quiz_b_old',
    ]);
    expect(await listQuizResults({ limit: 0 })).toEqual([]);
  });

  it('filters by docId using the docId index and sorts by createdDate', async () => {
    await seedResults();

    expect((await listQuizResults({ docId: DOC_A })).map((result) => result.id)).toEqual([
      'quiz_a_new',
      'quiz_a_mid',
      'quiz_a_old',
    ]);
    expect(
      (await listQuizResults({ docId: DOC_A, limit: 2 })).map((result) => result.id),
    ).toEqual(['quiz_a_new', 'quiz_a_mid']);
  });

  it('rejects with DbError when reads fail', async () => {
    await seedResults();

    vi.spyOn(IDBIndex.prototype, 'openCursor').mockImplementation(() => {
      throw new Error('forced cursor failure');
    });
    const cursorError = await listQuizResults().catch((failure) => failure);
    expect(cursorError).toBeInstanceOf(DbError);
    expect(cursorError.cause.message).toBe('forced cursor failure');
    vi.restoreAllMocks();

    vi.spyOn(IDBIndex.prototype, 'getAll').mockImplementation(() => {
      throw new Error('forced index read failure');
    });
    const indexError = await listQuizResults({ docId: DOC_A }).catch((failure) => failure);
    expect(indexError).toBeInstanceOf(DbError);
    expect(indexError.cause.message).toBe('forced index read failure');
  });
});

describe('quiz result lookup and deletion', () => {
  it('gets one result and deletes all results for a document', async () => {
    await seedDocuments();
    await saveQuizResult({
      id: 'quiz_a_1',
      docId: DOC_A,
      mode: 'multiple_choice',
      score: 1,
      maxScore: 1,
      createdDate: '2026-03-04T01:00:00.000Z',
    });
    await saveQuizResult({
      id: 'quiz_a_2',
      docId: DOC_A,
      mode: 'fill_blank',
      score: 0,
      maxScore: 1,
      createdDate: '2026-03-04T02:00:00.000Z',
    });
    await saveQuizResult({
      id: 'quiz_b_1',
      docId: DOC_B,
      mode: 'true_false',
      score: 1,
      maxScore: 1,
      createdDate: '2026-03-04T03:00:00.000Z',
    });

    expect(await getQuizResult('quiz_a_1')).toMatchObject({ docId: DOC_A, percentage: 100 });
    expect(await getQuizResult('quiz_missing')).toBeNull();

    expect(await deleteQuizResultsByDoc(DOC_A)).toBe(2);
    expect(await getQuizResult('quiz_a_1')).toBeNull();
    expect(await getQuizResult('quiz_a_2')).toBeNull();
    expect((await getAll('quizzes')).map((result) => result.id)).toEqual(['quiz_b_1']);
    expect(await deleteQuizResultsByDoc(DOC_A)).toBe(0);
  });
});
