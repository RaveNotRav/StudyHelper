import { evaluate } from 'mathjs';

const MIN_FUZZY_LENGTH = 5;
const MAX_TYPO_DISTANCE = 1;
const NUMERIC_ANSWER = /^[+-]?(?:\d+(?:[.,]\d+)?|\.\d+)$/;
const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'in',
  'is',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
]);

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
 * @param {string} word
 * @returns {string}
 */
function singularizeWord(word) {
  if (word.length <= 3) {
    return word;
  }
  if (word.endsWith('ies') && word.length > 4) {
    return `${word.slice(0, -3)}y`;
  }
  if (/(?:sses|shes|ches|xes|zes)$/u.test(word)) {
    return word.slice(0, -2);
  }
  if (word.endsWith('s') && !/(?:ss|us|is)$/u.test(word)) {
    return word.slice(0, -1);
  }
  return word;
}

/**
 * @param {string} value
 * @returns {string}
 */
function singularizePhrase(value) {
  return normalizeAnswer(value)
    .split(' ')
    .map((word) => singularizeWord(word))
    .join(' ');
}

/**
 * @param {string} value
 * @returns {string[]}
 */
function answerForms(value) {
  const normalized = normalizeAnswer(value);
  const forms = new Set([normalized]);
  const withoutParenthetical = normalized.replace(/\([^)]*\)/gu, ' ').replace(/\s+/gu, ' ').trim();
  if (withoutParenthetical) {
    forms.add(withoutParenthetical);
  }

  for (const match of normalized.matchAll(/\(([^)]+)\)/gu)) {
    forms.add(match[1].trim());
  }

  const spaced = normalized.replace(/[-_/]/gu, ' ').replace(/\s+/gu, ' ').trim();
  if (spaced) {
    forms.add(spaced);
  }

  return [...forms].filter(Boolean);
}

/**
 * @param {string} value
 * @returns {string | null}
 */
function initialsOf(value) {
  const words = normalizeAnswer(value)
    .replace(/\([^)]*\)/gu, ' ')
    .replace(/[^a-z0-9\s-]/gu, ' ')
    .replace(/-/gu, ' ')
    .split(/\s+/u)
    .filter(Boolean);

  if (words.length < 2 || words.length > 6) {
    return null;
  }

  return words.map((word) => word.charAt(0)).join('');
}

/**
 * @param {string} left
 * @param {string} right
 * @returns {boolean}
 */
function acronymEquivalent(left, right) {
  const leftNormalized = normalizeAnswer(left).replace(/[^a-z0-9]/gu, '');
  const rightNormalized = normalizeAnswer(right).replace(/[^a-z0-9]/gu, '');

  if (/^[a-z0-9]{2,8}$/u.test(leftNormalized) && leftNormalized === initialsOf(right)) {
    return true;
  }
  return /^[a-z0-9]{2,8}$/u.test(rightNormalized) && rightNormalized === initialsOf(left);
}

/**
 * @param {string} value
 * @returns {Set<string>}
 */
