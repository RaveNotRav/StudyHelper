/**
 * Fill-in-the-blank quiz builder for StudyHelper.
 * Blanks a single key word from lesson-grounded statements.
 */

import { createRandom } from './random.js';
import {
  BLANK,
  answerVariants,
  containsAnswer,
  formatTerm,
  getCopula,
  getTopic,
  makeQuestionId,
  normalizeDefinitions,
  normalizeFacts,
  pickTopicGroup,
  wordCount,
} from './shared.js';

/**
 * @param {string} value
 * @returns {string}
 */
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * Ensure prompt has at least 8 words.
 *
 * @param {string} prompt
 * @param {string} topic
 * @returns {string}
 */
function ensurePromptLength(prompt, topic) {
  if (wordCount(prompt) >= 8) {
    return prompt;
  }
  const prefix = topic ? `In the context of ${topic}, ` : 'In software engineering, ';
  return `${prefix}${prompt}`;
}

/**
 * @param {unknown} input
 * @param {{
 *   seed?: number | string,
 *   topic?: string,
 *   topicCounts?: Record<string, number>,
 *   difficulty?: 'easy' | 'medium' | 'hard'
 * }} [options]
 * @returns {object | null}
 */
export function buildFillBlank(input, options = {}) {
  const seed = options.seed ?? 0;
  const definitions = normalizeDefinitions(input);
  const facts = normalizeFacts(input);
  if (definitions.length === 0 || facts.length === 0) {
    return null;
  }

  const random = createRandom(seed);
  const difficulty = options.difficulty ?? 'medium';
  const group = pickTopicGroup(facts, random, {
    minItems: 1,
    topic: options.topic,
    topicCounts: options.topicCounts,
  });
  if (!group) {
    return null;
  }

  // Use group definitions or fallback to all lesson definitions
  const topicDefinitions = definitions.filter((d) => getTopic(d) === group.topic);
  const activeDefinitions = topicDefinitions.length > 0 ? topicDefinitions : definitions;

  const preferred = [];
  const fallback = [];

  for (const definition of activeDefinitions) {
    const rawTerm = definition.term.trim();
    // Support blanking either the full term or single key focus word
    const termCandidates = [rawTerm];
    const words = rawTerm.split(/\s+/u).filter((w) => w.length >= 4);
    for (const w of words) {
      if (!termCandidates.includes(w)) termCandidates.push(w);
    }

    for (const wordToBlank of termCandidates) {
      const pattern = new RegExp(
        `(?<![A-Za-z0-9])${escapeRegExp(wordToBlank)}(?![A-Za-z0-9])`,
        'iu',
      );

      for (const fact of group.items) {
        const match = fact.statement.match(pattern);
        if (!match || match.index === undefined) {
          continue;
        }

        const rawPrompt = fact.statement.replace(
          new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(wordToBlank)}(?![A-Za-z0-9])`, 'iu'),
          BLANK,
        );

        const oldStyle = `${BLANK} ${getCopula(definition)} ${definition.definition}.`;
        const isOldStyle = rawPrompt.toLowerCase() === oldStyle.toLowerCase();
        const blankEnd = rawPrompt.indexOf(BLANK) + BLANK.length;
        const afterBlank = rawPrompt.slice(blankEnd).trimStart();

        if (
          isOldStyle ||
          afterBlank.startsWith(':') ||
          !rawPrompt.includes(BLANK) ||
          rawPrompt.length <= wordToBlank.length + 8 ||
          containsAnswer(rawPrompt, wordToBlank)
        ) {
          continue;
        }

        const prompt = ensurePromptLength(rawPrompt, group.topic);
        const candidate = {
          term: wordToBlank,
          fullTerm: definition.term,
          definition: definition.definition,
          statement: fact.statement,
          prompt,
          topic: group.topic,
        };

        if (match.index > 0) {
          preferred.push(candidate);
        } else {
          fallback.push(candidate);
        }
      }
    }
  }

  const candidates = preferred.length > 0 ? preferred : fallback;
  const target = random.pick(candidates);
  if (!target) {
    return null;
  }

  const answer = formatTerm(target.term);

  return {
    id: makeQuestionId('fill_in_blank', seed, `${target.term}:${difficulty}`),
    type: 'fill_in_blank',
    variant: 'source-cloze',
    prompt: target.prompt,
    answer,
    acceptedAnswers: answerVariants(target.term, target),
    difficulty,
    source: {
      term: target.fullTerm || target.term,
      definition: target.definition,
      statement: target.statement,
      topic: group.topic,
    },
    topic: group.topic,
  };
}
