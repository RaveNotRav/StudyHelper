import { filterLessonText } from './exclusions.js';
import { normalizeWhitespace, splitIntoUnits } from './text.js';

const NUMBER_WORDS = new Map([
  ['two', 2],
  ['three', 3],
  ['four', 4],
  ['five', 5],
  ['six', 6],
  ['seven', 7],
  ['eight', 8],
  ['nine', 9],
  ['ten', 10],
]);

const COUNT = '\\d+|one|two|three|four|five|six|seven|eight|nine|ten';
const KIND = 'types?|levels?|steps?|stages?|phases?|categories|kinds?';

const ENUMERATION_PATTERNS = [
  new RegExp(
    `^(?:the\\s+)?(?:there\\s+are\\s+)?(?<count>${COUNT})\\s+(?<kind>${KIND})\\s+of\\s+(?<subject>.+?)(?:\\s+(?:are|include|includes|consist\\s+of|consists\\s+of)|:)\\s+(?<items>.+)$`,
    'iu',
  ),
  new RegExp(
    `^(?<subject>.+?)\\s+(?:has|includes|consists\\s+of|is\\s+divided\\s+into)\\s+(?<count>${COUNT})\\s+(?<kind>${KIND})\\s*:?\\s*(?<items>.+)$`,
    'iu',
  ),
  new RegExp(
    `^(?<subject>.+?)\\s*:\\s*(?<count>${COUNT})\\s+(?<kind>${KIND})\\s*[:\\-]\\s*(?<items>.+)$`,
    'iu',
  ),
];

/**
 * @param {string} value
 * @returns {number}
 */
function parseCount(value) {
  const numeric = Number(value);
  if (Number.isInteger(numeric) && numeric > 0) {
    return numeric;
  }
  return NUMBER_WORDS.get(value.toLowerCase()) ?? 0;
}

/**
 * @param {string} value
 * @returns {string}
 */
function cleanSubject(value) {
  return normalizeWhitespace(value)
    .replace(/^(?:the|a|an)\s+/iu, '')
    .replace(/[.:;,!?]+$/u, '')
    .trim();
}

/**
 * @param {string} value
 * @returns {string[]}
 */
function splitItems(value) {
  return value
    .split(/\s*(?:,|;|\band\b)\s*/iu)
    .map((item) =>
      normalizeWhitespace(item)
        .replace(/^(?:and|or)\s+/iu, '')
        .replace(/[.!?;:]+$/u, '')
        .trim(),
    )
    .filter((item) => item.length >= 2 && item.length <= 80);
}

/**
 * Parse one sentence that explicitly enumerates types, levels, steps, or
 * categories.
 *
 * @param {unknown} value
 * @returns {{
 *   kind: 'enumeration',
 *   term: string,
 *   definition: string,
 *   items: string[],
 *   enumerationKind: string,
 *   statement: string
 * } | null}
 */
export function parseEnumeration(value) {
  const statement = normalizeWhitespace(value);
  if (!statement || statement.endsWith('?')) {
    return null;
  }

  for (const pattern of ENUMERATION_PATTERNS) {
    const match = statement.match(pattern);
    if (!match?.groups) {
      continue;
    }

    const count = parseCount(match.groups.count);
    const subject = cleanSubject(match.groups.subject);
    const items = splitItems(match.groups.items);
    if (!count || !subject || items.length < 2 || items.length > 10) {
      continue;
    }

    return {
      kind: 'enumeration',
      term: subject,
      definition: items.join(', '),
      items,
      enumerationKind: normalizeWhitespace(match.groups.kind).toLowerCase(),
      statement,
    };
  }

  return null;
}

/**
 * Extract explicit enumerations from lecture text.
 *
 * @param {unknown} text
 * @returns {Array<{
 *   kind: 'enumeration',
 *   term: string,
 *   definition: string,
 *   items: string[],
 *   enumerationKind: string,
 *   statement: string,
 *   topic: string
 * }>}
 */
export function extractEnumerations(text) {
  const enumerations = [];
  const seen = new Set();

  for (const unit of splitIntoUnits(filterLessonText(text))) {
    const enumeration = parseEnumeration(unit.text);
    if (!enumeration) {
      continue;
    }

    const key = `${enumeration.term.toLowerCase()}::${enumeration.items
      .map((item) => item.toLowerCase())
      .join('|')}`;
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    enumerations.push({ ...enumeration, topic: unit.topic || 'General' });
  }

  return enumerations;
}
