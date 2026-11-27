/**
 * Mathematical formula and quantitative lesson extraction for StudyHelper.
 * Lightweight, deterministic, and purely rule-based.
 */

import { normalizeWhitespace } from './text.js';

const FORMULA_REGEX =
  /(?:^|[\n\r;.:])\s*(?:(?:formula|equation|compute|calculate|given)\s*:\s*)?(?<target>[A-Za-z][A-Za-z0-9_]*)\s*=\s*(?<expr>[A-Za-z0-9_+\-*/^(). \t]{3,80})/giu;

const EXCLUDED_FORMULA_TARGETS = new Set([
  'cost',
  'slide',
  'page',
  'module',
  'version',
  'http',
  'https',
  'url',
  'var',
  'let',
  'const',
]);

const QUANTITATIVE_INDICATORS = [
  /\b(?:calculate|computation|numerical\s+example|quantitative|formula|equation)\b/iu,
  /[A-Za-z][A-Za-z0-9_]*\s*=\s*[A-Za-z0-9_]+\s*[\+\-\*\/]\s*[A-Za-z0-9_]+/u,
];

/**
 * Detect whether a document contains quantitative formulas or numerical exercises.
 * Pure conceptual lessons return false.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function detectQuantitativeLesson(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return false;
  }
  const formulas = extractMathFormulas(text);
  if (formulas.length === 0) {
    return false;
  }

  return QUANTITATIVE_INDICATORS.some((pattern) => pattern.test(text));
}

/**
 * Extract mathematical formulas and equations from text.
 *
 * @param {string} text
 * @param {string} [defaultTopic]
 * @returns {Array<{
 *   name: string,
 *   formula: string,
 *   targetVariable: string,
 *   expression: string,
 *   variables: string[],
 *   statement: string,
 *   topic: string
 * }>}
 */
export function extractMathFormulas(text, defaultTopic = 'Quantitative Analysis') {
  if (typeof text !== 'string' || !text.trim()) {
    return [];
  }

  const formulas = [];
  const seen = new Set();
  const matches = text.matchAll(FORMULA_REGEX);

  for (const match of matches) {
    const target = match.groups?.target?.trim();
    const rawExpr = match.groups?.expr?.trim().replace(/[.;,]+$/u, '');

    if (!target || !rawExpr) {
      continue;
    }
    if (EXCLUDED_FORMULA_TARGETS.has(target.toLowerCase())) {
      continue;
    }

    // Must contain at least one arithmetic operator
    if (!/[\+\-\*\/^]/u.test(rawExpr)) {
      continue;
    }

    // Extract identifier variables from expression
    const tokens = rawExpr.match(/[A-Za-z][A-Za-z0-9_]*/gu) ?? [];
    const variables = [...new Set(tokens.filter((t) => t.toLowerCase() !== target.toLowerCase()))];

    if (variables.length === 0) {
      continue;
    }

    const formulaStr = `${target} = ${rawExpr}`;
    const key = formulaStr.toLowerCase().replace(/\s+/gu, '');
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);

    formulas.push({
      name: `${target} Calculation`,
      formula: formulaStr,
      targetVariable: target,
      expression: rawExpr,
      variables,
      statement: formulaStr,
      topic: defaultTopic,
    });
  }

  return formulas;
}
