const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'in',
  'is',
  'it',
  'its',
  'of',
  'on',
  'or',
  'that',
  'the',
  'this',
  'to',
  'was',
  'were',
  'which',
  'with',
]);

/**
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201a\u201b]/gu, "'")
    .replace(/[\u201c\u201d\u201e]/gu, '"')
    .replace(/[\u2013\u2014]/gu, '-')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase();
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function isWordCharacter(value) {
  return /[a-z0-9]/iu.test(value);
}

/**
 * @param {unknown} haystack
 * @param {unknown} needle
 * @returns {boolean}
 */
export function containsPhrase(haystack, needle) {
  const text = normalizeText(haystack);
  const phrase = normalizeText(needle);
  if (!text || !phrase) {
    return false;
  }

  let index = text.indexOf(phrase);
  while (index !== -1) {
    const before = index === 0 ? '' : text.charAt(index - 1);
    const afterIndex = index + phrase.length;
    const after = afterIndex >= text.length ? '' : text.charAt(afterIndex);

    if (!isWordCharacter(before) && !isWordCharacter(after)) {
      return true;
    }
    index = text.indexOf(phrase, index + 1);
  }

  return false;
}

/**
 * @param {unknown} value
 * @returns {string[]}
 */
export function contentWords(value) {
  return (normalizeText(value).match(/[a-z0-9][a-z0-9'-]*/gu) ?? []).filter(
    (word) => !STOP_WORDS.has(word),
  );
}

/**
 * @param {unknown} left
 * @param {unknown} right
 * @returns {number}
 */
export function jaccardSimilarity(left, right) {
  const leftWords = new Set(contentWords(left));
  const rightWords = new Set(contentWords(right));
  if (leftWords.size === 0 && rightWords.size === 0) {
    return 1;
  }
  if (leftWords.size === 0 || rightWords.size === 0) {
    return 0;
  }

  let intersection = 0;
  for (const word of leftWords) {
    if (rightWords.has(word)) {
      intersection += 1;
    }
  }

  return intersection / (leftWords.size + rightWords.size - intersection);
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function exactKey(value) {
  return normalizeText(value)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}
