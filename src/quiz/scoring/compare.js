const MIN_FUZZY_LENGTH = 5;
const MAX_TYPO_DISTANCE = 1;
const NUMERIC_ANSWER = /^[+-]?(?:\d+(?:[.,]\d+)?|\.\d+)$/;

/**
 * @typedef {'exact' | 'close' | 'wrong'} MatchKind
 *
 * @typedef {object} AnswerComparison
 * @property {boolean} correct
 * @property {MatchKind} match
 * @property {number | null} distance
 * @property {string} expected
 * @property {string} received
 */

/**
 * Normalize an answer for comparison.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeAnswer(value) {
  if (value === null || value === undefined) {
    return '';
  }

  return String(value)
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Optimal string alignment distance (Damerau-Levenshtein variant).
 *
 * @param {string} left
 * @param {string} right
 * @returns {number}
 */
function editDistance(left, right) {
  const rows = left.length + 1;
  const columns = right.length + 1;
  const matrix = Array.from({ length: rows }, () => new Array(columns).fill(0));

  for (let row = 0; row < rows; row += 1) matrix[row][0] = row;
  for (let column = 0; column < columns; column += 1) matrix[0][column] = column;

  for (let row = 1; row < rows; row += 1) {
    for (let column = 1; column < columns; column += 1) {
      const substitutionCost = left[row - 1] === right[column - 1] ? 0 : 1;
      matrix[row][column] = Math.min(
        matrix[row - 1][column] + 1,
        matrix[row][column - 1] + 1,
        matrix[row - 1][column - 1] + substitutionCost,
      );

      if (
        row > 1 &&
        column > 1 &&
        left[row - 1] === right[column - 2] &&
        left[row - 2] === right[column - 1]
      ) {
        matrix[row][column] = Math.min(matrix[row][column], matrix[row - 2][column - 2] + 1);
      }
    }
  }

  return matrix[left.length][right.length];
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function isNumericAnswer(value) {
  return NUMERIC_ANSWER.test(value.replace(/,/g, ''));
}

/**
 * Compare a submitted answer with the expected answer.
 *
 * @param {unknown} expected
 * @param {unknown} received
 * @returns {AnswerComparison}
 */
export function compareAnswers(expected, received) {
  const expectedNormalized = normalizeAnswer(expected);
  const receivedNormalized = normalizeAnswer(received);
  const base = {
    expected: expectedNormalized,
    received: receivedNormalized,
    distance: null,
  };

  if (!expectedNormalized || !receivedNormalized) {
    return { ...base, correct: false, match: 'wrong' };
  }

  if (expectedNormalized === receivedNormalized) {
    return { ...base, correct: true, match: 'exact', distance: 0 };
  }

  if (expectedNormalized.length < MIN_FUZZY_LENGTH || isNumericAnswer(expectedNormalized)) {
    return { ...base, correct: false, match: 'wrong' };
  }

  const distance = editDistance(expectedNormalized, receivedNormalized);
  if (distance <= MAX_TYPO_DISTANCE) {
    return { ...base, correct: true, match: 'close', distance };
  }

  return { ...base, correct: false, match: 'wrong', distance };
}

/**
 * Resolve the expected answer from a question object.
 *
 * @param {object | null | undefined} question
 * @returns {unknown}
 */
export function getExpectedAnswer(question) {
  if (!question) {
    return undefined;
  }

  if (question.answer !== null && question.answer !== undefined) {
    return question.answer;
  }

  if (question.correctAnswer !== null && question.correctAnswer !== undefined) {
    return question.correctAnswer;
  }

  if (question.correct_choice_id && Array.isArray(question.choices)) {
    const choice = question.choices.find((item) => item && item.id === question.correct_choice_id);
    return choice ? choice.text : undefined;
  }

  return undefined;
}
