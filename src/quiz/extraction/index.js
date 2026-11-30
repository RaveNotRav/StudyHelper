import {
  ACTION_VERB_START,
  BLOCKED_TERMS,
  BOILERPLATE_TERM,
  IMPERATIVE_EXERCISE_START,
  MATH_SYMBOL_FRAGMENT,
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
  PREDICATE_VERB_START,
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
  if (/=>|^[{}[\]();=<>]+$/u.test(text) || /(?:^|\s)[a-z]\^\s*[a-z0-9]?\b/iu.test(text)) {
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

const SYNTH_VERB_PATTERN =
  /^(?:The\s+|An?\s+)?(?<subject>[A-Z][A-Za-z0-9'-]+(?:\s+[A-Za-z0-9'()-]+){0,4})\s+(?<predicate>(?:uses?|requires?|produces?|allows?|enables?|supports?|ensures?|operates?|reduces?|improves?|increases?|decreases?|separates?|combines?|breaks?|divides?|maps?|reads?|writes?|fetches?|decodes?|evaluates?|organizes?|contains?|includes?|uses|relies\s+on|depends\s+on|refers\s+to|consists\s+of|can\s+[a-z]+|must\s+[a-z]+|helps?\s+[a-z]+)\s+.+)$/u;

const SYNTH_BLOCKED_SUBJECT =
  /^(?:This|That|These|Those|It|They|There|Here|We|You|One|Some|Many|Most|All|Each|Every|However|Therefore|Thus|Hence|Furthermore|Moreover|Additionally|Finally|First|Second|Third|In|On|At|For|With|From|By|As|If|When|While|Although|Because|Since|After|Before)\b/iu;

/**
 * Deterministically synthesize concept-fact definition records from clean factual
 * sentences and enumerations so conceptual builders have full coverage on factual lessons.
 *
 * @param {Array<object>} facts
 * @param {Array<object>} [enumerations]
 * @returns {Array<object>}
 */
export function synthesizeConceptDefinitions(facts, enumerations = []) {
  const existingTerms = new Set(
    facts
      .filter((f) => f.kind === 'definition' && f.term)
      .map((f) => f.term.toLowerCase().trim()),
  );
  const synthesized = [];

  for (const fact of facts) {
    if (fact.kind !== 'fact' || !fact.statement) continue;
    const cleaned = stripQuoteAttribution(fact.statement).replace(/[.!?]+$/u, '').trim();
    if (
      hasUnbalancedDelimiters(cleaned) ||
      BOILERPLATE_TERM.test(cleaned) ||
      SCRIPTURE_CITATION.test(cleaned) ||
      PSEUDOCODE_MARKER.test(cleaned) ||
      containsExcludedContent(cleaned)
    ) {
      continue;
    }

    const match = cleaned.match(SYNTH_VERB_PATTERN);
    if (!match?.groups) continue;

    const term = match.groups.subject.replace(/^(?:the|a|an)\s+/iu, '').trim();
    const definition = match.groups.predicate.trim();
    const defWords = definition.split(/\s+/u).filter((w) => /[a-z0-9]/iu.test(w));
    if (
      !term ||
      term.length < 2 ||
      term.length > 60 ||
      BLOCKED_TERMS.has(term.toLowerCase()) ||
      ACTION_VERB_START.test(term) ||
      MATH_SYMBOL_FRAGMENT.test(term) ||
      SYNTH_BLOCKED_SUBJECT.test(term) ||
      BOILERPLATE_TERM.test(term) ||
      defWords.length < 3 ||
      existingTerms.has(term.toLowerCase())
    ) {
      continue;
    }

    existingTerms.add(term.toLowerCase());
    synthesized.push({
      kind: 'definition',
      term,
      definition,
      statement: fact.statement,
      topic: fact.topic || 'General',
    });
  }

  for (const item of Array.isArray(enumerations) ? enumerations : []) {
    if (!item?.term || !Array.isArray(item.items) || item.items.length < 2) continue;
    const term = String(item.term).trim();
    if (
      !term ||
      BOILERPLATE_TERM.test(term) ||
      containsExcludedContent(term) ||
      existingTerms.has(term.toLowerCase())
    ) {
      continue;
    }
    const definition = `includes ${item.items.join(', ')}`;
    existingTerms.add(term.toLowerCase());
    synthesized.push({
      kind: 'definition',
      term,
      definition,
      statement: item.statement || `${term} ${definition}.`,
      topic: item.topic || 'General',
    });
  }

  return [...facts, ...synthesized];
}
