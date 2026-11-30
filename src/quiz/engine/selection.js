import { createRandom } from '../builders/index.js';
import {
  containsPhrase,
  exactKey,
  normalizeText,
} from '../validation/index.js';

const SELECTION_ORDER = [
  'matchmaking',
  'enumeration',
  'identification',
  'fill_in_blank',
  'multiple_choice',
  'true_false',
  'problem_solving',
];
const MIXED_FILL_ORDER = [
  'multiple_choice',
  'true_false',
  'identification',
  'fill_in_blank',
  'problem_solving',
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
 * @param {object} [options]
 * @returns {Record<string, number>}
 */
export function targetCounts(mode, count, pools, options = {}) {
  const targets = Object.fromEntries(SELECTION_ORDER.map((type) => [type, 0]));
  if (mode !== 'mixed') {
    targets[mode] = count;
    return targets;
  }

  const isCoreMixed = mode === 'mixed' && (count === 30 || Boolean(options.strictCoreMixed));
  if (isCoreMixed) {
    const mathPool = poolSize(pools, 'problem_solving');
    if (mathPool > 0) {
      targets.problem_solving = Math.min(mathPool, Math.min(4, Math.floor(count * 0.15)));
    }
    const remaining = count - targets.problem_solving;
    const base = Math.floor(remaining / 4);
    let rem = remaining % 4;

    targets.multiple_choice = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
    targets.true_false = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
    targets.fill_in_blank = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
    targets.identification = base;

    return targets;
  }

  const matching = poolSize(pools, 'matchmaking');
  const identification = poolSize(pools, 'identification');
  const fill = poolSize(pools, 'fill_in_blank');
  const enumeration = poolSize(pools, 'enumeration');
  const math = poolSize(pools, 'problem_solving');

  targets.matchmaking =
    matching > 0 && count >= 5 ? Math.min(matching, count >= 20 ? 2 : 1) : 0;
  targets.enumeration = enumeration > 0 && count >= 10 ? 1 : 0;
  targets.problem_solving = math > 0 && count >= 10 ? Math.min(math, 2) : 0;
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
      targets.problem_solving -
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
 * @param {unknown} value
 * @returns {boolean}
 */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * @param {string} term
 * @param {string} definition
 * @param {string} [topic]
 * @returns {{ key: string, term: string, definition: string }}
 */
function makeFact(term, definition, topic = '') {
  return {
    key: `${exactKey(topic)}|${exactKey(term)}|${exactKey(definition)}`,
    term,
    definition,
  };
}

/**
 * Facts answered or supported by a question.
 *
 * @param {object} question
 * @returns {Array<{ key: string, term: string, definition: string }>}
 */
function questionFacts(question) {
  if (question?.type === 'matchmaking' && Array.isArray(question.items)) {
    const facts = [];
    const seen = new Set();
    for (const item of question.items) {
      if (!isRecord(item) || typeof item.answer !== 'string' || typeof item.description !== 'string') {
        continue;
      }
      const fact = makeFact(
        item.answer,
        item.description,
        item.topic ?? question.topic,
      );
      if (!seen.has(fact.key)) {
        seen.add(fact.key);
        facts.push(fact);
      }
    }
    return facts;
  }

  const source = question?.source;
  if (
    isRecord(source) &&
    typeof source.term === 'string' &&
    typeof source.definition === 'string'
  ) {
    return [
      makeFact(
        source.term,
        source.definition,
        source.topic ?? question.topic,
      ),
    ];
  }

  return [];
}

/**
 * @param {object} question
 * @param {{ term: string, definition: string }} fact
 * @returns {boolean}
 */
function revealsFact(question, fact) {
  const text = [question?.prompt, question?.statement]
    .filter((value) => typeof value === 'string')
    .join('\n');
  return containsPhrase(text, fact.term) && containsPhrase(text, fact.definition);
}

/**
 * @param {object} question
 * @param {{
 *   selected: Set<object>,
 *   selectedQuestions: object[],
 *   topicCounts: Map<string, number>,
 *   factUses: Map<string, number>,
 *   factObjects: Map<string, object>
 * }} state
 * @param {number} maxUses
 * @returns {boolean}
 */
function promptKeyFor(question) {
  return exactKey(question?.prompt || question?.statement || '');
}

function canSelect(question, state, maxUses, relaxCrossFormatReveal = false) {
  const pKey = promptKeyFor(question);
  if (pKey && state.selectedPrompts.has(pKey)) {
    return false;
  }

  const facts = questionFacts(question);
  if (facts.length === 0) {
    return true;
  }

  for (const fact of facts) {
    if ((state.factUses.get(fact.key) ?? 0) >= maxUses) {
      return false;
    }
  }

  if (relaxCrossFormatReveal) {
    // Allow reusing a fact across different question formats while blocking same-type repeats
    for (const selectedQuestion of state.selectedQuestions) {
      if (selectedQuestion.type !== question.type) {
        continue;
      }
      const selectedFacts = questionFacts(selectedQuestion);
      if (facts.some((fact) => selectedFacts.some((sf) => sf.key === fact.key))) {
        return false;
      }
    }
    return true;
  }

  for (const usedFact of state.factObjects.values()) {
    if (revealsFact(question, usedFact)) {
      return false;
    }
  }

  for (const selectedQuestion of state.selectedQuestions) {
    for (const fact of facts) {
      if (revealsFact(selectedQuestion, fact)) {
        return false;
      }
    }
  }

  return true;
}

/**
 * @param {object} question
 * @param {{
 *   selected: Set<object>,
 *   selectedQuestions: object[],
 *   topicCounts: Map<string, number>,
 *   factUses: Map<string, number>,
 *   factObjects: Map<string, object>
 * }} state
 */
function markSelected(question, state) {
  state.selected.add(question);
  state.selectedQuestions.push(question);
  const pKey = promptKeyFor(question);
  if (pKey) {
    state.selectedPrompts.add(pKey);
  }
  const key = topicKey(question);
  state.topicCounts.set(key, (state.topicCounts.get(key) ?? 0) + 1);

  for (const fact of questionFacts(question)) {
    state.factUses.set(fact.key, (state.factUses.get(fact.key) ?? 0) + 1);
    state.factObjects.set(fact.key, fact);
  }
}

/**
 * Choose the requested number of questions while keeping topic counts level.
 *
 * @param {object[]} pool
 * @param {number} target
 * @param {{
 *   selected: Set<object>,
 *   selectedQuestions: object[],
 *   topicCounts: Map<string, number>,
 *   factUses: Map<string, number>,
 *   factObjects: Map<string, object>
 * }} state
 * @param {ReturnType<typeof createRandom>} random
 * @param {number} maxUses
 * @returns {object[]}
 */
function pickBalanced(pool, target, state, random, maxUses, relaxCrossFormatReveal = false) {
  if (target <= 0) {
    return [];
  }

  const available = random.shuffle(pool.filter((question) => !state.selected.has(question)));
  const picked = [];

  while (picked.length < target && available.length > 0) {
    const eligible = available.filter((question) =>
      canSelect(question, state, maxUses, relaxCrossFormatReveal),
    );
    if (eligible.length === 0) {
      break;
    }

    let bestIndex = 0;
    let bestCount = Number.POSITIVE_INFINITY;
    for (let index = 0; index < eligible.length; index += 1) {
      const count = state.topicCounts.get(topicKey(eligible[index])) ?? 0;
      if (count < bestCount) {
        bestCount = count;
        bestIndex = index;
      }
    }

    const question = eligible[bestIndex];
    available.splice(available.indexOf(question), 1);
    markSelected(question, state);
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
 * @param {object} [options]
 * @returns {object[]}
 */
export function selectQuestions(pools, targets, mode, count, seed, options = {}) {
  const state = {
    selected: new Set(),
    selectedQuestions: [],
    selectedPrompts: new Set(),
    topicCounts: new Map(),
    factUses: new Map(),
    factObjects: new Map(),
  };
  const questions = [];
  const random = createRandom(`${seed}:selection`);

  const isCoreMixed = mode === 'mixed' && (count === 30 || Boolean(options.strictCoreMixed));
  const coreFillOrder = poolSize(pools, 'problem_solving') > 0
    ? ['multiple_choice', 'true_false', 'fill_in_blank', 'identification', 'problem_solving']
    : ['multiple_choice', 'true_false', 'fill_in_blank', 'identification'];

  const fillOrder = isCoreMixed ? coreFillOrder : (mode === 'mixed' ? MIXED_FILL_ORDER : [mode]);
  const selectionOrder = isCoreMixed ? coreFillOrder : SELECTION_ORDER;

  /**
   * @param {string[]} order
   * @param {number} maxUses
   * @param {(type: string) => number} targetFor
   */
  function runPass(order, maxUses, targetFor, relaxCrossFormatReveal = false) {
    for (const type of order) {
      const remaining = count - questions.length;
      if (remaining <= 0) {
        break;
      }
      const target = Math.min(remaining, targetFor(type));
      if (target <= 0) {
        continue;
      }
      const picked = pickBalanced(
        pools[type] ?? [],
        target,
        state,
        random,
        maxUses,
        relaxCrossFormatReveal,
      );
      questions.push(...picked);
    }
  }

  runPass(selectionOrder, 1, (type) => targets[type] ?? 0);

  if (!isCoreMixed && questions.length < count) {
    runPass(fillOrder, 1, () => count);
  }

  for (let maxUses = 2; maxUses <= 4; maxUses += 1) {
    if (questions.length >= count) {
      break;
    }
    const hasUnmetTargets = selectionOrder.some((type) => {
      const current = questions.filter((q) => q.type === type).length;
      return current < (targets[type] ?? 0);
    });
    if (hasUnmetTargets) {
      runPass(selectionOrder, maxUses, (type) => {
        const current = questions.filter((q) => q.type === type).length;
        return Math.max(0, (targets[type] ?? 0) - current);
      });
    }
  }

  for (let maxUses = 1; maxUses <= 4; maxUses += 1) {
    if (questions.length >= count) {
      break;
    }
    runPass(fillOrder, maxUses, () => count);
  }

  // Controlled cross-format fill pass for 30-question mixed quizzes when strict cross-question
  // revealsFact leaves valid distinct-format candidates unused
  if (isCoreMixed && questions.length < count) {
    for (let maxUses = 4; maxUses <= 8; maxUses += 2) {
      if (questions.length >= count) {
        break;
      }
      runPass(
        selectionOrder,
        maxUses,
        (type) => {
          const current = questions.filter((q) => q.type === type).length;
          return Math.max(0, (targets[type] ?? 0) - current);
        },
        true,
      );
      if (questions.length < count) {
        runPass(fillOrder, maxUses, () => count, true);
      }
    }
  }

  return createRandom(`${seed}:order`).shuffle(questions.slice(0, count));
}
