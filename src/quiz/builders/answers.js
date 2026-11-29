import { normalizeWhitespace } from '../extraction/text.js';
import { containsAnswer } from './statements.js';
import { getTopic } from './topics.js';
import {
  conjunctionVariants,
  formatTerm,
  pluralizePhrase,
  sharesSignificantWord,
  similarLength,
  singularizePhrase,
} from './text.js';

/**
 * Build accepted-answer variants from a term and optional source fact.
 *
 * @param {unknown} term
 * @param {{ statement?: string }} [source]
 * @returns {string[]}
 */
export function answerVariants(term, source = {}) {
  const base = normalizeWhitespace(term);
  if (!base) {
    return [];
  }

  const variants = [base, formatTerm(base), base.replace(/-/gu, ' '), base.replace(/\s+/gu, '-')];
  const withoutParenthetical = base.replace(/\s*\([^)]*\)/gu, '').trim();
  if (withoutParenthetical) {
    variants.push(withoutParenthetical);
  }

  const parenthetical = base.match(/\(([A-Z]{2,8})\)/u);
  if (parenthetical) {
    variants.push(parenthetical[1]);
  }

  const fullForm = base.match(/^([A-Z][A-Za-z0-9-]+(?:\s+[A-Za-z0-9-]+){1,6})\s*\(([A-Z]{2,8})\)$/u);
  if (fullForm) {
    variants.push(fullForm[1], fullForm[2]);
  }

  const statementFullForm = normalizeWhitespace(source?.statement).match(
    /([A-Z][A-Za-z0-9-]+(?:\s+[A-Za-z0-9-]+){1,6})\s*\(([A-Z]{2,8})\)/u,
  );
  if (statementFullForm) {
    const termAcronym = parenthetical?.[1] ?? (base.length <= 8 ? base.toUpperCase() : '');
    if (
      statementFullForm[2] === termAcronym ||
      statementFullForm[1].toLowerCase() === base.toLowerCase()
    ) {
      variants.push(statementFullForm[1], statementFullForm[2]);
    }
  }

  variants.push(singularizePhrase(base), pluralizePhrase(base));
  for (const phrase of [base, withoutParenthetical]) {
    for (const variant of conjunctionVariants(phrase)) {
      variants.push(variant, singularizePhrase(variant), pluralizePhrase(variant));
    }
  }

  const seen = new Set();
  return variants.filter((value) => {
    if (!value || seen.has(value)) {
      return false;
    }
    seen.add(value);
    return true;
  });
}

/**
 * @param {{
 *   candidates: Array<object>,
 *   target: object,
 *   count: number,
 *   getText: (candidate: object) => string,
 *   forbiddenText: string,
 *   topic: string
 * }} options
 * @returns {Array<object>}
 */
export function selectDistractors(options) {
  const {
    candidates,
    target,
    count,
    getText,
    forbiddenText,
    topic,
    allowCrossTopic = false,
  } = options;
  const targetText = getText(target);
  const seen = new Set([targetText.toLowerCase()]);
  const chosen = [];

  const matching = candidates.filter((candidate) => {
    const text = getText(candidate);
    return (
      candidate !== target &&
      (allowCrossTopic || getTopic(candidate) === topic) &&
      !seen.has(text.toLowerCase()) &&
      !sharesSignificantWord(text, forbiddenText) &&
      !containsAnswer(text, forbiddenText)
    );
  });

  for (const candidate of matching) {
    if (similarLength(getText(candidate), targetText)) {
      seen.add(getText(candidate).toLowerCase());
      chosen.push(candidate);
      if (chosen.length === count) {
        return chosen;
      }
    }
  }

  for (const candidate of matching) {
    if (chosen.includes(candidate)) {
      continue;
    }
    seen.add(getText(candidate).toLowerCase());
    chosen.push(candidate);
    if (chosen.length === count) {
      return chosen;
    }
  }

  return chosen.length === count ? chosen : [];
}
