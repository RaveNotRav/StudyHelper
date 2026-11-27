export const QUESTION_TYPES = new Set([
  'multiple_choice',
  'true_false',
  'fill_in_blank',
  'identification',
  'matchmaking',
  'enumeration',
  'problem_solving',
]);

export const MAX_PROMPT_LENGTH = 1200;
export const MAX_ANSWER_LENGTH = 1200;
export const MAX_TOPIC_LENGTH = 200;

/**
 * @param {string} code
 * @param {string} field
 * @param {string} message
 * @returns {{ code: string, field: string, message: string }}
 */
export function validationError(code, field, message) {
  return { code, field, message };
}

/**
 * @param {Array<{ code: string, field: string, message: string }>} errors
 * @returns {{ valid: boolean, errors: Array<{ code: string, field: string, message: string }> }}
 */
export function result(errors) {
  return { valid: errors.length === 0, errors };
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
export function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * @param {unknown} value
 * @param {string} field
 * @param {Array<object>} errors
 * @param {number} [maxLength]
 */
export function requireString(value, field, errors, maxLength = MAX_ANSWER_LENGTH) {
  if (!isNonEmptyString(value)) {
    errors.push(validationError('missing_text', field, `${field} must be a non-empty string.`));
    return;
  }
  if (value.length > maxLength) {
    errors.push(validationError('text_too_long', field, `${field} exceeds ${maxLength} characters.`));
  }
}

/**
 * @param {unknown} value
 * @param {string} field
 * @param {Array<object>} errors
 * @param {{ min?: number, max?: number }} [options]
 * @returns {string[]}
 */
export function requireStringArray(value, field, errors, options = {}) {
  const min = options.min ?? 1;
  const max = options.max ?? Number.POSITIVE_INFINITY;

  if (!Array.isArray(value) || value.length < min) {
    errors.push(
      validationError('invalid_array', field, `${field} must contain at least ${min} item(s).`),
    );
    return [];
  }
  if (value.length > max) {
    errors.push(
      validationError('invalid_array', field, `${field} must contain at most ${max} item(s).`),
    );
  }

  const strings = [];
  value.forEach((item, index) => {
    if (!isNonEmptyString(item)) {
      errors.push(
        validationError('invalid_array_item', `${field}[${index}]`, `${field} items must be strings.`),
      );
      return;
    }
    if (item.length > MAX_ANSWER_LENGTH) {
      errors.push(
        validationError(
          'text_too_long',
          `${field}[${index}]`,
          `${field} item exceeds ${MAX_ANSWER_LENGTH} characters.`,
        ),
      );
    }
    strings.push(item.trim());
  });

  return strings;
}
