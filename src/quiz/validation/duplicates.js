import { answerKey, questionText } from './question.js';
import { exactKey, jaccardSimilarity, normalizeText } from './text.js';

const DEFAULT_THRESHOLD = 0.85;
const DEFAULT_SAME_ANSWER_THRESHOLD = 0.55;

/**
 * @param {unknown} question
 * @returns {string}
 */
function promptText(question) {
  if (!question || typeof question !== 'object') {
    return '';
  }
  const prompt = typeof question.prompt === 'string' ? question.prompt : questionText(question);
  return prompt.replace(
    /\b(?:choose|select|pick)\s+(?:one|the\s+best|the\s+correct)\s+(?:answer|option)\b/giu,
    ' ',
  );
}

/**
 * @param {object} left
 * @param {object} right
 * @param {number} threshold
 * @param {number} sameAnswerThreshold
 * @returns {{ duplicate: boolean, similarity: number }}
 */
function compareQuestions(left, right, threshold, sameAnswerThreshold) {
  if (left.type !== right.type) {
    return { duplicate: false, similarity: 0 };
  }

  const leftPrompt = promptText(left);
  const rightPrompt = promptText(right);
  const leftAnswer = normalizeText(answerKey(left));
  const rightAnswer = normalizeText(answerKey(right));
  const promptSimilarity = jaccardSimilarity(leftPrompt, rightPrompt);
  const contentSimilarity = jaccardSimilarity(questionText(left), questionText(right));

  if (left.type === 'matchmaking') {
    return {
      duplicate: contentSimilarity >= threshold,
      similarity: contentSimilarity,
    };
  }

  if (
    exactKey(leftPrompt) &&
    exactKey(leftPrompt) === exactKey(rightPrompt) &&
    leftAnswer === rightAnswer
  ) {
    return { duplicate: true, similarity: 1 };
  }

  if (leftAnswer && leftAnswer === rightAnswer && promptSimilarity >= sameAnswerThreshold) {
    return { duplicate: true, similarity: promptSimilarity };
  }

  if (exactKey(leftPrompt) && exactKey(leftPrompt) === exactKey(rightPrompt)) {
    return { duplicate: true, similarity: 1 };
  }

  return {
    duplicate: contentSimilarity >= threshold,
    similarity: contentSimilarity,
  };
}

/**
 * Find near-duplicate questions, keeping the first occurrence.
 *
 * @param {object[]} questions
 * @param {{ threshold?: number, sameAnswerThreshold?: number }} [options]
 * @returns {Array<{ index: number, duplicateOf: number, similarity: number }>}
 */
export function findNearDuplicates(questions, options = {}) {
  if (!Array.isArray(questions)) {
    return [];
  }

  const threshold = options.threshold ?? DEFAULT_THRESHOLD;
  const sameAnswerThreshold = options.sameAnswerThreshold ?? DEFAULT_SAME_ANSWER_THRESHOLD;
  const kept = [];
  const duplicates = [];

  questions.forEach((question, index) => {
    for (const entry of kept) {
      const comparison = compareQuestions(entry.question, question, threshold, sameAnswerThreshold);
      if (comparison.duplicate) {
        duplicates.push({
          index,
          duplicateOf: entry.index,
          similarity: comparison.similarity,
        });
        return;
      }
    }
    kept.push({ question, index });
  });

  return duplicates;
}

/**
 * Remove near-duplicate questions, keeping the first occurrence.
 *
 * @param {object[]} questions
 * @param {{ threshold?: number, sameAnswerThreshold?: number }} [options]
 * @returns {{ questions: object[], removed: Array<{ index: number, duplicateOf: number, similarity: number }> }}
 */
export function removeNearDuplicates(questions, options = {}) {
  if (!Array.isArray(questions)) {
    return { questions: [], removed: [] };
  }

  const removed = findNearDuplicates(questions, options);
  if (removed.length === 0) {
    return { questions: [...questions], removed };
  }

  const removedIndexes = new Set(removed.map((entry) => entry.index));
  return {
    questions: questions.filter((_, index) => !removedIndexes.has(index)),
    removed,
  };
}
