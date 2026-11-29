import { dataUrlToBlob } from '../lib/blob.js';

const MIME_BY_FILE_TYPE = Object.freeze({
  pdf: 'application/pdf',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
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
 * The original inline file data is intentionally retained until an explicit
 * cleanup step, so the migration itself never destroys source data.
 *
 * @param {object} doc
 * @returns {{ documentRecord: object, fileRecord: object | null, error: Error | null }}
 */
export function migrateDocument(doc) {
  if (!doc || typeof doc !== 'object') {
    return { documentRecord: doc, fileRecord: null, error: null };
  }

  if (typeof doc.hasFile === 'boolean') {
    return { documentRecord: doc, fileRecord: null, error: null };
  }

  const inlineFile = doc.fileDataBase64 || doc.fileData;
  if (!inlineFile) {
    return {
      documentRecord: { ...doc, hasFile: false },
      fileRecord: null,
      error: null,
    };
  }

  if (!doc.id) {
    return {
      documentRecord: { ...doc, hasFile: false },
      fileRecord: null,
      error: new Error('Cannot migrate document file data without a document id'),
    };
  }

  let blob;
  try {
    blob = legacyFileToBlob(inlineFile, doc.fileType);
    if (!blob) {
      throw new Error(`Cannot decode legacy file data for document ${doc.id}`);
    }
  } catch (error) {
    return {
      documentRecord: { ...doc, hasFile: false },
      fileRecord: null,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }

  const fileRecord = {
    docId: doc.id,
    blob,
    mimeType: blob.type || mimeForFileType(doc.fileType),
    fileName: doc.fileName || doc.title || doc.id,
    fileType: doc.fileType ?? null,
    size: blob.size,
    createdDate: doc.uploadDate || new Date().toISOString(),
  };

  return {
    documentRecord: { ...doc, hasFile: true },
    fileRecord,
    error: null,
  };
}

/**
 * Move legacy inline file data into the files store for every v2 document.
 * Runs inside the version-change transaction, so database failures roll back.
 * Malformed files are logged and skipped without aborting the whole upgrade.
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

    const migration = migrateDocument(cursor.value);

    if (migration.error) {
      console.error(
        `Failed to migrate legacy file data for document ${cursor.value?.id ?? '(unknown)'}:`,
        migration.error,
      );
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
