/**
 * True/False quiz builder with difficulty scaling and controlled entity swaps.
 * Strictly uses controlled lesson entity/property swaps for false items (NO naive "not" insertion).
 */

import {
  BOILERPLATE_TERM,
  containsExcludedContent,
} from '../extraction/index.js';
import { createRandom } from './random.js';
import {
  falseStatementFor,
  findAttributeSwap,
  formatTerm,
  isInterrogativeStatement,
  makeQuestionId,
  negateStatement,
  normalizeDefinitions,
  pickTopicGroup,
  statementFor,
  wordCount,
} from './shared.js';

const FALSE_VARIANTS = new Set(['attribute', 'negation', 'sibling', 'entity_swap']);

/**
 * Ensure prompt has at least 8 words and section context.
 *
 * @param {string} statement
 * @param {string} topic
 * @returns {string}
 */
function ensureContext(statement, topic) {
  if (wordCount(statement) >= 8) {
    return statement;
  }
  const prefix = topic ? `In the context of ${topic}, ` : 'In software engineering, ';
  return `${prefix}${statement}`;
}

/**
 * @param {object} d
 * @returns {boolean}
 */
function isDomainDefinition(d) {
  return (
    Boolean(d?.term) &&
    Boolean(d?.definition) &&
    !BOILERPLATE_TERM.test(d.term) &&
    !containsExcludedContent(d.term) &&
    !containsExcludedContent(d.definition) &&
    !isInterrogativeStatement(d.term) &&
    !isInterrogativeStatement(d.definition) &&
    (!d.statement || !isInterrogativeStatement(d.statement))
  );
}

/**
 * @param {unknown} input
 * @param {{
 *   seed?: number | string,
 *   variant?: 'true' | 'false',
 *   falseVariant?: 'attribute' | 'negation' | 'sibling' | 'entity_swap',
 *   difficulty?: 'easy' | 'medium' | 'hard',
 *   topic?: string,
 *   topicCounts?: Record<string, number>
 * }} [options]
 * @returns {object | null}
 */
export function buildTrueFalse(input, options = {}) {
  const seed = options.seed ?? 0;
  const definitions = normalizeDefinitions(input).filter(isDomainDefinition);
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
  const difficulty = options.difficulty ?? 'medium';
  const group = pickTopicGroup(definitions, random, {
    minItems: 1,
    topic: options.topic,
    topicCounts: options.topicCounts,
  });
  if (!group) {
    return null;
  }

  const variant = options.variant ?? (random.next() < 0.5 ? 'true' : 'false');
  if (variant === 'true') {
    return buildTrueQuestion(group.items, group.topic, random, seed, difficulty);
  }

  return buildFalseQuestion(input, group, random, seed, options.falseVariant, difficulty);
}

/**
 * @param {Array<object>} definitions
 * @param {string} topic
 * @param {ReturnType<typeof createRandom>} random
 * @param {number | string} seed
 * @param {'easy' | 'medium' | 'hard'} difficulty
 * @returns {object | null}
 */
function buildTrueQuestion(definitions, topic, random, seed, difficulty) {
  const picked = random.pick(definitions);
  const ordered = picked ? [picked, ...definitions.filter((d) => d !== picked)] : [];

  for (const target of ordered) {
    const rawStatement = statementFor(target);
    if (!rawStatement) {
      continue;
    }
    const statement = ensureContext(rawStatement, topic);
    if (isInterrogativeStatement(rawStatement) || isInterrogativeStatement(statement)) {
      continue;
    }

    return {
      id: makeQuestionId('true_false', seed, `${target.term}:true:${difficulty}`),
      type: 'true_false',
      variant: 'true',
      prompt: statement,
      statement,
      answer: true,
      difficulty,
      source: { term: target.term, definition: target.definition, topic },
      topic,
    };
  }

  return null;
}

/**
 * Build false question using controlled entity/property swaps from the lesson.
 * NO naive "not" insertion unless explicitly requested by legacy test.
 */
function buildFalseQuestion(allDefinitions, group, random, seed, requested, difficulty = 'medium') {
  let result = null;
  if (requested === 'negation') {
    result = buildNegationQuestion(group, random, seed, difficulty);
  } else if (requested === 'attribute') {
    result = buildAttributeQuestion(allDefinitions, group, seed, difficulty);
  } else if (requested === 'sibling') {
    result = buildSiblingQuestion(group, random, seed, difficulty);
  } else if (requested === 'entity_swap') {
    result = buildEntitySwapQuestion(allDefinitions, group, random, seed, difficulty);
  } else if (difficulty === 'hard') {
    // Difficulty scaling for controlled swaps:
    // Hard: same-topic sibling swap
    // Easy: cross-topic entity swap
    // Medium: attribute swap or related entity swap
    result =
      buildSiblingQuestion(group, random, seed, difficulty) ??
      buildAttributeQuestion(allDefinitions, group, seed, difficulty) ??
      buildEntitySwapQuestion(allDefinitions, group, random, seed, difficulty);
  } else if (difficulty === 'easy') {
    result =
      buildEntitySwapQuestion(allDefinitions, group, random, seed, difficulty) ??
      buildSiblingQuestion(group, random, seed, difficulty) ??
      buildAttributeQuestion(allDefinitions, group, seed, difficulty);
  } else {
    result =
      buildAttributeQuestion(allDefinitions, group, seed, difficulty) ??
      buildSiblingQuestion(group, random, seed, difficulty) ??
      buildEntitySwapQuestion(allDefinitions, group, random, seed, difficulty);
  }

  if (!result || isInterrogativeStatement(result.statement)) {
    return null;
  }
  return result;
}

