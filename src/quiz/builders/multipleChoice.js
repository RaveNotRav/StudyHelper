/**
 * Multiple-choice quiz builder with difficulty scaling and parallel structure.
 * Purely deterministic, rule-based, and offline.
 */

import {
  BOILERPLATE_TERM,
  containsExcludedContent,
} from '../extraction/index.js';
import { createRandom } from './random.js';
import {
  answerVariants,
  capitalizeFirst,
  choiceShape,
  classifyOptionSemantics,
  containsAnswer,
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
  withinWordLengthBand,
} from './shared.js';

const VARIANTS = new Set(['definition', 'not', 'purpose', 'term']);

/**
 * @param {object} definition
 * @returns {boolean}
 */
function hasDefinitionLeak(definition) {
  return containsAnswer(definition.definition, definition.term);
}

/**
 * Build a multiple-choice question.
 *
 * @param {unknown} input
 * @param {{
 *   seed?: number | string,
 *   variant?: 'definition' | 'not' | 'purpose' | 'term',
 *   difficulty?: 'easy' | 'medium' | 'hard',
 *   topic?: string,
 *   topicCounts?: Record<string, number>
 * }} [options]
 * @returns {object | null}
 */
export function buildMultipleChoice(input, options = {}) {
  const seed = options.seed ?? 0;
  const definitions = normalizeDefinitions(input).filter(
    (d) =>
      !BOILERPLATE_TERM.test(d.term) &&
      !containsExcludedContent(d.term) &&
      !containsExcludedContent(d.definition),
  );
  if (definitions.length < 4) {
    return null;
  }
  if (options.variant && !VARIANTS.has(options.variant)) {
    return null;
  }

  const random = createRandom(seed);
  const difficulty = options.difficulty ?? 'medium';

  if (options.variant === 'term') {
    return buildTermChoiceQuestion(definitions, { ...options, seed, random, difficulty });
  }
  if (options.variant === 'not') {
    return buildNotQuestion(definitions, { ...options, seed });
  }
  if (options.variant === 'purpose') {
    return buildPurposeQuestion(definitions, { ...options, seed, random, difficulty });
  }
  if (options.variant === 'definition') {
    return buildDefinitionQuestion(definitions, { ...options, seed, random, difficulty });
  }

  // Auto-selection across variants
  const roll = random.next();
  if (roll < 0.45) {
    const termQ = buildTermChoiceQuestion(definitions, { ...options, seed, random, difficulty });
    if (termQ) return termQ;
  } else if (roll < 0.75) {
    const defQ = buildDefinitionQuestion(definitions, { ...options, seed, random, difficulty });
    if (defQ) return defQ;
  } else {
    const purposeQ = buildPurposeQuestion(definitions, { ...options, seed, random, difficulty });
    if (purposeQ) return purposeQ;
  }

  return (
    buildTermChoiceQuestion(definitions, { ...options, seed, random, difficulty }) ??
    buildDefinitionQuestion(definitions, { ...options, seed, random, difficulty }) ??
    buildPurposeQuestion(definitions, { ...options, seed, random, difficulty }) ??
    buildNotQuestion(definitions, { ...options, seed })
  );
}

/**
 * Concept Prompt -> 4 Term Choices.
 * Sourced directly from lesson terms with parallel grammatical structure.
 */
