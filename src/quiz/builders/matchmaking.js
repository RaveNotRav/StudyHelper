import { createRandom } from './random.js';
import {
  answerVariants,
  formatTerm,
  makePairId,
  makeQuestionId,
  normalizeDefinitions,
  pickTopicGroup,
} from './shared.js';

const ITEM_COUNT = 5;

/**
 * @param {unknown} input
 * @param {{ seed?: number | string, topic?: string, topicCounts?: Record<string, number>, itemCount?: number }} [options]
 * @returns {object | null}
 */
export function buildMatchmaking(input, options = {}) {
  const seed = options.seed ?? 0;
  const definitions = normalizeDefinitions(input);
  if (definitions.length < 8) {
    return null;
  }

  const random = createRandom(seed);
  const itemCount = Math.max(ITEM_COUNT, Number(options.itemCount) || ITEM_COUNT);
  const group = pickTopicGroup(definitions, random, {
    minItems: itemCount + 3,
    topic: options.topic,
    topicCounts: options.topicCounts,
  });
  if (!group) {
    return null;
  }

  const seenTerms = new Set();
  const seenDefinitions = new Set();
  const unique = [];

  for (const definition of group.items) {
    const termKey = definition.term.toLowerCase();
    const definitionKey = definition.definition.toLowerCase();
    if (seenTerms.has(termKey) || seenDefinitions.has(definitionKey)) {
      continue;
    }
    seenTerms.add(termKey);
    seenDefinitions.add(definitionKey);
    unique.push(definition);
  }

  if (unique.length < itemCount + 3) {
    return null;
  }

  const shuffled = random.shuffle(unique);
  const distractorCount = 3 + random.int(2);
  const selected = shuffled.slice(0, itemCount);
  const distractors = shuffled.slice(itemCount, itemCount + distractorCount);

  if (distractors.length < 3) {
    return null;
  }

  const items = selected.map((definition, index) => ({
    id: makePairId(seed, index),
    description: definition.definition,
    answer: formatTerm(definition.term),
    acceptedAnswers: answerVariants(definition.term, definition),
    topic: group.topic,
  }));

  const answerOptions = items.map((item) => ({
    id: `${item.id}_term`,
    term: item.answer,
    isDistractor: false,
    pairId: item.id,
  }));
  const distractorOptions = distractors.map((definition, index) => ({
    id: `distractor_${seed}_${index}`,
    term: formatTerm(definition.term),
    isDistractor: true,
    pairId: null,
  }));
  const termOptions = random.shuffle([...answerOptions, ...distractorOptions]);

  return {
    id: makeQuestionId('matchmaking', seed, selected.map((definition) => definition.term).join('-')),
    type: 'matchmaking',
    prompt: 'Match each description with the correct term.',
    items,
    termOptions,
    distractorCount: distractorOptions.length,
    pairs: items.map((item) => ({
      id: item.id,
      term: item.answer,
      definition: item.description,
      acceptedAnswers: item.acceptedAnswers,
    })),
    leftItems: items.map((item) => ({
      id: item.id,
      text: item.description,
      pairId: item.id,
    })),
    rightItems: termOptions.map((option) => ({
      id: option.id,
      text: option.term,
      pairId: option.pairId,
      isDistractor: option.isDistractor,
    })),
    topic: group.topic,
  };
}
