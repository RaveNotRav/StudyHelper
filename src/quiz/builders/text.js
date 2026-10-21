import { normalizeWhitespace } from '../extraction/text.js';

export const BLANK = '_____';

const SMALL_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'but',
  'by',
  'for',
  'in',
  'nor',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
]);

const STOP_WORDS = new Set([
  ...SMALL_WORDS,
  'are',
  'be',
  'been',
  'from',
  'has',
  'have',
  'is',
  'it',
  'its',
  'that',
  'these',
  'this',
  'those',
  'was',
  'were',
  'which',
]);

const PLURAL_IRREGULARS = new Set([
  'bacteria',
  'criteria',
  'data',
  'fungi',
  'media',
  'mitochondria',
  'nuclei',
  'phenomena',
]);

const COMMON_VERBS = new Set([
  'allow',
  'apply',
  'assemble',
  'assume',
  'carry',
  'catalyze',
  'check',
  'contain',
  'control',
  'convert',
  'create',
  'define',
  'describe',
  'enable',
  'ensure',
  'help',
  'hold',
  'include',
  'maintain',
  'measure',
  'move',
  'organize',
  'perform',
  'print',
  'process',
  'produce',
  'provide',
  'read',
  'release',
  'repeat',
  'represent',
  'return',
  'separate',
  'share',
  'solve',
  'sort',
  'store',
  'support',
  'track',
  'translate',
  'use',
  'write',
]);

/**
 * @param {string} word
 * @returns {string}
 */
function baseVerbFor(word) {
  if (word.endsWith('ies') && word.length > 4) {
    return `${word.slice(0, -3)}y`;
  }
  if (word.endsWith('ing') && word.length > 4) {
    return word.slice(0, -3);
  }
  if (word.endsWith('es') && word.length > 3) {
    return word.slice(0, -2);
  }
  if (word.endsWith('s') && word.length > 2) {
    return word.slice(0, -1);
  }
  return word;
}

/**
 * Classify the grammatical shape of a multiple-choice option.
 *
 * @param {unknown} value
 * @returns {'base' | 'gerund' | 'infinitive' | 'noun' | 'third'}
 */
