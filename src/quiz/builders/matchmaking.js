import { createRandom } from './random.js';
import { makePairId, makeQuestionId, normalizeDefinitions } from './shared.js';

/**
 * Build one matchmaking question with 4-6 unique term/definition pairs.
 *
 * @param {unknown} input
 * @param {{ seed?: number | string }} [options]
 * @returns {{
 *   id: string,
 *   type: 'matchmaking',
 *   prompt: string,
 *   pairs: Array<{ id: string, term: string, definition: string }>,
 *   leftItems: Array<{ id: string, text: string, pairId: string }>,
 *   rightItems: Array<{ id: string, text: string, pairId: string }>
 * } | null}
 */
export function buildMatchmaking(input, options = {}) {
  const seed = options.seed ?? 0;
  const definitions = normalizeDefinitions(input);
  if (definitions.length < 4) {
    return null;
  }

  const seenTerms = new Set();
  const seenDefinitions = new Set();
  const unique = [];

  for (const definition of definitions) {
    const termKey = definition.term.toLowerCase();
    const definitionKey = definition.definition.toLowerCase();
    if (seenTerms.has(termKey) || seenDefinitions.has(definitionKey)) {
      continue;
    }
    seenTerms.add(termKey);
    seenDefinitions.add(definitionKey);
    unique.push(definition);
  }

  if (unique.length < 4) {
    return null;
  }

  const random = createRandom(seed);
  const selected = random.shuffle(unique).slice(0, Math.min(6, unique.length));
  const pairs = selected.map((definition, index) => ({
    id: makePairId(seed, index),
    term: definition.term,
    definition: definition.definition,
  }));

  const leftItems = random.shuffle(
    pairs.map((pair) => ({
      id: `${pair.id}_term`,
      text: pair.term,
      pairId: pair.id,
    })),
  );
  const rightItems = random.shuffle(
    pairs.map((pair) => ({
      id: `${pair.id}_definition`,
      text: pair.definition,
      pairId: pair.id,
    })),
  );

  const allItemIds = [...leftItems, ...rightItems].map((item) => item.id);
  if (new Set(allItemIds).size !== allItemIds.length) {
    return null;
  }

  return {
    id: makeQuestionId('matchmaking', seed, pairs.map((pair) => pair.term).join('-')),
    type: 'matchmaking',
    prompt: 'Match each term with its definition.',
    pairs,
    leftItems,
    rightItems,
  };
}
