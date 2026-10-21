import { createRandom } from './random.js';
import {
  containsAnswer,
  makeQuestionId,
  normalizeDefinitions,
  wordCount,
} from './shared.js';

/**
 * Build one identification question with a short answer that is not in the prompt.
 *
 * @param {unknown} input
 * @param {{ seed?: number | string }} [options]
 * @returns {{
 *   id: string,
 *   type: 'identification',
 *   prompt: string,
 *   answer: string,
 *   source: { term: string, definition: string }
 * } | null}
 */
export function buildIdentification(input, options = {}) {
  const seed = options.seed ?? 0;
  const definitions = normalizeDefinitions(input);
  if (definitions.length === 0) {
    return null;
  }

  const random = createRandom(seed);
  const usable = definitions.filter((definition) => {
    if (wordCount(definition.term) > 8) {
      return false;
    }

    const prompt = `Identify the term described by: "${definition.definition}"`;
    return !containsAnswer(prompt, definition.term);
  });

  if (usable.length === 0) {
    return null;
  }

  const target = random.pick(usable);
  if (!target) {
    return null;
  }

  const prompt = `Identify the term described by: "${target.definition}"`;
  if (wordCount(target.term) > 8 || containsAnswer(prompt, target.term)) {
    return null;
  }

  return {
    id: makeQuestionId('identification', seed, target.term),
    type: 'identification',
    prompt,
    answer: target.term,
    source: { term: target.term, definition: target.definition },
  };
}