export function choiceShape(value) {
  const text = normalizeWhitespace(value);
  if (!text) {
    return 'noun';
  }

  const words = text.split(' ');
  const first = words[0].toLowerCase().replace(/[^a-z-]/gu, '');
  if (!first) {
    return 'noun';
  }
  if (words[0].toLowerCase() === 'to' && words.length > 1) {
    return 'infinitive';
  }
  if (first.endsWith('ing') && first.length > 4) {
    const base = first.slice(0, -3);
    if (COMMON_VERBS.has(base) || COMMON_VERBS.has(`${base}e`)) {
      return 'gerund';
    }
  }
  if (first.endsWith('s') && !/(?:ss|us|is)$/u.test(first)) {
    const base = baseVerbFor(first);
    if (COMMON_VERBS.has(base) || COMMON_VERBS.has(`${base}e`)) {
      return 'third';
    }
  }
  if (COMMON_VERBS.has(first)) {
    return 'base';
  }
  return 'noun';
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function capitalizeFirst(value) {
  const text = normalizeWhitespace(value);
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/**
 * @param {string} word
 * @returns {string}
 */
function formatWord(word) {
  if (/^[A-Z0-9][A-Z0-9-]{1,}$/u.test(word) || /^\([A-Z0-9]{2,}\)$/u.test(word)) {
    return word;
  }

  return word
    .split('-')
    .map((part) =>
      /^[A-Z0-9]{2,}$/u.test(part)
        ? part
        : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase(),
    )
    .join('-');
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function formatTerm(value) {
  const words = normalizeWhitespace(value).split(' ');
  return words
    .map((word, index) => {
      if (index > 0 && index < words.length - 1 && SMALL_WORDS.has(word.toLowerCase())) {
        return word.toLowerCase();
      }
      return formatWord(word);
    })
    .join(' ');
}

/**
 * @param {unknown} value
 * @returns {number}
 */
export function wordCount(value) {
  const words = normalizeWhitespace(value).match(/[a-z0-9][a-z0-9'-]*/giu);
  return words?.length ?? 0;
}

const NO_ARTICLE_SUFFIX = /(?:sis|ism|ity|ness|ship|ology|ics)$/iu;
const NO_ARTICLE_WORDS = new Set([
  'control',
  'complexity',
  'diffusion',
  'engineering',
  'fermentation',
  'homeostasis',
  'learning',
  'osmosis',
  'photosynthesis',
  'programming',
  'recursion',
  'respiration',
  'transport',
]);

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isPluralTerm(value) {
  const term = normalizeWhitespace(value).toLowerCase();
  if (PLURAL_IRREGULARS.has(term)) {
    return true;
  }
  return /[a-z]s$/u.test(term) && !/(?:ss|us|is)$/u.test(term);
}

/**
 * Add a natural article to a term when it is countable.
 *
 * @param {unknown} value
 * @param {{ capitalize?: boolean }} [options]
 * @returns {string}
 */
export function termWithArticle(value, options = {}) {
  const term = normalizeWhitespace(value);
  if (!term) {
    return term;
  }

  const words = term.split(' ');
  const lower = term.toLowerCase();
  const lastWord = words[words.length - 1].toLowerCase();
  const hasArticle =
    /^(?:a|an|the)\s+/iu.test(term) ||
    /^[A-Z0-9-]{2,}$/u.test(term) ||
    isPluralTerm(term) ||
    NO_ARTICLE_SUFFIX.test(lastWord) ||
    NO_ARTICLE_WORDS.has(lastWord) ||
    words.some((word) => NO_ARTICLE_WORDS.has(word.toLowerCase()));

  let article = '';
  if (!hasArticle) {
    if (words.length > 1) {
      article = 'the ';
    } else if (/^[aeiou]/iu.test(term)) {
      article = 'an ';
    } else {
      article = 'a ';
    }
  }

  const result = `${article}${article ? lower : formatTerm(term)}`;
  return options.capitalize ? capitalizeFirst(result) : result;
}

/**
 * @param {string} value
 * @returns {string}
 */
export function significantWords(value) {
  return (normalizeWhitespace(value).toLowerCase().match(/[a-z0-9][a-z0-9'-]{2,}/gu) ?? []).filter(
    (word) => !STOP_WORDS.has(word),
  );
}

/**
 * @param {string} text
 * @param {string} term
 * @returns {boolean}
 */
export function sharesSignificantWord(text, term) {
  const words = new Set(significantWords(term));
  return significantWords(text).some((word) => words.has(word));
}

/**
 * @param {string} left
 * @param {string} right
 * @returns {boolean}
 */
export function similarLength(left, right) {
  const leftLength = normalizeWhitespace(left).length;
  const rightLength = normalizeWhitespace(right).length;
  const longest = Math.max(leftLength, rightLength);
  return (
    longest > 0 &&
    Math.abs(leftLength - rightLength) <= 30 &&
    Math.min(leftLength, rightLength) / longest >= 0.55
  );
}

/**
 * @param {string} value
 * @returns {string}
 */
export function singularizeWord(value) {
  const word = normalizeWhitespace(value);
  const lower = word.toLowerCase();
  const applyCase = (result) => {
    if (word === lower) {
      return result;
    }
    if (word === word.toUpperCase()) {
      return result.toUpperCase();
    }
    return result.charAt(0).toUpperCase() + result.slice(1);
  };

  if (lower.length <= 3 || PLURAL_IRREGULARS.has(lower)) {
    return word;
  }
  if (lower.endsWith('ies') && lower.length > 4) {
    return applyCase(`${lower.slice(0, -3)}y`);
  }
  if (/(?:sses|shes|ches|xes|zes)$/u.test(lower)) {
    return applyCase(lower.slice(0, -2));
  }
  if (lower.endsWith('s') && !/(?:ss|us|is)$/u.test(lower)) {
    return applyCase(lower.slice(0, -1));
  }
  return word;
}

/**
 * @param {string} value
 * @returns {string}
 */
export function pluralizeWord(value) {
  const word = normalizeWhitespace(value);
  if (!word || isPluralTerm(word) || /^[A-Z0-9-]{2,}$/u.test(word) || /(?:is|us)$/iu.test(word)) {
    return word;
  }
  if (/[^aeiou]y$/iu.test(word)) {
    return `${word.slice(0, -1)}ies`;
  }
  if (/(?:s|x|z|ch|sh)$/iu.test(word)) {
    return `${word}es`;
  }
  return `${word}s`;
}

/**
 * @param {string} value
 * @param {(word: string) => string} inflect
 * @returns {string}
 */
function inflectLastWord(value, inflect) {
  const words = normalizeWhitespace(value).split(' ');
  if (words.length === 0) {
    return value;
  }
  words[words.length - 1] = inflect(words[words.length - 1]);
  return words.join(' ');
}

/**
 * @param {string} value
 * @returns {string}
 */
export function singularizePhrase(value) {
  return inflectLastWord(value, singularizeWord);
}

/**
 * @param {string} value
 * @returns {string}
 */
export function pluralizePhrase(value) {
  return inflectLastWord(value, pluralizeWord);
}

/**
 * @param {string} phrase
 * @returns {string[]}
 */
export function conjunctionVariants(phrase) {
  const match = phrase.match(/^(?<left>.+?)\s+and\s+(?<right>.+)$/iu);
  if (!match?.groups) {
    return [];
  }

  const left = normalizeWhitespace(match.groups.left);
  const right = normalizeWhitespace(match.groups.right);
  const rightWords = right.split(' ');
  const sharedNoun = rightWords.length > 1 ? rightWords.slice(1).join(' ') : '';
  const variants = [`${left} and ${right}`, `${right} and ${left}`];

  if (!sharedNoun) {
    return variants;
  }

  const leftHasSharedNoun = left.toLowerCase().endsWith(sharedNoun.toLowerCase());
  const singularLeft = inflectLastWord(left, singularizeWord);
  const singularRight = inflectLastWord(right, singularizeWord);
  const pluralLeft = inflectLastWord(left, pluralizeWord);
  const pluralRight = inflectLastWord(right, pluralizeWord);

  if (!leftHasSharedNoun) {
    const leftWithSharedNoun = `${left} ${sharedNoun}`;
    const rightHead = rightWords.slice(0, -1).join(' ');
    variants.push(
      `${leftWithSharedNoun} and ${right}`,
      `${right} and ${leftWithSharedNoun}`,
      `${rightHead} and ${left} ${sharedNoun}`,
      `${pluralizePhrase(leftWithSharedNoun)} and ${pluralRight}`,
      `${pluralRight} and ${pluralizePhrase(leftWithSharedNoun)}`,
      `${rightHead} and ${pluralizePhrase(leftWithSharedNoun)}`,
    );
  }

  variants.push(
    `${singularLeft} and ${singularRight}`,
    `${singularRight} and ${singularLeft}`,
    `${pluralLeft} and ${pluralRight}`,
    `${pluralRight} and ${pluralLeft}`,
  );

  return variants;
}
