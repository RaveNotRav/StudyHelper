import { openDatabase } from './schema.js';
import { legacyFileToBlob, mimeForFileType } from './migration.js';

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

  if (fileRecord?.blob instanceof Blob) {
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
