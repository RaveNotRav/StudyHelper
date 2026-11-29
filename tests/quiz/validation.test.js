// @vitest-environment node

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  extractFacts,
} from '../../src/quiz/extraction/index.js';
import {
  buildEnumeration,
  buildFillBlank,
  buildIdentification,
  buildMatchmaking,
  buildMultipleChoice,
  buildTrueFalse,
} from '../../src/quiz/builders/index.js';
import {
  findNearDuplicates,
  removeNearDuplicates,
  validateGrounding,
  validateLeaks,
  validateQuestion,
  validateQuestions,
  validateSchema,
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

const FACTS = Object.fromEntries(
  Object.entries(FIXTURES).map(([name, text]) => [name, extractFacts(text)]),
);

const ENUMERATION_TEXT =
  'The three levels of data abstraction are physical level, logical level, and view level.';
const ENUMERATION_FACTS = [
  {
    kind: 'enumeration',
    term: 'data abstraction',
    items: ['physical level', 'logical level', 'view level'],
    enumerationKind: 'levels',
    statement: ENUMERATION_TEXT,
    topic: 'Databases',
  },
];

const MULTI_TOPIC = [
  {
    term: 'Closed interview',
    definition: 'an interview that uses predefined questions',
    statement: 'A closed interview uses predefined questions.',
    topic: 'Requirements',
  },
  {
    term: 'Open interview',
    definition: 'an interview that explores a range of issues',
    statement: 'An open interview explores a range of issues.',
    topic: 'Requirements',
  },
  {
    term: 'Requirements discovery',
    definition: 'the activity of gathering stakeholder needs',
    statement: 'Requirements discovery gathers stakeholder needs.',
    topic: 'Requirements',
  },
  {
    term: 'Requirements validation',
    definition: 'the activity of checking that requirements are correct',
    statement: 'Requirements validation checks that requirements are correct.',
    topic: 'Requirements',
  },
  {
    term: 'Layered architecture',
    definition: 'a design that organizes sub-systems into layers',
    statement: 'A layered architecture organizes sub-systems into layers.',
    topic: 'Architecture',
  },
  {
    term: 'Repository architecture',
    definition: 'a design that shares data through a central store',
    statement: 'A repository architecture shares data through a central store.',
    topic: 'Architecture',
  },
  {
    term: 'Client-server architecture',
    definition: 'a design that separates clients from services',
    statement: 'A client-server architecture separates clients from services.',
    topic: 'Architecture',
  },
  {
    term: 'Pipeline architecture',
    definition: 'a design that processes data through stages',
    statement: 'A pipeline architecture processes data through stages.',
    topic: 'Architecture',
  },
];
const MULTI_TOPIC_TEXT = MULTI_TOPIC.map(
  (item) => `${item.term} is ${item.definition}.`,
).join(' ');

function questionsFor(facts, seed = 3) {
  return [
    buildMultipleChoice(facts, { seed, variant: 'definition' }),
    buildMultipleChoice(facts, { seed: seed + 1, variant: 'purpose' }),
    buildTrueFalse(facts, { seed, variant: 'true' }),
    buildTrueFalse(facts, { seed: seed + 1, variant: 'false' }),
    buildFillBlank(facts, { seed }),
    buildIdentification(facts, { seed }),
    buildMatchmaking(facts, { seed }),
  ].filter(Boolean);
}

function fillQuestion() {
  return buildFillBlank(FACTS.cs, { seed: 2 });
}

describe('validation schema', () => {
  it('accepts every builder question shape', () => {
    const questions = [
      ...questionsFor(FACTS.cs),
      buildMultipleChoice(MULTI_TOPIC, { seed: 3 }),
      buildEnumeration(ENUMERATION_FACTS, { seed: 1 }),
    ].filter(Boolean);

    for (const question of questions) {
      expect(validateSchema(question), `${question.type} ${question.variant ?? ''}`).toEqual({
        valid: true,
        errors: [],
      });
    }
  });

  it('rejects non-objects, unknown types, and missing common fields', () => {
    expect(validateSchema(null).valid).toBe(false);
    expect(validateSchema([]).valid).toBe(false);
    expect(validateSchema({ type: 'essay', prompt: 'x', topic: 'x', id: 'q' }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'unknown_type' })]),
    );
    expect(validateSchema({ type: 'identification' }).errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'missing_text', field: 'id' }),
        expect.objectContaining({ code: 'missing_text', field: 'prompt' }),
        expect.objectContaining({ code: 'missing_text', field: 'topic' }),
      ]),
    );
  });

  it('enforces multiple-choice answer and choice invariants', () => {
    const base = buildMultipleChoice(FACTS.cs, { seed: 2, variant: 'definition' });

    const duplicate = {
      ...base,
      choices: [base.choices[0], base.choices[0], base.choices[2], base.choices[3]],
      correctIndex: 0,
      answer: base.choices[0],
    };
    expect(validateSchema(duplicate).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'duplicate_choice' })]),
    );

    const wrongIndex = { ...base, correctIndex: (base.correctIndex + 1) % 4 };
    expect(validateSchema(wrongIndex).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'answer_index_mismatch' })]),
    );

    const missingAnswer = { ...base, answer: 'An answer that is not a choice' };
    expect(validateSchema(missingAnswer).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'answer_choice_mismatch' })]),
    );

    const noAnswer = { ...base, answer: '', correctIndex: -1 };
    expect(validateSchema(noAnswer).errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'missing_answer', field: 'answer' }),
        expect.objectContaining({ code: 'invalid_correct_index', field: 'correctIndex' }),
      ]),
    );

    expect(validateSchema({ ...base, choices: ['one', 'two', 'three'] }).valid).toBe(false);
  });

  it('enforces true/false and fill-in-the-blank fields', () => {
    const trueFalse = buildTrueFalse(FACTS.cs, { seed: 1, variant: 'true' });
    expect(validateSchema({ ...trueFalse, answer: 'true' }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'invalid_answer' })]),
    );

    const fill = fillQuestion();
    expect(validateSchema({ ...fill, prompt: 'No blank here.' }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'invalid_blank_count' })]),
    );
    expect(validateSchema({ ...fill, acceptedAnswers: [] }).valid).toBe(false);
  });

  it('enforces identification and enumeration fields', () => {
    const identification = buildIdentification(FACTS.cs, { seed: 1 });
    expect(validateSchema({ ...identification, acceptedAnswers: [] }).valid).toBe(false);

    const enumeration = buildEnumeration(ENUMERATION_FACTS, { seed: 1 });
    expect(validateSchema({ ...enumeration, partialCredit: false }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'partial_credit_required' })]),
    );
    expect(validateSchema({ ...enumeration, items: enumeration.items.slice(1) }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'invalid_items' })]),
    );
  });

  it('enforces matchmaking pair and option invariants', () => {
    const base = buildMatchmaking(FACTS.cs, { seed: 3 });
    expect(validateSchema({ ...base, pairs: base.pairs.slice(1) }).valid).toBe(false);
    expect(
      validateSchema({
        ...base,
        termOptions: [...base.termOptions.filter((option) => !option.isDistractor), ...base.termOptions.filter((option) => option.isDistractor).slice(0, 1)],
      }).errors,
    ).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'invalid_distractor_count' })]),
    );
    expect(
      validateSchema({
        ...base,
        termOptions: [...base.termOptions, base.termOptions[0]],
      }).errors,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'duplicate_option' }),
      ]),
    );

    const firstItem = base.items[0];
    const secondItem = base.items[1];
    const mismatchedPair = {
      ...base,
      termOptions: base.termOptions.map((option) =>
        !option.isDistractor && option.pairId === firstItem.id
          ? { ...option, pairId: secondItem.id }
          : option,
      ),
    };
    expect(validateSchema(mismatchedPair).errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'option_pair_mismatch' }),
        expect.objectContaining({ code: 'missing_pair_option' }),
      ]),
    );
  });
});

