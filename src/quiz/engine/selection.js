import { createRandom } from '../builders/index.js';
import { normalizeText } from '../validation/index.js';

const SELECTION_ORDER = [
  'matchmaking',
  'enumeration',
  'identification',
  'fill_in_blank',
  'multiple_choice',
  'true_false',
];
const MIXED_FILL_ORDER = [
  'multiple_choice',
  'true_false',
  'identification',
  'fill_in_blank',
];

/**
 * @param {Record<string, object[]>} pools
 * @param {string} type
 * @returns {number}
 */
function poolSize(pools, type) {
  return Array.isArray(pools[type]) ? pools[type].length : 0;
}

/**
 * @param {string} mode
 * @param {number} count
 * @param {Record<string, object[]>} pools
 * @returns {Record<string, number>}
 */
export function targetCounts(mode, count, pools) {
  const targets = Object.fromEntries(SELECTION_ORDER.map((type) => [type, 0]));
  if (mode !== 'mixed') {
    targets[mode] = count;
    return targets;
  }

  const matching = poolSize(pools, 'matchmaking');
  const identification = poolSize(pools, 'identification');
  const fill = poolSize(pools, 'fill_in_blank');
  const enumeration = poolSize(pools, 'enumeration');

  targets.matchmaking =
    matching > 0 && count >= 5 ? Math.min(matching, count >= 20 ? 2 : 1) : 0;
  targets.enumeration = enumeration > 0 && count >= 10 ? 1 : 0;
  targets.identification =
    identification > 0 && count >= 5
      ? Math.min(identification, Math.max(1, Math.round(count * 0.08)))
      : 0;
  targets.fill_in_blank =
    fill > 0 && count >= 5
      ? Math.min(fill, Math.max(1, Math.round(count * 0.1)))
      : 0;

  const remaining = Math.max(
    0,
    count -
      targets.matchmaking -
      targets.enumeration -
      targets.identification -
      targets.fill_in_blank,
  );
  targets.multiple_choice = Math.ceil(remaining / 2);
  targets.true_false = Math.floor(remaining / 2);

  return targets;
}

/**
 * @param {object} question
 * @returns {string}
 */
function topicKey(question) {
  return normalizeText(question?.topic) || 'general';
}

/**
 * Choose the requested number of questions while keeping topic counts level.
 *
 * @param {object[]} pool
 * @param {number} target
 * @param {Set<object>} selected
 * @param {Map<string, number>} topicCounts
 * @param {ReturnType<typeof createRandom>} random
 * @returns {object[]}
 */
function pickBalanced(pool, target, selected, topicCounts, random) {
  if (target <= 0) {
    return [];
  }

  const available = random.shuffle(pool.filter((question) => !selected.has(question)));
  const picked = [];

  while (picked.length < target && available.length > 0) {
    let bestIndex = 0;
    let bestCount = Number.POSITIVE_INFINITY;

    for (let index = 0; index < available.length; index += 1) {
      const count = topicCounts.get(topicKey(available[index])) ?? 0;
      if (count < bestCount) {
        bestCount = count;
        bestIndex = index;
      }
    }

    const [question] = available.splice(bestIndex, 1);
    const key = topicKey(question);
    selected.add(question);
    topicCounts.set(key, (topicCounts.get(key) ?? 0) + 1);
    picked.push(question);
  }

  return picked;
}

/**
 * Select a balanced, validated final set without padding.
 *
 * @param {Record<string, object[]>} pools
 * @param {Record<string, number>} targets
 * @param {string} mode
 * @param {number} count
 * @param {string} seed
 * @returns {object[]}
 */
export function selectQuestions(pools, targets, mode, count, seed) {
  const selected = new Set();
  const topicCounts = new Map();
  const questions = [];
  const random = createRandom(`${seed}:selection`);

  for (const type of SELECTION_ORDER) {
    const picked = pickBalanced(
      pools[type] ?? [],
      targets[type] ?? 0,
      selected,
      topicCounts,
      random,
    );
    questions.push(...picked);
  }

  const fillOrder = mode === 'mixed' ? MIXED_FILL_ORDER : [mode];
  for (const type of fillOrder) {
    const remaining = count - questions.length;
    if (remaining <= 0) {
      break;
    }
    const picked = pickBalanced(
      pools[type] ?? [],
      remaining,
      selected,
      topicCounts,
      random,
    );
    questions.push(...picked);
  }

  return createRandom(`${seed}:order`).shuffle(questions);
}
