// @vitest-environment node

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_QUIZ_COUNT,
  generateQuiz,
} from '../../src/quiz/engine/index.js';
import { extractDefinitions } from '../../src/quiz/extraction/index.js';
import {
  containsPhrase,
  exactKey,
  validateQuestion,
} from '../../src/quiz/validation/index.js';

const FIXTURE_DIR = fileURLToPath(new URL('../fixtures/text/', import.meta.url));

function fixture(name) {
  return readFileSync(FIXTURE_DIR + name, 'utf8');
}

const FIXTURES = {
  biology: fixture('biology-definitions.txt'),
  cs: fixture('cs-programming.txt'),
  slides: fixture('lecture-slides.txt'),
  pptx: fixture('eight-sentence-pptx.txt'),
};
const EXTRA_FACTS = `
Astronomy
A planet is a large body that orbits a star and has cleared its neighborhood.
Gravity is the attraction between objects that have mass.
A comet is an icy body that releases gas and dust near a star.
A star is a luminous sphere of plasma held together by gravity.
`;
const ALL_TEXT = `${Object.values(FIXTURES).join('\n\n')}\n${EXTRA_FACTS}`;
const PPTX_FACTS = extractDefinitions(FIXTURES.pptx);

function factKey(term, definition) {
  return `${exactKey(term)}|${exactKey(definition)}`;
}

function questionFacts(question) {
  if (question.type === 'matchmaking' && Array.isArray(question.items)) {
    return question.items.map((item) => ({
      key: factKey(item.answer, item.description),
      term: item.answer,
      definition: item.description,
    }));
  }
  if (question.source?.term && question.source?.definition) {
    return [
      {
        key: factKey(question.source.term, question.source.definition),
        term: question.source.term,
        definition: question.source.definition,
      },
    ];
  }
  return [];
}

function questionReveals(question, fact) {
  const text = [question.prompt, question.statement]
    .filter((value) => typeof value === 'string')
    .join('\n');
  return containsPhrase(text, fact.term) && containsPhrase(text, fact.definition);
}

function factUseCounts(questions) {
  const counts = new Map();
  for (const question of questions) {
    for (const fact of questionFacts(question)) {
      counts.set(fact.key, (counts.get(fact.key) ?? 0) + 1);
    }
  }
  return counts;
}

const MULTI_TOPIC_TEXT = `
Cell Biology
Photosynthesis is the process by which plants convert light energy into chemical energy.
Cellular respiration is the process by which cells release energy from glucose.
Mitochondria are organelles that produce ATP through cellular respiration.
Osmosis refers to the movement of water across a semipermeable membrane.
Diffusion is the movement of particles from a higher concentration to a lower concentration.
Enzymes are proteins that catalyze chemical reactions without being consumed.
Genetics
DNA is the molecule that stores genetic information.
A gene is a sequence of DNA that codes for a protein.
A chromosome is a structure that packages DNA inside a cell.
An allele is a version of a gene inherited from a parent.
A mutation is a change in the DNA sequence of an organism.
Heredity is the passing of traits from parents to offspring.
`;

