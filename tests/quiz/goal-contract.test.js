// @vitest-environment node

import { describe, expect, it } from 'vitest';
import {
  buildFillBlank,
  buildIdentification,
  buildMultipleChoice,
  buildProblemSolving,
  buildTrueFalse,
} from '../../src/quiz/builders/index.js';
import {
  detectQuantitativeLesson,
  extractDefinitions,
  extractMathFormulas,
} from '../../src/quiz/extraction/index.js';
import { generateQuiz } from '../../src/quiz/engine/index.js';
import { compareAnswers, scoreQuestion } from '../../src/quiz/scoring/index.js';

const SAMPLE_LESSON = `
Software Engineering Requirements
Requirements specification is the process of writing down user and system requirements in a document.
Requirements validation means checking that requirements define the system the customer actually needs.
System requirements are expanded versions of user requirements for engineering design.
Prototyping: An executable model of the system developed for customer evaluation.
Validity check: checks whether the requirements reflect the real needs of users.
Consistency check: checks whether there are contradictory constraints or different descriptions.
Completeness check: checks whether all necessary functions and constraints are included.
Realism check: checks whether requirements can be implemented with existing technology.
Verifiability check: checks whether each requirement can be tested and measured.
Model-View-Controller (MVC) is an architectural pattern that separates presentation from domain data.
`;

const QUANTITATIVE_LESSON = `
System Performance and Capacity Planning
Calculation formulas:
Availability = MTBF / (MTBF + MTTR)
Throughput = Requests / Time
Speed = Distance / Time
Given a quantitative benchmark, calculate the exact performance indicators.
`;

