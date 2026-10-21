import { createRandom } from './random.js';
import {
  BLANK,
  answerVariants,
  containsAnswer,
  formatTerm,
  getCopula,
  getTopic,
  makeQuestionId,
  normalizeDefinitions,
  normalizeFacts,
  pickTopicGroup,
} from './shared.js';

/**
 * @param {string} value
 * @returns {string}
 */
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * @param {unknown} input
 * @param {{ seed?: number | string, topic?: string, topicCounts?: Record<string, number> }} [options]
 * @returns {object | null}
 */
export function buildFillBlank(input, options = {}) {
  const seed = options.seed ?? 0;
  const definitions = normalizeDefinitions(input);
  const facts = normalizeFacts(input);
  if (definitions.length === 0 || facts.length === 0) {
    return null;
  }

  const random = createRandom(seed);
  const group = pickTopicGroup(facts, random, {
    minItems: 1,
    topic: options.topic,
    topicCounts: options.topicCounts,
  });
  if (!group) {
    return null;
  }

  const topicDefinitions = definitions.filter(
    (definition) => getTopic(definition) === group.topic,
  );
  const preferred = [];
  const fallback = [];

  for (const definition of topicDefinitions) {
    const pattern = new RegExp(
      `(?<![A-Za-z0-9])${escapeRegExp(definition.term)}(?![A-Za-z0-9])`,
      'iu',
    );
    for (const fact of group.items) {
      const match = fact.statement.match(pattern);
      if (!match || match.index === undefined) {
        continue;
      }

      const prompt = fact.statement.replace(
        new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(definition.term)}(?![A-Za-z0-9])`, 'giu'),
        BLANK,
      );
      const oldStyle = `${BLANK} ${getCopula(definition)} ${definition.definition}.`;
      const isOldStyle = prompt.toLowerCase() === oldStyle.toLowerCase();
      const blankEnd = prompt.indexOf(BLANK) + BLANK.length;
      const afterBlank = prompt.slice(blankEnd).trimStart();

      if (
        isOldStyle ||
        afterBlank.startsWith(':') ||
        !prompt.includes(BLANK) ||
        prompt.length <= definition.term.length + 8 ||
        containsAnswer(prompt, definition.term)
      ) {
        continue;
      }

      const candidate = {
        term: definition.term,
        definition: definition.definition,
        statement: fact.statement,
        prompt,
        topic: group.topic,
      };

      if (match.index > 0) {
        preferred.push(candidate);
      } else {
        fallback.push(candidate);
      }
    }
  }

  const candidates = preferred.length > 0 ? preferred : fallback;
  const target = random.pick(candidates);
  if (!target) {
    return null;
  }

  const answer = formatTerm(target.term);

  return {
    id: makeQuestionId('fill_in_blank', seed, target.term),
    type: 'fill_in_blank',
    variant: 'source-cloze',
    prompt: target.prompt,
    answer,
    acceptedAnswers: answerVariants(target.term, target),
    source: {
      term: target.term,
      definition: target.definition,
      statement: target.statement,
      topic: group.topic,
    },
    topic: group.topic,
  };
}
