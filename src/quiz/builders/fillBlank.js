/**
 * Fill-in-the-blank quiz builder for StudyHelper.
 * Blanks a single key word from lesson-grounded statements.
 */

import {
  BOILERPLATE_TERM,
  containsExcludedContent,
  hasUnbalancedDelimiters,
  PSEUDOCODE_MARKER,
  SCRIPTURE_CITATION,
} from '../extraction/index.js';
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

const FINITE_VERB_PATTERN =
  /\b(?:is|are|was|were|refers?|means?|uses?|used|measures?|consists?|provides?|defines?|describes?|represents?|separates?|controls?|executes?|stores?|performs?|handles?|allows?|requires?|checks?|tracks?|translates?|processes?|generates?|contains?|includes?|involves?|depends?|determines?|produces?|creates?|builds?|supports?|ensures?|organizes?|manages?|evaluates?|focuses?|solves?|operates?|connects?|enables?|helps?|takes?|gives?|makes?|has|have|can|may|must|should|will|carries|fills|packages|codes|moves|catalyze|catalyzes|converts?)\b/iu;

const COLON_EXERCISE_OR_LABEL =
  /\b(?:example|step|exercise|problem|assessment|activity|case|figure|table)\s*#?\d*\s*:|:\s*(?:write|create|draw|find|compute|solve|implement|design|trace|list|give|show|calculate|determine|construct)\b/iu;

const FILL_STOPWORDS = new Set([
  'often',
  'usually',
  'typically',
  'always',
  'never',
  'commonly',
  'generally',
  'sometimes',
  'frequently',
  'rarely',
  'mostly',
  'mainly',
  'also',
  'about',
  'above',
  'below',
  'under',
  'between',
  'among',
  'through',
  'during',
  'before',
  'after',
  'while',
  'where',
  'which',
  'these',
  'those',
  'their',
  'other',
  'many',
  'some',
  'most',
  'each',
  'every',
]);

/**
 * Reject stopwords, adverbs, quantifiers, and numeric/percentage tokens as cloze blanks.
 *
 * @param {string} word
 * @returns {boolean}
 */
function isBlankableWord(word) {
  const clean = String(word ?? '').trim();
  if (!clean || /\d/u.test(clean)) {
    return false;
  }
  const lower = clean.toLowerCase();
  if (FILL_STOPWORDS.has(lower)) {
    return false;
  }
  return true;
}

/**
 * Verify a sentence is a clean declarative statement suitable for cloze blanking.
 *
 * @param {string} statement
 * @returns {boolean}
 */
function isCleanDeclarativeSentence(statement) {
  if (!statement || !FINITE_VERB_PATTERN.test(statement)) {
    return false;
  }
  if (
    COLON_EXERCISE_OR_LABEL.test(statement) ||
    BOILERPLATE_TERM.test(statement) ||
    SCRIPTURE_CITATION.test(statement) ||
    PSEUDOCODE_MARKER.test(statement) ||
    containsExcludedContent(statement) ||
    hasUnbalancedDelimiters(statement)
  ) {
    return false;
  }
  return true;
}

/**
 * Check if a match position is adjacent to a hyphen or detached hyphen (" - ").
 *
 * @param {string} statement
 * @param {number} index
 * @param {number} length
 * @returns {boolean}
 */
function isAdjacentToHyphen(statement, index, length) {
  const before = statement.slice(Math.max(0, index - 3), index);
  const after = statement.slice(index + length, index + length + 3);
  return /[-–—]\s*$/u.test(before) || /^\s*[-–—]/u.test(after);
}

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
      if (!isBlankableWord(wordToBlank)) {
        continue;
      }
      const pattern = new RegExp(
        `(?<![A-Za-z0-9])${escapeRegExp(wordToBlank)}(?![A-Za-z0-9])`,
        'iu',
      );

      for (const fact of group.items) {
        if (!isCleanDeclarativeSentence(fact.statement)) {
          continue;
        }
        const match = fact.statement.match(pattern);
        if (!match || match.index === undefined) {
          continue;
        }
        if (isAdjacentToHyphen(fact.statement, match.index, wordToBlank.length)) {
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
          /_____\s*[-–—]|[-–—]\s*_____/u.test(rawPrompt) ||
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
  if (candidates.length === 0) {
    for (const fact of group.items) {
      if (fact.kind !== 'fact' || !isCleanDeclarativeSentence(fact.statement)) continue;
      const words = fact.statement.match(/\b[A-Za-z][a-z]{4,18}\b/gu) ?? [];
      for (const wordToBlank of words) {
        if (!isBlankableWord(wordToBlank)) continue;
        const pattern = new RegExp(
          `(?<![A-Za-z0-9])${escapeRegExp(wordToBlank)}(?![A-Za-z0-9])`,
          'iu',
        );
        const match = fact.statement.match(pattern);
        if (!match || match.index === undefined || match.index === 0) continue;
        if (isAdjacentToHyphen(fact.statement, match.index, wordToBlank.length)) continue;
        const rawPrompt = fact.statement.replace(pattern, BLANK);
        if (
          !rawPrompt.includes(BLANK) ||
          /_____\s*[-–—]|[-–—]\s*_____/u.test(rawPrompt) ||
          rawPrompt.length <= wordToBlank.length + 8 ||
          containsAnswer(rawPrompt, wordToBlank)
        ) {
          continue;
        }
        candidates.push({
          term: wordToBlank,
          fullTerm: wordToBlank,
          definition: fact.statement,
          statement: fact.statement,
          prompt: ensurePromptLength(rawPrompt, group.topic),
          topic: group.topic,
        });
        break;
      }
    }
  }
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
