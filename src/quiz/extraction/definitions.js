import {
  hasUnbalancedDelimiters,
  isMetadataLine,
  normalizeWhitespace,
  stripQuoteAttribution,
} from './text.js';

export const BOILERPLATE_TERM =
  /^(?:algorithm\s+)?(?:step|example|exercise|problem|activity|assessment|enabling\s+assessment|self[- ]assessment|quiz|review|demo|illustration|case|part|module|chapter|unit|lesson|slide|section|figure|table|gospel(?:\s+reading)?|prayer|opening\s+prayer|closing\s+prayer|objective|objectives|learning\s+outcomes?|references?|agenda|overview)\s*#?\d*\b/iu;

export const IMPERATIVE_EXERCISE_START =
  /^(?:write|create|draw|find|compute|solve|implement|design|trace|list|give|show|calculate|determine|construct)\b/iu;

export const SCRIPTURE_CITATION =
  /\b(?:Luke|Matthew|Mark|John|Genesis|Exodus|Psalms?|Proverbs|Romans|Corinthians)\s+\d+\s*:\s*\d+/iu;

export const PSEUDOCODE_MARKER =
  /\bStep\s+\d+\s*:|\bDeclare\s+variables\b|\bRead\s+values\b|\bAssign\s+the\s+result\b/iu;

export const BLOCKED_TERMS = new Set([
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
  'cause',
  'causes',
  'symptom',
  'symptoms',
  'treatment',
  'diagnosis',
  'prognosis',
  'etiology',
  'effect',
  'effects',
  'functions',
  'role',
  'roles',
  'characteristic',
  'characteristics',
  'property',
  'properties',
  'feature',
  'features',
  'advantage',
  'disadvantage',
  'benefit',
  'risk',
  'type',
  'types',
  'mechanism',
  'clinical significance',
]);

const BLOCKED_TERM_START =
  /^(?:a|an|the|this|that|these|those|it|its|they|them|their|we|our|you|your|he|she|there|here|what|who|whom|whose|which|when|where|why|how|if|when|because|although|though|while|since|after|before|during|once|later|then|now|today|first|second|third|finally|however|therefore|thus|hence|meanwhile|generally|often|usually|typically|some|many|most|all|each|every|only|just|also|such|whenever|wherever|as|at|by|for|from|in|into|of|on|onto|over|under|with|within|without|about|between|among|through|to)\b/iu;

export const ACTION_VERB_START =
  /^(?:adds|controls|balances|prevents|reduces|improves|increases|decreases|uses|creates|allows|provides|handles|manages|enables|supports|ensures|learns|causes|shows|defines|describes|requires|produces|performs|stores|connects|helps|keeps|makes|takes|gives|sets|fits|penalizes|minimizes|maximizes|shrinks|avoids|applies|checks|tracks|captures|separates|combines|evaluates|organizes|contains|includes|depends|relies|focuses|involves)\b/iu;

export const MATH_SYMBOL_FRAGMENT =
  /[=^_*+<>/\\]|^[a-z]\s+[a-z0-9]$/iu;

const BLOCKED_TERM_WORD =
  /\b(?:is|are|was|were|be|been|being|has|have|had|do|does|did|can|could|may|might|must|shall|should|will|would|include|includes|included|contain|contains|consist|consists|define|defines|describe|describes|show|shows|represent|represents|provide|provides|require|requires|ensure|ensures|mean|means|make|makes|allow|allows|help|helps|serve|serves|refer|refers|depend|depends|involve|involves|entail|entails|comprise|comprises|who|whom|whose|which|that|where|when|why|how|because|although|though|if|usually|typically|often)\b/iu;

const WEAK_DEFINITION_START =
  /^(?:quite|very|too|rather|somewhat|often|usually|typically|generally|particularly|especially|mainly|mostly|only|also|still|just|always|never|not|classified|helpful|outsourced|specify|specifies|provide|provides|include|includes|contain|contains|show|shows|represent|represents|define|defines|mean|means|make|makes|allow|allows|help|helps|serve|serves|refer|refers|depend|depends|involve|involves|entail|entails|comprise|comprises|treated|balanced|logged|informed|scheduled|disabled|set|updated|written|held|used|designed|built|composed|triggered|implemented|accessed|managed|offered|converted|stored|validated|generated|executed|decomposed|supported|required|intended|supposed)\b/iu;

const DEFINITION_END_FRAGMENT =
  /\b(?:a|an|the|of|to|in|on|at|by|for|from|with|and|or|but|as|is|are|was|were|when|where|which|who|that|because)\s*[.!?]?$/iu;

export const PREDICATE_VERB_START =
  /^(?:consists?\s+of|comprises?|describes?|represents?|deals?\s+with|focuses?\s+on|involves?|concerns?|handles?|manages?|controls?|executes?|performs?|stores?|connects?|transfers?|translates?|provides?|determines?|measures?)\b/iu;

