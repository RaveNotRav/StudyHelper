// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DB_NAME,
  DB_VERSION,
  STORE_NAMES,
  closeDatabase,
  openDatabase,
} from '../../src/db/schema.js';
import { getFile } from '../../src/db/files.js';

const DOC_ID = 'doc_legacy_pdf';
const QUIZ_ID = 'result_legacy_1';
const LEGACY_TEXT = '%PDF-1.4\nlegacy study helper bytes\n%%EOF';

function deleteDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Database deletion blocked'));
  });
}

function openV2() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);

    request.onupgradeneeded = () => {
      const db = request.result;
      const documents = db.createObjectStore('documents', { keyPath: 'id' });
      documents.createIndex('uploadDate', 'uploadDate', { unique: false });
      documents.createIndex('title', 'title', { unique: false });

      const quizzes = db.createObjectStore('quizzes', { keyPath: 'id' });
      quizzes.createIndex('docId', 'docId', { unique: false });
      quizzes.createIndex('createdDate', 'createdDate', { unique: false });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function putAll(db, storeName, values) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, 'readwrite');
    const store = transaction.objectStore(storeName);
    for (const value of values) {
      store.put(value);
    }
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('Write aborted'));
  });
}

function getAll(db, storeName) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readBlobText(blob) {
  return blob.text();
}

function buildLegacyData() {
  const dataUrl = `data:application/pdf;base64,${btoa(LEGACY_TEXT)}`;
  const legacyDocument = {
    id: DOC_ID,
    title: 'Legacy PDF',
    fileName: 'legacy.pdf',
    fileType: 'pdf',
    fileSize: LEGACY_TEXT.length,
    pageCount: 2,
    uploadDate: '2026-01-02T03:04:05.000Z',
    parsedText: 'Page one content\nPage two content',
    slides: [
      { slideNumber: 1, title: 'Page 1', content: 'Alpha', lines: ['Alpha'] },
      { slideNumber: 2, title: 'Page 2', content: 'Beta', lines: ['Beta'] },
    ],
    fileDataBase64: dataUrl,
  };
  const textOnlyDocument = {
    id: 'doc_legacy_text',
    title: 'Legacy Text Notes',
    fileName: 'notes.txt',
    fileType: 'txt',
    fileSize: 5,
    pageCount: 0,
    uploadDate: '2026-01-03T03:04:05.000Z',
    parsedText: 'Notes',
    slides: [],
  };
  const quizzes = [
    {
      id: QUIZ_ID,
      docId: DOC_ID,
      quizType: 'random_mixed_50',
      score: 7,
      maxScore: 10,
      createdDate: '2026-01-02T04:05:06.000Z',
    },
    {
      id: 'result_legacy_2',
      docId: 'doc_legacy_text',
      quizType: 'identification',
      score: 2,
      maxScore: 3,
      createdDate: '2026-01-03T04:05:06.000Z',
    },
  ];

  return { legacyDocument, textOnlyDocument, quizzes };
}

beforeEach(async () => {
  await closeDatabase();
  await deleteDatabase();
});

afterEach(async () => {
  await closeDatabase();
  await deleteDatabase();
});

describe('v2 -> v3 migration', () => {
  it('creates the v3 stores on a fresh database', async () => {
    const db = await openDatabase();

    expect(db.version).toBe(DB_VERSION);
    expect(db.version).toBe(3);
    expect([...db.objectStoreNames].sort()).toEqual([
      STORE_NAMES.documents,
      STORE_NAMES.files,
      STORE_NAMES.quizzes,
    ]);
    expect(await getAll(db, STORE_NAMES.documents)).toEqual([]);
    expect(await getAll(db, STORE_NAMES.files)).toEqual([]);
    expect(await getAll(db, STORE_NAMES.quizzes)).toEqual([]);
  });

  it('upgrades real-shaped v2 records without data loss and opens the old file', async () => {
    const { legacyDocument, textOnlyDocument, quizzes } = buildLegacyData();
    const seedDb = await openV2();
    await putAll(seedDb, 'documents', [legacyDocument, textOnlyDocument]);
    await putAll(seedDb, 'quizzes', quizzes);
    seedDb.close();

    const db = await openDatabase();
    expect(db.version).toBe(3);
    expect([...db.objectStoreNames].sort()).toEqual([
      STORE_NAMES.documents,
      STORE_NAMES.files,
      STORE_NAMES.quizzes,
    ]);

    const documents = await getAll(db, STORE_NAMES.documents);
    expect(documents).toHaveLength(2);

    const migratedDocument = documents.find((document) => document.id === DOC_ID);
    const { fileDataBase64, ...expectedDocument } = legacyDocument;
    expect(migratedDocument).toEqual(expectedDocument);
    expect(migratedDocument).not.toHaveProperty('fileDataBase64');
    expect(migratedDocument.parsedText).toBe(legacyDocument.parsedText);
    expect(migratedDocument.slides).toEqual(legacyDocument.slides);

    const untouchedDocument = documents.find((document) => document.id === textOnlyDocument.id);
    expect(untouchedDocument).toEqual(textOnlyDocument);

    expect(await getAll(db, STORE_NAMES.quizzes)).toEqual(quizzes);

    const files = await getAll(db, STORE_NAMES.files);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({
      docId: DOC_ID,
      fileName: 'legacy.pdf',
      fileType: 'pdf',
      mimeType: 'application/pdf',
      size: LEGACY_TEXT.length,
      createdDate: legacyDocument.uploadDate,
    });
    expect(files[0].blob).toBeInstanceOf(Blob);

    const file = await getFile(DOC_ID);
    expect(file).not.toBeNull();
    expect(file).toMatchObject({
      docId: DOC_ID,
      fileName: 'legacy.pdf',
      fileType: 'pdf',
      mimeType: 'application/pdf',
      size: LEGACY_TEXT.length,
      source: 'blob',
    });
    expect(await readBlobText(file.blob)).toBe(LEGACY_TEXT);

    await closeDatabase();
    const reopened = await openDatabase();
    expect(reopened.version).toBe(3);
    expect(await getAll(reopened, STORE_NAMES.documents)).toHaveLength(2);
    expect(await getAll(reopened, STORE_NAMES.quizzes)).toEqual(quizzes);

    const reopenedFile = await getFile(DOC_ID);
    expect(reopenedFile).not.toBeNull();
    expect(await readBlobText(reopenedFile.blob)).toBe(LEGACY_TEXT);
  });
});
