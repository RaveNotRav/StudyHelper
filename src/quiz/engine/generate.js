import { extractEnumerations, extractFacts, filterLessonText } from '../extraction/index.js';
import { generatePools, QUIZ_TYPES } from './candidates.js';
import { documentText } from './document.js';
import { selectQuestions, targetCounts } from './selection.js';

export const DEFAULT_QUIZ_COUNT = 50;
export const DEFAULT_QUIZ_SEED = 1;

const MODE_ALIASES = {
  all: 'mixed',
  'multiple-choice': 'multiple_choice',
  multiplechoice: 'multiple_choice',
  mcq: 'multiple_choice',
  'true-false': 'true_false',
  truefalse: 'true_false',
  tf: 'true_false',
  'fill-in-the-blank': 'fill_in_blank',
  fill: 'fill_in_blank',
  'fill-blank': 'fill_in_blank',
  fill_blank: 'fill_in_blank',
  identify: 'identification',
  matching: 'matchmaking',
  match: 'matchmaking',
  enumeration: 'enumeration',
};
const MODES = new Set(['mixed', ...QUIZ_TYPES]);

/**
 * @param {unknown} value
 * @returns {string | null}
 */
function normalizeMode(value) {
  if (value === undefined || value === null || value === '') {
    return 'mixed';
  }

  const key = String(value).trim().toLowerCase().replace(/[\s-]+/gu, '_');
  const alias = MODE_ALIASES[key] ?? MODE_ALIASES[key.replace(/_/gu, '-')];
  const mode = alias ?? key;
  return MODES.has(mode) ? mode : null;
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function normalizeCount(value) {
  if (value === undefined || value === null || value === '') {
    return DEFAULT_QUIZ_COUNT;
  }

  const count = Number(value);
  return Number.isInteger(count) && count >= 1 ? count : null;
}

/**
 * @param {{
 *   mode: string | null,
 *   seed: number | string,
 *   requestedCount: number,
 *   questions: object[],
 *   message: string
 * }} value
 * @returns {{
 *   mode: string | null,
 *   seed: number | string,
 *   requestedCount: number,
 *   questions: object[],
 *   totalValidQuestions: number,
 *   message: string
 * }}
 */
function buildResult(value) {
  return {
    mode: value.mode,
    seed: value.seed,
    requestedCount: value.requestedCount,
    questions: value.questions,
    totalValidQuestions: value.questions.length,
    message: value.message,
  };
}

/**
 * Generate a deterministic, source-grounded quiz from parsed lesson text.
 *
 * @param {unknown} document String, parsed document record, or object with slides.
 * @param {{
 *   mode?: string,
 *   count?: number,
 *   seed?: number | string
 * }} [options]
 * @returns {{
 *   mode: string | null,
 *   seed: number | string,
 *   requestedCount: number,
 *   questions: object[],
 *   totalValidQuestions: number,
 *   message: string
 * }}
 */
export function generateQuiz(document, options = {}) {
  const settings = options ?? {};
  const mode = normalizeMode(settings.mode);
  const count = normalizeCount(settings.count);
  const seed = settings.seed ?? DEFAULT_QUIZ_SEED;

  if (!mode) {
    return buildResult({
      mode: null,
      seed,
      requestedCount: count ?? 0,
      questions: [],
      message: `Unknown quiz mode: ${String(settings.mode)}.`,
    });
  }
  if (count === null) {
    return buildResult({
      mode,
      seed,
      requestedCount: 0,
      questions: [],
      message: 'Question count must be a positive integer.',
    });
  }

  const sourceText = filterLessonText(documentText(document));
  if (!sourceText) {
    return buildResult({
      mode,
      seed,
      requestedCount: count,
      questions: [],
      message: 'No readable text was found in this document.',
    });
  }

  const facts = extractFacts(sourceText);
  const enumerations = extractEnumerations(sourceText);
  if (facts.length === 0 && enumerations.length === 0) {
    return buildResult({
      mode,
      seed,
      requestedCount: count,
      questions: [],
      message: 'No usable definitions or facts were found in this document.',
    });
  }

  const types = mode === 'mixed' ? QUIZ_TYPES : [mode];
  const pools = generatePools({
    facts,
    enumerations,
    sourceText,
    seed: String(seed),
    types,
    count,
  });
  const targets = targetCounts(mode, count, pools);
  const questions = selectQuestions(pools, targets, mode, count, String(seed));

  if (questions.length === 0) {
    return buildResult({
      mode,
      seed,
      requestedCount: count,
      questions,
      message: 'No valid questions could be generated from this document.',
    });
  }

  const message =
    questions.length === count
      ? ''
      : `Generated ${questions.length} of ${count} requested questions. The document did not contain enough unique, validated content for the rest.`;

  return buildResult({ mode, seed, requestedCount: count, questions, message });
}
