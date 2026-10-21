// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DB_NAME, closeDatabase, openDatabase } from '../../src/db/schema.js';
import { saveFile } from '../../src/db/files.js';
import {
  deleteDocument,
  getDocument,
  listDocuments,
  saveDocument,
  updateDocumentTitle,
} from '../../src/db/documents.js';
import { DbError } from '../../src/db/errors.js';

const DOC_ID = 'doc_cascade';
const OTHER_DOC_ID = 'doc_other';
const LARGE_BASE64 = 'A'.repeat(300_000);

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

async function seedCascade() {
  await putRecord('documents', {
    id: DOC_ID,
    title: 'Original title',
    fileName: 'large.pdf',
    fileType: 'pdf',
    fileSize: 3,
    pageCount: 1,
    uploadDate: '2026-02-03T04:05:06.000Z',
    parsedText: 'Cascade text',
    slides: [],
    hasFile: true,
    fileDataBase64: LARGE_BASE64,
  });
  await putRecord('documents', {
    id: OTHER_DOC_ID,
    title: 'Other document',
    fileName: 'other.pdf',
    fileType: 'pdf',
    uploadDate: '2026-02-04T04:05:06.000Z',
    parsedText: 'Other text',
    slides: [],
    hasFile: false,
  });

  await saveFile({
    docId: DOC_ID,
    blob: new Blob([Uint8Array.from([1, 2, 3])], { type: 'application/pdf' }),
    fileName: 'large.pdf',
    fileType: 'pdf',
  });

  await putRecord('quizzes', {
    id: 'quiz_cascade_1',
    docId: DOC_ID,
    quizType: 'multiple_choice',
    score: 1,
    maxScore: 2,
    createdDate: '2026-02-03T05:00:00.000Z',
  });
  await putRecord('quizzes', {
    id: 'quiz_cascade_2',
    docId: DOC_ID,
    quizType: 'identification',
    score: 2,
    maxScore: 2,
    createdDate: '2026-02-03T06:00:00.000Z',
  });
  await putRecord('quizzes', {
    id: 'quiz_other',
    docId: OTHER_DOC_ID,
    quizType: 'true_false',
    score: 1,
    maxScore: 1,
    createdDate: '2026-02-04T05:00:00.000Z',
  });
}

beforeEach(async () => {
  await closeDatabase();
  await deleteDatabase();
});

afterEach(async () => {
  await closeDatabase();
  await deleteDatabase();
});

describe('listDocuments', () => {
  it('omits Blobs and large legacy fileDataBase64 values', async () => {
    await putRecord('documents', {
      id: 'doc_large',
      title: 'Large document',
      fileName: 'large.pdf',
      fileType: 'pdf',
      pageCount: 4,
      uploadDate: '2026-02-01T00:00:00.000Z',
      parsedText: 'Metadata only',
      slides: [],
      hasFile: true,
      fileDataBase64: LARGE_BASE64,
      fileData: 'raw legacy payload',
      blob: new Blob(['direct blob']),
    });

    const listed = await listDocuments();

    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      id: 'doc_large',
      title: 'Large document',
      fileName: 'large.pdf',
      pageCount: 4,
      hasFile: true,
    });
    expect(listed[0]).not.toHaveProperty('fileDataBase64');
    expect(listed[0]).not.toHaveProperty('fileData');
    expect(listed[0]).not.toHaveProperty('blob');
    expect(JSON.stringify(listed).length).toBeLessThan(5_000);

    const stored = await getAll('documents');
    expect(stored[0].fileDataBase64).toHaveLength(LARGE_BASE64.length);
    expect(stored[0].fileData).toBe('raw legacy payload');
    expect(stored[0].blob).toBeInstanceOf(Blob);
  });
});

describe('document CRUD', () => {
  it('creates, reads, and updates metadata without returning inline payloads', async () => {
    const saved = await saveDocument({
      id: 'doc_new',
      title: 'New document',
      uploadDate: '2026-02-02T00:00:00.000Z',
      parsedText: 'New text',
      slides: [],
      fileDataBase64: LARGE_BASE64,
    });

    expect(saved).not.toHaveProperty('fileDataBase64');
    expect(saved.title).toBe('New document');

    const loaded = await getDocument('doc_new');
    expect(loaded).not.toHaveProperty('fileDataBase64');
    expect(loaded.parsedText).toBe('New text');
    expect(await getDocument('doc_missing')).toBeNull();

    const updated = await updateDocumentTitle('doc_new', '  Renamed document  ');
    expect(updated.title).toBe('Renamed document');
    expect(updated).not.toHaveProperty('fileDataBase64');
    expect((await getDocument('doc_new')).title).toBe('Renamed document');

    const stored = await getAll('documents');
    expect(stored[0].fileDataBase64).toBe(LARGE_BASE64);
  });

  it('rejects updateDocumentTitle for a missing id with DbError', async () => {
    await expect(updateDocumentTitle('missing_document', 'New title')).rejects.toMatchObject({
      name: 'DbError',
      code: 'NOT_FOUND',
    });
    expect(await getAll('documents')).toEqual([]);
  });
});

describe('deleteDocument', () => {
  it('cascades the document, file, and quizzes in one operation', async () => {
    await seedCascade();

    expect(await deleteDocument(DOC_ID)).toBe(true);

    expect((await getAll('documents')).map((document) => document.id)).toEqual([OTHER_DOC_ID]);
    expect(await getAll('files')).toEqual([]);
    expect((await getAll('quizzes')).map((quiz) => quiz.id)).toEqual(['quiz_other']);
    expect(await deleteDocument(DOC_ID)).toBe(false);
  });

  it('rolls back every delete when an error occurs mid-cascade', async () => {
    await seedCascade();

    let failure;
    try {
      await deleteDocument(DOC_ID, {
        beforeCommit: () => {
          throw new Error('forced mid-delete failure');
        },
      });
    } catch (error) {
      failure = error;
    }

    expect(failure).toBeInstanceOf(DbError);
    expect(failure.cause).toBeInstanceOf(Error);
    expect(failure.cause.message).toBe('forced mid-delete failure');

    expect((await getAll('documents')).map((document) => document.id).sort()).toEqual([
      DOC_ID,
      OTHER_DOC_ID,
    ]);
    expect((await getAll('files')).map((file) => file.docId)).toEqual([DOC_ID]);
    expect((await getAll('quizzes')).map((quiz) => quiz.id).sort()).toEqual([
      'quiz_cascade_1',
      'quiz_cascade_2',
      'quiz_other',
    ]);
  });
});