describe('source grounding', () => {
  it('accepts every generated question against its source fixture', () => {
    let checked = 0;
    for (const [name, text] of Object.entries(FIXTURES)) {
      for (let seed = 0; seed < 10; seed += 1) {
        for (const question of questionsFor(FACTS[name], seed)) {
          const result = validateQuestion(question, { sourceText: text });
          expect(result, `${name} ${seed} ${question.type} ${question.variant ?? ''}`).toEqual({
            valid: true,
            errors: [],
          });
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  }, 20000);

  it('accepts the NOT variant against the multi-topic source', () => {
    const question = buildMultipleChoice(MULTI_TOPIC, { seed: 5, variant: 'not' });
    expect(question.prompt).toMatch(/^Which of the following is NOT related to .+\?$/u);
    expect(validateQuestion(question, { sourceText: MULTI_TOPIC_TEXT }).valid).toBe(true);
  });

  it('requires source text', () => {
    const question = fillQuestion();
    expect(validateGrounding(question, '').errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'missing_source_text' })]),
    );
  });

  it('rejects fabricated source metadata and unsupported answers', () => {
    const question = fillQuestion();
    const fabricated = {
      ...question,
      source: { ...question.source, definition: 'a fabricated definition that is not present' },
    };
    expect(validateGrounding(fabricated, FIXTURES.cs).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'not_grounded' })]),
    );

    const fabricatedTerm = {
      ...question,
      source: { ...question.source, term: 'Imaginary Term' },
    };
    expect(validateGrounding(fabricatedTerm, FIXTURES.cs).errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'not_grounded', field: 'source.term' }),
      ]),
    );

    const wrongAnswer = {
      ...question,
      answer: 'Imaginary Term',
      acceptedAnswers: ['Imaginary Term'],
    };
    expect(validateGrounding(wrongAnswer, FIXTURES.cs).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'answer_not_grounded' })]),
    );
  });

  it('rejects quotes that are absent or do not contain the answer', () => {
    const question = fillQuestion();
    const absentQuote = {
      ...question,
      source: { ...question.source, quote: 'This quote does not appear in the source.' },
    };
    expect(validateGrounding(absentQuote, FIXTURES.cs).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'not_grounded', field: 'source.quote' })]),
    );

    const sentences = FIXTURES.cs.split(/(?<=[.!?])\s+/u);
    const quoteWithoutAnswer = sentences.find(
      (sentence) => !sentence.toLowerCase().includes(question.answer.toLowerCase()),
    );
    expect(quoteWithoutAnswer).toBeTruthy();
    const wrongQuote = {
      ...question,
      source: { ...question.source, quote: quoteWithoutAnswer },
    };
    expect(validateGrounding(wrongQuote, FIXTURES.cs).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'answer_not_in_quote' })]),
    );
  });

  it('rejects ungrounded enumeration items and matching descriptions', () => {
    const enumeration = buildEnumeration(ENUMERATION_FACTS, { seed: 1 });
    const fakeItem = {
      answer: 'Imaginary Level',
      acceptedAnswers: ['Imaginary Level'],
    };
    const badEnumeration = {
      ...enumeration,
      answers: [fakeItem.answer, ...enumeration.answers.slice(1)],
      items: [fakeItem, ...enumeration.items.slice(1)],
    };
    expect(validateGrounding(badEnumeration, ENUMERATION_TEXT).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'answer_not_grounded' })]),
    );

    const matchmaking = buildMatchmaking(FACTS.cs, { seed: 3 });
    const badMatchmaking = {
      ...matchmaking,
      items: matchmaking.items.map((item, index) =>
        index === 0 ? { ...item, description: 'An invented description.' } : item,
      ),
    };
    expect(validateGrounding(badMatchmaking, FIXTURES.cs).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'not_grounded' })]),
    );
  });
});

