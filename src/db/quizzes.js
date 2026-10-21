import { calculatePercentage } from '../quiz/scoring/index.js';
import { createQuizId } from '../lib/ids.js';
import { DbError } from './errors.js';
import { openDatabase } from './schema.js';

/**
 * @param {unknown} error
 * @param {string} message
 * @param {string} [code]
 * @returns {DbError}
 */
function toDbError(error, message, code = 'DB_ERROR') {
  return error instanceof DbError ? error : new DbError(message, { cause: error, code });
}

/**
 * @param {IDBRequest<T>} request
 * @returns {Promise<T>}
 * @template T
 */
function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

/**
 * @param {object | null | undefined} left
 * @param {object | null | undefined} right
 * @returns {number}
 */
function newestFirst(left, right) {
  const byDate = String(right?.createdDate ?? '').localeCompare(String(left?.createdDate ?? ''));
  return byDate !== 0 ? byDate : String(right?.id ?? '').localeCompare(String(left?.id ?? ''));
}

/**
 * @param {unknown} limit
 * @returns {number | null}
 */
function normalizeLimit(limit) {
  if (limit === undefined || limit === null) {
    return null;
  }
  if (!Number.isInteger(limit) || limit < 0) {
    throw new DbError('limit must be a non-negative integer', { code: 'VALIDATION' });
  }
  return limit;
}

/**
 * @param {IDBDatabase} db
 * @param {number | null} limit
 * @returns {Promise<object[]>}
 */
function readNewestResults(db, limit) {
  return new Promise((resolve, reject) => {
    const results = [];
    const transaction = db.transaction('quizzes', 'readonly');
    const request = transaction
      .objectStore('quizzes')
      .index('createdDate')
      .openCursor(null, 'prev');

    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve(results);
        return;
      }

      results.push(cursor.value);
      if (limit !== null && results.length >= limit) {
        resolve(results);
        return;
      }
      cursor.continue();
    };
    request.onerror = () => reject(request.error ?? new Error('Failed to read quiz results'));
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('Failed to read quiz results'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Quiz results transaction aborted'));
  });
}

/**
 * Save a completed quiz result against an existing document.
 *
 * @param {{
 *   id?: string,
 *   docId: string,
 *   mode?: string,
 *   quizType?: string,
 *   score: number,
 *   maxScore: number,
 *   createdDate?: string,
 *   percentage?: number,
 *   [key: string]: unknown
 * }} input
 * @returns {Promise<object>} The stored result.
 */
export async function saveQuizResult(input) {
  const {
    id: inputId,
    docId,
    mode: inputMode,
    quizType: inputQuizType,
    score,
    maxScore,
    createdDate,
    ...rest
  } = input ?? {};

  if (typeof docId !== 'string' || !docId.trim()) {
    throw new DbError('A document id is required', { code: 'VALIDATION' });
  }

  const mode = inputMode ?? inputQuizType;
  if (typeof mode !== 'string' || !mode.trim()) {
    throw new DbError('A quiz mode is required', { code: 'VALIDATION' });
  }
  if (
    inputMode !== undefined &&
    inputQuizType !== undefined &&
    inputMode !== inputQuizType
  ) {
    throw new DbError('mode and quizType must match', { code: 'VALIDATION' });
  }

  const scoreValue = Number(score);
  const maxScoreValue = Number(maxScore);
  if (!Number.isFinite(scoreValue) || scoreValue < 0) {
    throw new DbError('score must be a non-negative number', { code: 'VALIDATION' });
  }
  if (!Number.isFinite(maxScoreValue) || maxScoreValue < 0) {
    throw new DbError('maxScore must be a non-negative number', { code: 'VALIDATION' });
  }
  if (inputId !== undefined && (typeof inputId !== 'string' || !inputId.trim())) {
    throw new DbError('id must be a non-empty string', { code: 'VALIDATION' });
  }

  const actualMode = mode.trim();
  const result = {
    ...rest,
    id: inputId || createQuizId(),
    docId,
    quizType: actualMode,
    mode: actualMode,
    score: scoreValue,
    maxScore: maxScoreValue,
    percentage: calculatePercentage(scoreValue, maxScoreValue),
    createdDate: createdDate || new Date().toISOString(),
  };

  const db = await openDatabase().catch((error) => {
    throw toDbError(error, `Failed to save quiz result for ${docId}`, 'WRITE_FAILED');
  });

  return new Promise((resolve, reject) => {
    let transaction;
    let failure = null;

    try {
      transaction = db.transaction(['documents', 'quizzes'], 'readwrite');
    } catch (error) {
      reject(toDbError(error, `Failed to save quiz result for ${docId}`));
      return;
    }

    const documents = transaction.objectStore('documents');
    const quizzes = transaction.objectStore('quizzes');
    const documentRequest = documents.get(docId);

    documentRequest.onsuccess = () => {
      try {
        if (!documentRequest.result) {
          failure = new DbError(`Document not found: ${docId}`, { code: 'NOT_FOUND' });
          transaction.abort();
          return;
        }
        quizzes.put(result);
      } catch (error) {
        failure = toDbError(error, `Failed to save quiz result for ${docId}`);
        try {
          transaction.abort();
        } catch {
          // The transaction may already be inactive after a failed request.
        }
      }
    };

    documentRequest.onerror = () => {
      failure = toDbError(
        documentRequest.error,
        `Failed to read document ${docId}`,
        'READ_FAILED',
      );
    };

    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => {
      if (!failure) {
        failure = toDbError(
          transaction.error,
          `Failed to save quiz result for ${docId}`,
          'WRITE_FAILED',
        );
      }
    };
    transaction.onabort = () => {
      reject(failure ?? toDbError(transaction.error, `Failed to save quiz result for ${docId}`));
    };
  });
}

