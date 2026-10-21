import {
  isRecord,
  requireString,
  requireStringArray,
  validationError,
} from './common.js';
import { normalizeText } from './text.js';

/**
 * @param {object} question
 * @param {Array<object>} errors
 */
export function validateMatchmaking(question, errors) {
  const items = question.items;
  if (!Array.isArray(items) || items.length < 5) {
    errors.push(validationError('invalid_items', 'items', 'matchmaking requires at least 5 items.'));
    return;
  }

  const itemIds = new Set();
  const descriptions = new Set();
  const itemAnswers = new Set();
  items.forEach((item, index) => {
    if (!isRecord(item)) {
      errors.push(validationError('invalid_items', `items[${index}]`, 'items must be objects.'));
      return;
    }
    requireString(item.id, `items[${index}].id`, errors, 240);
    requireString(item.description, `items[${index}].description`, errors);
    requireString(item.answer, `items[${index}].answer`, errors);
    requireStringArray(item.acceptedAnswers, `items[${index}].acceptedAnswers`, errors);

    if (item.id) itemIds.add(item.id);
    if (item.description) {
      const key = normalizeText(item.description);
      if (descriptions.has(key)) {
        errors.push(
          validationError('duplicate_item', `items[${index}].description`, 'Descriptions must be unique.'),
        );
      }
      descriptions.add(key);
    }
    if (item.answer) {
      const key = normalizeText(item.answer);
      if (itemAnswers.has(key)) {
        errors.push(
          validationError('duplicate_item', `items[${index}].answer`, 'Answers must be unique.'),
        );
      }
      itemAnswers.add(key);
    }
  });

  validatePairs(question, items, itemIds, errors);
  validateOptions(question, itemIds, items, errors);
}

/**
 * @param {object} question
 * @param {Array<object>} items
 * @param {Set<unknown>} itemIds
 * @param {Array<object>} errors
 */
function validatePairs(question, items, itemIds, errors) {
  if (!Array.isArray(question.pairs) || question.pairs.length !== items.length) {
    errors.push(validationError('invalid_pairs', 'pairs', 'pairs must match items one-to-one.'));
    return;
  }

  const itemById = new Map(
    items.filter((item) => isRecord(item) && item.id).map((item) => [item.id, item]),
  );
  const pairIds = new Set();

  question.pairs.forEach((pair, index) => {
    if (!isRecord(pair)) {
      errors.push(validationError('invalid_pairs', `pairs[${index}]`, 'pairs must be objects.'));
      return;
    }
    if (!itemIds.has(pair.id)) {
      errors.push(validationError('invalid_pairs', `pairs[${index}].id`, 'pair id must match an item.'));
    }
    if (pairIds.has(pair.id)) {
      errors.push(validationError('invalid_pairs', `pairs[${index}].id`, 'pair ids must be unique.'));
    }
    pairIds.add(pair.id);

    const item = itemById.get(pair.id);
    if (!item) {
      return;
    }
    if (normalizeText(pair.term) !== normalizeText(item.answer)) {
      errors.push(
        validationError('invalid_pairs', `pairs[${index}].term`, 'pair term must match the item.'),
      );
    }
    if (normalizeText(pair.definition) !== normalizeText(item.description)) {
      errors.push(
        validationError(
          'invalid_pairs',
          `pairs[${index}].definition`,
          'pair definition must match the item.',
        ),
      );
    }
  });

  if (pairIds.size !== itemIds.size) {
    errors.push(validationError('invalid_pairs', 'pairs', 'Each item must have exactly one pair.'));
  }
}

/**
 * @param {object} question
 * @param {Set<unknown>} itemIds
 * @param {Array<object>} items
 * @param {Array<object>} errors
 */
function validateOptions(question, itemIds, items, errors) {
  const options = question.termOptions;
  if (!Array.isArray(options)) {
    errors.push(validationError('invalid_options', 'termOptions', 'termOptions must be an array.'));
    return;
  }

  const itemById = new Map(
    items.filter((item) => isRecord(item) && item.id).map((item) => [item.id, item]),
  );
  const optionIds = new Set();
  const optionTerms = new Set();
  const matchedPairIds = new Set();
  let distractorCount = 0;

  options.forEach((option, index) => {
    if (!isRecord(option)) {
      errors.push(validationError('invalid_options', `termOptions[${index}]`, 'options must be objects.'));
      return;
    }
    requireString(option.id, `termOptions[${index}].id`, errors, 240);
    requireString(option.term, `termOptions[${index}].term`, errors);
    if (typeof option.isDistractor !== 'boolean') {
      errors.push(
        validationError(
          'invalid_option_flag',
          `termOptions[${index}].isDistractor`,
          'isDistractor must be boolean.',
        ),
      );
    }
    if (optionIds.has(option.id)) {
      errors.push(
        validationError('duplicate_option', `termOptions[${index}].id`, 'Option ids must be unique.'),
      );
    }
    optionIds.add(option.id);

    const termKey = normalizeText(option.term);
    if (optionTerms.has(termKey)) {
      errors.push(
        validationError('duplicate_option', `termOptions[${index}].term`, 'Option terms must be unique.'),
      );
    }
    optionTerms.add(termKey);

    if (option.isDistractor) {
      distractorCount += 1;
      if (option.pairId !== null && option.pairId !== undefined) {
        errors.push(
          validationError(
            'distractor_pair',
            `termOptions[${index}].pairId`,
            'Distractor options cannot have a pairId.',
          ),
        );
      }
      return;
    }

    if (!itemIds.has(option.pairId)) {
      errors.push(
        validationError(
          'invalid_pair_id',
          `termOptions[${index}].pairId`,
          'Answer options must point to a matching item.',
        ),
      );
    } else {
      matchedPairIds.add(option.pairId);
      const item = itemById.get(option.pairId);
      if (item && normalizeText(option.term) !== normalizeText(item.answer)) {
        errors.push(
          validationError(
            'option_pair_mismatch',
            `termOptions[${index}].pairId`,
            'An answer option must point to the item with the same term.',
          ),
        );
      }
    }
  });

  if (distractorCount < 3 || distractorCount > 4) {
    errors.push(
      validationError('invalid_distractor_count', 'termOptions', 'matchmaking requires 3-4 distractors.'),
    );
  }
  if (matchedPairIds.size !== itemIds.size) {
    errors.push(
      validationError('missing_pair_option', 'termOptions', 'Each item requires one answer option.'),
    );
  }
}
