import { dataUrlToBlob } from '../lib/blob.js';

const MIME_BY_FILE_TYPE = Object.freeze({
  pdf: 'application/pdf',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
});

/**
 * @param {string | null | undefined} fileType
 * @returns {string}
 */
export function mimeForFileType(fileType) {
  return MIME_BY_FILE_TYPE[String(fileType || '').toLowerCase()] || 'application/octet-stream';
}

/**
 * Decode either a data URL, a raw base64 string, a Blob, or binary data.
 *
 * @param {unknown} value
 * @param {string | null | undefined} fileType
 * @returns {Blob | null}
 */
export function legacyFileToBlob(value, fileType) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }

    const dataUrl = trimmed.startsWith('data:')
      ? trimmed
      : `data:${mimeForFileType(fileType)};base64,${trimmed.replace(/\s/g, '')}`;

    return dataUrlToBlob(dataUrl);
  }

  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    return value.slice(0, value.size, value.type || mimeForFileType(fileType));
  }

  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
    return new Blob([value], { type: mimeForFileType(fileType) });
  }

  return null;
}

/**
 * Convert one v2 document record into v3 metadata plus an optional file record.
 *
 * @param {object} doc
 * @returns {{ documentRecord: object, fileRecord: object | null }}
 */
export function migrateDocument(doc) {
  if (!doc || typeof doc !== 'object') {
    return { documentRecord: doc, fileRecord: null };
  }

  const inlineFile = doc.fileDataBase64 || doc.fileData;
  if (!inlineFile) {
    return { documentRecord: doc, fileRecord: null };
  }

  if (!doc.id) {
    throw new Error('Cannot migrate document file data without a document id');
  }

  const blob = legacyFileToBlob(inlineFile, doc.fileType);
  if (!blob) {
    throw new Error(`Cannot decode legacy file data for document ${doc.id}`);
  }

  const { fileDataBase64, fileData, buffer, arrayBuffer, ...documentRecord } = doc;
  const fileRecord = {
    docId: doc.id,
    blob,
    mimeType: blob.type || mimeForFileType(doc.fileType),
    fileName: doc.fileName || doc.title || doc.id,
    fileType: doc.fileType ?? null,
    size: blob.size,
    createdDate: doc.uploadDate || new Date().toISOString(),
  };

  return { documentRecord, fileRecord };
}

/**
 * Move legacy inline file data into the files store for every v2 document.
 * Runs inside the version-change transaction, so a failure rolls back the upgrade.
 *
 * @param {IDBTransaction} transaction
 * @returns {void}
 */
export function migrateLegacyDocuments(transaction) {
  const documents = transaction.objectStore('documents');
  const files = transaction.objectStore('files');
  const cursorRequest = documents.openCursor();

  cursorRequest.onerror = () => {
    transaction.abort();
  };

  cursorRequest.onsuccess = () => {
    const cursor = cursorRequest.result;
    if (!cursor) {
      return;
    }

    let migration;
    try {
      migration = migrateDocument(cursor.value);
    } catch (error) {
      transaction.abort();
      return;
    }

    if (migration.fileRecord) {
      const putRequest = files.put(migration.fileRecord);
      putRequest.onerror = () => transaction.abort();
    }

    if (migration.documentRecord !== cursor.value) {
      const updateRequest = cursor.update(migration.documentRecord);
      updateRequest.onerror = () => transaction.abort();
    }

    cursor.continue();
  };
}
