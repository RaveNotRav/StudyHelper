import { BLANK } from '../builders/text.js';
import {
  MAX_ANSWER_LENGTH,
  MAX_PROMPT_LENGTH,
  MAX_TOPIC_LENGTH,
  QUESTION_TYPES,
  isNonEmptyString,
  isRecord,
  requireString,
  requireStringArray,
  result,
  validationError,
} from './common.js';
import { validateMatchmaking } from './matchmaking.js';
import { normalizeText } from './text.js';

export { QUESTION_TYPES } from './common.js';

/**
 * @param {object} question
 * @param {Array<object>} errors
 */
function requireCommon(question, errors) {
  requireString(question.id, 'id', errors, 240);
  requireString(question.prompt, 'prompt', errors, MAX_PROMPT_LENGTH);
  requireString(question.topic, 'topic', errors, MAX_TOPIC_LENGTH);

  if (!QUESTION_TYPES.has(question.type)) {
    errors.push(validationError('unknown_type', 'type', `Unknown question type: ${String(question.type)}.`));
  }

  if (question.type !== 'matchmaking') {
    if (!isRecord(question.source)) {
      errors.push(validationError('missing_source', 'source', 'source must be an object.'));
    } else if (!isNonEmptyString(question.source.topic)) {
      errors.push(validationError('missing_source_topic', 'source.topic', 'source.topic is required.'));
    }
  }
}

/**
 * @param {object} question
 * @param {Array<object>} errors
 * @returns {{ texts: string[], answer: string | null, correctIndex: number }}
 */
function validateChoices(question, errors) {
  if (!Array.isArray(question.choices) || question.choices.length !== 4) {
    errors.push(
      validationError('invalid_choices', 'choices', 'multiple_choice must have exactly 4 choices.'),
    );
    return { texts: [], answer: null, correctIndex: -1 };
  }

  const texts = question.choices.map((choice) => {
    if (isNonEmptyString(choice)) {
      return choice;
    }
    if (isRecord(choice) && isNonEmptyString(choice.text)) {
      return choice.text;
    }
    return '';
  });

  texts.forEach((text, index) => {
    if (!text) {
      errors.push(
        validationError('invalid_choice', `choices[${index}]`, 'Each choice must have non-empty text.'),
      );
    }
  });

  const seen = new Set();
  texts.forEach((text, index) => {
    const key = normalizeText(text);
    if (!key) {
      return;
    }
    if (seen.has(key)) {
      errors.push(
        validationError('duplicate_choice', `choices[${index}]`, 'choices must be unique.'),
      );
    }
    seen.add(key);
  });

  const explicitAnswer = isNonEmptyString(question.answer)
    ? question.answer
    : isNonEmptyString(question.correctAnswer)
      ? question.correctAnswer
      : null;

  let correctIndex = Number.isInteger(question.correctIndex) ? question.correctIndex : -1;
  if (correctIndex < 0 && isNonEmptyString(question.correctChoiceId)) {
    correctIndex = question.choices.findIndex(
      (choice) => isRecord(choice) && choice.id === question.correctChoiceId,
    );
  }

  if (correctIndex < 0 || correctIndex >= texts.length) {
    errors.push(
      validationError('invalid_correct_index', 'correctIndex', 'correctIndex must point to one choice.'),
    );
  }

  let answer = explicitAnswer;
  if (!answer && correctIndex >= 0 && texts[correctIndex]) {
    answer = texts[correctIndex];
  }
  if (!answer) {
    errors.push(validationError('missing_answer', 'answer', 'multiple_choice requires an answer.'));
    return { texts, answer: null, correctIndex };
  }
  if (answer.length > MAX_ANSWER_LENGTH) {
    errors.push(validationError('text_too_long', 'answer', 'answer is too long.'));
  }

  const matching = texts.filter((text) => normalizeText(text) === normalizeText(answer));
  if (matching.length !== 1) {
    errors.push(
      validationError(
        'answer_choice_mismatch',
        'answer',
        'The answer must match exactly one choice.',
      ),
    );
  }
  if (
    correctIndex >= 0 &&
    texts[correctIndex] &&
    normalizeText(texts[correctIndex]) !== normalizeText(answer)
  ) {
    errors.push(
      validationError(
        'answer_index_mismatch',
        'correctIndex',
        'correctIndex must point to the answer choice.',
      ),
    );
  }

  return { texts, answer, correctIndex };
}

/**
 * @param {object} question
 * @param {Array<object>} errors
 */