describe('answer-leak detection', () => {
  it('detects the answer in a fill-in prompt', () => {
    const question = fillQuestion();
    const leaked = {
      ...question,
      prompt: `_____ refers to ${question.answer}.`,
    };
    expect(validateLeaks(leaked).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'answer_leak', field: 'prompt' })]),
    );

    const differentCase = {
      ...question,
      prompt: `_____ refers to ${question.answer.toUpperCase()}.`,
    };
    expect(validateLeaks(differentCase).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'answer_leak', field: 'prompt' })]),
    );

    const plural = question.acceptedAnswers.find(
      (candidate) =>
        candidate.toLowerCase() !== question.answer.toLowerCase() &&
        candidate.toLowerCase().endsWith('s'),
    );
    expect(plural).toBeTruthy();
    expect(
      validateLeaks({ ...question, prompt: `_____ is another name for ${plural}.` }).errors,
    ).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'answer_leak', field: 'prompt' })]),
    );
  });

  it('detects the answer in identification and multiple-choice prompts', () => {
    const identification = buildIdentification(FACTS.cs, { seed: 1 });
    expect(
      validateLeaks({ ...identification, prompt: `Which term is ${identification.answer}?` }).valid,
    ).toBe(false);

    const multipleChoice = buildMultipleChoice(FACTS.cs, { seed: 2, variant: 'definition' });
    expect(validateLeaks({ ...multipleChoice, prompt: multipleChoice.answer }).valid).toBe(false);
  });

  it('detects a matching description that exposes its term', () => {
    const question = buildMatchmaking(FACTS.cs, { seed: 3 });
    const leaked = {
      ...question,
      items: question.items.map((item, index) =>
        index === 0 ? { ...item, description: `${item.answer} is described here.` } : item,
      ),
    };
    expect(validateLeaks(leaked).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'answer_leak' })]),
    );
  });

  it('does not treat a longer word containing the answer as a leak', () => {
    const identification = buildIdentification(
      [
        {
          term: 'Cell',
          definition: 'the basic unit of life',
          statement: 'The cell is the basic unit of life.',
          topic: 'Biology',
        },
      ],
      { seed: 1 },
    );
    expect(validateLeaks({ ...identification, prompt: '_____ refers to cellular structures.' }).valid).toBe(true);
  });

  it('requires exactly one choice to match the answer', () => {
    const question = buildMultipleChoice(FACTS.cs, { seed: 2 });
    const choices = [...question.choices];
    choices[0] = question.answer;
    choices[1] = question.answer;
    expect(validateLeaks({ ...question, choices }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'ambiguous_choice' })]),
    );
  });
});

