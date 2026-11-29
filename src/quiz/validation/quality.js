import { findExcludedContent } from '../extraction/exclusions.js';
import {
  BOILERPLATE_TERM,
  PSEUDOCODE_MARKER,
  SCRIPTURE_CITATION,
} from '../extraction/definitions.js';
import { hasUnbalancedDelimiters } from '../extraction/text.js';
import { isRecord } from './common.js';

const WEAK_TERM_START = new Set([
  'a',
  'an',
  'as',
  'he',
  'it',
  'its',
  'she',
  'that',
  'the',
  'these',
  'they',
  'this',
  'those',
  'we',
  'you',
]);

const FRAGMENT_END = /\b(?:with|of|the|is|a)\s*[.!?]?$/iu;
const BULLET_SYMBOL = /[✓➢❑•■◦▪→]/u;
const BULLET_O = /(?:^|\s)o\s+(?=[A-Z])/u;
const FIGURE_LABEL = /\bfig(?:ure)?\.?\s*\d+\b/iu;
const YEAR = /\b(?:19|20)\d{2}\b/u;
const CITATION = /\b(?:doi|et\s+al|retrieved|bibliography|references?)\b|https?:\/\/|pp?\.\s*\d+/iu;
const PAGE_HEADER =
  /\bpage\s*\d+\b|\d+\s*\|\s*p\s*a\s*g\s*e\b|cisc-computer science department|software engineering\s*2\s*-\s*module|presented by|^\s*module\s*\d+\b/im;
const SLIDE_HEADER = /^\s*slide\s*\d+\b/im;

/**
 * @param {unknown} value
 * @returns {string}
 */
function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function normalize(value) {
  return text(value)
    .normalize('NFKC')
    .replace(/[\u2018\u2019]/gu, "'")
    .replace(/[\u201c\u201d]/gu, '"')
    .replace(/\s+/gu, ' ')
    .trim();
}

/**
 * @param {unknown} value
 * @returns {number}
 */