/**
 * List quiz results newest first. Uses the docId index when filtering and the
 * createdDate index when reading across all documents.
 *
 * @param {{ docId?: string, limit?: number }} [options]
 * @returns {Promise<object[]>}
 */
export async function listQuizResults(options = {}) {
  const { docId, limit } = options ?? {};

  if (docId !== undefined && docId !== null && (typeof docId !== 'string' || !docId.trim())) {
    throw new DbError('docId must be a non-empty string', { code: 'VALIDATION' });
  }

  const resultLimit = normalizeLimit(limit);
  if (resultLimit === 0) {
    return [];
  }

  try {
    const db = await openDatabase();

    if (docId) {
      const rows = await requestToPromise(
        db
          .transaction('quizzes', 'readonly')
          .objectStore('quizzes')
          .index('docId')
          .getAll(docId),
      );
      const sorted = rows.sort(newestFirst);
      return resultLimit === null ? sorted : sorted.slice(0, resultLimit);
    }

    return await readNewestResults(db, resultLimit);
  } catch (error) {
    throw toDbError(error, 'Failed to list quiz results', 'READ_FAILED');
  }
}

/**
 * @param {string} quizId
 * @returns {Promise<object | null>}
 */
export async function getQuizResult(quizId) {
  if (!quizId) {
    return null;
  }

  try {
    const db = await openDatabase();
    const result = await requestToPromise(
      db.transaction('quizzes', 'readonly').objectStore('quizzes').get(quizId),
    );
    return result ?? null;
  } catch (error) {
    throw toDbError(error, `Failed to load quiz result ${quizId}`, 'READ_FAILED');
  }
}

/**
 * Delete every quiz result for one document.
 *
 * @param {string} docId
 * @returns {Promise<number>} Number of deleted results.
 */
export async function deleteQuizResultsByDoc(docId) {
  if (typeof docId !== 'string' || !docId.trim()) {
    throw new DbError('A document id is required', { code: 'VALIDATION' });
  }

  const db = await openDatabase().catch((error) => {
    throw toDbError(error, `Failed to delete quiz results for ${docId}`, 'DELETE_FAILED');
  });

  return new Promise((resolve, reject) => {
    let transaction;
    let failure = null;
    let deleted = 0;

    try {
      transaction = db.transaction('quizzes', 'readwrite');
    } catch (error) {
      reject(toDbError(error, `Failed to delete quiz results for ${docId}`));
      return;
    }

    const quizzes = transaction.objectStore('quizzes');
    const keysRequest = quizzes.index('docId').getAllKeys(docId);

    keysRequest.onsuccess = () => {
      try {
        deleted = keysRequest.result.length;
        for (const quizId of keysRequest.result) {
          quizzes.delete(quizId);
        }
      } catch (error) {
        failure = toDbError(error, `Failed to delete quiz results for ${docId}`, 'DELETE_FAILED');
        try {
          transaction.abort();
        } catch {
          // The transaction may already be inactive after a failed request.
        }
      }
    };

    keysRequest.onerror = () => {
      failure = toDbError(
        keysRequest.error,
        `Failed to read quiz results for ${docId}`,
        'READ_FAILED',
      );
    };

    transaction.oncomplete = () => resolve(deleted);
    transaction.onerror = () => {
      if (!failure) {
        failure = toDbError(
          transaction.error,
          `Failed to delete quiz results for ${docId}`,
          'DELETE_FAILED',
        );
      }
    };
    transaction.onabort = () => {
      reject(failure ?? toDbError(transaction.error, `Failed to delete quiz results for ${docId}`));
    };
  });
}
