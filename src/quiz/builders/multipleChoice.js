import { createRandom } from './random.js';
import {
  answerVariants,
  capitalizeFirst,
  choiceShape,
  formatTerm,
  groupByTopic,
  isPluralTerm,
  makeQuestionId,
  normalizeDefinitions,
  pickTopicGroup,
  purposeClause,
  selectDistractors,
  sharesSignificantWord,
  similarLength,
  termWithArticle,
} from './shared.js';

const VARIANTS = new Set(['definition', 'not', 'purpose']);

/**
 * @param {object} definition
 * @returns {boolean}
 */
function hasDefinitionLeak(definition) {
  return sharesSignificantWord(definition.definition, definition.term);
}

/**
 * @param {unknown} input
 * @param {{ seed?: number | string, variant?: 'definition' | 'not' | 'purpose', topic?: string, topicCounts?: Record<string, number> }} [options]
 * @returns {object | null}
 */
export function buildMultipleChoice(input, options = {}) {
  const seed = options.seed ?? 0;
  const definitions = normalizeDefinitions(input);
  if (definitions.length < 4) {
    return null;
  }
  if (options.variant && !VARIANTS.has(options.variant)) {
    return null;
  }

  const random = createRandom(seed);
  if (options.variant === 'not') {
    return buildNotQuestion(definitions, { ...options, seed });
  }

  if (options.variant === 'purpose') {
    return buildPurposeQuestion(definitions, { ...options, seed, random });
  }

  if (!options.variant && random.next() < 0.35) {
    const purposeQuestion = buildPurposeQuestion(definitions, {
      ...options,
      seed,
      random,
    });
    if (purposeQuestion) {
      return purposeQuestion;
    }
  }

  return buildDefinitionQuestion(definitions, { ...options, seed, random });
}

/**
 * @param {Array<object>} definitions
 * @param {{ seed: number | string, random: ReturnType<typeof createRandom>, topic?: string, topicCounts?: Record<string, number> }} options
 * @returns {object | null}
 */
function buildDefinitionQuestion(definitions, options) {
  const group = pickTopicGroup(definitions, options.random, {
    minItems: 4,
    topic: options.topic,
    topicCounts: options.topicCounts,
  });
  if (!group) {
    return null;
  }

  const usable = group.items.filter((definition) => !hasDefinitionLeak(definition));
  const target = options.random.pick(usable);
  if (!target) {
    return null;
  }

  const answerShape = choiceShape(target.definition);
  const candidates = group.items.filter(
    (definition) => choiceShape(definition.definition) === answerShape,
  );
  const distractors = selectDistractors({
    candidates,
    target,
    count: 3,
    getText: (definition) => definition.definition,
    forbiddenText: target.term,
    topic: group.topic,
  });
  if (distractors.length !== 3) {
    return null;
  }

  const choices = options.random.shuffle([
    target.definition,
    ...distractors.map((definition) => definition.definition),
  ]);
  const formattedChoices = choices.map((choice) => capitalizeFirst(choice));
  const answer = capitalizeFirst(target.definition);
  const copula = isPluralTerm(target.term) ? 'are' : 'is';

  return {
    id: makeQuestionId('multiple_choice', options.seed, target.term),
    type: 'multiple_choice',
    variant: 'definition',
    prompt: `What ${copula} ${termWithArticle(target.term)}?`,
    choices: formattedChoices,
    answer,
    acceptedAnswers: answerVariants(answer, target),
    correctIndex: formattedChoices.indexOf(answer),
    source: { term: target.term, definition: target.definition, topic: group.topic },
    topic: group.topic,
  };
}

/**
 * @param {Array<object>} definitions
 * @param {{ seed: number | string, random: ReturnType<typeof createRandom>, topic?: string, topicCounts?: Record<string, number> }} options
 * @returns {object | null}
 */
function buildPurposeQuestion(definitions, options) {
  const group = pickTopicGroup(definitions, options.random, {
    minItems: 4,
    topic: options.topic,
    topicCounts: options.topicCounts,
  });
  if (!group) {
    return null;
  }

  const usable = group.items
    .map((definition) => ({
      ...definition,
      purpose: purposeClause(definition.definition, definition.statement),
    }))
    .filter(
      (definition) =>
        definition.purpose &&
        !sharesSignificantWord(definition.purpose, definition.term) &&
        !hasDefinitionLeak(definition),
    );
  const target = options.random.pick(usable);
  if (!target) {
    return null;
  }

  const answerShape = choiceShape(target.purpose);
  const parallel = usable.filter((definition) => choiceShape(definition.purpose) === answerShape);
  const distractors = selectDistractors({
    candidates: parallel,
    target,
    count: 3,
    getText: (definition) => definition.purpose,
    forbiddenText: target.term,
    topic: group.topic,
  });
  if (distractors.length !== 3) {
    return null;
  }

  const choices = options.random.shuffle([
    target.purpose,
    ...distractors.map((definition) => definition.purpose),
  ]);
  const formattedChoices = choices.map((choice) => capitalizeFirst(choice));
  const answer = capitalizeFirst(target.purpose);

  return {
    id: makeQuestionId('multiple_choice', options.seed, `${target.term}:purpose`),
    type: 'multiple_choice',
    variant: 'purpose',
    prompt: `What is the main purpose or role of ${termWithArticle(target.term)}?`,
    choices: formattedChoices,
    answer,
    acceptedAnswers: answerVariants(answer, target),
    correctIndex: formattedChoices.indexOf(answer),
    source: { term: target.term, definition: target.definition, topic: group.topic },
    topic: group.topic,
  };
}

/**
 * @param {Array<object>} definitions
 * @param {{ seed: number | string, topic?: string }} options
 * @returns {object | null}
 */
function buildNotQuestion(definitions, options) {
  const random = createRandom(options.seed);
  const groups = groupByTopic(definitions).filter((group) => group.items.length >= 3);
  if (groups.length < 2) {
    return null;
  }

  let topicGroup = null;
  if (options.topic) {
    topicGroup = groups.find(
      (group) => group.topic.toLowerCase() === options.topic.toLowerCase(),
    );
  } else {
    topicGroup = random.pick(groups);
  }
  if (!topicGroup) {
    return null;
  }

  const otherGroups = groups.filter((group) => group.topic !== topicGroup.topic);
  const otherGroup = random.pick(otherGroups);
  if (!otherGroup) {
    return null;
  }

  const odd = random.pick(otherGroup.items);
  if (!odd) {
    return null;
  }

  const sameTopic = topicGroup.items.filter((definition) => definition.term !== odd.term);
  const chosen = [];
  for (const candidate of random.shuffle(sameTopic)) {
    if (!similarLength(candidate.term, odd.term)) {
      continue;
    }
    chosen.push(candidate);
    if (chosen.length === 3) {
      break;
    }
  }
  if (chosen.length !== 3) {
    return null;
  }

  const optionsList = random.shuffle([odd, ...chosen]);
  const formattedChoices = optionsList.map((definition) => formatTerm(definition.term));
  const answer = formatTerm(odd.term);

  return {
    id: makeQuestionId('multiple_choice', options.seed, `${odd.term}:not`),
    type: 'multiple_choice',
    variant: 'not',
    prompt: `Which of the following is NOT related to ${formatTerm(topicGroup.topic)}?`,
    choices: formattedChoices,
    answer,
    acceptedAnswers: answerVariants(answer, odd),
    correctIndex: formattedChoices.indexOf(answer),
    source: { term: odd.term, definition: odd.definition, topic: odd.topic },
    topic: topicGroup.topic,
  };
}