describe('Goal Contract & Hard Exit Criteria', () => {
  describe('Criterion 1 & 4: Quantitative Lesson Detection and Problem Solving', () => {
    it('detects quantitative lesson correctly and extracts formulas', () => {
      expect(detectQuantitativeLesson(SAMPLE_LESSON)).toBe(false);
      expect(detectQuantitativeLesson(QUANTITATIVE_LESSON)).toBe(true);

      const formulas = extractMathFormulas(QUANTITATIVE_LESSON);
      expect(formulas.length).toBeGreaterThanOrEqual(3);
      expect(formulas.map((f) => f.targetVariable)).toContain('Availability');
      expect(formulas.map((f) => f.targetVariable)).toContain('Throughput');
      expect(formulas.map((f) => f.targetVariable)).toContain('Speed');
    });

    it('generates problem solving questions across easy, medium, and hard difficulty', () => {
      const formulas = extractMathFormulas(QUANTITATIVE_LESSON);

      const easy = buildProblemSolving(formulas, { seed: 10, difficulty: 'easy' });
      expect(easy).not.toBeNull();
      expect(easy.type).toBe('problem_solving');
      expect(easy.difficulty).toBe('easy');
      expect(easy.prompt.split(/\s+/u).length).toBeGreaterThanOrEqual(8);
      expect(Number.isFinite(Number(easy.answer))).toBe(true);

      const medium = buildProblemSolving(formulas, { seed: 10, difficulty: 'medium' });
      expect(medium).not.toBeNull();
      expect(medium.type).toBe('problem_solving');
      expect(medium.difficulty).toBe('medium');

      const hard = buildProblemSolving(formulas, { seed: 10, difficulty: 'hard' });
      expect(hard).not.toBeNull();
      expect(hard.type).toBe('problem_solving');
      expect(hard.difficulty).toBe('hard');
    });
  });

  describe('Criterion 3: Strict 1-Word Identification Rule', () => {
    it('strictly enforces single-word canonical answers when singleWordOnly is true', () => {
      const defs = extractDefinitions(SAMPLE_LESSON);
      expect(defs.length).toBeGreaterThanOrEqual(4);

      for (let seed = 0; seed < 20; seed += 1) {
        const question = buildIdentification(defs, {
          seed,
          singleWordOnly: true,
          difficulty: 'medium',
        });
        if (question) {
          const canonical = question.answer.trim();
          const tokens = canonical.split(/\s+/u);
          expect(tokens).toHaveLength(1);
          expect(canonical).not.toContain('/');
          expect(canonical).not.toContain('\\');
        }
      }
    });

    it('scales identification difficulty between acronyms, functional roles, and nuanced mechanisms', () => {
      const defs = extractDefinitions(SAMPLE_LESSON);
      const easyQ = buildIdentification(defs, { seed: 5, difficulty: 'easy', singleWordOnly: true });
      expect(easyQ).not.toBeNull();
      expect(easyQ.difficulty).toBe('easy');

      const hardQ = buildIdentification(defs, { seed: 5, difficulty: 'hard', singleWordOnly: true });
      expect(hardQ).not.toBeNull();
      expect(hardQ.difficulty).toBe('hard');
    });
  });

  describe('Criterion 4: Difficulty Scaling for Conceptual Types', () => {
    it('scales multiple choice question variants and distractors with difficulty', () => {
      const defs = extractDefinitions(SAMPLE_LESSON);
      const easy = buildMultipleChoice(defs, { seed: 1, difficulty: 'easy' });
      expect(easy).not.toBeNull();
      expect(easy.choices).toHaveLength(4);
      expect(new Set(easy.choices).size).toBe(4);

      const hard = buildMultipleChoice(defs, { seed: 1, difficulty: 'hard' });
      expect(hard).not.toBeNull();
      expect(hard.choices).toHaveLength(4);
      expect(new Set(hard.choices).size).toBe(4);
    });

    it('uses controlled entity swaps for false true/false without naive not insertion', () => {
      const defs = extractDefinitions(SAMPLE_LESSON);
      for (let seed = 0; seed < 10; seed += 1) {
        const tf = buildTrueFalse(defs, { seed, variant: 'false', difficulty: 'medium' });
        if (tf) {
          expect(tf.answer).toBe(false);
          expect(tf.statement).not.toMatch(/\b(?:is|are)\s+not\b/iu);
          expect(tf.prompt.split(/\s+/u).length).toBeGreaterThanOrEqual(8);
        }
      }
    });

    it('generates cloze fill-in-the-blank with prompt length >= 8 words', () => {
      const defs = extractDefinitions(SAMPLE_LESSON);
      const fib = buildFillBlank(defs, { seed: 3, difficulty: 'medium' });
      expect(fib).not.toBeNull();
      expect(fib.type).toBe('fill_in_blank');
      expect(fib.prompt).toContain('_____');
      expect(fib.prompt.split(/\s+/u).length).toBeGreaterThanOrEqual(8);
      expect(fib.prompt.toLowerCase()).not.toContain(fib.answer.toLowerCase());
    });
  });

  describe('Criterion 5: Lesson-Grounded Scoring & Math Tolerance', () => {
    it('evaluates math answers with difficulty-based tolerance', () => {
      // Easy tolerance: ±2%
      expect(compareAnswers('100', '101.5', { type: 'problem_solving', difficulty: 'easy' }).correct).toBe(true);
      expect(compareAnswers('100', '103.0', { type: 'problem_solving', difficulty: 'easy' }).correct).toBe(false);

      // Medium tolerance: ±1%
      expect(compareAnswers('100', '100.8', { type: 'problem_solving', difficulty: 'medium' }).correct).toBe(true);
      expect(compareAnswers('100', '101.5', { type: 'problem_solving', difficulty: 'medium' }).correct).toBe(false);

      // Hard tolerance: ±0.5%
      expect(compareAnswers('100', '100.3', { type: 'problem_solving', difficulty: 'hard' }).correct).toBe(true);
      expect(compareAnswers('100', '100.8', { type: 'problem_solving', difficulty: 'hard' }).correct).toBe(false);
    });

    it('evaluates math numeric equivalences (fractions, percentages, commas)', () => {
      expect(compareAnswers('0.5', '1/2', { type: 'problem_solving' }).correct).toBe(true);
      expect(compareAnswers('0.5', '50%', { type: 'problem_solving' }).correct).toBe(true);
      expect(compareAnswers('1000', '1,000', { type: 'problem_solving' }).correct).toBe(true);
    });

    it('enforces lesson-grounded scoring for conceptual questions', () => {
      const q = {
        type: 'identification',
        answer: 'Validation',
        acceptedAnswers: ['Validation', 'validation'],
        source: { term: 'Validation', definition: 'testing user needs', topic: 'Requirements' },
      };
      expect(scoreQuestion(q, 'Validation').correct).toBe(true);
      expect(scoreQuestion(q, 'Completely Random External Concept').correct).toBe(false);
    });
  });

  describe('Criterion 2: Mixed Quiz Generation Balance & 30-Count Guarantee', () => {
    it('generates balanced mixed 30-question quiz with 0 problem-solving on conceptual text', () => {
      const quiz = generateQuiz(SAMPLE_LESSON, { count: 30, mode: 'mixed', difficulty: 'medium', seed: 42 });
      expect(quiz.requestedCount).toBe(30);
      expect(quiz.questions.length).toBe(30);

      const types = new Set(quiz.questions.map((q) => q.type));
      expect(types).toContain('multiple_choice');
      expect(types).toContain('true_false');
      expect(types).toContain('fill_in_blank');
      expect(types).toContain('identification');
      expect(types).not.toContain('problem_solving');
      expect(types).not.toContain('matchmaking');
      expect(types).not.toContain('enumeration');

      for (const q of quiz.questions) {
        if (q.type === 'identification') {
          expect(q.answer.trim().split(/\s+/u).length).toBe(1);
        }
      }
    });

    it('includes problem-solving in mixed quiz when quantitative content is present', () => {
      const combined = `${SAMPLE_LESSON}\n\n${QUANTITATIVE_LESSON}`;
      const quiz = generateQuiz(combined, { count: 30, mode: 'mixed', difficulty: 'medium', seed: 42 });
      expect(quiz.questions.length).toBe(30);

      const types = new Set(quiz.questions.map((q) => q.type));
      expect(types).toContain('problem_solving');
      expect(types).toContain('multiple_choice');
      expect(types).toContain('true_false');
    });
  });
});
