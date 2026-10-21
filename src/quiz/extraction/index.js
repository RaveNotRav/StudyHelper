import { parseDefinition } from './definitions.js';
import { splitIntoUnits } from './text.js';

export {
  isMetadataLine,
  normalizeWhitespace,
  splitIntoUnits,
  splitSentences,
  stripBullet,
} from './text.js';
export { parseDefinition } from './definitions.js';

/**
 * @param {string} text
 * @returns {boolean}
 */
function isLikelyHeading(text) {
  const words = text.match(/[a-z][a-z'-]*/giu) ?? [];
  if (words.length === 0) {
    return true;
  }
  if (/[.!?]$/u.test(text)) {
    return false;
  }
  if (words.length <= 4) {
    return true;
  }

  const titleWords = words.filter((word) => /^[A-Z]/u.test(word)).length;
  return titleWords >= Math.ceil(words.length * 0.6);
}

/**
 * @param {{ text: string, bullet: boolean }} unit
 * @returns {boolean}
 */
function isUsefulFact(unit) {
  const { text, bullet } = unit;
  const words = text.match(/[a-z][a-z'-]*/giu) ?? [];

  if (text.endsWith('?') || text.endsWith(':')) {
    return false;
  }
  if (/=>|^[{}[\]();=<>]+$/u.test(text)) {
    return false;
  }
  if (
    /^(?:remember|consider|note|try|think|review|discuss|explore|imagine|suppose|let's|don't forget)\b/iu.test(
      text,
    ) &&
    words.length < 9
  ) {
    return false;
  }
  if (text === text.toUpperCase() && words.length <= 6) {
    return false;
  }
  if (isLikelyHeading(text)) {
    return false;
  }

  return words.length >= (bullet ? 5 : 6);
}

/**
 * Extract ordered, deduplicated definitions and usable facts from lecture text.
 *
 * @param {unknown} text
 * @returns {Array<{
 *   kind: 'definition' | 'fact',
 *   term: string | null,
 *   definition: string | null,
 *   statement: string
 * }>}
 */
export function extractFacts(text) {
  const facts = [];
  const seen = new Set();

  for (const unit of splitIntoUnits(text)) {
    const definition = parseDefinition(unit.text);
    const fact =
      definition ??
      (isUsefulFact(unit)
        ? { kind: 'fact', term: null, definition: null, statement: unit.text }
        : null);

    if (!fact) {
      continue;
    }

    const key =
      fact.kind === 'definition'
        ? `d:${fact.term.toLowerCase()}::${fact.definition.toLowerCase()}`
        : `f:${fact.statement.toLowerCase().replace(/[.!?]+$/u, '')}`;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    facts.push(fact);
  }

  return facts;
}

/**
 * @param {unknown} text
 * @returns {Array<{
 *   kind: 'definition',
 *   term: string,
 *   definition: string,
 *   statement: string
 * }>}
 */
export function extractDefinitions(text) {
  return extractFacts(text).filter((fact) => fact.kind === 'definition');
}
