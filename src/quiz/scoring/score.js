import { compareAnswers, getExpectedAnswers } from './compare.js';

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
 * @param {unknown} value
 * @param {number} expectedCount
 * @returns {string[]}
 */
export function splitEnumerationResponse(value, expectedCount = 0) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item ?? '').trim()).filter(Boolean);
  }

  const text = String(value ?? '').trim();
  if (!text) {
    return [];
  }

  let parts = text
    .split(/\r?\n|;|,/u)
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length === 1 && expectedCount > 1) {
    parts = text
      .split(/\s+\band\b\s+/iu)
      .map((part) => part.trim())
      .filter(Boolean);
  }

  return parts;
}

/**
 * @param {object} question
 * @param {unknown} response
 * @returns {object}
 */
export function scoreEnumeration(question, response) {
  const expected = Array.isArray(question?.answers)
    ? question.answers
    : Array.isArray(question?.items)
      ? question.items.map((item) => item.answer)
      : [];
  const acceptedByIndex = Array.isArray(question?.acceptedAnswers)
    ? question.acceptedAnswers
    : Array.isArray(question?.items)
      ? question.items.map((item) => item.acceptedAnswers)
      : [];
  const responses = splitEnumerationResponse(response, expected.length);
  const usedResponses = new Set();
  const matched = [];

  for (let index = 0; index < expected.length; index += 1) {
    const accepted = Array.isArray(acceptedByIndex[index])
      ? acceptedByIndex[index]
      : [expected[index]];
    const responseIndex = responses.findIndex(
      (candidate, candidateIndex) =>
        !usedResponses.has(candidateIndex) && compareAnswers(accepted, candidate).correct,
    );

    if (responseIndex >= 0) {
      usedResponses.add(responseIndex);
      matched.push(expected[index]);
    }
  }

  const missing = expected.filter((item) => !matched.includes(item));
  const extra = responses.filter((_item, index) => !usedResponses.has(index));
  const earned = expected.length > 0 ? matched.length / expected.length : 0;

  return {
    questionId: question?.id ?? null,
    index: 0,
    response,
    correct: expected.length > 0 && matched.length === expected.length,
    match:
      expected.length > 0 && matched.length === expected.length
        ? 'exact'
        : matched.length > 0
          ? 'close'
          : 'wrong',
    distance: null,
    expected: expected.join('; '),
    received: responses.join('; '),
    earned,
    maxScore: 1,
    matched,
    missing,
    extra,
  };
}

/**
 * @param {object} question
 * @param {unknown} response
 * @returns {object}
 */
export function scoreQuestion(question, response) {
  if (question?.type === 'enumeration') {
    return scoreEnumeration(question, response);
  }

  const comparison = compareAnswers(getExpectedAnswers(question), response, {
    type: question?.type,
    difficulty: question?.difficulty,
  });
  return {
    questionId: question?.id ?? null,
    index: 0,
    response,
    ...comparison,
    earned: comparison.correct ? 1 : 0,
    maxScore: 1,
  };
}

/**
 * Score every question against an aligned array or an answer map keyed by question id.
 *
 * @param {Array<object>} [questions]
 * @param {Array<unknown> | Record<string, unknown>} [answers]
 * @returns {{
 *   correct: number,
 *   total: number,
 *   score: number,
 *   maxScore: number,
 *   percentage: number,
 *   results: Array<object>
 * }}
 */
export function scoreQuiz(questions = [], answers = []) {
  const list = Array.isArray(questions) ? questions : [];
  const results = list.map((question, index) => {
    const response = Array.isArray(answers) ? answers[index] : answers?.[question?.id];
    return { ...scoreQuestion(question, response), index };
  });

  const correct = results.reduce((total, result) => total + (result.correct ? 1 : 0), 0);
  const score = results.reduce((total, result) => total + result.earned, 0);
  const maxScore = results.reduce((total, result) => total + result.maxScore, 0);

  return {
    correct,
    total: list.length,
    score,
    maxScore,
    percentage: calculatePercentage(score, maxScore),
    results,
  };
}

/**
 * @param {object | null | undefined} question
 * @param {unknown} response
 * @returns {boolean}
 */
export function isAnswerCorrect(question, response) {
  return scoreQuestion(question, response).correct;
}
