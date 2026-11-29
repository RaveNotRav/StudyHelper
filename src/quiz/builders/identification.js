/**
 * Identification quiz builder for StudyHelper.
 * Enforces strictly single-word canonical answers when requested.
 */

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

const GENERIC_CATEGORIES = new Set([
  'requirements',
  'requirement',
  'system',
  'systems',
  'software',
  'computer',
  'data',
  'unit',
  'units',
  'concept',
  'concepts',
  'design',
  'architecture',
  'architectural',
  'services',
  'service',
  'server',
  'process',
  'processes',
  'technique',
  'techniques',
  'check',
  'checks',
  'model',
  'models',
  'document',
  'documents',
  'study',
  'studies',
  'management',
  'planning',
  'analyzer',
  'generator',
  'table',
  'layer',
  'interface',
  'component',
  'components',
]);

/**
 * Extract a canonical 1-word answer from a definition.
 * Returns null if no clean 1-word form exists.
 *
 * @param {object} definition
 * @returns {string | null}
 */
export function extractSingleWordAnswer(definition) {
  if (!definition || !definition.term) {
    return null;
  }
  const rawTerm = definition.term.trim();

  // 1. Direct single-word term
  const words = rawTerm.split(/\s+/u).filter(Boolean);
  if (words.length === 1 && !/[/\\,]/.test(rawTerm)) {
    return formatTerm(rawTerm);
  }

  // 2. Parenthetical acronym: e.g. "Model-View-Controller (MVC)" -> "MVC"
  const acronymMatch = rawTerm.match(/\((?<acronym>[A-Za-z0-9]{2,10})\)/u);
  if (acronymMatch?.groups?.acronym) {
    return acronymMatch.groups.acronym.trim().toUpperCase();
  }

  // 3. Trailing or leading qualifier: e.g. "Validity Check" -> "Validity"
  const qualifierMatch = rawTerm.match(
    /^(?<core>[A-Za-z]{3,25})\s+(?:check|technique|phase|model|review|process|style|stage|approach)\b/iu,
  );
  if (qualifierMatch?.groups?.core) {
    return formatTerm(qualifierMatch.groups.core);
  }

  // 4. Distinctive word from multi-word compound term
  const cleanWords = words
    .map((w) => w.replace(/[^A-Za-z0-9-]/gu, ''))
    .filter((w) => w.length >= 3);

  if (cleanWords.length >= 2) {
    const firstLower = cleanWords[0].toLowerCase();
    const lastLower = cleanWords[cleanWords.length - 1].toLowerCase();

    if (GENERIC_CATEGORIES.has(firstLower) && !GENERIC_CATEGORIES.has(lastLower)) {
      return formatTerm(cleanWords[cleanWords.length - 1]);
    }
    if (GENERIC_CATEGORIES.has(lastLower) && !GENERIC_CATEGORIES.has(firstLower)) {
      return formatTerm(cleanWords[0]);
    }
    const distinctive = cleanWords.find(
      (w) => !GENERIC_CATEGORIES.has(w.toLowerCase()) && w.length >= 4,
    );
    if (distinctive) {
      return formatTerm(distinctive);
    }
    return formatTerm(cleanWords[0]);
  }

  return null;
}

/**
 * @param {object} definition
 * @param {'cloze' | 'what-do-you-call' | 'description'} variant
 * @param {string} [topic]
 * @returns {string}
 */
function promptFor(definition, variant, topic) {
  const contextTopic = topic || definition.topic;
  const suffix = contextTopic ? ` in the context of ${contextTopic}` : '';

  if (variant === 'what-do-you-call') {
    const base = `What single term or acronym is described as: "${definition.definition}"?`;
    if (wordCount(base) < 8 && suffix) {
      return `What single term or acronym is described as: "${definition.definition}"${suffix}?`;
    }
    return base;
  }
  if (variant === 'description') {
    const base = `Which term is described by: "${definition.definition}"?`;
    if (wordCount(base) < 8 && suffix) {
      return `Which term is described by: "${definition.definition}"${suffix}?`;
    }
    return base;
  }
  const base = `_____ refers to ${definition.definition}.`;
  if (wordCount(base) < 8 && suffix) {
    return `_____ refers to ${definition.definition}${suffix}.`;
  }
  return base;
}

