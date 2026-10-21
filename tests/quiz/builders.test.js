// @vitest-environment node

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { extractDefinitions, extractFacts } from '../../src/quiz/extraction/index.js';
import {
  buildFillBlank,
  buildIdentification,
  buildMatchmaking,
  buildMultipleChoice,
  buildTrueFalse,
  capitalizeFirst,
  wordCount,
} from '../../src/quiz/builders/index.js';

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

const DEFINITIONS = Object.fromEntries(
  Object.entries(FIXTURES).map(([name, text]) => [name, extractDefinitions(text)]),
);

const BUILDERS = {
  multiple_choice: buildMultipleChoice,
  true_false: buildTrueFalse,
  fill_in_blank: buildFillBlank,
  identification: buildIdentification,
  matchmaking: buildMatchmaking,
};

function expectUnique(values) {
  const keys = values.map((value) => value.toLowerCase());
  expect(new Set(keys).size).toBe(keys.length);
}

describe('insufficient input', () => {
  const one = [{ term: 'Photosynthesis', definition: 'the process by which plants make food' }];
  const three = [
    ...one,
    { term: 'Osmosis', definition: 'the movement of water across a membrane' },
    { term: 'Enzymes', definition: 'proteins that catalyze reactions' },
  ];

  it('returns null instead of a partial question', () => {
    expect(buildMultipleChoice(three)).toBeNull();
    expect(buildTrueFalse(one)).toBeNull();
    expect(buildMatchmaking(three)).toBeNull();
    expect(buildFillBlank([])).toBeNull();
    expect(buildIdentification([])).toBeNull();
    expect(
      buildIdentification(extractFacts(FIXTURES.slides).filter((fact) => fact.kind === 'fact')),
    ).toBeNull();
  });

  it('rejects answers that would leak into their own prompts', () => {
    expect(
      buildFillBlank([
        { term: 'Osmosis', definition: 'osmosis moves water across a membrane' },
      ]),
    ).toBeNull();
    expect(
      buildIdentification([
        {
          term: 'Osmosis',
          definition: 'the process called Osmosis moves water across a membrane',
        },
      ]),
    ).toBeNull();
  });

  it('rejects true/false when only one term is available', () => {
    expect(
      buildTrueFalse([
        { term: 'Cell', definition: 'the basic unit of life' },
        { term: 'Cell', definition: 'the smallest living unit' },
      ]),
    ).toBeNull();
  });
});

describe('multipleChoice', () => {
  it('uses exactly four unique choices and only other definitions as distractors', () => {
    for (const definitions of Object.values(DEFINITIONS)) {
      const question = buildMultipleChoice(definitions, { seed: 7 });
      expect(question).not.toBeNull();
      expect(question.type).toBe('multiple_choice');
      expect(question.choices).toHaveLength(4);
      expectUnique(question.choices);
      expect(question.choices).toContain(question.answer);
      expect(question.choices[question.correctIndex]).toBe(question.answer);

      const otherDefinitions = new Set(
        definitions
          .filter((definition) => definition.term !== question.source.term)
          .map((definition) => definition.definition),
      );
      for (const choice of question.choices) {
        if (choice !== question.answer) {
          expect(otherDefinitions.has(choice)).toBe(true);
        }
      }
    }
  });
});

describe('trueFalse', () => {
  it('builds grammatical true and false statements with a distinct false source', () => {
    const definitions = DEFINITIONS.cs;
    const trueQuestion = buildTrueFalse(definitions, { seed: 11, variant: 'true' });
    const falseQuestion = buildTrueFalse(definitions, { seed: 11, variant: 'false' });

    expect(trueQuestion).not.toBeNull();
    expect(trueQuestion.answer).toBe(true);
    expect(trueQuestion.statement).toMatch(/[.!?]$/u);
    expect(trueQuestion.statement).toMatch(/\b(?:is|are)\b/u);
    expect(trueQuestion.statement).toContain(trueQuestion.source.definition);

    expect(falseQuestion).not.toBeNull();
    expect(falseQuestion.answer).toBe(false);
    expect(falseQuestion.statement).toMatch(/[.!?]$/u);
    expect(falseQuestion.statement).toMatch(/\b(?:is|are)\b/u);
    expect(falseQuestion.statement.startsWith(capitalizeFirst(falseQuestion.source.term))).toBe(
      true,
    );
    expect(falseQuestion.distractor).toBeDefined();
    expect(falseQuestion.distractor.term).not.toBe(falseQuestion.source.term);
    expect(falseQuestion.distractor.definition).not.toBe(falseQuestion.source.definition);
    expect(falseQuestion.statement).toContain(falseQuestion.distractor.definition);
  });

  it('never uses the target definition for a false statement', () => {
    for (const definitions of Object.values(DEFINITIONS)) {
      for (let seed = 0; seed < 12; seed += 1) {
        const question = buildTrueFalse(definitions, { seed, variant: 'false' });
        expect(question).not.toBeNull();
        expect(question.distractor.term).not.toBe(question.source.term);
        expect(question.distractor.definition).not.toBe(question.source.definition);
      }
    }
  });
});

