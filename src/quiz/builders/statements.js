import { normalizeWhitespace } from '../extraction/text.js';
import { PREDICATE_VERB_START } from '../extraction/definitions.js';
import { isPluralTerm, termWithArticle, wordCount } from './text.js';
import { normalizeFacts } from './topics.js';

const FINITE_PREDICATE_START = new RegExp(
  `${PREDICATE_VERB_START.source}|^(?:uses?|requires?|produces?|allows?|enables?|supports?|ensures?|operates?|reduces?|improves?|increases?|decreases?|separates?|combines?|breaks?|divides?|maps?|reads?|writes?|fetches?|decodes?|evaluates?|organizes?|contains?|includes?|relies\\s+on|depends\\s+on|refers\\s+to|can\\s+[a-z]+|must\\s+[a-z]+|helps?\\s+[a-z]+)\\b`,
  'iu',
);

const INTERROGATIVE_FRAGMENT =
  /(?:^|\b)(?:what|who|where|when|why|how)\s+(?:is|are|was|were|do|does|did)\b|\?\s*$/iu;

/**
 * Detect interrogative ("what is...", "...?") fragments unsuitable for True/False statements.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isInterrogativeStatement(value) {
  const text = normalizeWhitespace(value);
  return !text || INTERROGATIVE_FRAGMENT.test(text);
}

const VERB_NEGATIONS = [
  [/\ballows?\b/giu, (verb) => (verb.endsWith('s') ? 'does not allow' : 'do not allow')],
  [/\brequires?\b/giu, (verb) => (verb.endsWith('s') ? 'does not require' : 'do not require')],
  [/\bproduces?\b/giu, (verb) => (verb.endsWith('s') ? 'does not produce' : 'do not produce')],
  [/\boccurs?\b/giu, (verb) => (verb.endsWith('s') ? 'does not occur' : 'do not occur')],
  [/\bincludes?\b/giu, (verb) => (verb.endsWith('s') ? 'does not include' : 'do not include')],
  [/\bsupports?\b/giu, (verb) => (verb.endsWith('s') ? 'does not support' : 'do not support')],
  [/\bprovides?\b/giu, (verb) => (verb.endsWith('s') ? 'does not provide' : 'do not provide')],
  [/\brepresents?\b/giu, (verb) => (verb.endsWith('s') ? 'does not represent' : 'do not represent')],
  [/\bassumes?\b/giu, (verb) => (verb.endsWith('s') ? 'does not assume' : 'do not assume')],
  [/\bdescribes?\b/giu, (verb) => (verb.endsWith('s') ? 'does not describe' : 'do not describe')],
  [/\bdefines?\b/giu, (verb) => (verb.endsWith('s') ? 'does not define' : 'do not define')],
  [/\btracks?\b/giu, (verb) => (verb.endsWith('s') ? 'does not track' : 'do not track')],
  [/\btranslates?\b/giu, (verb) => (verb.endsWith('s') ? 'does not translate' : 'do not translate')],
  [/\bapplies?\b/giu, (verb) => (verb.endsWith('s') ? 'does not apply' : 'do not apply')],
];

/**
 * @param {{ statement?: string, term?: string }} definition
 * @returns {'is' | 'are'}
 */
export function getCopula(definition) {
  const match = String(definition?.statement ?? '').match(/\s(?:is|are)\s/iu);
  if (match) {
    return match[0].trim().toLowerCase() === 'are' ? 'are' : 'is';
  }
  return isPluralTerm(definition?.term) ? 'are' : 'is';
}

/**
 * @param {{ term: string, definition: string, statement?: string }} definition
 * @returns {string}
 */
export function statementFor(definition) {
  const statement = normalizeWhitespace(definition.statement).replace(
    /^the\s+([a-z][a-z'-]*(?:\s+[a-z][a-z'-]*)?\s+\d+[a-z]?)\b/iu,
    (_, label) => label.charAt(0).toUpperCase() + label.slice(1),
  );

  if (
    statement &&
    !statement.includes(':') &&
    (/\s(?:is|are)\s/iu.test(statement) || FINITE_PREDICATE_START.test(definition.definition)) &&
    /[.!?]$/u.test(statement)
  ) {
    return statement;
  }

  if (FINITE_PREDICATE_START.test(definition.definition)) {
    return `${termWithArticle(definition.term, { capitalize: true })} ${definition.definition}.`;
  }

  return `${termWithArticle(definition.term, { capitalize: true })} ${getCopula(definition)} ${definition.definition}.`;
}

/**
 * @param {{ term: string, definition: string, statement?: string }} definition
 * @param {{ term: string, definition: string }} other
 * @returns {string}
 */
export function falseStatementFor(definition, other) {
  if (FINITE_PREDICATE_START.test(other.definition)) {
    return `${termWithArticle(definition.term, { capitalize: true })} ${other.definition}.`;
  }
  return `${termWithArticle(definition.term, { capitalize: true })} ${getCopula(definition)} ${other.definition}.`;
}

/**
 * @param {string} sentence
 * @returns {string}
 */
function fixArticles(sentence) {
  return sentence.replace(/\ba\s+(?=[aeiou])/giu, 'an ');
}

/**
 * @param {string} sentence
 * @returns {string}
 */
function ensureSentence(sentence) {
  const text = fixArticles(normalizeWhitespace(sentence));
  return /[.!?]$/u.test(text) ? text : `${text}.`;
}

