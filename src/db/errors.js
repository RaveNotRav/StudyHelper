/**
 * Error raised by the database layer. Callers can use `code` to distinguish
 * validation, missing-record, and transaction failures.
 */
export class DbError extends Error {
  /**
   * @param {string} message
   * @param {{ cause?: unknown, code?: string }} [options]
   */
  constructor(message, options = {}) {
    super(message, options);
    this.name = 'DbError';
    this.code = options.code || 'DB_ERROR';
  }
}
