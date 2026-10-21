import { normalizeWhitespace } from '../extraction/text.js';

export const BLANK = '_____';

/**
 * @param {unknown} value
 * @returns {string}
 */
export function capitalizeFirst(value) {
  const text = normalizeWhitespace(value);
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/**
 * @param {unknown} value
 * @returns {number}
 */
export function wordCount(value) {
  const words = normalizeWhitespace(value).match(/[a-z0-9][a-z0-9'-]*/giu);
  return words?.length ?? 0;
}

/**
 * Filter and normalize term/definition pairs. Facts and malformed entries are
 * ignored so each builder can decide whether it has enough usable input.
 *
 * @param {unknown} input
 * @returns {Array<{ kind?: string, term: string, definition: string, statement?: string }>}
 */
export function normalizeDefinitions(input) {
  if (!Array.isArray(input)) {
    return [];
  }

  const seen = new Set();
  const definitions = [];

  for (const item of input) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    if (item.kind && item.kind !== 'definition') {
      continue;
    }

    const term = normalizeWhitespace(item.term);
    const definition = normalizeWhitespace(item.definition);
    if (!term || !definition) {
      continue;
    }

    const key = `${term.toLowerCase()}::${definition.toLowerCase()}`;
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    definitions.push({ ...item, term, definition });
  }

  return definitions;
}

/**
 * @param {{ statement?: string }} definition
 * @returns {'is' | 'are'}
 */
export function getCopula(definition) {
  const match = String(definition.statement ?? '').match(/\s(?:is|are)\s/iu);
  return match?.[0]?.trim().toLowerCase() === 'are' ? 'are' : 'is';
}

/**
 * @param {{ term: string, definition: string, statement?: string }} definition
 * @returns {string}
 */
export function statementFor(definition) {
  const statement = normalizeWhitespace(definition.statement);

  if (
    statement &&
    !statement.includes(':') &&
    /\s(?:is|are)\s/iu.test(statement) &&
    /[.!?]$/u.test(statement)
  ) {
    return statement;
  }

  return `${capitalizeFirst(definition.term)} ${getCopula(definition)} ${definition.definition}.`;
}

/**
 * @param {{ term: string, definition: string, statement?: string }} definition
 * @param {{ term: string, definition: string }} other
 * @returns {string}
 */
export function falseStatementFor(definition, other) {
  return `${capitalizeFirst(definition.term)} ${getCopula(definition)} ${other.definition}.`;
}

/**
 * @param {string} text
 * @param {string} answer
 * @returns {boolean}
 */
export function containsAnswer(text, answer) {
  return normalizeWhitespace(text).toLowerCase().includes(normalizeWhitespace(answer).toLowerCase());
}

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
