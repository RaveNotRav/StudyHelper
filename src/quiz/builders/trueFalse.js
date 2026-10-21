import { createRandom } from './random.js';
import {
  falseStatementFor,
  makeQuestionId,
  normalizeDefinitions,
  statementFor,
} from './shared.js';

/**
 * Build one true/false question. False statements reuse a definition from a
 * different term.
 *
 * @param {unknown} input
 * @param {{ seed?: number | string, variant?: 'true' | 'false' }} [options]
 * @returns {{
 *   id: string,
 *   type: 'true_false',
 *   prompt: string,
 *   statement: string,
 *   answer: boolean,
 *   source: { term: string, definition: string },
 *   distractor?: { term: string, definition: string }
 * } | null}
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

  const random = createRandom(seed);
  const target = random.pick(definitions);
  if (!target) {
    return null;
  }

  const otherDefinitions = definitions.filter(
    (definition) =>
      definition.term.toLowerCase() !== target.term.toLowerCase() &&
      definition.definition.toLowerCase() !== target.definition.toLowerCase(),
  );
  if (otherDefinitions.length === 0) {
    return null;
  }

  const variant =
    options.variant ?? (random.next() < 0.5 ? 'true' : 'false');

  if (variant === 'true') {
    const statement = statementFor(target);

    return {
      id: makeQuestionId('true_false', seed, `${target.term}:true`),
      type: 'true_false',
      prompt: statement,
      statement,
      answer: true,
      source: { term: target.term, definition: target.definition },
    };
  }

  const other = random.pick(otherDefinitions);
  if (!other) {
    return null;
  }

  const statement = falseStatementFor(target, other);

  return {
    id: makeQuestionId('true_false', seed, `${target.term}:false`),
    type: 'true_false',
    prompt: statement,
    statement,
    answer: false,
    source: { term: target.term, definition: target.definition },
    distractor: { term: other.term, definition: other.definition },
  };
}
