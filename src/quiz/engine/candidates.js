import {
  buildEnumeration,
  buildFillBlank,
  buildIdentification,
  buildMatchmaking,
  buildMultipleChoice,
  buildTrueFalse,
} from '../builders/index.js';
import {
  answerKey,
  exactKey,
  questionText,
  validateQuestions,
} from '../validation/index.js';

export const QUIZ_TYPES = [
  'multiple_choice',
  'true_false',
  'fill_in_blank',
  'identification',
  'matchmaking',
  'enumeration',
];

const MC_VARIANTS = ['definition', 'purpose'];
const ID_VARIANTS = ['cloze', 'what-do-you-call', 'description'];
const FALSE_VARIANTS = ['attribute', 'negation', 'sibling'];

/**
 * @param {Array<object>} items
 * @returns {string[]}
 */
function uniqueTopics(items) {
  const seen = new Set();
  const topics = [];

  for (const item of items) {
    const topic = typeof item?.topic === 'string' ? item.topic.trim() : '';
    if (!topic) {
      continue;
    }
    const key = topic.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    topics.push(topic);
  }

  return topics;
}

/**
 * @param {string} type
 * @param {Array<object>} facts
 * @param {Array<object>} enumerations
 * @param {{ seed: string, topic?: string, attempt: number }} options
 * @returns {object | null}
 */
function buildCandidate(type, facts, enumerations, options) {
  const { seed, topic, attempt } = options;

  switch (type) {
    case 'multiple_choice':
      return buildMultipleChoice(facts, {
        seed,
        topic,
        variant: MC_VARIANTS[attempt % MC_VARIANTS.length],
      });
    case 'true_false': {
      const variant = attempt % 2 === 0 ? 'true' : 'false';
      return buildTrueFalse(facts, {
        seed,
        topic,
        variant,
        ...(variant === 'false'
          ? { falseVariant: FALSE_VARIANTS[Math.floor(attempt / 2) % FALSE_VARIANTS.length] }
          : {}),
      });
    }
    case 'fill_in_blank':
      return buildFillBlank(facts, { seed, topic });
    case 'identification':
      return buildIdentification(facts, {
        seed,
        topic,
        promptVariant: ID_VARIANTS[attempt % ID_VARIANTS.length],
      });
    case 'matchmaking':
      return buildMatchmaking(facts, { seed, topic });
    case 'enumeration':
      return buildEnumeration(enumerations, { seed, topic });
    default:
      return null;
  }
}

/**
 * Build, validate, and deduplicate a candidate pool for each requested type.
 *
 * @param {{
 *   facts: Array<object>,
 *   enumerations: Array<object>,
 *   sourceText: string,
 *   seed: string,
 *   types: string[],
 *   count: number
 * }} options
 * @returns {Record<string, object[]>}
 */
export function generatePools(options) {
  const { facts, enumerations, sourceText, seed, types, count } = options;
  const pools = {};

  for (const type of types) {
    const sourceItems = type === 'enumeration' ? enumerations : facts;
    if (sourceItems.length === 0) {
      pools[type] = [];
      continue;
    }

    const topics = uniqueTopics(sourceItems);
    const attempts = Math.min(
      320,
      Math.max(24, count * 3 + topics.length * 8),
    );
    const candidates = [];
    const seen = new Set();

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const topic = topics.length > 0 ? topics[attempt % topics.length] : undefined;
      const candidate = buildCandidate(type, facts, enumerations, {
        seed: `${seed}:${type}:${attempt}`,
        topic,
        attempt,
      });
      if (!candidate) {
        continue;
      }

      const key = `${candidate.type}:${exactKey(questionText(candidate))}:${exactKey(
        answerKey(candidate),
      )}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      candidates.push(candidate);
    }

    pools[type] = validateQuestions(candidates, { sourceText }).questions;
  }

  return pools;
}
