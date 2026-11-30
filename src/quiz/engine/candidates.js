import {
  buildEnumeration,
  buildFillBlank,
  buildIdentification,
  buildMatchmaking,
  buildMultipleChoice,
  buildProblemSolving,
  buildTrueFalse,
} from '../builders/index.js';
import {
  answerKey,
  exactKey,
  questionText,
  validateQuestions,
} from '../validation/index.js';
import { findQualityIssues } from '../validation/quality.js';

export const QUIZ_TYPES = [
  'multiple_choice',
  'true_false',
  'fill_in_blank',
  'identification',
  'matchmaking',
  'enumeration',
  'problem_solving',
];

const MC_VARIANTS = ['term', 'definition', 'purpose', 'not'];
const ID_VARIANTS = ['description', 'what-do-you-call', 'cloze'];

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
 * @param {Array<object>} formulas
 * @param {{
 *   seed: string,
 *   topic?: string,
 *   attempt: number,
 *   difficulty?: 'easy' | 'medium' | 'hard',
 *   singleWordOnly?: boolean
 * }} options
 * @returns {object | null}
 */
function buildCandidate(type, facts, enumerations, formulas, options) {
  const { seed, topic, attempt, difficulty = 'medium', singleWordOnly = true } = options;

  switch (type) {
    case 'multiple_choice':
      return buildMultipleChoice(facts, {
        seed,
        topic,
        difficulty,
        targetIndex: attempt,
        variant: MC_VARIANTS[attempt % MC_VARIANTS.length],
      });
    case 'true_false': {
      const variant = attempt % 2 === 0 ? 'true' : 'false';
      return buildTrueFalse(facts, {
        seed,
        topic,
        variant,
        difficulty,
      });
    }
    case 'fill_in_blank':
      return buildFillBlank(facts, { seed, topic, difficulty });
    case 'identification':
      return buildIdentification(facts, {
        seed,
        topic,
        difficulty,
        singleWordOnly,
        targetIndex: attempt,
        promptVariant: ID_VARIANTS[attempt % ID_VARIANTS.length],
      });
    case 'matchmaking':
      return buildMatchmaking(facts, { seed, topic });
    case 'enumeration':
      return buildEnumeration(enumerations, { seed, topic });
    case 'problem_solving':
      return buildProblemSolving(formulas, { seed, topic, difficulty });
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
 *   formulas?: Array<object>,
 *   sourceText: string,
 *   seed: string,
 *   types: string[],
 *   count: number,
 *   difficulty?: 'easy' | 'medium' | 'hard',
 *   singleWordOnly?: boolean,
 *   strictCoreMixed?: boolean
 * }} options
 * @returns {Record<string, object[]>}
 */
export function generatePools(options) {
  const {
    facts,
    enumerations,
    formulas = [],
    sourceText,
    seed,
    types,
    count,
    difficulty = 'medium',
    singleWordOnly = true,
    strictCoreMixed = false,
  } = options;
  const pools = {};
  const attemptBase = strictCoreMixed ? Math.max(30, count) : count;

  for (const type of types) {
    let sourceItems = facts;
    if (type === 'enumeration') {
      sourceItems = enumerations;
    } else if (type === 'problem_solving') {
      sourceItems = formulas;
    }

    if (!sourceItems || sourceItems.length === 0) {
      pools[type] = [];
      continue;
    }

    const topics = uniqueTopics(sourceItems);
    const attempts = Math.min(
      420,
      Math.max(36, attemptBase * 4 + topics.length * 10),
    );
    const targetCandidates = Math.max(count * 2, 24);
    const minAttempts = Math.max(topics.length, Math.min(attempts, 24));
    const maxStaleStreak = Math.max(32, topics.length * 2);
    const candidates = [];
    const seen = new Set();
    let staleStreak = 0;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (
        attempt >= minAttempts &&
        (candidates.length >= targetCandidates ||
          (attempt >= 40 && staleStreak >= maxStaleStreak))
      ) {
        break;
      }
      const topic = topics.length > 0 ? topics[attempt % topics.length] : undefined;
      const candidate = buildCandidate(type, facts, enumerations, formulas, {
        seed: `${seed}:${type}:${attempt}`,
        topic,
        attempt,
        difficulty,
        singleWordOnly,
      });
      if (!candidate) {
        staleStreak += 1;
        continue;
      }

      const key = `${candidate.type}:${exactKey(questionText(candidate))}:${exactKey(
        answerKey(candidate),
      )}`;
      if (seen.has(key)) {
        staleStreak += 1;
        continue;
      }
      seen.add(key);
      staleStreak = 0;
      candidates.push(candidate);
    }

    const validated = validateQuestions(candidates, { sourceText }).questions;
    const clean = validated.filter((q) => findQualityIssues(q).clean);
    pools[type] = strictCoreMixed ? clean : (clean.length > 0 ? clean : validated);
  }

  return pools;
}
