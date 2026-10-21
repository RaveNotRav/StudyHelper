import { createRandom } from './random.js';
import {
  answerVariants,
  formatTerm,
  makeQuestionId,
  normalizeDefinitions,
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
 * @param {unknown} input
 * @param {{ seed?: number | string, topic?: string, topicCounts?: Record<string, number>, count?: number }} [options]
 * @returns {object | null}
 */
export function buildEnumeration(input, options = {}) {
  const seed = options.seed ?? 0;
  const random = createRandom(seed);
  const enumerations = normalizeEnumerations(input);

  if (enumerations.length > 0) {
    const group = pickTopicGroup(enumerations, random, {
      minItems: 1,
      topic: options.topic,
      topicCounts: options.topicCounts,
    });
    const target = group ? random.pick(group.items) : null;
    if (target) {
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
  }

  const definitions = normalizeDefinitions(input);
  if (definitions.length < 3) {
    return null;
  }

  const group = pickTopicGroup(definitions, random, {
    minItems: 3,
    topic: options.topic,
    topicCounts: options.topicCounts,
  });
  if (!group) {
    return null;
  }

  const seen = new Set();
  const unique = [];
  for (const definition of group.items) {
    const key = definition.term.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(definition);
  }

  const requested = Number(options.count);
  const count = Math.max(
    3,
    Math.min(Number.isInteger(requested) ? requested : 3 + random.int(3), Math.min(5, unique.length)),
  );
  if (unique.length < count) {
    return null;
  }

  const selected = random.shuffle(unique).slice(0, count);
  const items = selected.map((definition) => ({
    answer: formatTerm(definition.term),
    acceptedAnswers: answerVariants(definition.term, definition),
  }));
  const topicLabel =
    group.topic === 'General' || group.topic.toLowerCase() === 'key terms'
      ? 'this lesson'
      : formatTerm(group.topic);

  return {
    id: makeQuestionId('enumeration', seed, `${group.topic}:${count}`),
    type: 'enumeration',
    variant: 'topic',
    prompt: `Give the ${count} key terms from ${topicLabel}.`,
    answers: items.map((item) => item.answer),
    items,
    acceptedAnswers: items.map((item) => item.acceptedAnswers),
    partialCredit: true,
    source: { term: group.topic, statement: '', topic: group.topic },
    topic: group.topic,
  };
}