function buildTermChoiceQuestion(definitions, options) {
  const { seed, random, difficulty = 'medium', topic } = options;
  const usable = definitions.filter((d) => d.term && d.definition && !hasDefinitionLeak(d));
  if (usable.length < 4) {
    return null;
  }

  const eligible = topic
    ? usable.filter((d) => d.topic?.toLowerCase() === topic.toLowerCase())
    : usable;
  const pickFrom = eligible.length > 0 ? eligible : usable;
  const target =
    Number.isInteger(options.targetIndex) && pickFrom.length > 0
      ? pickFrom[options.targetIndex % pickFrom.length]
      : random.pick(pickFrom);
  if (!target) {
    return null;
  }

  const otherDefinitions = usable.filter(
    (d) =>
      d.term.toLowerCase() !== target.term.toLowerCase() &&
      !d.definition.toLowerCase().includes(target.term.toLowerCase()),
  );

  let pool = [];
  if (difficulty === 'hard') {
    // Sibling terms from the same topic
    pool = otherDefinitions.filter((d) => d.topic === target.topic);
  } else if (difficulty === 'easy') {
    // Cross-topic terms for obvious distinction
    pool = otherDefinitions.filter((d) => d.topic !== target.topic);
  }

  if (pool.length < 3) {
    pool = otherDefinitions;
  }
  if (pool.length < 3) {
    return null;
  }

  const pickedDistractors = random.shuffle(pool).slice(0, 3);
  const rawChoices = [target.term, ...pickedDistractors.map((d) => d.term)];
  const formattedChoices = random.shuffle(rawChoices).map(formatTerm);
  const answer = formatTerm(target.term);

  const prefix = target.topic ? `In the context of ${target.topic}, ` : 'In software engineering, ';
  const prompt = `${prefix}which of the following terms is defined as: "${target.definition}"?`;

  return {
    id: makeQuestionId('multiple_choice', seed, `${target.term}:term:${difficulty}`),
    type: 'multiple_choice',
    variant: 'term',
    prompt,
    choices: formattedChoices,
    answer,
    acceptedAnswers: answerVariants(answer, target),
    correctIndex: formattedChoices.indexOf(answer),
    difficulty,
    source: { term: target.term, definition: target.definition, topic: target.topic },
    topic: target.topic || 'General',
  };
}

/**
 * Term Prompt -> 4 Definition Choices.
 */
