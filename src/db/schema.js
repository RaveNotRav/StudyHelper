import { migrateLegacyDocuments } from './migration.js';

export const DB_NAME = 'StudyHelperDB';
export const DB_VERSION = 3;

export const STORE_NAMES = Object.freeze({
  documents: 'documents',
  files: 'files',
  quizzes: 'quizzes',
});

/**
 * @param {IDBDatabase} db
 * @param {IDBTransaction} transaction
 * @param {string} name
 * @param {IDBObjectStoreParameters} options
 * @returns {IDBObjectStore}
 */
function ensureStore(db, transaction, name, options) {
  return db.objectStoreNames.contains(name)
    ? transaction.objectStore(name)
    : db.createObjectStore(name, options);
}

/**
 * @param {IDBObjectStore} store
 * @param {string} name
 * @param {string} keyPath
 * @param {IDBIndexParameters} [options]
 */
function ensureIndex(store, name, keyPath, options = { unique: false }) {
  if (!store.indexNames.contains(name)) {
    store.createIndex(name, keyPath, options);
  }
}

/**
 * Create or reconcile the v3 object stores and indexes.
 *
 * @param {IDBDatabase} db
 * @param {IDBTransaction} transaction
 * @returns {void}
 */
export function ensureSchema(db, transaction) {
  const documents = ensureStore(db, transaction, STORE_NAMES.documents, { keyPath: 'id' });
  ensureIndex(documents, 'uploadDate', 'uploadDate');
  ensureIndex(documents, 'title', 'title');

  const quizzes = ensureStore(db, transaction, STORE_NAMES.quizzes, { keyPath: 'id' });
  ensureIndex(quizzes, 'docId', 'docId');
  ensureIndex(quizzes, 'createdDate', 'createdDate');

  ensureStore(db, transaction, STORE_NAMES.files, { keyPath: 'docId' });
}

/**
 * Run the v2 -> v3 migration inside the version-change transaction.
 *
 * @param {IDBDatabase} db
 * @param {number} oldVersion
 * @param {IDBTransaction | null} transaction
 * @returns {void}
 */
export function upgradeDatabase(db, oldVersion, transaction) {
  if (!transaction) {
    throw new Error('Database upgrade requires a version-change transaction');
  }

  ensureSchema(db, transaction);

  if (oldVersion < DB_VERSION) {
    migrateLegacyDocuments(transaction);
  }
}

let dbPromise = null;

/**
 * Open the shared v3 database connection, upgrading v2 data on first open.
 *
 * @returns {Promise<IDBDatabase>}
 */
export function openDatabase() {
  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      try {
        upgradeDatabase(request.result, event.oldVersion, request.transaction);
      } catch (error) {
        request.transaction?.abort();
        reject(error);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open database'));
    request.onblocked = () =>
      reject(new Error('Database upgrade blocked by another open connection'));
  }).catch((error) => {
    dbPromise = null;
    throw error;
  });

  return dbPromise;
}

/**
 * Close the shared connection. Primarily used before tests or destructive resets.
 *
 * @returns {Promise<void>}
 */
export function closeDatabase() {
  const pending = dbPromise;
  dbPromise = null;

  if (!pending) {
    return Promise.resolve();
  }

  return pending
    .then((db) => {
      db.close();
    })
    .catch(() => {});
}
