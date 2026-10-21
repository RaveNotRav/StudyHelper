import { containsPhrase, normalizeText } from './text.js';
import { isRecord, result, validationError } from './common.js';
import { answerTexts, correctAnswerText } from './question.js';

/**
 * @param {object} question
 * @returns {string[]}
 */
function uniqueAnswers(question) {
  const seen = new Set();
  const answers = [];

  for (const value of answerTexts(question)) {
    if (typeof value !== 'string' || !value.trim()) {
      continue;
    }
    const key = normalizeText(value);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    answers.push(value);
  }

  return answers;
}

/**
 * @param {object} question
 * @param {Array<object>} errors
 */
function checkPromptLeak(question, errors) {
  if (
    question.type === 'true_false' ||
    question.type === 'matchmaking' ||
    typeof question.prompt !== 'string'
  ) {
    return;
  }

  for (const answer of uniqueAnswers(question)) {
    if (containsPhrase(question.prompt, answer)) {
      errors.push(
        validationError(
          'answer_leak',
          'prompt',
          'The prompt exposes the answer or an accepted answer.',
        ),
      );
      return;
    }
  }
}

/**
 * @param {object} question
 * @param {Array<object>} errors
 */
function checkMatchmakingLeak(question, errors) {
  if (!Array.isArray(question.items)) {
    return;
  }

  question.items.forEach((item, index) => {
    if (!isRecord(item) || typeof item.description !== 'string') {
      return;
    }
    const answers = [item.answer, ...(Array.isArray(item.acceptedAnswers) ? item.acceptedAnswers : [])];
    if (answers.some((answer) => typeof answer === 'string' && containsPhrase(item.description, answer))) {
      errors.push(
        validationError(
          'answer_leak',
          `items[${index}].description`,
          'A description exposes its matching term.',
        ),
      );
    }
  });
}

/**
 * @param {object} question
 * @param {Array<object>} errors
 */
function checkChoiceLeak(question, errors) {
  if (question.type !== 'multiple_choice' || !Array.isArray(question.choices)) {
    return;
  }

  const answer = correctAnswerText(question);
  if (!answer) {
    return;
  }

  const answerKey = normalizeText(answer);
  const matches = question.choices.filter((choice) => {
    const text = typeof choice === 'string' ? choice : isRecord(choice) ? choice.text : '';
    return normalizeText(text) === answerKey;
  });
  if (matches.length !== 1) {
    errors.push(
      validationError(
        'ambiguous_choice',
        'choices',
        'Exactly one choice must match the correct answer.',
      ),
    );
  }
}

/**
 * Detect answers exposed in prompts, blanks, choice sets, or matching
 * descriptions.
 *
 * @param {unknown} question
 * @returns {{ valid: boolean, errors: Array<{ code: string, field: string, message: string }> }}
 */
export function validateLeaks(question) {
  if (!isRecord(question)) {
    return result([validationError('not_an_object', 'question', 'Question must be an object.')]);
  }

  const errors = [];
  checkPromptLeak(question, errors);
  checkMatchmakingLeak(question, errors);
  checkChoiceLeak(question, errors);
  return result(errors);
}
