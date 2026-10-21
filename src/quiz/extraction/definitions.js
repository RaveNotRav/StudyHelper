import { isMetadataLine, normalizeWhitespace } from './text.js';

const BLOCKED_TERMS = new Set([
  'this',
  'that',
  'these',
  'those',
  'it',
  'they',
  'there',
  'here',
  'we',
  'you',
  'i',
  'he',
  'she',
  'one',
  'what',
  'who',
  'which',
  'when',
  'where',
  'why',
  'how',
  'note',
  'example',
  'tip',
  'warning',
  'remember',
  'key idea',
  'key terms',
  'key concepts',
  'definition',
  'important',
  'summary',
  'introduction',
  'agenda',
  'outline',
  'for example',
  'for instance',
]);

const DEFINITION_PATTERNS = [
  /^(?<term>.+?)\s+(?:is|are)\s+(?:defined\s+as|known\s+as)\s+(?<definition>.+)$/iu,
  /^(?<term>.+?)\s+(?:refers?\s+to|means)\s+(?<definition>.+)$/iu,
  /^(?<term>.+?)\s+(?:is|are)\s+(?<definition>.+)$/iu,
  /^(?<term>[^:]{2,80}):\s*(?<definition>.+)$/u,
];

/**
 * @param {string} value
 * @returns {string}
 */
function normalizeTerm(value) {
  return normalizeWhitespace(value)
    .replace(/^["'“”‘’]+|["'“”‘’]+$/gu, '')
    .replace(/^(?:in\s+[^,]{1,30},\s*|(?:for example|for instance),\s*)/iu, '')
    .replace(/^(?:the|a|an)\s+/iu, '')
    .replace(/[.:;,!?]+$/u, '')
    .trim();
}

/**
 * @param {string} value
 * @returns {string}
 */
function normalizeDefinition(value) {
  return normalizeWhitespace(value)
    .replace(/^["'“”‘’]+|["'“”‘’]+$/gu, '')
    .replace(/[.!?;:,]+$/u, '')
    .trim();
}

/**
 * @param {string} term
 * @returns {boolean}
 */
function isValidTerm(term) {
  if (term.length < 2 || term.length > 80) {
    return false;
  }

  const words = term.split(/\s+/u);
  if (words.length > 10) {
    return false;
  }
  if (/[?!]/u.test(term) || /https?:|www\./iu.test(term)) {
    return false;
  }
  if (/^\d[\d\s.,-]*$/u.test(term)) {
    return false;
  }

  const lower = term.toLowerCase();
  if (BLOCKED_TERMS.has(lower)) {
    return false;
  }
  if (/^(?:there|here)\b/iu.test(lower)) {
    return false;
  }
  if (/^(?:slide|page)\s*\d+/iu.test(lower)) {
    return false;
  }

  return true;
}

/**
 * @param {string} definition
 * @returns {boolean}
 */
function isValidDefinition(definition) {
  const words = definition.split(/\s+/u).filter((word) => /[a-z0-9]/iu.test(word));

  return (
    definition.length >= 6 &&
    words.length >= 2 &&
    !definition.endsWith('?') &&
    !/https?:|www\./iu.test(definition) &&
    !/^(?:slide|page)\s*\d+/iu.test(definition)
  );
}

/**
 * Parse one sentence or bullet into a term/definition pair.
 *
 * @param {unknown} value
 * @returns {{ kind: 'definition', term: string, definition: string, statement: string } | null}
 */
export function parseDefinition(value) {
  const statement = normalizeWhitespace(value);
  if (!statement || statement.endsWith('?') || isMetadataLine(statement)) {
    return null;
  }

  for (const pattern of DEFINITION_PATTERNS) {
    const match = statement.match(pattern);
    if (!match?.groups) {
      continue;
    }

    const term = normalizeTerm(match.groups.term);
    const definition = normalizeDefinition(match.groups.definition);

    if (isValidTerm(term) && isValidDefinition(definition)) {
      return { kind: 'definition', term, definition, statement };
    }
  }

  return null;
}