describe('near-duplicate removal', () => {
  it('removes exact and near-identical questions while keeping the first', () => {
    const base = buildMultipleChoice(FACTS.cs, { seed: 2, variant: 'definition' });
    const questions = [
      base,
      { ...base, id: `${base.id}_copy` },
      { ...base, id: `${base.id}_near`, prompt: `${base.prompt} Choose one answer.` },
    ];

    const duplicates = findNearDuplicates(questions);
    expect(duplicates).toHaveLength(2);
    expect(duplicates.map((entry) => entry.duplicateOf)).toEqual([0, 0]);

    const result = removeNearDuplicates(questions);
    expect(result.questions).toEqual([base]);
    expect(result.removed).toHaveLength(2);
  });

  it('removes overlapping matchmaking sets but keeps different types', () => {
    const matchmaking = buildMatchmaking(FACTS.cs, { seed: 3 });
    const reordered = {
      ...matchmaking,
      id: `${matchmaking.id}_copy`,
      items: [...matchmaking.items].reverse(),
    };
    const identification = buildIdentification(FACTS.cs, { seed: 3 });

    const result = removeNearDuplicates([matchmaking, reordered, identification]);
    expect(result.questions).toHaveLength(2);
    expect(result.questions[0]).toBe(matchmaking);
    expect(result.questions[1]).toBe(identification);
  });

  it('reports validation and duplicate rejects with original indexes', () => {
    const base = fillQuestion();
    const invalid = { ...base, id: '' };
    const duplicate = { ...base, id: `${base.id}_copy` };

    const result = validateQuestions([base, invalid, duplicate], {
      sourceText: FIXTURES.cs,
    });

    expect(result.questions).toEqual([base]);
    expect(result.rejected).toEqual([
      expect.objectContaining({
        index: 1,
        reason: 'invalid',
        errors: expect.arrayContaining([expect.objectContaining({ code: 'missing_text' })]),
      }),
      expect.objectContaining({
        index: 2,
        reason: 'duplicate',
        duplicateOf: 0,
        errors: expect.arrayContaining([expect.objectContaining({ code: 'near_duplicate' })]),
      }),
    ]);
  });

  it('does not dedupe when disabled', () => {
    const base = fillQuestion();
    const duplicate = { ...base, id: `${base.id}_copy` };
    const result = validateQuestions([base, duplicate], {
      sourceText: FIXTURES.cs,
      dedupe: false,
    });
    expect(result.questions).toHaveLength(2);
    expect(result.rejected).toHaveLength(0);
  });

  it('rejects invalid questions before duplicate comparison', () => {
    const base = fillQuestion();
    const invalidDuplicate = { ...base, id: '', prompt: base.prompt };
    const result = validateQuestions([base, invalidDuplicate], { sourceText: FIXTURES.cs });
    expect(result.questions).toHaveLength(1);
    expect(result.rejected[0].reason).toBe('invalid');
  });
});