/**
 * Attribute swap between two entities.
 */
function buildAttributeQuestion(input, group, seed, difficulty = 'medium') {
  const pair = findAttributeSwap(group.items) ?? findAttributeSwap(input);
  if (!pair) {
    return null;
  }

  const rawStatement = `${formatTerm(pair.left)} ${pair.leftCopula} ${pair.rightAttribute} and ${pair.right} ${pair.rightCopula} ${pair.leftAttribute}.`;
  const statement = rawStatement;

  return {
    id: makeQuestionId('true_false', seed, `${pair.left}:attribute:${difficulty}`),
    type: 'true_false',
    variant: 'false',
    falseVariant: 'attribute',
    prompt: statement,
    statement,
    answer: false,
    difficulty,
    source: { term: pair.left, definition: pair.leftAttribute, topic: group.topic },
    distractor: { term: pair.right, definition: pair.rightAttribute },
    topic: group.topic,
  };
}

/**
 * Same-category sibling swap.
 */
function buildSiblingQuestion(group, random, seed, difficulty = 'medium') {
  const pickedTarget = random.pick(group.items);
  const targets = pickedTarget ? [pickedTarget, ...group.items.filter((d) => d !== pickedTarget)] : [];

  for (const target of targets) {
    const siblings = group.items.filter(
      (definition) =>
        definition.term.toLowerCase() !== target.term.toLowerCase() &&
        definition.definition.toLowerCase() !== target.definition.toLowerCase(),
    );
    const pickedSibling = random.pick(siblings);
    const orderedSiblings = pickedSibling
      ? [pickedSibling, ...siblings.filter((d) => d !== pickedSibling)]
      : [];

    for (const sibling of orderedSiblings) {
      const rawStatement = falseStatementFor(target, sibling);
      if (!rawStatement) {
        continue;
      }
      const statement = ensureContext(rawStatement, group.topic);

      return {
        id: makeQuestionId('true_false', seed, `${target.term}:sibling:${difficulty}`),
        type: 'true_false',
        variant: 'false',
        falseVariant: 'sibling',
        prompt: statement,
        statement,
        answer: false,
        difficulty,
        source: { term: target.term, definition: target.definition, topic: group.topic },
        distractor: { term: sibling.term, definition: sibling.definition },
        topic: group.topic,
      };
    }
  }

  return null;
}

/**
 * Cross-topic or lesson-wide entity swap.
 */
function buildEntitySwapQuestion(input, group, random, seed, difficulty = 'medium') {
  const definitions = normalizeDefinitions(input).filter(isDomainDefinition);
  const pickedTarget = random.pick(group.items);
  const targets = pickedTarget ? [pickedTarget, ...group.items.filter((d) => d !== pickedTarget)] : [];

  for (const target of targets) {
    if (!target || !target.term) {
      continue;
    }

    const others = definitions.filter(
      (d) =>
        d.term &&
        d.term.toLowerCase() !== target.term.toLowerCase() &&
        d.topic !== group.topic &&
        !d.definition?.toLowerCase().includes(target.term.toLowerCase()),
    );
    const fallback = definitions.filter(
      (d) => d.term && d.term.toLowerCase() !== target.term.toLowerCase(),
    );
    const pool = others.length > 0 ? others : fallback;
    const pickedOther = random.pick(pool);
    const orderedPool = pickedOther ? [pickedOther, ...pool.filter((d) => d !== pickedOther)] : [];

    for (const other of orderedPool) {
      if (!other || !other.term || other.term.toLowerCase() === target.term.toLowerCase()) {
        continue;
      }
      const rawStatement = falseStatementFor(target, other);
      if (!rawStatement) {
        continue;
      }
      const statement = ensureContext(rawStatement, group.topic);

      return {
        id: makeQuestionId('true_false', seed, `${target.term}:swap:${difficulty}`),
        type: 'true_false',
        variant: 'false',
        falseVariant: 'sibling',
        prompt: statement,
        statement,
        answer: false,
        difficulty,
        source: { term: target.term, definition: target.definition, topic: group.topic },
        distractor: { term: other.term, definition: other.definition },
        topic: group.topic,
      };
    }
  }

  return null;
}

/**
 * Legacy negation question (kept for backward compatibility with explicit tests).
 */
function buildNegationQuestion(group, random, seed, difficulty = 'medium') {
  const pickedTarget = random.pick(group.items);
  const targets = pickedTarget ? [pickedTarget, ...group.items.filter((d) => d !== pickedTarget)] : [];

  for (const target of targets) {
    const baseStatement = statementFor(target);
    if (!baseStatement) {
      continue;
    }
    const statement = negateStatement(baseStatement);
    if (!statement) {
      continue;
    }

    return {
      id: makeQuestionId('true_false', seed, `${target.term}:negation`),
      type: 'true_false',
      variant: 'false',
      falseVariant: 'negation',
      prompt: statement,
      statement,
      answer: false,
      difficulty,
      source: { term: target.term, definition: target.definition, topic: group.topic },
      topic: group.topic,
    };
  }

  return null;
}