function tokenSet(value) {
  return new Set(
    normalizeAnswer(value)
      .replace(/[^a-z0-9\s]/gu, ' ')
      .split(/\s+/u)
      .filter((word) => word && !STOP_WORDS.has(word))
      .map((word) => singularizeWord(word)),
  );
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function isCompositeAnswer(value) {
  return /\band\b|,|\/|;/iu.test(value);
}

/**
 * @param {Set<string>} left
 * @param {Set<string>} right
 * @returns {boolean}
 */
function setsEqual(left, right) {
  if (left.size < 2 || left.size !== right.size) {
    return false;
  }
  return [...left].every((value) => right.has(value));
}

function normalizeMathString(value) {
  if (value === null || value === undefined) return '';
  let str = String(value).trim().replace(/,/g, '');
  str = str.replace(/([0-9.]+)\s*%/gu, '($1 / 100)');
  str = str.replace(/\s*[a-zA-Z]+$/gu, '').trim();
  return str;
}

function compareMath(expected, received, difficulty = 'medium') {
  const normExp = normalizeMathString(expected);
  const normRec = normalizeMathString(received);
  if (!normExp || !normRec) return null;

  let expVal;
  let recVal;
  try {
    expVal = evaluate(normExp);
    recVal = evaluate(normRec);
  } catch {
    return null;
  }

  if (
    typeof expVal !== 'number' ||
    typeof recVal !== 'number' ||
    !Number.isFinite(expVal) ||
    !Number.isFinite(recVal)
  ) {
    return null;
  }

  const tolerance = difficulty === 'easy' ? 0.02 : difficulty === 'hard' ? 0.005 : 0.01;
  const diff = Math.abs(recVal - expVal);
  const allowed = Math.abs(expVal) === 0 ? tolerance : tolerance * Math.abs(expVal);

  if (diff <= allowed) {
    return {
      correct: true,
      match: diff === 0 ? 'exact' : 'close',
      distance: diff,
      expected: String(expected),
      received: String(received),
    };
  }

  return {
    correct: false,
    match: 'wrong',
    distance: diff,
    expected: String(expected),
    received: String(received),
  };
}

/**
 * @param {string} expected
 * @param {string} received
 * @param {object} [options]
 * @returns {AnswerComparison}
 */
function compareSingle(expected, received, options = {}) {
  if (options.type === 'problem_solving' || options.math === true) {
    const mathResult = compareMath(expected, received, options.difficulty);
    if (mathResult) {
      return mathResult;
    }
  }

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

  const expectedForms = answerForms(expectedNormalized);
  const receivedForms = answerForms(receivedNormalized);
  if (expectedForms.some((form) => receivedForms.includes(form))) {
    return { ...base, correct: true, match: 'close' };
  }

  if (singularizePhrase(expectedNormalized) === singularizePhrase(receivedNormalized)) {
    return { ...base, correct: true, match: 'close' };
  }

  if (acronymEquivalent(expectedNormalized, receivedNormalized)) {
    return { ...base, correct: true, match: 'close' };
  }

  if (
    (isCompositeAnswer(expectedNormalized) || isCompositeAnswer(receivedNormalized)) &&
    setsEqual(tokenSet(expectedNormalized), tokenSet(receivedNormalized))
  ) {
    return { ...base, correct: true, match: 'close' };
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
 * Compare a submitted answer with one expected answer or a list of accepted
 * answers.
 *
 * @param {unknown} expected
 * @param {unknown} received
 * @param {object} [options]
 * @returns {AnswerComparison}
 */
export function compareAnswers(expected, received, options = {}) {
  if (Array.isArray(expected)) {
    let best = null;

    for (const candidate of expected) {
      const comparison = compareSingle(candidate, received, options);
      if (comparison.correct) {
        return comparison;
      }
      if (!best || (comparison.distance ?? Infinity) < (best.distance ?? Infinity)) {
        best = comparison;
      }
    }

    return (
      best ?? {
        correct: false,
        match: 'wrong',
        distance: null,
        expected: '',
        received: normalizeAnswer(received),
      }
    );
  }

  return compareSingle(expected, received, options);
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

/**
 * Resolve every accepted answer for a non-enumeration question.
 *
 * @param {object | null | undefined} question
 * @returns {unknown[]}
 */
export function getExpectedAnswers(question) {
  if (!question) {
    return [];
  }

  if (question.type === 'enumeration') {
    if (Array.isArray(question.answers)) {
      return question.answers;
    }
    if (Array.isArray(question.items)) {
      return question.items.map((item) => item.answer);
    }
  }

  if (
    Array.isArray(question.acceptedAnswers) &&
    question.acceptedAnswers.every((answer) => typeof answer === 'string')
  ) {
    return question.acceptedAnswers;
  }

  if (Array.isArray(question.answers) && question.answers.every((answer) => typeof answer === 'string')) {
    return question.answers;
  }

  const answer = getExpectedAnswer(question);
  return answer === undefined ? [] : [answer];
}
