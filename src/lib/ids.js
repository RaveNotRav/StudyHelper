const PREFIX_PATTERN = /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/i;

let fallbackCounter = 0;

/**
 * Create a collision-resistant identifier with an optional prefix.
 *
 * @param {string} [prefix] Lowercase alphanumeric prefix, e.g. `doc` or `quiz`.
 * @returns {string}
 */
export function createId(prefix = '') {
  if (prefix !== '' && !PREFIX_PATTERN.test(prefix)) {
    throw new TypeError(`Invalid ID prefix: ${prefix}`);
  }

  const id = createUuid();
  return prefix ? `${prefix}_${id}` : id;
}

/**
 * @returns {string}
 */
function createUuid() {
  const cryptoApi = globalThis.crypto;

  if (typeof cryptoApi?.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }

  if (typeof cryptoApi?.getRandomValues === 'function') {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return [
      hex.slice(0, 8),
      hex.slice(8, 12),
      hex.slice(12, 16),
      hex.slice(16, 20),
      hex.slice(20),
    ].join('-');
  }

  fallbackCounter = (fallbackCounter + 1) % 0xffff;
  const random = Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `${Date.now().toString(36)}-${fallbackCounter.toString(36).padStart(4, '0')}-${random}`;
}

/**
 * @returns {string}
 */
export function createDocumentId() {
  return createId('doc');
}

/**
 * @returns {string}
 */
export function createFileId() {
  return createId('file');
}

/**
 * @returns {string}
 */
export function createQuizId() {
  return createId('quiz');
}

/**
 * @returns {string}
 */
export function createQuestionId() {
  return createId('q');
}

/**
 * @returns {string}
 */
export function createAttemptId() {
  return createId('attempt');
}
