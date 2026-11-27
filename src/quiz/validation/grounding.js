import { containsPhrase, normalizeText } from './text.js';
import { isRecord, result, validationError } from './common.js';
import { correctAnswerText } from './question.js';

/**
 * @param {unknown} sourceText
 * @returns {boolean}
 */
function hasSourceText(sourceText) {
  return typeof sourceText === 'string' && sourceText.trim().length > 0;
}

/**
 * @param {string} sourceText
 * @param {unknown} value
 * @param {string} field
 * @param {Array<object>} errors
 * @returns {boolean}
 */
function requireGrounded(sourceText, value, field, errors) {
  if (typeof value !== 'string' || !value.trim()) {
    return false;
  }
  if (!containsPhrase(sourceText, value)) {
    errors.push(
      validationError('not_grounded', field, `${field} does not appear in the source text.`),
    );
    return false;
  }
  return true;
}

/**
 * @param {object} question
 * @param {string} sourceText
 * @param {Array<object>} errors
 */
function groundSourceObject(question, sourceText, errors) {
  if (question.type === 'matchmaking') {
    return;
  }

  if (!isRecord(question.source)) {
    return;
  }

  const seen = new Set();
  const fields = ['quote', 'term', 'definition', 'statement'];

  for (const field of fields) {
    const value = question.source[field];
    if (typeof value !== 'string' || !value.trim()) {
      continue;
    }
    const key = `${field}:${normalizeText(value)}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    requireGrounded(sourceText, value, `source.${field}`, errors);
  }
}

/**
 * @param {object} question
 * @param {Array<object>} errors
 */
function groundAnswers(question, sourceText, errors) {
  if (question.type === 'true_false' || question.type === 'problem_solving') {
    return;
  }

  const answers =
    question.type === 'enumeration' && Array.isArray(question.answers)
      ? question.answers.filter((answer) => typeof answer === 'string')
      : [correctAnswerText(question)].filter(Boolean);
  const quote = isRecord(question.source) && typeof question.source.quote === 'string'
    ? question.source.quote
    : null;

  const seen = new Set();
  answers.forEach((answer, index) => {
    const key = normalizeText(answer);
    if (!key || seen.has(key)) {
      return;
    }
    seen.add(key);
    const field = question.type === 'enumeration' ? `answers[${index}]` : 'answer';
    if (!containsPhrase(sourceText, answer)) {
      errors.push(
        validationError(
          'answer_not_grounded',
          field,
          'The answer does not appear in the source text.',
        ),
      );
      return;
    }
    if (quote && !containsPhrase(quote, answer)) {
      errors.push(
        validationError(
          'answer_not_in_quote',
          field,
          'The answer does not appear in the source quote.',
        ),
      );
    }
  });
}

/**
 * @param {object} question
 * @param {string} sourceText
 * @param {Array<object>} errors
 */
function groundMatchmaking(question, sourceText, errors) {
  if (!Array.isArray(question.items)) {
    return;
  }

  question.items.forEach((item, index) => {
    if (!isRecord(item)) {
      return;
    }
    if (typeof item.description === 'string' && item.description.trim()) {
      requireGrounded(sourceText, item.description, `items[${index}].description`, errors);
    }
    if (typeof item.answer === 'string' && item.answer.trim()) {
      requireGrounded(sourceText, item.answer, `items[${index}].answer`, errors);
    }
  });

  if (Array.isArray(question.termOptions)) {
    question.termOptions.forEach((option, index) => {
      if (isRecord(option) && option.isDistractor && typeof option.term === 'string') {
        requireGrounded(sourceText, option.term, `termOptions[${index}].term`, errors);
      }
    });
  }
}

/**
 * @param {object} question
 * @param {string} sourceText
 * @param {Array<object>} errors
 */
function requireGroundingAnchors(question, errors) {
  if (question.type === 'matchmaking') {
    if (!Array.isArray(question.items) || question.items.length === 0) {
      errors.push(validationError('missing_anchor', 'items', 'matchmaking has no source items.'));
    }
    return;
  }

  if (!isRecord(question.source)) {
    return;
  }

  const anchors = ['quote', 'term', 'definition', 'statement'].filter(
    (field) => typeof question.source[field] === 'string' && question.source[field].trim(),
  );
  if (anchors.length === 0) {
    errors.push(
      validationError(
        'missing_anchor',
        'source',
        'source requires a quote, term, definition, or statement.',
      ),
    );
  }
}

/**
 * @param {object} question
 * @param {string} sourceText
 * @returns {{ valid: boolean, errors: Array<{ code: string, field: string, message: string }> }}
 */
export function validateGrounding(question, sourceText) {
  if (!isRecord(question)) {
    return result([validationError('not_an_object', 'question', 'Question must be an object.')]);
  }
  if (!hasSourceText(sourceText)) {
    return result([
      validationError('missing_source_text', 'sourceText', 'A non-empty source text is required.'),
    ]);
  }

  const errors = [];
  requireGroundingAnchors(question, errors);

  if (question.type === 'matchmaking') {
    groundMatchmaking(question, sourceText, errors);
  } else {
    groundSourceObject(question, sourceText, errors);
    groundAnswers(question, sourceText, errors);
  }

  return result(errors);
}