function wordCount(value) {
  return (normalize(value).match(/[a-z0-9][a-z0-9'-]*/giu) ?? []).length;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isAllCapsHeading(value) {
  const words = normalize(value).match(/[a-z][a-z'-]*/giu) ?? [];
  let run = 0;

  for (const word of words) {
    if (word.length >= 2 && word === word.toUpperCase()) {
      run += 1;
      if (run >= 2) {
        return true;
      }
    } else {
      run = 0;
    }
  }

  return false;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isWeakTerm(value) {
  const term = normalize(value);
  if (!term) {
    return true;
  }
  const first = term.match(/[a-z0-9][a-z0-9'-]*/iu)?.[0]?.toLowerCase() ?? '';
  return WEAK_TERM_START.has(first) || first === '';
}

/**
 * @param {unknown} question
 * @returns {Array<{ field: string, text: string }>}
 */
function visibleTexts(question) {
  const fields = [];
  const push = (field, value) => {
    const valueText = normalize(value);
    if (valueText) {
      fields.push({ field, text: valueText });
    }
  };

  push('prompt', question.prompt);
  push('statement', question.statement);
  push('topic', question.topic);

  if (Array.isArray(question.choices)) {
    question.choices.forEach((choice, index) => {
      push(`choices[${index}]`, isRecord(choice) ? choice.text : choice);
    });
  }
  if (Array.isArray(question.items)) {
    question.items.forEach((item, index) => {
      if (isRecord(item)) {
        push(`items[${index}]`, item.description || item.text || item.answer);
      }
    });
  }
  if (Array.isArray(question.pairs)) {
    question.pairs.forEach((pair, index) => {
      if (isRecord(pair)) {
        push(`pairs[${index}].term`, pair.term);
        push(`pairs[${index}].definition`, pair.definition);
      }
    });
  }
  if (Array.isArray(question.termOptions)) {
    question.termOptions.forEach((option, index) => {
      push(`termOptions[${index}]`, isRecord(option) ? option.term : option);
    });
  }
  if (isRecord(question.source)) {
    push('source.term', question.source.term);
    push('source.definition', question.source.definition);
    push('source.statement', question.source.statement);
  }
  if (typeof question.answer === 'string') {
    push('answer', question.answer);
  }

  return fields;
}

/**
 * @param {unknown} question
 * @returns {string[]}
 */
function termValues(question) {
  const values = [];
  if (isRecord(question.source)) {
    values.push(question.source.term);
  }
  if (
    !isRecord(question.source) &&
    typeof question.answer === 'string' &&
    (question.type === 'identification' || question.type === 'fill_in_blank')
  ) {
    values.push(question.answer);
  }
  if (Array.isArray(question.items)) {
    question.items.forEach((item) => {
      if (isRecord(item)) {
        values.push(item.answer);
      }
    });
  }
  if (Array.isArray(question.pairs)) {
    question.pairs.forEach((pair) => {
      if (isRecord(pair)) {
        values.push(pair.term);
      }
    });
  }
  if (Array.isArray(question.termOptions)) {
    question.termOptions.forEach((option) => {
      values.push(isRecord(option) ? option.term : option);
    });
  }

  return [...new Set(values.map(normalize).filter(Boolean))];
}

/**
 * Find malformed-question issues for the real-document quality baseline.
 *
 * @param {unknown} question
 * @returns {{
 *   clean: boolean,
 *   issues: Array<{ code: string, field: string, message: string }>
 * }}
 */
export function findQualityIssues(question) {
  if (!isRecord(question)) {
    return {
      clean: false,
      issues: [{ code: 'not_an_object', field: 'question', message: 'Question must be an object.' }],
    };
  }

  const issues = [];
  const seen = new Set();
  const add = (code, field, message) => {
    const key = `${code}:${field}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    issues.push({ code, field, message });
  };

  const prompt = normalize(question.prompt);
  if (wordCount(prompt) < 6) {
    add('short_prompt', 'prompt', 'Prompt has fewer than 6 words.');
  }

  const fields = visibleTexts(question);
  for (const entry of fields) {
    const fragmentMatch = entry.text.match(FRAGMENT_END);
    if (fragmentMatch) {
      add(
        'fragment_ending',
        entry.field,
        `Text ends with the fragment word "${fragmentMatch[1]}".`,
      );
    }
    if (BULLET_SYMBOL.test(entry.text) || BULLET_O.test(entry.text)) {
      add('bullet_symbol', entry.field, 'Text contains a bullet symbol or bullet marker.');
    }
    if (FIGURE_LABEL.test(entry.text)) {
      add('figure_label', entry.field, 'Text contains a figure label.');
    }
    if (YEAR.test(entry.text) || CITATION.test(entry.text)) {
      add('year_or_citation', entry.field, 'Text contains a year, citation, or reference marker.');
    }
    if (isAllCapsHeading(entry.text)) {
      add('all_caps_heading', entry.field, 'Text looks like an all-caps heading.');
    }
    if (PAGE_HEADER.test(entry.text) || SLIDE_HEADER.test(entry.text)) {
      add('page_header', entry.field, 'Text looks like a page, slide, or course header.');
    }
    if (hasUnbalancedDelimiters(entry.text)) {
      add('unbalanced_delimiters', entry.field, 'Text contains unbalanced quotes or parentheses.');
    }
    if (SCRIPTURE_CITATION.test(entry.text) || PSEUDOCODE_MARKER.test(entry.text)) {
      add('excluded_content', entry.field, 'Text contains scripture citation or pseudocode step marker.');
    }
    const excluded = findExcludedContent(entry.text);
    if (excluded.length > 0) {
      add(
        'excluded_content',
        entry.field,
        `Text contains excluded content: ${excluded.join(', ')}.`,
      );
    }
  }

  for (const term of termValues(question)) {
    if (isWeakTerm(term)) {
      add('weak_term', 'term', `Term "${term}" starts with a pronoun, determiner, or stopword.`);
    }
    if (BOILERPLATE_TERM.test(term)) {
      add('excluded_content', 'term', `Term "${term}" matches classroom boilerplate or structural header.`);
    }
    if (FIGURE_LABEL.test(term) || YEAR.test(term)) {
      add('term_label', 'term', `Term "${term}" is a figure or year label.`);
    }
    if (isAllCapsHeading(term)) {
      add('term_heading', 'term', `Term "${term}" looks like an all-caps heading.`);
    }
    const excluded = findExcludedContent(term);
    if (excluded.length > 0) {
      add('excluded_content', 'term', `Term contains excluded content: ${excluded.join(', ')}.`);
    }
  }

  return { clean: issues.length === 0, issues };
}

/**
 * @param {unknown} question
 * @returns {boolean}
 */
export function isCleanQuestion(question) {
  return findQualityIssues(question).clean;
}
