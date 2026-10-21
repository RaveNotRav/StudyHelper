import { isRecord, result } from './common.js';
import { removeNearDuplicates } from './duplicates.js';
import { validateGrounding } from './grounding.js';
import { validateLeaks } from './leaks.js';
import { validateSchema } from './schema.js';

export { QUESTION_TYPES, validateSchema } from './schema.js';
export { validateGrounding } from './grounding.js';
export { validateLeaks } from './leaks.js';
export { findNearDuplicates, removeNearDuplicates } from './duplicates.js';
export {
  answerKey,
  answerTexts,
  correctAnswerText,
  questionText,
} from './question.js';
export {
  containsPhrase,
  contentWords,
  exactKey,
  jaccardSimilarity,
  normalizeText,
} from './text.js';

/**
 * Validate one question's schema, source grounding, and answer leakage.
 *
 * @param {unknown} question
 * @param {{ sourceText?: string }} [options]
 * @returns {{ valid: boolean, errors: Array<{ code: string, field: string, message: string }> }}
 */
export function validateQuestion(question, options = {}) {
  if (!isRecord(question)) {
    return result([
      { code: 'not_an_object', field: 'question', message: 'Question must be an object.' },
    ]);
  }

  const schema = validateSchema(question);
  const leaks = validateLeaks(question);
  const grounding = validateGrounding(question, options.sourceText);
  const errors = [...schema.errors, ...leaks.errors, ...grounding.errors];

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Validate a batch, then remove near-duplicates from the valid questions.
 *
 * @param {unknown[]} questions
 * @param {{ sourceText?: string, dedupe?: boolean, threshold?: number, sameAnswerThreshold?: number }} [options]
 * @returns {{
 *   questions: object[],
 *   rejected: Array<{
 *     index: number,
 *     question: unknown,
 *     reason: 'invalid' | 'duplicate',
 *     errors: Array<{ code: string, field: string, message: string }>,
 *     duplicateOf?: number,
 *     similarity?: number
 *   }>
 * }}
 */
export function validateQuestions(questions, options = {}) {
  if (!Array.isArray(questions)) {
    return { questions: [], rejected: [] };
  }

  const accepted = [];
  const rejected = [];

  questions.forEach((question, index) => {
    const validation = validateQuestion(question, { sourceText: options.sourceText });
    if (validation.valid) {
      accepted.push({ question, index });
      return;
    }
    rejected.push({
      index,
      question,
      reason: 'invalid',
      errors: validation.errors,
    });
  });

  if (options.dedupe === false) {
    return {
      questions: accepted.map((entry) => entry.question),
      rejected,
    };
  }

  const dedupe = removeNearDuplicates(
    accepted.map((entry) => entry.question),
    {
      threshold: options.threshold,
      sameAnswerThreshold: options.sameAnswerThreshold,
    },
  );

  for (const duplicate of dedupe.removed) {
    const entry = accepted[duplicate.index];
    if (!entry) {
      continue;
    }
    rejected.push({
      index: entry.index,
      question: entry.question,
      reason: 'duplicate',
      errors: [
        {
          code: 'near_duplicate',
          field: 'question',
          message: 'Question is a near-duplicate of an earlier question.',
        },
      ],
      duplicateOf: accepted[duplicate.duplicateOf]?.index ?? duplicate.duplicateOf,
      similarity: duplicate.similarity,
    });
  }

  const indexes = new Set(dedupe.removed.map((entry) => accepted[entry.index]?.index));
  return {
    questions: accepted
      .filter((entry) => !indexes.has(entry.index))
      .map((entry) => entry.question),
    rejected: rejected.sort((left, right) => left.index - right.index),
  };
}