const PREDICATE_DEFINITION_PATTERN =
  /^(?<term>[A-Z][A-Za-z0-9\s'()-]{2,65}?)\s+(?<definition>(?:consists?\s+of|comprises?|describes?|represents?|deals?\s+with|focuses?\s+on|involves?|concerns?|handles?|manages?|controls?|executes?|performs?|stores?|connects?|transfers?|translates?|provides?|determines?|measures?)\s+.+)$/iu;

// Terms that are valid domain concepts in "X is ..." definitions (e.g. CS "A function is...")
// but act as generic slide sub-labels when followed by a colon/dash ("Function: ...").
const LABEL_ONLY_BLOCKED_TERMS = new Set(['function']);

const DEFINITION_PATTERNS = [
  { regex: /^(?<term>.+?)\s+(?:is|are)\s+(?:defined\s+as|known\s+as)\s+(?<definition>.+)$/iu, labelLike: false },
  { regex: /^(?<term>.+?)\s+(?:refers?\s+to|means)\s+(?<definition>.+)$/iu, labelLike: false },
  { regex: /^(?<term>[^:→–—\n]{2,80})\s*(?:→|->|–|—)\s*(?<definition>.+)$/u, labelLike: true },
  { regex: /^(?<term>[^:\n]{2,80}):\s*(?<definition>.+)$/u, labelLike: true },
  { regex: /^(?<definition>.+?)\s+(?:is|are)\s+(?:called|termed|known\s+as)\s+(?<term>[A-Za-z0-9\s'-]{2,80})[.!?]?$/iu, labelLike: false },
  { regex: /^(?<term>.+?)\s+(?:is|are)\s+(?<definition>.+)$/iu, labelLike: false },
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

  // Strip repeated uppercase slide-banner prefix (e.g. "ALGORITHM DEFINITION Algorithm" -> "Algorithm")
  const bannerMatch = term.match(/^(?<banner>(?:[A-Z]{2,}\s+)+)(?<rest>[A-Z][a-z][\s\S]*)$/u);
  if (bannerMatch?.groups?.banner && bannerMatch?.groups?.rest) {
    const bannerWords = bannerMatch.groups.banner.trim().toLowerCase().split(/\s+/u);
    const restFirst = bannerMatch.groups.rest
      .trim()
      .split(/\s+/u)[0]
      .toLowerCase()
      .replace(/[^a-z0-9]/gu, '');
    if (
      bannerWords.includes(restFirst) ||
      bannerWords.some((w) =>
        w === 'definition' ||
        w === 'overview' ||
        w === 'introduction' ||
        w === 'concept' ||
        w === 'example',
      )
    ) {
      term = bannerMatch.groups.rest.trim();
    }
  }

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
  let raw = stripQuoteAttribution(normalizeWhitespace(value))
    .replace(/^["'“”‘’]+|["'“”‘’]+$/gu, '')
    .trim();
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
  if (/^\d+(?:\s*[-–—]\s*\d+)?%/u.test(term) || /^[\d\s.,%–—/-]+$/u.test(term)) {
    return false;
  }

  const lower = term.toLowerCase();
  if (BLOCKED_TERMS.has(lower)) {
    return false;
  }
  if (BLOCKED_TERM_START.test(term)) {
    return false;
  }
  if (ACTION_VERB_START.test(term)) {
    return false;
  }
  if (MATH_SYMBOL_FRAGMENT.test(term)) {
    return false;
  }
  if (BLOCKED_TERM_WORD.test(term)) {
    return false;
  }
  if (BOILERPLATE_TERM.test(term)) {
    return false;
  }
  if (SCRIPTURE_CITATION.test(term) || PSEUDOCODE_MARKER.test(term)) {
    return false;
  }
  if (hasUnbalancedDelimiters(term)) {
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
function isValidDefinition(definition, allowPredicateVerb = false) {
  const words = definition.split(/\s+/u).filter((word) => /[a-z0-9]/iu.test(word));

  return (
    definition.length >= 6 &&
    words.length >= 3 &&
    !definition.endsWith('?') &&
    !definition.endsWith(':') &&
    (allowPredicateVerb || !WEAK_DEFINITION_START.test(definition)) &&
    !IMPERATIVE_EXERCISE_START.test(definition) &&
    !SCRIPTURE_CITATION.test(definition) &&
    !PSEUDOCODE_MARKER.test(definition) &&
    !hasUnbalancedDelimiters(definition) &&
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
    isMetadataLine(statement) ||
    SCRIPTURE_CITATION.test(statement) ||
    PSEUDOCODE_MARKER.test(statement)
  ) {
    return null;
  }

  const cleanedStatement = stripQuoteAttribution(statement);
  if (hasUnbalancedDelimiters(cleanedStatement)) {
    return null;
  }

  for (const { regex, labelLike } of DEFINITION_PATTERNS) {
    const match = cleanedStatement.match(regex);
    if (!match?.groups) {
      continue;
    }

    const term = normalizeTerm(match.groups.term);
    if (labelLike && LABEL_ONLY_BLOCKED_TERMS.has(term.toLowerCase())) {
      continue;
    }
    const definition = normalizeDefinition(match.groups.definition, term);

    if (isValidTerm(term) && isValidDefinition(definition)) {
      return { kind: 'definition', term, definition, statement: cleanedStatement };
    }
  }

  const predicateMatch = cleanedStatement.match(PREDICATE_DEFINITION_PATTERN);
  if (predicateMatch?.groups) {
    const term = normalizeTerm(predicateMatch.groups.term);
    const definition = normalizeDefinition(predicateMatch.groups.definition, term);
    if (isValidTerm(term) && isValidDefinition(definition, true)) {
      return { kind: 'definition', term, definition, statement: cleanedStatement };
    }
  }

  return null;
}
