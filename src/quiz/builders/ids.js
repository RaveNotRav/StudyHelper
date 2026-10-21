/**
 * @param {unknown} value
 * @returns {string}
 */
function slug(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '_')
    .replace(/^_+|_+$/gu, '')
    .slice(0, 32);
}

/**
 * @param {string} type
 * @param {number | string} seed
 * @param {string} [key]
 * @returns {string}
 */
export function makeQuestionId(type, seed, key = '') {
  const seedPart = slug(seed) || '0';
  const keyPart = slug(key);

  return keyPart ? `q_${type}_${seedPart}_${keyPart}` : `q_${type}_${seedPart}`;
}

/**
 * @param {string} seed
 * @param {number} index
 * @returns {string}
 */
export function makePairId(seed, index) {
  return `pair_${slug(seed) || '0'}_${index}`;
}
