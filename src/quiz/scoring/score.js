import { compareAnswers, getExpectedAnswer } from './compare.js';

/**
 * Calculate a whole-number percentage without producing NaN.
 *
 * @param {number} correct
 * @param {number} total
 * @returns {number}
 */
export function calculatePercentage(correct, total) {
  const correctValue = Number(correct);
  const totalValue = Number(total);

  if (!Number.isFinite(correctValue) || !Number.isFinite(totalValue) || totalValue <= 0) {
    return 0;
  }

  const boundedCorrect = Math.min(Math.max(correctValue, 0), totalValue);
  return Math.round((boundedCorrect / totalValue) * 100);
}

/**
 * Score every question against an aligned array or an answer map keyed by question id.
 *
 * @param {Array<object>} [questions]
 * @param {Array<unknown> | Record<string, unknown>} [answers]
 * @returns {{
 *   correct: number,
 *   total: number,
 *   percentage: number,
 *   results: Array<{
 *     questionId: string | null,
 *     index: number,
 *     response: unknown,
 *     correct: boolean,
 *     match: 'exact' | 'close' | 'wrong',
 *     distance: number | null,
 *     expected: string,
 *     received: string
 *   }>
 * }}
 */
export function scoreQuiz(questions = [], answers = []) {
  const list = Array.isArray(questions) ? questions : [];
  const results = list.map((question, index) => {
    const response = Array.isArray(answers) ? answers[index] : answers?.[question?.id];
    const comparison = compareAnswers(getExpectedAnswer(question), response);

    return {
      questionId: question?.id ?? null,
      index,
      response,
      ...comparison,
    };
  });

  const correct = results.reduce((total, result) => total + (result.correct ? 1 : 0), 0);

  return {
    correct,
    total: list.length,
    percentage: calculatePercentage(correct, list.length),
    results,
  };
}

/**
 * @param {object | null | undefined} question
 * @param {unknown} response
 * @returns {boolean}
 */
export function isAnswerCorrect(question, response) {
  return compareAnswers(getExpectedAnswer(question), response).correct;
}