/**
 * Produce a grammatical false variant by lexical inversion or auxiliary
 * negation. Returns null when no safe transformation exists.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
export function negateStatement(value) {
  const statement = normalizeWhitespace(value);
  if (!statement || /\bnot\b|\bnever\b|\bno\b/iu.test(statement)) {
    return null;
  }

  const lexicalPairs = [
    [/\bone-time\b/giu, 'ongoing'],
    [/\bongoing\b/giu, 'one-time'],
    [/\bunlimited\b/giu, 'limited'],
    [/\blimited\b/giu, 'unlimited'],
    [/\balways\b/giu, 'never'],
    [/\bnever\b/giu, 'always'],
    [/\binternal\b/giu, 'external'],
    [/\bexternal\b/giu, 'internal'],
    [/\bbefore\b/giu, 'after'],
    [/\bafter\b/giu, 'before'],
    [/\bincrease[sd]?\b/giu, 'decrease'],
    [/\bdecrease[sd]?\b/giu, 'increase'],
    [/\bstatic\b/giu, 'dynamic'],
    [/\bdynamic\b/giu, 'static'],
  ];

  for (const [pattern, replacement] of lexicalPairs) {
    if (pattern.test(statement)) {
      return ensureSentence(statement.replace(pattern, replacement));
    }
  }

  if (/\b(?:is|are|was|were|can|must|will|should|may|might)\b/iu.test(statement)) {
    const negated = statement.replace(
      /\b(is|are|was|were|can|must|will|should|may|might)\b/iu,
      (match) => (match.toLowerCase() === 'can' ? 'cannot' : `${match} not`),
    );
    if (negated !== statement) {
      return ensureSentence(negated);
    }
  }

  for (const [pattern, replacement] of VERB_NEGATIONS) {
    if (pattern.test(statement)) {
      return ensureSentence(statement.replace(pattern, replacement));
    }
  }

  return null;
}

/**
 * @param {Array<{ statement: string, topic?: string }>} input
 * @returns {{
 *   left: string,
 *   leftAttribute: string,
 *   leftCopula: string,
 *   right: string,
 *   rightAttribute: string,
 *   rightCopula: string,
 *   statement: string,
 *   topic: string
 * } | null}
 */
export function findAttributeSwap(input) {
  const facts = normalizeFacts(input);

  for (const fact of facts) {
    if (!/\b(?:represented|shown|drawn|modelled|modeled)\s+as\b/iu.test(fact.statement)) {
      continue;
    }

    const match = fact.statement.match(
      /(?<left>[A-Za-z][\w -]{1,40}?)\s+(?<leftCopula>is|are)\s+(?:represented|shown|drawn|modelled|modeled)\s+as\s+(?<leftAttribute>[^,;.]+?)\s*(?:,\s*and\s+|\s+and\s+)(?<right>[A-Za-z][\w -]{1,40}?)\s+(?<rightCopula>is|are)\s+(?:represented|shown|drawn|modelled|modeled)\s+as\s+(?<rightAttribute>[^.;]+)/iu,
    );

    if (!match?.groups) {
      continue;
    }

    const left = normalizeWhitespace(match.groups.left);
    const right = normalizeWhitespace(match.groups.right);
    const leftAttribute = normalizeWhitespace(match.groups.leftAttribute).replace(/[.;]+$/u, '');
    const rightAttribute = normalizeWhitespace(match.groups.rightAttribute).replace(/[.;]+$/u, '');

    if (
      left &&
      right &&
      leftAttribute &&
      rightAttribute &&
      leftAttribute.toLowerCase() !== rightAttribute.toLowerCase()
    ) {
      return {
        left,
        leftAttribute,
        leftCopula: match.groups.leftCopula.toLowerCase(),
        right,
        rightAttribute,
        rightCopula: match.groups.rightCopula.toLowerCase(),
        statement: fact.statement,
        topic: fact.topic,
      };
    }
  }

  return null;
}

/**
 * @param {string} value
 * @returns {string}
 */
function cleanClause(value) {
  return normalizeWhitespace(value)
    .replace(/^(?:to|that|which|it)\s+/iu, '')
    .replace(/[.!?;:]+$/u, '')
    .trim();
}

/**
 * @param {string} clause
 * @returns {boolean}
 */
function isPropertyClause(clause) {
  return (
    /^(?:can|may|might|must|should|could|would|will)\s+be\b/iu.test(clause) ||
    /^(?:is|are|was|were|has|have|had)\b/iu.test(clause) ||
    /^be\s+/iu.test(clause)
  );
}

/**
 * @param {unknown} definition
 * @param {unknown} [statement]
 * @returns {string | null}
 */
export function purposeClause(definition, statement) {
  const sources = [normalizeWhitespace(definition), normalizeWhitespace(statement)].filter(Boolean);
  const patterns = [
    /\b(?:used\s+to|allows?|enables?|helps?|supports?|provides?|ensures?|so\s+that|in\s+order\s+to)\s+(.+)/iu,
    /\b(?:by\s+which)\s+(.+)/iu,
    /\b(?:that|which)\s+((?:[a-z][a-z'-]*\s+){1,10}[a-z][a-z'-]*)/iu,
    /\bfor\s+((?:[a-z][a-z'-]*\s+){1,8}[a-z][a-z'-]*)/iu,
  ];

  for (const source of sources) {
    for (const pattern of patterns) {
      const match = source.match(pattern);
      const clause = cleanClause(match?.[1]);
      const count = wordCount(clause);
      if (clause && count >= 2 && count <= 14 && !isPropertyClause(clause)) {
        return clause;
      }
    }
  }

  return null;
}

/**
 * @param {string} text
 * @param {string} answer
 * @returns {boolean}
 */
export function containsAnswer(text, answer) {
  const normalizedAnswer = normalizeWhitespace(answer).toLowerCase();
  if (!normalizedAnswer) {
    return false;
  }
  return normalizeWhitespace(text).toLowerCase().includes(normalizedAnswer);
}
