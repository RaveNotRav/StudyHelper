import { createRandom } from './random.js';
import { makeQuestionId, normalizeDefinitions } from './shared.js';

/**
 * Build one multiple-choice question with exactly four unique definitions.
 *
 * @param {unknown} input
 * @param {{ seed?: number | string }} [options]
 * @returns {{
 *   id: string,
 *   type: 'multiple_choice',
 *   prompt: string,
 *   choices: string[],
 *   answer: string,
 *   correctIndex: number,
 *   source: { term: string, definition: string }
 * } | null}
 */
export function buildMultipleChoice(input, options = {}) {
  const seed = options.seed ?? 0;
  const definitions = normalizeDefinitions(input);
  if (definitions.length < 4) {
    return null;
  }

  const random = createRandom(seed);
  const target = random.pick(definitions);
  if (!target) {
    return null;
  }

  const seenDefinitions = new Set([target.definition.toLowerCase()]);
  const distractors = [];

  for (const candidate of random.shuffle(definitions)) {
    if (
      candidate.term.toLowerCase() === target.term.toLowerCase() ||
      seenDefinitions.has(candidate.definition.toLowerCase())
    ) {
      continue;
    }

    seenDefinitions.add(candidate.definition.toLowerCase());
    distractors.push(candidate);
    if (distractors.length === 3) {
      break;
    }
  }

  if (distractors.length !== 3) {
    return null;
  }

  const choices = random.shuffle([
    target.definition,
    ...distractors.map((definition) => definition.definition),
  ]);
  const uniqueChoices = new Set(choices.map((choice) => choice.toLowerCase()));

  if (choices.length !== 4 || uniqueChoices.size !== 4) {
    return null;
  }

  return {
    id: makeQuestionId('multiple_choice', seed, target.term),
    type: 'multiple_choice',
    prompt: `Which definition matches "${target.term}"?`,
    choices,
    answer: target.definition,
    correctIndex: choices.indexOf(target.definition),
    source: { term: target.term, definition: target.definition },
  };
}