function buildDefinitionQuestion(definitions, options) {
  const { seed, random, difficulty = 'medium', topic, topicCounts } = options;
  const group = pickTopicGroup(definitions, random, {
    minItems: 1,
    topic,
    topicCounts,
  });
  if (!group) {
    return null;
  }

  const usable = group.items.filter((definition) => !hasDefinitionLeak(definition));
  const pickFrom = usable.length > 0 ? usable : group.items;
  const target =
    Number.isInteger(options.targetIndex) && pickFrom.length > 0
      ? pickFrom[options.targetIndex % pickFrom.length]
      : random.pick(pickFrom);
  if (!target) {
    return null;
  }

  const answerShape = choiceShape(target.definition);
  const targetSemantics = classifyOptionSemantics(target.definition);
  const nonTarget = definitions.filter(
    (d) =>
      d.term.toLowerCase() !== target.term.toLowerCase() &&
      !containsAnswer(d.definition, target.term),
  );

  // Tiered distractor selection enforcing semantic category & word-length band (0.4x - 2.2x)
  const tiers = [
    // Tier 1: Same semantic category + same syntactic shape + word-length band (same topic)
    {
      allowCrossTopic: false,
      candidates: nonTarget.filter(
        (d) =>
          classifyOptionSemantics(d.definition) === targetSemantics &&
          choiceShape(d.definition) === answerShape &&
          withinWordLengthBand(d.definition, target.definition),
      ),
    },
    // Tier 2: Same semantic category + word-length band (same topic)
    {
      allowCrossTopic: false,
      candidates: nonTarget.filter(
        (d) =>
          classifyOptionSemantics(d.definition) === targetSemantics &&
          withinWordLengthBand(d.definition, target.definition),
      ),
    },
    // Tier 3: Same semantic category + same syntactic shape + word-length band (cross-topic)
    {
      allowCrossTopic: true,
      candidates: nonTarget.filter(
        (d) =>
          classifyOptionSemantics(d.definition) === targetSemantics &&
          choiceShape(d.definition) === answerShape &&
          withinWordLengthBand(d.definition, target.definition),
      ),
    },
    // Tier 4: Same semantic category + word-length band (cross-topic)
    {
      allowCrossTopic: true,
      candidates: nonTarget.filter(
        (d) =>
          classifyOptionSemantics(d.definition) === targetSemantics &&
          withinWordLengthBand(d.definition, target.definition),
      ),
    },
    // Tier 5: Same syntactic shape + compatible semantics (never mix etymology/imperatives with definitions)
    {
      allowCrossTopic: true,
      candidates: nonTarget.filter((d) => {
        const sem = classifyOptionSemantics(d.definition);
        if (sem === 'origin_etymology' && targetSemantics !== 'origin_etymology') return false;
        if (targetSemantics === 'origin_etymology' && sem !== 'origin_etymology') return false;
        if (choiceShape(d.definition) === 'base' && answerShape !== 'base') return false;
        return choiceShape(d.definition) === answerShape && withinWordLengthBand(d.definition, target.definition);
      }),
    },
  ];

  let distractors = [];
  for (const tier of tiers) {
    let pool = tier.candidates;
    if (difficulty === 'hard' && !tier.allowCrossTopic) {
      const sameTopic = pool.filter((d) => d.topic === group.topic);
      if (sameTopic.length >= 3) {
        pool = sameTopic;
      }
    }
    const picked = selectDistractors({
      candidates: pool,
      target,
      count: 3,
      getText: (d) => d.definition,
      forbiddenText: target.term,
      topic: group.topic,
      allowCrossTopic: tier.allowCrossTopic,
    });
    if (picked.length === 3) {
      distractors = picked;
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
  const formattedChoices = choices.map((choice) => capitalizeFirst(choice));
  const answer = capitalizeFirst(target.definition);
  const copula = isPluralTerm(target.term) ? 'are' : 'is';
  const topicSuffix = group.topic ? ` in the context of ${group.topic}` : ' in this study material';
  const prompt = `What ${copula} ${termWithArticle(target.term)}${topicSuffix}?`;

  return {
    id: makeQuestionId('multiple_choice', seed, `${target.term}:def:${difficulty}`),
    type: 'multiple_choice',
    variant: 'definition',
    prompt,
    choices: formattedChoices,
    answer,
    acceptedAnswers: answerVariants(answer, target),
    correctIndex: formattedChoices.indexOf(answer),
    difficulty,
    source: { term: target.term, definition: target.definition, topic: group.topic },
    topic: group.topic,
  };
}

/**
 * Purpose Prompt -> 4 Choices.
 */
function buildPurposeQuestion(definitions, options) {
  const { seed, random, difficulty = 'medium', topic, topicCounts } = options;
  const group = pickTopicGroup(definitions, random, {
    minItems: 1,
    topic,
    topicCounts,
  });
  if (!group) {
    return null;
  }

  const usable = definitions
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

  const target = random.pick(usable.filter((d) => d.topic === group.topic)) ?? random.pick(usable);
  if (!target) {
    return null;
  }

  const answerShape = choiceShape(target.purpose);
  const parallel = usable.filter(
    (definition) =>
      definition.term.toLowerCase() !== target.term.toLowerCase() &&
      choiceShape(definition.purpose) === answerShape,
  );
  const distractors = selectDistractors({
    candidates: parallel.length >= 3 ? parallel : usable,
    target,
    count: 3,
    getText: (definition) => definition.purpose,
    forbiddenText: target.term,
    topic: group.topic,
  });
  if (distractors.length !== 3) {
    return null;
  }

  const choices = random.shuffle([
    target.purpose,
    ...distractors.map((definition) => definition.purpose),
  ]);
  const formattedChoices = choices.map((choice) => capitalizeFirst(choice));
  const answer = capitalizeFirst(target.purpose);
  const prefix = group.topic ? `In the context of ${group.topic}, ` : '';
  const prompt = `${prefix}what is the main purpose or role of ${termWithArticle(target.term)}?`;

  return {
    id: makeQuestionId('multiple_choice', seed, `${target.term}:purpose:${difficulty}`),
    type: 'multiple_choice',
    variant: 'purpose',
    prompt,
    choices: formattedChoices,
    answer,
    acceptedAnswers: answerVariants(answer, target),
    correctIndex: formattedChoices.indexOf(answer),
    difficulty,
    source: { term: target.term, definition: target.definition, topic: group.topic },
    topic: group.topic,
  };
}

/**
 * Negative ('NOT') Variant.
 */
function buildNotQuestion(definitions, options) {
  const random = createRandom(options.seed);
  const groups = groupByTopic(definitions).filter((group) => group.items.length >= 2);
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
  if (chosen.length < 3) {
    for (const candidate of random.shuffle(sameTopic)) {
      if (!chosen.includes(candidate)) {
        chosen.push(candidate);
        if (chosen.length === 3) break;
      }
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
    difficulty: options.difficulty ?? 'medium',
    source: { term: odd.term, definition: odd.definition, topic: odd.topic },
    topic: topicGroup.topic,
  };
}