function validateMultipleChoice(question, errors) {
  const { answer, correctIndex, texts } = validateChoices(question, errors);
  if (question.variant !== undefined && !['definition', 'purpose', 'not', 'term'].includes(question.variant)) {
    errors.push(validationError('unknown_variant', 'variant', 'Unknown multiple-choice variant.'));
  }
  if (answer && correctIndex >= 0 && !texts[correctIndex]) {
    errors.push(validationError('invalid_choice', 'correctIndex', 'correctIndex has no text.'));
  }
  if (question.acceptedAnswers !== undefined) {
    requireStringArray(question.acceptedAnswers, 'acceptedAnswers', errors);
  }
}

/**
 * @param {object} question
 * @param {Array<object>} errors
 */
function validateIdentification(question, errors) {
  requireString(question.answer, 'answer', errors);
  requireStringArray(question.acceptedAnswers, 'acceptedAnswers', errors);
}

/**
 * @param {object} question
 * @param {Array<object>} errors
 */
function validateFillBlank(question, errors) {
  const blankCount = typeof question.prompt === 'string'
    ? question.prompt.split(BLANK).length - 1
    : 0;
  if (blankCount !== 1) {
    errors.push(
      validationError('invalid_blank_count', 'prompt', `fill_in_blank requires exactly one ${BLANK}.`),
    );
  }
  requireString(question.answer, 'answer', errors);
  requireStringArray(question.acceptedAnswers, 'acceptedAnswers', errors);
}

/**
 * @param {object} question
 * @param {Array<object>} errors
 */
function validateTrueFalse(question, errors) {
  requireString(question.statement, 'statement', errors, MAX_PROMPT_LENGTH);
  if (typeof question.answer !== 'boolean') {
    errors.push(validationError('invalid_answer', 'answer', 'true_false answer must be boolean.'));
  }
  if (question.statement && question.prompt && question.statement !== question.prompt) {
    errors.push(validationError('statement_mismatch', 'prompt', 'prompt must equal statement.'));
  }
}

/**
 * @param {object} question
 * @param {Array<object>} errors
 */
function validateEnumeration(question, errors) {
  const answers = requireStringArray(question.answers, 'answers', errors, { min: 2 });
  if (!Array.isArray(question.items) || question.items.length !== answers.length) {
    errors.push(
      validationError('invalid_items', 'items', 'items must match answers one-to-one.'),
    );
    return;
  }
  if (question.partialCredit !== true) {
    errors.push(
      validationError('partial_credit_required', 'partialCredit', 'enumeration requires partialCredit.'),
    );
  }

  question.items.forEach((item, index) => {
    if (!isRecord(item)) {
      errors.push(validationError('invalid_items', `items[${index}]`, 'items must be objects.'));
      return;
    }
    requireString(item.answer, `items[${index}].answer`, errors);
    requireStringArray(item.acceptedAnswers, `items[${index}].acceptedAnswers`, errors);
    if (
      answers[index] &&
      item.answer &&
      normalizeText(item.answer) !== normalizeText(answers[index])
    ) {
      errors.push(
        validationError(
          'answer_item_mismatch',
          `items[${index}].answer`,
          'items and answers must use the same order and text.',
        ),
      );
    }
  });
}

/**
 * @param {object} question
 * @param {Array<object>} errors
 */
function validateProblemSolving(question, errors) {
  requireString(question.answer, 'answer', errors, MAX_ANSWER_LENGTH);
  requireStringArray(question.acceptedAnswers, 'acceptedAnswers', errors, {
    minItems: 1,
    maxItemLength: MAX_ANSWER_LENGTH,
  });
}

/**
 * Validate the structural shape and answer invariants of one question.
 *
 * @param {unknown} question
 * @returns {{ valid: boolean, errors: Array<{ code: string, field: string, message: string }> }}
 */
export function validateSchema(question) {
  if (!isRecord(question)) {
    return result([validationError('not_an_object', 'question', 'Question must be an object.')]);
  }

  const errors = [];
  requireCommon(question, errors);

  switch (question.type) {
    case 'multiple_choice':
      validateMultipleChoice(question, errors);
      break;
    case 'true_false':
      validateTrueFalse(question, errors);
      break;
    case 'fill_in_blank':
      validateFillBlank(question, errors);
      break;
    case 'identification':
      validateIdentification(question, errors);
      break;
    case 'matchmaking':
      validateMatchmaking(question, errors);
      break;
    case 'enumeration':
      validateEnumeration(question, errors);
      break;
    case 'problem_solving':
      validateProblemSolving(question, errors);
      break;
    default:
      break;
  }

  return result(errors);
}
