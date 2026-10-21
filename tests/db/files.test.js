// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DB_NAME, closeDatabase, openDatabase } from '../../src/db/schema.js';
import { deleteFile, getFile, saveFile } from '../../src/db/files.js';

const PDF_MIME = 'application/pdf';
const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

function deleteDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Database deletion blocked'));
  });
}

function putRecord(storeName, value) {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readwrite');
        transaction.objectStore(storeName).put(value);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error ?? new Error('Write aborted'));
      }),
  );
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

function bytesToDataUrl(bytes, mimeType) {
  return `data:${mimeType};base64,${btoa(String.fromCharCode(...bytes))}`;
}

async function readBlobBytes(blob) {
  return new Uint8Array(await blob.arrayBuffer());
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

describe('saveFile', () => {
  it('stores a Blob and returns its metadata', async () => {
    const bytes = Uint8Array.from([0, 1, 2, 3, 255, 254]);
    const blob = new Blob([bytes], { type: PDF_MIME });

    const saved = await saveFile({
      docId: 'doc_saved_pdf',
      blob,
      fileName: 'lecture.pdf',
      fileType: 'pdf',
      createdDate: '2026-01-01T00:00:00.000Z',
    });

    expect(saved).toMatchObject({
      docId: 'doc_saved_pdf',
      fileName: 'lecture.pdf',
      fileType: 'pdf',
      mimeType: PDF_MIME,
      size: bytes.length,
      createdDate: '2026-01-01T00:00:00.000Z',
      source: 'blob',
    });

    const file = await getFile('doc_saved_pdf');
    expect(file).not.toBeNull();
    expect(file.source).toBe('blob');
    expect(await readBlobBytes(file.blob)).toEqual(bytes);
  });

  it('falls back to the file type MIME when the Blob has no type', async () => {
    const blob = new Blob([Uint8Array.from([1, 2, 3])]);

    await saveFile({
      docId: 'doc_saved_pptx',
      blob,
      fileName: 'deck.pptx',
      fileType: 'pptx',
    });

    const file = await getFile('doc_saved_pptx');
    expect(file.mimeType).toBe(PPTX_MIME);
  });

  it('overwrites the existing file for the same document', async () => {
    const first = new Blob([Uint8Array.from([1, 1, 1])], { type: PDF_MIME });
    const second = new Blob([Uint8Array.from([2, 2, 2, 2])], { type: PDF_MIME });

    await saveFile({ docId: 'doc_overwrite', blob: first, fileName: 'first.pdf', fileType: 'pdf' });
    await saveFile({
      docId: 'doc_overwrite',
      blob: second,
      fileName: 'second.pdf',
      fileType: 'pdf',
    });

    expect(await getAll('files')).toHaveLength(1);
    const file = await getFile('doc_overwrite');
    expect(file.fileName).toBe('second.pdf');
    expect(await readBlobBytes(file.blob)).toEqual(Uint8Array.from([2, 2, 2, 2]));
  });

  it('rejects invalid input', async () => {
    await expect(saveFile({ docId: '', blob: new Blob(['x']) })).rejects.toThrow(TypeError);
    await expect(saveFile({ docId: 'doc_invalid', blob: 'not a blob' })).rejects.toThrow(
      TypeError,
    );
    expect(await getAll('files')).toEqual([]);
  });
});

describe('deleteFile', () => {
  it('deletes a stored file and reports whether it existed', async () => {
    await saveFile({
      docId: 'doc_delete',
      blob: new Blob([Uint8Array.from([9, 9])], { type: PDF_MIME }),
      fileName: 'delete.pdf',
      fileType: 'pdf',
    });

    expect(await deleteFile('doc_delete')).toBe(true);
    expect(await getFile('doc_delete')).toBeNull();
    expect(await getAll('files')).toEqual([]);
    expect(await deleteFile('doc_delete')).toBe(false);
  });
});

describe('legacy base64 fallback', () => {
  it('reads an unmigrated data URL when no file record exists', async () => {
    const bytes = new TextEncoder().encode('%PDF-1.4\nlegacy');
    await putRecord('documents', {
      id: 'doc_legacy',
      title: 'Legacy',
      fileName: 'legacy.pdf',
      fileType: 'pdf',
      uploadDate: '2026-01-02T00:00:00.000Z',
      parsedText: 'Legacy text',
      slides: [],
      fileDataBase64: bytesToDataUrl(bytes, PDF_MIME),
    });

    const file = await getFile('doc_legacy');

    expect(file).toMatchObject({
      docId: 'doc_legacy',
      fileName: 'legacy.pdf',
      fileType: 'pdf',
      mimeType: PDF_MIME,
      size: bytes.length,
      source: 'legacy-base64',
    });
    expect(await readBlobBytes(file.blob)).toEqual(bytes);
  });

  it('reads raw base64 and falls back again after a Blob is deleted', async () => {
    const rawBase64 = btoa('%PDF-1.4\nraw');
    const bytes = new TextEncoder().encode('%PDF-1.4\nraw');
    await putRecord('documents', {
      id: 'doc_raw_legacy',
      title: 'Raw legacy',
      fileName: 'raw.pdf',
      fileType: 'pdf',
      uploadDate: '2026-01-03T00:00:00.000Z',
      parsedText: 'Raw text',
      slides: [],
      fileDataBase64: rawBase64,
    });

    const legacyFile = await getFile('doc_raw_legacy');
    expect(legacyFile.source).toBe('legacy-base64');
    expect(legacyFile.mimeType).toBe(PDF_MIME);
    expect(await readBlobBytes(legacyFile.blob)).toEqual(bytes);

    await saveFile({
      docId: 'doc_raw_legacy',
      blob: new Blob([Uint8Array.from([7, 7])], { type: PDF_MIME }),
      fileName: 'raw.pdf',
      fileType: 'pdf',
    });
    expect((await getFile('doc_raw_legacy')).source).toBe('blob');

    expect(await deleteFile('doc_raw_legacy')).toBe(true);
    const fallback = await getFile('doc_raw_legacy');
    expect(fallback.source).toBe('legacy-base64');
    expect(await readBlobBytes(fallback.blob)).toEqual(bytes);
  });

  it('logs malformed legacy data and returns null instead of throwing', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    await putRecord('documents', {
      id: 'doc_malformed',
      title: 'Malformed',
      fileName: 'broken.pdf',
      fileType: 'pdf',
      uploadDate: '2026-01-04T00:00:00.000Z',
      parsedText: 'Broken',
      slides: [],
      fileDataBase64: 'data:application/pdf;base64,!!!!',
    });

    expect(await getFile('doc_malformed')).toBeNull();
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('doc_malformed'),
      expect.any(Error),
    );
  });
});
