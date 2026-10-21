import { DbError } from './errors.js';
import { openDatabase } from './schema.js';

const HIDDEN_FILE_FIELDS = new Set([
  'fileDataBase64',
  'fileData',
  'blob',
  'fileBlob',
  'fileDataBlob',
]);

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isBlob(value) {
  return typeof Blob !== 'undefined' && value instanceof Blob;
}

/**
 * Remove inline file payloads before returning document records to UI code.
 *
 * @param {object | null | undefined} document
 * @returns {object | null}
 */
function toDocumentMetadata(document) {
  if (!document || typeof document !== 'object') {
    return null;
  }

  const metadata = {};
  for (const [key, value] of Object.entries(document)) {
    if (HIDDEN_FILE_FIELDS.has(key) || isBlob(value)) {
      continue;
    }
    metadata[key] = value;
  }
  return metadata;
}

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
 * Create or replace a document record.
 *
 * @param {object} document
 * @returns {Promise<object>} Sanitized document metadata.
 */
export async function saveDocument(document) {
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    throw new DbError('A document object is required', { code: 'VALIDATION' });
  }
  if (typeof document.id !== 'string' || !document.id.trim()) {
    throw new DbError('A document id is required', { code: 'VALIDATION' });
  }

  const db = await openDatabase();

  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction('documents', 'readwrite');
      transaction.objectStore('documents').put(document);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('Failed to save document'));
      transaction.onabort = () =>
        reject(transaction.error ?? new Error('Save document transaction aborted'));
    });
  } catch (error) {
    throw toDbError(error, `Failed to save document ${document.id}`);
  }

  return toDocumentMetadata(document);
}

/**
 * Read one document without exposing its inline file payload.
 *
 * @param {string} documentId
 * @returns {Promise<object | null>}
 */
export async function getDocument(documentId) {
  if (!documentId) {
    return null;
  }

  const db = await openDatabase();

  try {
    const document = await requestToPromise(
      db.transaction('documents', 'readonly').objectStore('documents').get(documentId),
    );
    return toDocumentMetadata(document);
  } catch (error) {
    throw toDbError(error, `Failed to load document ${documentId}`);
  }
}

/**
 * List document metadata, newest first, without Blobs or legacy base64 data.
 *
 * @returns {Promise<object[]>}
 */
export async function listDocuments() {
  const db = await openDatabase();

  try {
    const documents = await requestToPromise(
      db.transaction('documents', 'readonly').objectStore('documents').getAll(),
    );

    return documents
      .map((document) => toDocumentMetadata(document))
      .filter((document) => document !== null)
      .sort((left, right) =>
        String(right.uploadDate ?? '').localeCompare(String(left.uploadDate ?? '')),
      );
  } catch (error) {
    throw toDbError(error, 'Failed to list documents');
  }
}

/**
 * Update a document title. Rejects with DbError when the id is missing.
 *
 * @param {string} documentId
 * @param {string} title
 * @returns {Promise<object>} Sanitized updated metadata.
 */
export async function updateDocumentTitle(documentId, title) {
  if (typeof documentId !== 'string' || !documentId.trim()) {
    throw new DbError('A document id is required', { code: 'VALIDATION' });
  }
  if (typeof title !== 'string' || !title.trim()) {
    throw new DbError('A non-empty title is required', { code: 'VALIDATION' });
  }

  const nextTitle = title.trim();
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    let updatedDocument = null;
    let failure = null;
    let transaction;

    try {
      transaction = db.transaction('documents', 'readwrite');
    } catch (error) {
      reject(toDbError(error, `Failed to update document ${documentId}`));
      return;
    }

    const store = transaction.objectStore('documents');
    const request = store.get(documentId);

    request.onsuccess = () => {
      try {
        if (!request.result) {
          failure = new DbError(`Document not found: ${documentId}`, { code: 'NOT_FOUND' });
          transaction.abort();
          return;
        }

        updatedDocument = { ...request.result, title: nextTitle };
        store.put(updatedDocument);
      } catch (error) {
        failure = toDbError(error, `Failed to update document ${documentId}`);
        try {
          transaction.abort();
        } catch {
          // The transaction may already be inactive after a failed request.
        }
      }
    };

    request.onerror = () => {
      failure = toDbError(
        request.error,
        `Failed to read document ${documentId}`,
        'READ_FAILED',
      );
    };

    transaction.oncomplete = () => {
      resolve(toDocumentMetadata(updatedDocument));
    };
    transaction.onerror = () => {
      if (!failure) {
        failure = toDbError(
          transaction.error,
          `Failed to update document ${documentId}`,
          'UPDATE_FAILED',
        );
      }
    };
    transaction.onabort = () => {
      reject(failure ?? toDbError(transaction.error, `Failed to update document ${documentId}`));
    };
  });
}

/**
 * Delete a document, its source file, and every quiz for the document in one
 * transaction. An error at any point aborts the whole cascade.
 *
 * @param {string} documentId
 * @param {{ beforeCommit?: () => void }} [options] Optional hook invoked after
 *   deletes are queued and before commit; throwing aborts the transaction.
 * @returns {Promise<boolean>} Whether the document existed.
 */
export async function deleteDocument(documentId, options = {}) {
  if (!documentId) {
    return false;
  }

  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    let transaction;
    let existed = false;
    let failure = null;

    try {
      transaction = db.transaction(['documents', 'files', 'quizzes'], 'readwrite');
    } catch (error) {
      reject(toDbError(error, `Failed to delete document ${documentId}`));
      return;
    }

    const documents = transaction.objectStore('documents');
    const files = transaction.objectStore('files');
    const quizzes = transaction.objectStore('quizzes');

    const documentRequest = documents.get(documentId);

    documentRequest.onsuccess = () => {
      try {
        if (!documentRequest.result) {
          return;
        }

        existed = true;
        documents.delete(documentId);
        files.delete(documentId);

        const quizKeysRequest = quizzes.index('docId').getAllKeys(documentId);

        quizKeysRequest.onsuccess = () => {
          try {
            for (const quizId of quizKeysRequest.result) {
              quizzes.delete(quizId);
            }
            options.beforeCommit?.();
          } catch (error) {
            failure = toDbError(error, `Failed to delete document ${documentId}`, 'DELETE_FAILED');
            try {
              transaction.abort();
            } catch {
              // The transaction may already be inactive after a failed request.
            }
          }
        };

        quizKeysRequest.onerror = () => {
          failure = toDbError(
            quizKeysRequest.error,
            `Failed to read quizzes for document ${documentId}`,
            'READ_FAILED',
          );
        };
      } catch (error) {
        failure = toDbError(error, `Failed to delete document ${documentId}`, 'DELETE_FAILED');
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
        `Failed to read document ${documentId}`,
        'READ_FAILED',
      );
    };

    transaction.oncomplete = () => resolve(existed);
    transaction.onerror = () => {
      if (!failure) {
        failure = toDbError(
          transaction.error,
          `Failed to delete document ${documentId}`,
          'DELETE_FAILED',
        );
      }
    };
    transaction.onabort = () => {
      reject(failure ?? toDbError(transaction.error, `Failed to delete document ${documentId}`));
    };
  });
}