describe('fillBlank', () => {
  it('always contains the blank and never the answer', () => {
    for (const definitions of Object.values(DEFINITIONS)) {
      for (let seed = 0; seed < 12; seed += 1) {
        const question = buildFillBlank(definitions, { seed });
        expect(question).not.toBeNull();
        expect(question.type).toBe('fill_in_blank');
        expect(question.prompt).toContain('_____');
        expect(question.prompt.toLowerCase()).not.toContain(question.answer.toLowerCase());
      }
    }
  });
});

describe('identification', () => {
  it('never includes the answer and keeps answers to eight words or fewer', () => {
    for (const definitions of Object.values(DEFINITIONS)) {
      for (let seed = 0; seed < 12; seed += 1) {
        const question = buildIdentification(definitions, { seed });
        expect(question).not.toBeNull();
        expect(question.type).toBe('identification');
        expect(question.prompt.toLowerCase()).not.toContain(question.answer.toLowerCase());
        expect(wordCount(question.answer)).toBeLessThanOrEqual(8);
      }
    }
  });
});

describe('matchmaking', () => {
  it('creates 4-6 complete pairs with unique ids and correct pairId mappings', () => {
    for (const definitions of Object.values(DEFINITIONS)) {
      const question = buildMatchmaking(definitions, { seed: 13 });
      expect(question).not.toBeNull();
      expect(question.type).toBe('matchmaking');
      expect(question.pairs.length).toBeGreaterThanOrEqual(4);
      expect(question.pairs.length).toBeLessThanOrEqual(6);

      const pairIds = question.pairs.map((pair) => pair.id);
      expect(new Set(pairIds).size).toBe(pairIds.length);

      const itemIds = [...question.leftItems, ...question.rightItems].map((item) => item.id);
      expect(new Set(itemIds).size).toBe(itemIds.length);

      for (const pair of question.pairs) {
        const left = question.leftItems.filter((item) => item.pairId === pair.id);
        const right = question.rightItems.filter((item) => item.pairId === pair.id);
        expect(left).toHaveLength(1);
        expect(right).toHaveLength(1);
        expect(left[0].text).toBe(pair.term);
        expect(right[0].text).toBe(pair.definition);
      }
    }
  });

  it('uses exactly four pairs when only four definitions are available', () => {
    const question = buildMatchmaking(DEFINITIONS.slides.slice(0, 4), { seed: 3 });
    expect(question).not.toBeNull();
    expect(question.pairs).toHaveLength(4);
  });
});

describe('determinism and fixture coverage', () => {
  it('returns identical output for the same seed', () => {
    for (const [type, builder] of Object.entries(BUILDERS)) {
      const options = type === 'true_false' ? { seed: 99, variant: 'false' } : { seed: 99 };
      const first = builder(DEFINITIONS.biology, options);
      const second = builder(DEFINITIONS.biology, options);
      expect(second).toEqual(first);
    }
  });

  it('all builders produce a question for every fixture', () => {
    for (const [fixtureName, definitions] of Object.entries(DEFINITIONS)) {
      for (const [type, builder] of Object.entries(BUILDERS)) {
        const question = builder(definitions, {
          seed: 5,
          ...(type === 'true_false' ? { variant: 'true' } : {}),
        });
        expect(question, `${type} on ${fixtureName}`).not.toBeNull();
      }
    }
  });
});