/**
 * @param {unknown} input
 * @param {{
 *   seed?: number | string,
 *   topic?: string,
 *   topicCounts?: Record<string, number>,
 *   promptVariant?: 'cloze' | 'what-do-you-call' | 'description',
 *   singleWordOnly?: boolean,
 *   difficulty?: 'easy' | 'medium' | 'hard'
 * }} [options]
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
  const difficulty = options.difficulty ?? 'medium';
  const singleWordOnly = options.singleWordOnly ?? false;

  const group = pickTopicGroup(definitions, random, {
    minItems: 1,
    topic: options.topic,
    topicCounts: options.topicCounts,
  });
  if (!group) {
    return null;
  }

  let candidates = group.items;
  if (singleWordOnly) {
    candidates = candidates.filter((d) => Boolean(extractSingleWordAnswer(d)));
    if (candidates.length === 0) {
      candidates = definitions.filter((d) => Boolean(extractSingleWordAnswer(d)));
    }
  }

  // Difficulty scaling preference without starving topics that have few long/short terms
  const preferSubset =
    options.targetIndex === undefined || options.targetIndex % 3 !== 2;
  if (difficulty === 'easy' && preferSubset) {
    const easyCandidates = candidates.filter((d) => {
      const sw = extractSingleWordAnswer(d);
      return sw && (sw === sw.toUpperCase() || sw.length <= 7);
    });
    if (easyCandidates.length >= 2 || (options.targetIndex === undefined && easyCandidates.length > 0)) {
      candidates = easyCandidates;
    }
  } else if (difficulty === 'hard' && preferSubset) {
    const hardCandidates = candidates.filter((d) => {
      const sw = extractSingleWordAnswer(d);
      return sw && sw.length >= 8;
    });
    if (hardCandidates.length >= 3 || (options.targetIndex === undefined && hardCandidates.length > 0)) {
      candidates = hardCandidates;
    }
  }

  const filterUsable = (list) =>
    list.filter((definition) => {
      if (wordCount(definition.term) > 8) {
        return false;
      }
      const checkWord = singleWordOnly
        ? (extractSingleWordAnswer(definition) ?? definition.term)
        : definition.term;
      const variants = options.promptVariant ? [options.promptVariant] : PROMPT_VARIANTS;
      return variants.some(
        (variant) => !containsAnswer(promptFor(definition, variant, group.topic), checkWord),
      );
    });

  let usable = filterUsable(candidates);
  if (usable.length === 0) {
    const fallbackPool = singleWordOnly
      ? definitions.filter((d) => Boolean(extractSingleWordAnswer(d)))
      : definitions;
    usable = filterUsable(fallbackPool);
  }

  const target =
    Number.isInteger(options.targetIndex) && usable.length > 0
      ? usable[options.targetIndex % usable.length]
      : random.pick(usable);
  if (!target) {
    return null;
  }

  const checkWord = singleWordOnly ? (extractSingleWordAnswer(target) ?? target.term) : target.term;
  const availableVariants = (options.promptVariant ? [options.promptVariant] : PROMPT_VARIANTS).filter(
    (variant) => !containsAnswer(promptFor(target, variant, group.topic), checkWord),
  );
  const variant = random.pick(availableVariants);
  if (!variant) {
    return null;
  }

  const prompt = promptFor(target, variant, group.topic);
  const singleWord = extractSingleWordAnswer(target);
  const answer = singleWordOnly && singleWord ? singleWord : formatTerm(target.term);
  const acceptedAnswers = answerVariants(target.term, target);
  if (!acceptedAnswers.includes(answer)) {
    acceptedAnswers.push(answer);
  }
  if (singleWordOnly && singleWord && !acceptedAnswers.includes(singleWord)) {
    acceptedAnswers.push(singleWord);
  }

  return {
    id: makeQuestionId('identification', seed, `${answer}:${variant}:${difficulty}`),
    type: 'identification',
    variant,
    prompt,
    answer,
    acceptedAnswers,
    difficulty,
    source: { term: target.term, definition: target.definition, topic: group.topic },
    topic: group.topic,
  };
}