describe('quiz engine', () => {
  it('generates a usable, validated mixed quiz for the eight-sentence PPTX case', () => {
    const result = generateQuiz(FIXTURES.pptx, { mode: 'mixed', count: 10, seed: 7 });

    expect(result.requestedCount).toBe(10);
    expect(result.totalValidQuestions).toBe(10);
    expect(result.questions).toHaveLength(10);
    expect(result.message).toBe('');

    const types = new Set(result.questions.map((question) => question.type));
    expect(types).toContain('multiple_choice');
    expect(types).toContain('true_false');
    expect(types).toContain('identification');
    expect(types).toContain('matchmaking');
    expect(types.size).toBeGreaterThanOrEqual(4);

    const coreTypes = result.questions.filter(
      (question) => question.type === 'multiple_choice' || question.type === 'true_false',
    );
    expect(coreTypes.length).toBeGreaterThanOrEqual(7);

    const ids = new Set(result.questions.map((question) => question.id));
    expect(ids.size).toBe(result.questions.length);

    for (const question of result.questions) {
      expect(validateQuestion(question, { sourceText: FIXTURES.pptx })).toEqual({
        valid: true,
        errors: [],
      });
    }
  });

  it('defaults to 50 questions and honors counts above the old 30 cap', () => {
    const defaultResult = generateQuiz(ALL_TEXT, { seed: 3 });
    expect(DEFAULT_QUIZ_COUNT).toBe(50);
    expect(defaultResult.requestedCount).toBe(50);
    expect(defaultResult.questions).toHaveLength(50);
    expect(defaultResult.message).toBe('');

    const overThirty = generateQuiz(ALL_TEXT, {
      mode: 'mixed',
      count: 35,
      seed: 3,
    });
    expect(overThirty.requestedCount).toBe(35);
    expect(overThirty.questions).toHaveLength(35);
    expect(overThirty.message).toBe('');
  }, 30000);

  it('uses each fact once by default and reuses facts only when the pool is short', () => {
    const twenty = generateQuiz(ALL_TEXT, { mode: 'mixed', count: 20, seed: 3 });
    expect(twenty.questions).toHaveLength(20);
    expect(Math.max(...factUseCounts(twenty.questions).values())).toBe(1);

    const thirtyFive = generateQuiz(ALL_TEXT, { mode: 'mixed', count: 35, seed: 3 });
    expect(thirtyFive.questions).toHaveLength(35);
    const counts = [...factUseCounts(thirtyFive.questions).values()];
    expect(Math.max(...counts)).toBe(2);
    expect(counts.some((value) => value > 1)).toBe(true);
  }, 15000);

  it('does not reveal a fact given as an answer in another question', () => {
    for (let seed = 0; seed < 10; seed += 1) {
      const result = generateQuiz(FIXTURES.pptx, {
        mode: 'mixed',
        count: 10,
        seed,
      });

      expect(result.message).toBe('');

      for (const fact of PPTX_FACTS) {
        const answering = result.questions.filter((question) =>
          questionFacts(question).some(
            (used) =>
              used.key === factKey(fact.term, fact.definition),
          ),
        );
        const revealing = result.questions.filter((question) =>
          questionReveals(question, fact),
        );

        for (const used of answering) {
          for (const shown of revealing) {
            expect(shown).not.toBe(used);
          }
        }
      }
    }
  }, 15000);

  it('honors single-mode requests', () => {
    const result = generateQuiz(FIXTURES.cs, { mode: 'true_false', count: 8, seed: 4 });

    expect(result.questions).toHaveLength(8);
    expect(result.questions.every((question) => question.type === 'true_false')).toBe(true);
    expect(result.message).toBe('');
  });

  it('includes enumeration only when the document explicitly lists items', () => {
    const without = generateQuiz(FIXTURES.biology, { mode: 'mixed', count: 12, seed: 5 });
    const withEnumeration = generateQuiz(
      FIXTURES.biology.replace(
        'Thank you!',
        'The three levels of data abstraction are physical level, logical level, and view level.\nThank you!',
      ),
      { mode: 'mixed', count: 12, seed: 5 },
    );

    expect(without.questions.some((question) => question.type === 'enumeration')).toBe(false);
    expect(
      withEnumeration.questions.filter((question) => question.type === 'enumeration'),
    ).toHaveLength(1);
    expect(withEnumeration.questions).toHaveLength(12);
  });

  it('balances selected questions across document topics', () => {
    const result = generateQuiz(MULTI_TOPIC_TEXT, { mode: 'mixed', count: 12, seed: 1 });
    const counts = result.questions.reduce((totals, question) => {
      totals[question.topic] = (totals[question.topic] ?? 0) + 1;
      return totals;
    }, {});

    expect(Object.keys(counts).sort()).toEqual(['Cell Biology', 'Genetics']);
    expect(Math.abs(counts['Cell Biology'] - counts.Genetics)).toBeLessThanOrEqual(1);
    expect(counts['Cell Biology']).toBeGreaterThan(0);
    expect(counts.Genetics).toBeGreaterThan(0);
  });

  it('is deterministic for the same document and seed', () => {
    const first = generateQuiz(FIXTURES.biology, { mode: 'mixed', count: 12, seed: 42 });
    const second = generateQuiz(FIXTURES.biology, { mode: 'mixed', count: 12, seed: 42 });
    const different = generateQuiz(FIXTURES.biology, { mode: 'mixed', count: 12, seed: 43 });

    expect(second).toEqual(first);
    expect(different.questions.map((question) => question.id)).not.toEqual(
      first.questions.map((question) => question.id),
    );
  });

  it('returns fewer questions with a clear message instead of padding', () => {
    const result = generateQuiz('A variable is a named storage location in memory.', {
      mode: 'mixed',
      count: 50,
      seed: 1,
    });

    expect(result.questions.length).toBeGreaterThan(0);
    expect(result.questions.length).toBeLessThan(50);
    expect(result.totalValidQuestions).toBe(result.questions.length);
    expect(result.message).toMatch(/^Generated \d+ of 50 requested questions\./u);
    expect(result.message).toMatch(/not contain enough unique, validated content/u);
  });

  it('accepts stored document records and slide-only fallback text', () => {
    const recordResult = generateQuiz(
      { parsedText: FIXTURES.biology, slides: [] },
      { mode: 'multiple_choice', count: 5, seed: 2 },
    );
    const slidesResult = generateQuiz(
      {
        slides: [
          {
            title: 'Biology Review',
            content: '',
            lines: FIXTURES.pptx.split('\n'),
          },
        ],
      },
      { mode: 'mixed', count: 5, seed: 2 },
    );

    expect(recordResult.questions).toHaveLength(5);
    expect(slidesResult.questions.length).toBeGreaterThan(0);
  });

  it('returns clear messages for empty text, bad modes, and invalid counts', () => {
    expect(generateQuiz('', { count: 10 }).message).toMatch(/No readable text/u);
    expect(generateQuiz(FIXTURES.biology, { mode: 'essay', count: 10 }).message).toMatch(
      /Unknown quiz mode/u,
    );
    expect(generateQuiz(FIXTURES.biology, { mode: 'mixed', count: 0 }).message).toMatch(
      /positive integer/u,
    );
  });
});
