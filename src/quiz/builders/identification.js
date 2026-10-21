import { createRandom } from './random.js';
import {
  answerVariants,
  containsAnswer,
  formatTerm,
  makeQuestionId,
  normalizeDefinitions,
  pickTopicGroup,
  wordCount,
} from './shared.js';

const PROMPT_VARIANTS = ['cloze', 'what-do-you-call', 'description'];

/**
 * @param {object} definition
 * @param {'cloze' | 'what-do-you-call' | 'description'} variant
 * @returns {string}
 */
function promptFor(definition, variant) {
  if (variant === 'what-do-you-call') {
    return `What do you call ${definition.definition}?`;
  }
  if (variant === 'description') {
    return `Which term is described by: "${definition.definition}"?`;
  }
  return `_____ refers to ${definition.definition}.`;
}

/**
 * @param {unknown} input
 * @param {{ seed?: number | string, topic?: string, topicCounts?: Record<string, number>, promptVariant?: 'cloze' | 'what-do-you-call' | 'description' }} [options]
 * @returns {object | null}
 */
export function buildIdentification(input, options = {}) {
  const seed = options.seed ?? 0;
  const definitions = normalizeDefinitions(input);
  if (definitions.length === 0) {
    return null;
  }
  if (options.promptVariant && !PROMPT_VARIANTS.includes(options.promptVariant)) {
    return null;
  }

  const random = createRandom(seed);
  const group = pickTopicGroup(definitions, random, {
    minItems: 1,
    topic: options.topic,
    topicCounts: options.topicCounts,
  });
  if (!group) {
    return null;
  }

  const usable = group.items.filter((definition) => {
    if (wordCount(definition.term) > 8) {
      return false;
    }
    const variants = options.promptVariant ? [options.promptVariant] : PROMPT_VARIANTS;
    return variants.some((variant) => !containsAnswer(promptFor(definition, variant), definition.term));
  });
  const target = random.pick(usable);
  if (!target) {
    return null;
  }

  const availableVariants = (options.promptVariant ? [options.promptVariant] : PROMPT_VARIANTS).filter(
    (variant) => !containsAnswer(promptFor(target, variant), target.term),
  );
  const variant = random.pick(availableVariants);
  if (!variant) {
    return null;
  }

  const prompt = promptFor(target, variant);
  const answer = formatTerm(target.term);

  return {
    id: makeQuestionId('identification', seed, `${target.term}:${variant}`),
    type: 'identification',
    variant,
    prompt,
    answer,
    acceptedAnswers: answerVariants(target.term, target),
    source: { term: target.term, definition: target.definition, topic: group.topic },
    topic: group.topic,
  };
}
