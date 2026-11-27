/**
 * Deterministic math/problem-solving quiz builder for StudyHelper.
 * Uses mathjs for evaluation without ever calling the native eval function.
 */

import { evaluate } from 'mathjs';
import { createRandom } from './random.js';
import { makeQuestionId } from './ids.js';

/**
 * @param {Array<object>} formulas
 * @param {{
 *   seed?: number | string,
 *   difficulty?: 'easy' | 'medium' | 'hard',
 *   topic?: string
 * }} [options]
 * @returns {object | null}
 */
export function buildProblemSolving(formulas, options = {}) {
  if (!Array.isArray(formulas) || formulas.length === 0) {
    return null;
  }

  const seed = options.seed ?? 0;
  const difficulty = options.difficulty ?? 'medium';
  const random = createRandom(seed);

  const eligible = options.topic
    ? formulas.filter((f) => f.topic?.toLowerCase() === options.topic.toLowerCase())
    : formulas;
  const targetFormula = random.pick(eligible.length > 0 ? eligible : formulas);

  if (!targetFormula || !targetFormula.variables || targetFormula.variables.length === 0) {
    return null;
  }

  const vars = targetFormula.variables;

  if (difficulty === 'easy') {
    // 1-step direct formula substitution with clean whole numbers
    const scope = {};
    const assignments = [];
    for (const v of vars) {
      const val = random.int(2, 20) * (random.next() < 0.3 ? 5 : 1);
      scope[v] = val;
      assignments.push(`${v} = ${val}`);
    }

    let calculated;
    try {
      calculated = evaluate(targetFormula.expression, scope);
    } catch {
      return null;
    }

    if (typeof calculated !== 'number' || !Number.isFinite(calculated)) {
      return null;
    }

    const rounded = Number(calculated.toFixed(2));
    const answerStr = String(rounded);
    const prompt = `In quantitative system modeling, given the relationship ${targetFormula.formula}, calculate the value of ${targetFormula.targetVariable} when ${assignments.join(' and ')}.`;

    return {
      id: makeQuestionId('problem_solving', seed, `${targetFormula.targetVariable}:easy`),
      type: 'problem_solving',
      prompt,
      answer: answerStr,
      acceptedAnswers: [answerStr, `${answerStr}.0`],
      difficulty: 'easy',
      topic: targetFormula.topic,
      source: {
        topic: targetFormula.topic,
        formula: targetFormula.formula,
        statement: targetFormula.statement,
      },
    };
  }

  if (difficulty === 'medium') {
    // Multi-variable substitution with mixed values / decimals
    const scope = {};
    const assignments = [];
    for (const v of vars) {
      const val = random.int(10, 100) + (random.next() < 0.5 ? 0.5 : 0);
      scope[v] = val;
      assignments.push(`${v} = ${val}`);
    }

    let calculated;
    try {
      calculated = evaluate(targetFormula.expression, scope);
    } catch {
      return null;
    }

    if (typeof calculated !== 'number' || !Number.isFinite(calculated)) {
      return null;
    }

    const rounded = Number(calculated.toFixed(2));
    const answerStr = String(rounded);
    const prompt = `In quantitative engineering analysis, according to the formula ${targetFormula.formula}, determine the exact value of ${targetFormula.targetVariable} for ${assignments.join(' and ')}.`;

    return {
      id: makeQuestionId('problem_solving', seed, `${targetFormula.targetVariable}:medium`),
      type: 'problem_solving',
      prompt,
      answer: answerStr,
      acceptedAnswers: [answerStr, `${answerStr}.0`],
      difficulty: 'medium',
      topic: targetFormula.topic,
      source: {
        topic: targetFormula.topic,
        formula: targetFormula.formula,
        statement: targetFormula.statement,
      },
    };
  }

  // Hard: Reverse algebraic variable solving
  const unknownVar = random.pick(vars);
  const knownVars = vars.filter((v) => v !== unknownVar);
  const scope = {};
  const assignments = [];

  for (const v of vars) {
    const val = random.int(2, 20);
    scope[v] = val;
  }

  let targetVal;
  try {
    targetVal = evaluate(targetFormula.expression, scope);
  } catch {
    return null;
  }

  if (typeof targetVal !== 'number' || !Number.isFinite(targetVal)) {
    return null;
  }

  const expectedVal = scope[unknownVar];
  const targetRounded = Number(targetVal.toFixed(2));
  assignments.push(`${targetFormula.targetVariable} = ${targetRounded}`);

  for (const v of knownVars) {
    assignments.push(`${v} = ${scope[v]}`);
  }

  const answerStr = String(expectedVal);
  const prompt = `In advanced quantitative design, using the equation ${targetFormula.formula}, determine the required value of ${unknownVar} when ${assignments.join(' and ')}.`;

  return {
    id: makeQuestionId('problem_solving', seed, `${targetFormula.targetVariable}:hard:${unknownVar}`),
    type: 'problem_solving',
    prompt,
    answer: answerStr,
    acceptedAnswers: [answerStr, `${answerStr}.0`],
    difficulty: 'hard',
    topic: targetFormula.topic,
    source: {
      topic: targetFormula.topic,
      formula: targetFormula.formula,
      statement: targetFormula.statement,
    },
  };
}
