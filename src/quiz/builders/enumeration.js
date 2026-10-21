import { createRandom } from './random.js';
import {
  answerVariants,
  formatTerm,
  makeQuestionId,
  normalizeEnumerations,
  pickTopicGroup,
} from './shared.js';

/**
 * @param {string[]} items
 * @returns {Array<{ answer: string, acceptedAnswers: string[] }>}
 */
function formatItems(items) {
  return items.map((item) => ({
    answer: formatTerm(item),
    acceptedAnswers: answerVariants(item),
  }));
}

/**
 * Build an enumeration question only when the source explicitly lists types,
 * levels, or steps.
 *
 * @param {unknown} input
 * @param {{ seed?: number | string, topic?: string, topicCounts?: Record<string, number> }} [options]
 * @returns {object | null}
 */
export function buildEnumeration(input, options = {}) {
  const seed = options.seed ?? 0;
  const random = createRandom(seed);
  const enumerations = normalizeEnumerations(input);
  if (enumerations.length === 0) {
    return null;
  }

  const group = pickTopicGroup(enumerations, random, {
    minItems: 1,
    topic: options.topic,
    topicCounts: options.topicCounts,
  });
  const target = group ? random.pick(group.items) : null;
  if (!target) {
    return null;
  }

  const items = formatItems(target.items);
  return {
    id: makeQuestionId('enumeration', seed, `${target.term}:${target.enumerationKind}`),
    type: 'enumeration',
    variant: 'explicit',
    prompt: `Give the ${items.length} ${target.enumerationKind} of ${target.term}.`,
    answers: items.map((item) => item.answer),
    items,
    acceptedAnswers: items.map((item) => item.acceptedAnswers),
    partialCredit: true,
    source: {
      term: target.term,
      statement: target.statement,
      topic: target.topic,
    },
    topic: target.topic,
  };
}
