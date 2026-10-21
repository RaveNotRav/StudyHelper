// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

function bytesToDataUrl(bytes, mimeType) {
  return `data:${mimeType};base64,${btoa(String.fromCharCode(...bytes))}`;
}

async function readBlobBytes(blob) {
  return new Uint8Array(await blob.arrayBuffer());
}

async function seedV2(documents, quizzes = []) {
  const db = await openV2();
  await putAll(db, 'documents', documents);
  await putAll(db, 'quizzes', quizzes);
  db.close();
}

function buildLegacyData() {
  const pdfBytes = new TextEncoder().encode(LEGACY_TEXT);
  const legacyDocument = {
    id: DOC_ID,
    title: 'Legacy PDF',
    fileName: 'legacy.pdf',
    fileType: 'pdf',
    fileSize: pdfBytes.length,
    pageCount: 2,
    uploadDate: '2026-01-02T03:04:05.000Z',
    parsedText: 'Page one content\nPage two content',
    slides: [
      { slideNumber: 1, title: 'Page 1', content: 'Alpha', lines: ['Alpha'] },
      { slideNumber: 2, title: 'Page 2', content: 'Beta', lines: ['Beta'] },
    ],
    fileDataBase64: bytesToDataUrl(pdfBytes, PDF_MIME),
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

  return { legacyDocument, textOnlyDocument, quizzes, pdfBytes };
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

  it('upgrades real-shaped v2 records non-destructively and opens the old file', async () => {
    const { legacyDocument, textOnlyDocument, quizzes, pdfBytes } = buildLegacyData();
    await seedV2([legacyDocument, textOnlyDocument], quizzes);

    const db = await openDatabase();
    expect(db.version).toBe(3);

    const documents = await getAll(db, STORE_NAMES.documents);
    expect(documents).toHaveLength(2);

    const migratedDocument = documents.find((document) => document.id === DOC_ID);
    expect(migratedDocument).toEqual({ ...legacyDocument, hasFile: true });
    expect(migratedDocument.fileDataBase64).toBe(legacyDocument.fileDataBase64);
    expect(migratedDocument.parsedText).toBe(legacyDocument.parsedText);
    expect(migratedDocument.slides).toEqual(legacyDocument.slides);

    const untouchedDocument = documents.find((document) => document.id === textOnlyDocument.id);
    expect(untouchedDocument).toEqual({ ...textOnlyDocument, hasFile: false });

    expect(await getAll(db, STORE_NAMES.quizzes)).toEqual(quizzes);

    const files = await getAll(db, STORE_NAMES.files);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({
      docId: DOC_ID,
      fileName: 'legacy.pdf',
      fileType: 'pdf',
      mimeType: PDF_MIME,
      size: pdfBytes.length,
      createdDate: legacyDocument.uploadDate,
    });
    expect(files[0].blob).toBeInstanceOf(Blob);
    expect(await readBlobBytes(files[0].blob)).toEqual(pdfBytes);

    const file = await getFile(DOC_ID);
    expect(file).not.toBeNull();
    expect(file).toMatchObject({
      docId: DOC_ID,
      fileName: 'legacy.pdf',
      fileType: 'pdf',
      mimeType: PDF_MIME,
      size: pdfBytes.length,
      source: 'blob',
    });
    expect(await readBlobBytes(file.blob)).toEqual(pdfBytes);

    await closeDatabase();
    const reopened = await openDatabase();
    expect(reopened.version).toBe(3);
    expect(await getAll(reopened, STORE_NAMES.documents)).toHaveLength(2);
    expect(await getAll(reopened, STORE_NAMES.quizzes)).toEqual(quizzes);
    expect(await getAll(reopened, STORE_NAMES.files)).toHaveLength(1);

    const reopenedFile = await getFile(DOC_ID);
    expect(reopenedFile).not.toBeNull();
    expect(await readBlobBytes(reopenedFile.blob)).toEqual(pdfBytes);
  });

  it('marks a document with no inline file as hasFile=false', async () => {
    const document = {
      id: 'doc_no_file',
      title: 'Missing file',
      fileType: 'pdf',
      fileSize: 0,
      pageCount: 0,
      uploadDate: '2026-01-04T03:04:05.000Z',
      parsedText: 'Text only',
      slides: [],
    };

    await seedV2([document]);

    const db = await openDatabase();
    const [migrated] = await getAll(db, STORE_NAMES.documents);

    expect(migrated).toEqual({ ...document, hasFile: false });
    expect(await getAll(db, STORE_NAMES.files)).toEqual([]);
    expect(await getFile(document.id)).toBeNull();
  });

  it('migrates PDF and PPTX records with the correct MIME type and bytes', async () => {
    const pdfBytes = new TextEncoder().encode('%PDF-1.7\npdf payload');
    const pptxBytes = Uint8Array.from([80, 75, 3, 4, 0, 1, 2, 255, 254, 10, 13]);
    const documents = [
      {
        id: 'doc_mime_pdf',
        title: 'PDF',
        fileName: 'file.pdf',
        fileType: 'pdf',
        fileSize: pdfBytes.length,
        uploadDate: '2026-01-05T00:00:00.000Z',
        parsedText: 'PDF text',
        slides: [],
        fileDataBase64: bytesToDataUrl(pdfBytes, PDF_MIME),
      },
      {
        id: 'doc_mime_pptx',
        title: 'PPTX',
        fileName: 'file.pptx',
        fileType: 'pptx',
        fileSize: pptxBytes.length,
        uploadDate: '2026-01-06T00:00:00.000Z',
        parsedText: 'PPTX text',
        slides: [{ slideNumber: 1, title: 'Slide 1', content: 'Text', lines: ['Text'] }],
        fileDataBase64: bytesToDataUrl(pptxBytes, PPTX_MIME),
      },
    ];

    await seedV2(documents);

    const db = await openDatabase();
    const files = await getAll(db, STORE_NAMES.files);
    expect(files).toHaveLength(2);

    const pdfFile = files.find((file) => file.docId === 'doc_mime_pdf');
    const pptxFile = files.find((file) => file.docId === 'doc_mime_pptx');

    expect(pdfFile.mimeType).toBe(PDF_MIME);
    expect(pptxFile.mimeType).toBe(PPTX_MIME);
    expect(await readBlobBytes(pdfFile.blob)).toEqual(pdfBytes);
    expect(await readBlobBytes(pptxFile.blob)).toEqual(pptxBytes);

    expect((await getFile('doc_mime_pdf')).mimeType).toBe(PDF_MIME);
    expect((await getFile('doc_mime_pptx')).mimeType).toBe(PPTX_MIME);
  });

  it('logs malformed data URLs, keeps the document, and continues the upgrade', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const goodBytes = new TextEncoder().encode('%PDF-1.4\nvalid');
    const badDocument = {
      id: 'doc_bad_file',
      title: 'Broken file',
      fileName: 'broken.pdf',
      fileType: 'pdf',
      fileSize: 10,
      uploadDate: '2026-01-07T00:00:00.000Z',
      parsedText: 'Broken',
      slides: [],
      fileDataBase64: 'data:application/pdf;base64,!!!!',
    };
    const goodDocument = {
      id: 'doc_good_file',
      title: 'Good file',
      fileName: 'good.pdf',
      fileType: 'pdf',
      fileSize: goodBytes.length,
      uploadDate: '2026-01-08T00:00:00.000Z',
      parsedText: 'Good',
      slides: [],
      fileDataBase64: bytesToDataUrl(goodBytes, PDF_MIME),
    };

    await seedV2([badDocument, goodDocument]);

    const db = await openDatabase();
    const documents = await getAll(db, STORE_NAMES.documents);

    expect(documents.find((document) => document.id === badDocument.id)).toEqual({
      ...badDocument,
      hasFile: false,
    });
    expect(documents.find((document) => document.id === goodDocument.id)).toEqual({
      ...goodDocument,
      hasFile: true,
    });

    const files = await getAll(db, STORE_NAMES.files);
    expect(files).toHaveLength(1);
    expect(files[0].docId).toBe(goodDocument.id);

    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining(badDocument.id),
      expect.any(Error),
    );
    expect(await getFile(badDocument.id)).toBeNull();
  });

  it('does not duplicate file records when the v3 database is reopened', async () => {
    const { legacyDocument } = buildLegacyData();
    await seedV2([legacyDocument]);

    await openDatabase();
    expect(await getAll(await openDatabase(), STORE_NAMES.files)).toHaveLength(1);

    await closeDatabase();
    const second = await openDatabase();
    expect(await getAll(second, STORE_NAMES.files)).toHaveLength(1);

    await closeDatabase();
    const third = await openDatabase();
    expect(await getAll(third, STORE_NAMES.files)).toHaveLength(1);
  });
});
