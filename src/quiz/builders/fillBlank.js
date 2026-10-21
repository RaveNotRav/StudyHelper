import { createRandom } from './random.js';
import {
  BLANK,
  containsAnswer,
  getCopula,
  makeQuestionId,
  normalizeDefinitions,
} from './shared.js';

/**
 * Build one fill-in-the-blank question using the term as the answer.
 *
 * @param {unknown} input
 * @param {{ seed?: number | string }} [options]
 * @returns {{
 *   id: string,
 *   type: 'fill_in_blank',
 *   prompt: string,
 *   answer: string,
 *   source: { term: string, definition: string }
 * } | null}
 */
export function buildFillBlank(input, options = {}) {
  const seed = options.seed ?? 0;
  const definitions = normalizeDefinitions(input);
  if (definitions.length === 0) {
    return null;
  }

  const random = createRandom(seed);
  const usable = definitions.filter((definition) => {
    const prompt = `${BLANK} ${getCopula(definition)} ${definition.definition}.`;
    return !containsAnswer(prompt, definition.term);
  });

  if (usable.length === 0) {
    return null;
  }

  const target = random.pick(usable);
  if (!target) {
    return null;
  }

  const prompt = `${BLANK} ${getCopula(target)} ${target.definition}.`;
  if (!prompt.includes(BLANK) || containsAnswer(prompt, target.term)) {
    return null;
  }

  return {
    id: makeQuestionId('fill_in_blank', seed, target.term),
    type: 'fill_in_blank',
    prompt,
    answer: target.term,
    source: { term: target.term, definition: target.definition },
  };
}
