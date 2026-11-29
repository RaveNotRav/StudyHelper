import { openDatabase } from './schema.js';
import { legacyFileToBlob, mimeForFileType } from './migration.js';

/**
 * Cross-realm safe Blob/File check (handles Electron/jsdom/fake-indexeddb structuredClone).
 *
 * @param {unknown} value
 * @returns {value is Blob}
 */
function isBlobLike(value) {
  if (!value || typeof value !== 'object') return false;
  if (typeof Blob !== 'undefined' && value instanceof Blob) return true;
  const tag = Object.prototype.toString.call(value);
  return tag === '[object Blob]' || tag === '[object File]';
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
 * Store or replace the source file for a document.
 *
 * @param {{
 *   docId: string,
 *   blob: Blob,
 *   fileName?: string,
 *   fileType?: string | null,
 *   mimeType?: string,
 *   createdDate?: string
 * }} input
 * @returns {Promise<{
 *   docId: string,
 *   blob: Blob,
 *   mimeType: string,
 *   fileName: string,
 *   fileType: string | null,
 *   size: number,
 *   createdDate: string,
 *   source: 'blob'
 * }>}
 */
export async function saveFile(input) {
  const { docId, blob, fileName, fileType = null, mimeType, createdDate } = input ?? {};

  if (!docId) {
    throw new TypeError('saveFile requires a docId');
  }
  if (!isBlobLike(blob)) {
    throw new TypeError('saveFile requires a Blob');
  }

  const record = {
    docId,
    blob,
    mimeType: mimeType || blob.type || mimeForFileType(fileType),
    fileName: fileName || docId,
    fileType,
    size: blob.size,
    createdDate: createdDate || new Date().toISOString(),
  };

  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction('files', 'readwrite');
    transaction.objectStore('files').put(record);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Failed to save file'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Save file transaction aborted'));
  });

  return { ...record, source: 'blob' };
}

/**
 * Delete the stored Blob for a document. Legacy inline data is left untouched.
 *
 * @param {string} docId
 * @returns {Promise<boolean>} Whether a file record existed.
 */
export async function deleteFile(docId) {
  if (!docId) {
    return false;
  }

  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction('files', 'readwrite');
    const store = transaction.objectStore('files');
    let existed = false;

    const getRequest = store.get(docId);
    getRequest.onsuccess = () => {
      existed = Boolean(getRequest.result);
      if (existed) {
        store.delete(docId);
      }
    };
    getRequest.onerror = () =>
      reject(getRequest.error ?? new Error('Failed to read file record'));

    transaction.oncomplete = () => resolve(existed);
    transaction.onerror = () => reject(transaction.error ?? new Error('Failed to delete file'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Delete file transaction aborted'));
  });
}

/**
 * Load the source file for a document. Migrated records return a Blob from the
 * files store; un-migrated records fall back to the legacy inline data URL.
 *
 * @param {string} docId
 * @returns {Promise<{
 *   docId: string,
 *   blob: Blob,
 *   mimeType: string,
 *   fileName: string,
 *   fileType: string | null,
 *   size: number,
 *   createdDate: string | null,
 *   source: 'blob' | 'legacy-base64'
 * } | null>}
 */
export async function getFile(docId) {
  if (!docId) {
    return null;
  }

  const db = await openDatabase();
  const fileRecord = await requestToPromise(
    db.transaction('files', 'readonly').objectStore('files').get(docId),
  );

  if (isBlobLike(fileRecord?.blob)) {
    return {
      docId,
      blob: fileRecord.blob,
      mimeType: fileRecord.mimeType || fileRecord.blob.type || mimeForFileType(fileRecord.fileType),
      fileName: fileRecord.fileName || docId,
      fileType: fileRecord.fileType ?? null,
      size: fileRecord.blob.size,
      createdDate: fileRecord.createdDate ?? null,
      source: 'blob',
    };
  }

  const doc = await requestToPromise(
    db.transaction('documents', 'readonly').objectStore('documents').get(docId),
  );

  let legacyBlob;
  try {
    legacyBlob = legacyFileToBlob(doc?.fileDataBase64 || doc?.fileData, doc?.fileType);
  } catch (error) {
    console.error(`Failed to read legacy file data for document ${docId}:`, error);
    return null;
  }

  if (!legacyBlob) {
    return null;
  }

  return {
    docId,
    blob: legacyBlob,
    mimeType: legacyBlob.type || mimeForFileType(doc.fileType),
    fileName: doc.fileName || doc.title || docId,
    fileType: doc.fileType ?? null,
    size: legacyBlob.size,
    createdDate: doc.uploadDate ?? null,
    source: 'legacy-base64',
  };
}
