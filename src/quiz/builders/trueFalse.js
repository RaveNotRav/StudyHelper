import { createRandom } from './random.js';
import {
  falseStatementFor,
  findAttributeSwap,
  formatTerm,
  makeQuestionId,
  negateStatement,
  normalizeDefinitions,
  pickTopicGroup,
  statementFor,
} from './shared.js';

const FALSE_VARIANTS = new Set(['attribute', 'negation', 'sibling']);

/**
 * @param {unknown} input
 * @param {{
 *   seed?: number | string,
 *   variant?: 'true' | 'false',
 *   falseVariant?: 'attribute' | 'negation' | 'sibling',
 *   topic?: string,
 *   topicCounts?: Record<string, number>
 * }} [options]
 * @returns {object | null}
 */
export function buildTrueFalse(input, options = {}) {
  const seed = options.seed ?? 0;
  const definitions = normalizeDefinitions(input);
  if (definitions.length < 2) {
    return null;
  }
  if (options.variant !== undefined && options.variant !== 'true' && options.variant !== 'false') {
    return null;
  }
  if (options.falseVariant && !FALSE_VARIANTS.has(options.falseVariant)) {
    return null;
  }

  const random = createRandom(seed);
  const group = pickTopicGroup(definitions, random, {
    minItems: 2,
    topic: options.topic,
    topicCounts: options.topicCounts,
  });
  if (!group) {
    return null;
  }

  const variant = options.variant ?? (random.next() < 0.5 ? 'true' : 'false');
  if (variant === 'true') {
    return buildTrueQuestion(group.items, group.topic, random, seed);
  }

  return buildFalseQuestion(input, group, random, seed, options.falseVariant);
}

/**
 * @param {Array<object>} definitions
 * @param {string} topic
 * @param {ReturnType<typeof createRandom>} random
 * @param {number | string} seed
 * @returns {object | null}
 */
function buildTrueQuestion(definitions, topic, random, seed) {
  const target = random.pick(definitions);
  if (!target) {
    return null;
  }

  const statement = statementFor(target);
  return {
    id: makeQuestionId('true_false', seed, `${target.term}:true`),
    type: 'true_false',
    variant: 'true',
    prompt: statement,
    statement,
    answer: true,
    source: { term: target.term, definition: target.definition, topic },
    topic,
  };
}

/**
 * @param {unknown} input
 * @param {{ topic: string, items: Array<object> }} group
 * @param {ReturnType<typeof createRandom>} random
 * @param {number | string} seed
 * @param {'attribute' | 'negation' | 'sibling' | undefined} requested
 * @returns {object | null}
 */
function buildFalseQuestion(input, group, random, seed, requested) {
  const builders = {
    attribute: () => buildAttributeQuestion(input, group, seed),
    negation: () => buildNegationQuestion(group, random, seed),
    sibling: () => buildSiblingQuestion(group, random, seed),
  };

  if (requested) {
    return builders[requested]();
  }

  for (const variant of ['attribute', 'negation', 'sibling']) {
    const question = builders[variant]();
    if (question) {
      return question;
    }
  }

  return null;
}

/**
 * @param {unknown} input
 * @param {{ topic: string, items: Array<object> }} group
 * @param {number | string} seed
 * @returns {object | null}
 */
function buildAttributeQuestion(input, group, seed) {
  const pair = findAttributeSwap(group.items) ?? findAttributeSwap(input);
  if (!pair || pair.topic !== group.topic) {
    return null;
  }

  const statement = `${formatTerm(pair.left)} ${pair.leftCopula} ${pair.rightAttribute} and ${pair.right} ${pair.rightCopula} ${pair.leftAttribute}.`;

  return {
    id: makeQuestionId('true_false', seed, `${pair.left}:attribute`),
    type: 'true_false',
    variant: 'false',
    falseVariant: 'attribute',
    prompt: statement,
    statement,
    answer: false,
    source: { term: pair.left, definition: pair.leftAttribute, topic: group.topic },
    distractor: { term: pair.right, definition: pair.rightAttribute },
    topic: group.topic,
  };
}

/**
 * @param {{ topic: string, items: Array<object> }} group
 * @param {ReturnType<typeof createRandom>} random
 * @param {number | string} seed
 * @returns {object | null}
 */
function buildNegationQuestion(group, random, seed) {
  const target = random.pick(group.items);
  if (!target) {
    return null;
  }

  const statement = negateStatement(statementFor(target));
  if (!statement) {
    return null;
  }

  return {
    id: makeQuestionId('true_false', seed, `${target.term}:negation`),
    type: 'true_false',
    variant: 'false',
    falseVariant: 'negation',
    prompt: statement,
    statement,
    answer: false,
    source: { term: target.term, definition: target.definition, topic: group.topic },
    topic: group.topic,
  };
}

/**
 * @param {{ topic: string, items: Array<object> }} group
 * @param {ReturnType<typeof createRandom>} random
 * @param {number | string} seed
 * @returns {object | null}
 */
function buildSiblingQuestion(group, random, seed) {
  const target = random.pick(group.items);
  if (!target) {
    return null;
  }

  const siblings = group.items.filter(
    (definition) =>
      definition.term.toLowerCase() !== target.term.toLowerCase() &&
      definition.definition.toLowerCase() !== target.definition.toLowerCase(),
  );
  const sibling = random.pick(siblings);
  if (!sibling) {
    return null;
  }

  const statement = falseStatementFor(target, sibling);
  return {
    id: makeQuestionId('true_false', seed, `${target.term}:sibling`),
    type: 'true_false',
    variant: 'false',
    falseVariant: 'sibling',
    prompt: statement,
    statement,
    answer: false,
    source: { term: target.term, definition: target.definition, topic: group.topic },
    distractor: { term: sibling.term, definition: sibling.definition },
    topic: group.topic,
  };
}
