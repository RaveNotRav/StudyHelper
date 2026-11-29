import {
  BOILERPLATE_TERM,
  IMPERATIVE_EXERCISE_START,
  parseDefinition,
  PSEUDOCODE_MARKER,
  SCRIPTURE_CITATION,
} from './definitions.js';
import { extractEnumerations, parseEnumeration } from './enumerations.js';
import {
  containsExcludedContent,
  filterLessonText,
  findExcludedContent,
  isExcludedLine,
  isExcludedSectionHeading,
} from './exclusions.js';
import {
  fixPdfKerning,
  hasUnbalancedDelimiters,
  isLikelyHeading,
  splitIntoUnits,
  stripQuoteAttribution,
} from './text.js';

export {
  cleanTopic,
  fixPdfKerning,
  hasUnbalancedDelimiters,
  isLikelyHeading,
  isMetadataLine,
  normalizeWhitespace,
  splitIntoUnits,
  splitSentences,
  stripBullet,
  stripQuoteAttribution,
} from './text.js';
export {
  containsExcludedContent,
  filterLessonText,
  findExcludedContent,
  isExcludedLine,
  isExcludedSectionHeading,
} from './exclusions.js';
export {
  BOILERPLATE_TERM,
  IMPERATIVE_EXERCISE_START,
  parseDefinition,
  PSEUDOCODE_MARKER,
  SCRIPTURE_CITATION,
} from './definitions.js';
export { extractEnumerations, parseEnumeration } from './enumerations.js';
export { detectQuantitativeLesson, extractMathFormulas } from './math.js';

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
  if (
    BOILERPLATE_TERM.test(text) ||
    IMPERATIVE_EXERCISE_START.test(text) ||
    SCRIPTURE_CITATION.test(text) ||
    PSEUDOCODE_MARKER.test(text) ||
    hasUnbalancedDelimiters(text)
  ) {
    return false;
  }
  if (/=>|^[{}[\]();=<>]+$/u.test(text)) {
    return false;
  }
  if (/https?:|www\./iu.test(text)) {
    return false;
  }
  if (
    /^(?:example|examples|for example|for instance|as a means|as a way|just|let us|let's|consider|suppose|imagine|to reduce|web section)\b/iu.test(
      text,
    )
  ) {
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
 *   statement: string,
 *   topic: string
 * }>}
 */
export function extractFacts(text) {
  const facts = [];
  const seen = new Set();
  const seenDefinitionTerms = new Set();

  for (const unit of splitIntoUnits(filterLessonText(text))) {
    if (parseEnumeration(unit.text)) {
      continue;
    }

    const definition = parseDefinition(unit.text);
    const fact =
      definition ??
      (isUsefulFact(unit)
        ? { kind: 'fact', term: null, definition: null, statement: unit.text }
        : null);

    if (!fact) {
      continue;
    }

    const termKey = fact.term?.toLowerCase().replace(/[.!?;:,]+$/u, '').trim();
    if (fact.kind === 'definition' && termKey && seenDefinitionTerms.has(termKey)) {
      continue;
    }

    const key =
      fact.kind === 'definition'
        ? `d:${termKey}::${fact.definition.toLowerCase()}`
        : `f:${fact.statement.toLowerCase().replace(/[.!?]+$/u, '')}`;

    if (seen.has(key)) {
      continue;
    }

    if (fact.kind === 'definition' && termKey) {
      seenDefinitionTerms.add(termKey);
    }
    seen.add(key);
    facts.push({ ...fact, topic: unit.topic || 'General' });
  }

  return facts;
}

/**
 * @param {unknown} text
 * @returns {Array<{
 *   kind: 'definition',
 *   term: string,
 *   definition: string,
 *   statement: string,
 *   topic: string
 * }>}
 */
export function extractDefinitions(text) {
  return extractFacts(text).filter((fact) => fact.kind === 'definition');
}
