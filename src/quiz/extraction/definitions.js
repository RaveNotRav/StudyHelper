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
  'steps',
  'purpose',
  'impact',
  'politics',
  'idea',
  'reasoning',
  'request',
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

const BLOCKED_TERM_START =
  /^(?:a|an|the|this|that|these|those|it|its|they|them|their|we|our|you|your|he|she|there|here|what|who|whom|whose|which|when|where|why|how|if|when|because|although|though|while|since|after|before|during|once|later|then|now|today|first|second|third|finally|however|therefore|thus|hence|meanwhile|generally|often|usually|typically|some|many|most|all|each|every|only|just|also|such|whenever|wherever|as|at|by|for|from|in|into|of|on|onto|over|under|with|within|without|about|between|among|through|to)\b/iu;

const BLOCKED_TERM_WORD =
  /\b(?:is|are|was|were|be|been|being|has|have|had|do|does|did|can|could|may|might|must|shall|should|will|would|include|includes|included|contain|contains|consist|consists|define|defines|describe|describes|show|shows|represent|represents|provide|provides|require|requires|ensure|ensures|mean|means|make|makes|allow|allows|help|helps|serve|serves|refer|refers|depend|depends|involve|involves|entail|entails|comprise|comprises|who|whom|whose|which|that|where|when|why|how|because|although|though|if|usually|typically|often)\b/iu;

const WEAK_DEFINITION_START =
  /^(?:quite|very|too|rather|somewhat|often|usually|typically|generally|particularly|especially|mainly|mostly|only|also|still|just|always|never|not|classified|helpful|outsourced|specify|specifies|provide|provides|include|includes|contain|contains|show|shows|represent|represents|define|defines|mean|means|make|makes|allow|allows|help|helps|serve|serves|refer|refers|depend|depends|involve|involves|entail|entails|comprise|comprises|treated|balanced|logged|informed|scheduled|disabled|set|updated|written|held|used|designed|built|composed|triggered|implemented|accessed|managed|offered|converted|stored|validated|generated|executed|decomposed|supported|required|intended|supposed)\b/iu;

const DEFINITION_END_FRAGMENT =
  /\b(?:a|an|the|of|to|in|on|at|by|for|from|with|and|or|but|as|is|are|was|were|when|where|which|who|that|because)\s*[.!?]?$/iu;

const DEFINITION_PATTERNS = [
  /^(?<term>.+?)\s+(?:is|are)\s+(?:defined\s+as|known\s+as)\s+(?<definition>.+)$/iu,
  /^(?<term>.+?)\s+(?:refers?\s+to|means)\s+(?<definition>.+)$/iu,
  /^(?<term>[^:→–—\n]{2,80})\s*(?:→|->|–|—)\s*(?<definition>.+)$/u,
  /^(?<term>[^:\n]{2,80}):\s*(?<definition>.+)$/u,
  /^(?<definition>.+?)\s+(?:is|are)\s+(?:called|termed|known\s+as)\s+(?<term>[A-Za-z0-9\s'-]{2,80})[.!?]?$/iu,
  /^(?<term>.+?)\s+(?:is|are)\s+(?<definition>.+)$/iu,
];

/**
 * @param {string} value
 * @returns {string}
 */
function normalizeTerm(value) {
  let term = normalizeWhitespace(value)
    .replace(/^["'“”‘’]+|["'“”‘’]+$/gu, '')
    .replace(/^(?:in\s+[^,]{1,30},\s*|(?:for example|for instance),\s*)/iu, '')
    .replace(/^\d+(?:\.\d+)*[.)]\s*/u, '')
    .replace(/^(?:the|a|an)\s+/iu, '')
    .replace(/[.:;,!?]+$/u, '')
    .trim();

  const repeated = term.match(/^(.+?)\s+(?:a|an|the)\s+(.+)$/iu);
  if (repeated) {
    const leftHead = repeated[1].split(/\s+/u)[0].replace(/s$/iu, '').toLowerCase();
    const rightHead = repeated[2].split(/\s+/u)[0].replace(/s$/iu, '').toLowerCase();
    if (leftHead === rightHead) {
      term = repeated[2];
      term = term.charAt(0).toUpperCase() + term.slice(1);
    }
  }

  return term.replace(/^(?:the|a|an)\s+/iu, '').trim();
}

/**
 * @param {string} value
 * @param {string} term
 * @returns {string}
 */
function normalizeDefinition(value, term) {
  let raw = normalizeWhitespace(value).replace(/^["'“”‘’]+|["'“”‘’]+$/gu, '').trim();
  const questionForm = raw.match(/^(?:Do|Does|Are|Is|Can|Could|Should)\s+(?:the\s+)?(.+)\?$/iu);
  if (questionForm) {
    raw = `checks whether ${questionForm[1].trim()}`;
  }

  let definition = raw
    .replace(/^(?:is|are)\s+/iu, '')
    .replace(/^this\s+is\s+(?=(?:the|a|an)\s)/iu, '')
    .replace(/^these\s+are\s+/iu, '')
    .replace(/^this\s+(?:broad\s+)?(?:heading\s+)?covers\s+/iu, '')
    .replace(/^these\s+requirements\s+are\s+/iu, '')
    .replace(/^these\s+requirements\s+/iu, 'requirements that ')
    .replace(/^this\s+(?:activity|process)\s+/iu, 'the activity that ')
    .replace(/[.!?;:,]+$/u, '')
    .trim();

  const lowerTerm = term.toLowerCase();
  if (lowerTerm && definition.toLowerCase().startsWith(`${lowerTerm} `)) {
    definition = definition
      .slice(term.length)
      .trim()
      .replace(/^(?:is|are)\s+/iu, '')
      .trim();
  }

  const merged = definition.match(/^(.{20,}?)\s+(?=(?:The|This|These|It|They)\s+[a-z])/u);
  if (merged) {
    definition = merged[1].trim();
  }

  return definition;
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
  if (words.length > 8) {
    return false;
  }
  if (/[?!:;,]/u.test(term) || /https?:|www\./iu.test(term)) {
    return false;
  }
  if (/^\d[\d\s.,-]*$/u.test(term)) {
    return false;
  }

  const lower = term.toLowerCase();
  if (BLOCKED_TERMS.has(lower)) {
    return false;
  }
  if (BLOCKED_TERM_START.test(term)) {
    return false;
  }
  if (BLOCKED_TERM_WORD.test(term)) {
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
    words.length >= 3 &&
    !definition.endsWith('?') &&
    !definition.endsWith(':') &&
    !WEAK_DEFINITION_START.test(definition) &&
    !DEFINITION_END_FRAGMENT.test(definition) &&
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
  if (
    !statement ||
    statement.endsWith('?') ||
    statement.endsWith(':') ||
    isMetadataLine(statement)
  ) {
    return null;
  }

  for (const pattern of DEFINITION_PATTERNS) {
    const match = statement.match(pattern);
    if (!match?.groups) {
      continue;
    }

    const term = normalizeTerm(match.groups.term);
    const definition = normalizeDefinition(match.groups.definition, term);

    if (isValidTerm(term) && isValidDefinition(definition)) {
      return { kind: 'definition', term, definition, statement };
    }
  }

  return null;
}
