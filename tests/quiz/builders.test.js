// @vitest-environment node

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  extractDefinitions,
  extractEnumerations,
  extractFacts,
} from '../../src/quiz/extraction/index.js';
import {
  BLANK,
  buildEnumeration,
  buildFillBlank,
  buildIdentification,
  buildMatchmaking,
  buildMultipleChoice,
  buildTrueFalse,
  choiceShape,
  formatTerm,
  groupByTopic,
  significantWords,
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

const FACTS = Object.fromEntries(
  Object.entries(FIXTURES).map(([name, text]) => [name, extractFacts(text)]),
);
const DEFINITIONS = Object.fromEntries(
  Object.entries(FIXTURES).map(([name, text]) => [name, extractDefinitions(text)]),
);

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
    term: 'Pipe and filter',
    definition: 'a design that processes data through sequential stages',
    statement: 'A pipe and filter processes data through sequential stages.',
    topic: 'Architecture',
  },
];

const PURPOSE_DEFINITIONS = [
  {
    term: 'Version control',
    definition: 'a system that tracks changes to files over time',
    statement: 'Version control is a system that tracks changes to files over time.',
    topic: 'Developer Tools',
  },
  {
    term: 'Compiler',
    definition: 'a program that translates source code into machine code',
    statement: 'A compiler is a program that translates source code into machine code.',
    topic: 'Developer Tools',
  },
  {
    term: 'Debugger',
    definition: 'a tool that helps developers find and fix defects',
    statement: 'A debugger is a tool that helps developers find and fix defects.',
    topic: 'Developer Tools',
  },
  {
    term: 'Linter',
    definition: 'a tool that checks source code for style and errors',
    statement: 'A linter is a tool that checks source code for style and errors.',
    topic: 'Developer Tools',
  },
  {
    term: 'Profiler',
    definition: 'a tool that measures how long functions take to run',
    statement: 'A profiler is a tool that measures how long functions take to run.',
    topic: 'Developer Tools',
  },
];

const ATTRIBUTE_FACTS = [
  {
    kind: 'definition',
    term: 'State',
    definition: 'a condition or status of the system',
    statement: 'A state is a condition or status of the system.',
    topic: 'State Modeling',
  },
  {
    kind: 'definition',
    term: 'Event',
    definition: 'an occurrence that triggers a transition',
    statement: 'An event is an occurrence that triggers a transition.',
    topic: 'State Modeling',
  },
  {
    kind: 'definition',
    term: 'Transition',
    definition: 'a change from one state to another',
    statement: 'A transition is a change from one state to another.',
    topic: 'State Modeling',
  },
  {
    kind: 'fact',
    statement:
      'In state machine models, states are represented as nodes and events are represented as arrows.',
    topic: 'State Modeling',
  },
];

const NEGATION_DEFINITIONS = [
  {
    term: 'Requirements elicitation',
    definition: 'an ongoing activity that discovers stakeholder needs',
    statement: 'Requirements elicitation is an ongoing activity that discovers stakeholder needs.',
    topic: 'Requirements',
  },
  {
    term: 'Requirements engineering',
    definition: 'a systematic approach to defining and verifying requirements',
    statement:
      'Requirements engineering is a systematic approach to defining and verifying requirements.',
    topic: 'Requirements',
  },
];

describe('insufficient input', () => {
  const one = [{ term: 'Photosynthesis', definition: 'the process by which plants make food' }];

  it('returns null instead of a partial question', () => {
    expect(buildMultipleChoice([...one, ...one, ...one])).toBeNull();
    expect(buildTrueFalse(one)).toBeNull();
    expect(buildMatchmaking(DEFINITIONS.slides)).toBeNull();
    expect(buildFillBlank([])).toBeNull();
    expect(buildIdentification([])).toBeNull();
    expect(buildEnumeration(one)).toBeNull();
    expect(
      buildIdentification(extractFacts(FIXTURES.slides).filter((fact) => fact.kind === 'fact')),
    ).toBeNull();
  });

  it('rejects answers that would leak into their own prompts', () => {
    expect(
      buildIdentification([
        {
          term: 'Osmosis',
          definition: 'the process called Osmosis moves water across a membrane',
        },
      ]),
    ).toBeNull();
  });

  it('rejects a false sibling when only one unique term is available', () => {
    const sameTerm = [
      { term: 'Cell', definition: 'the basic unit of life' },
      { term: 'Cell', definition: 'the smallest living unit' },
    ];

    expect(buildTrueFalse(sameTerm, { variant: 'false', falseVariant: 'sibling' })).toBeNull();
    expect(buildTrueFalse(sameTerm, { variant: 'true' })).not.toBeNull();
  });
});

describe('multipleChoice', () => {
  it('builds a definition question with four unique, same-topic, similar choices', () => {
    for (const facts of Object.values(FACTS)) {
      const question = buildMultipleChoice(facts, { seed: 7, variant: 'definition' });
      expect(question).not.toBeNull();
      expect(question.variant).toBe('definition');
      expect(question.prompt).toMatch(/^What (?:is|are) /u);
      expect(question.choices).toHaveLength(4);
      expect(new Set(question.choices.map((choice) => choice.toLowerCase())).size).toBe(4);
      expect(question.choices).toContain(question.answer);
      expect(question.choices[question.correctIndex]).toBe(question.answer);
      expect(question.topic).toBe(question.source.topic);
      const answerShape = choiceShape(question.answer);
      expect(question.choices.every((choice) => choiceShape(choice) === answerShape)).toBe(true);

      const forbidden = new Set(significantWords(question.source.term));
      for (const choice of question.choices) {
        for (const word of significantWords(choice)) {
          expect(forbidden.has(word), `${choice} contains ${word}`).toBe(false);
        }
      }

      const lengths = question.choices.map((choice) => choice.length);
      expect(Math.min(...lengths) / Math.max(...lengths)).toBeGreaterThanOrEqual(0.5);
    }
  });

  it('uses a plural copula for plural terms', () => {
    const question = buildMultipleChoice(
      [
        {
          term: 'Mitochondria',
          definition: 'organelles that produce ATP',
          statement: 'Mitochondria are organelles that produce ATP.',
          topic: 'Biology',
        },
        {
          term: 'Ribosomes',
          definition: 'structures that assemble proteins',
          statement: 'Ribosomes are structures that assemble proteins.',
          topic: 'Biology',
        },
        {
          term: 'Chloroplasts',
          definition: 'organelles that carry out photosynthesis',
          statement: 'Chloroplasts are organelles that carry out photosynthesis.',
          topic: 'Biology',
        },
        {
          term: 'Enzymes',
          definition: 'proteins that catalyze chemical reactions',
          statement: 'Enzymes are proteins that catalyze chemical reactions.',
          topic: 'Biology',
        },
      ],
      { seed: 1, variant: 'definition' },
    );

    expect(question).not.toBeNull();
    expect(question.prompt).toMatch(/^What are /u);
  });

  it('builds a purpose/role question from real purpose clauses', () => {
    const question = buildMultipleChoice(PURPOSE_DEFINITIONS, {
      seed: 5,
      variant: 'purpose',
    });

    expect(question).not.toBeNull();
    expect(question.variant).toBe('purpose');
    expect(question.prompt).toMatch(/purpose or role/u);
    expect(question.choices).toHaveLength(4);
    expect(question.choices).toContain(question.answer);
    expect(question.answer).toMatch(/tracks|translates|helps|checks|measures/iu);
    expect(question.source.term).toBeTruthy();
    const answerShape = choiceShape(question.answer);
    expect(answerShape).toBe('third');
    expect(question.choices.every((choice) => choiceShape(choice) === answerShape)).toBe(true);
  });

  it('drops distractors that do not share the answer verb form', () => {
    const question = buildMultipleChoice(FACTS.cs, { seed: 4, variant: 'purpose' });

    expect(question).not.toBeNull();
    const answerShape = choiceShape(question.answer);
    expect(question.choices.every((choice) => choiceShape(choice) === answerShape)).toBe(true);
    expect(question.choices.some((choice) => /^Creating\b/u.test(choice))).toBe(false);
  });

  it('builds a NOT question using three same-topic terms and one cross-topic odd term', () => {
    const question = buildMultipleChoice(MULTI_TOPIC, { seed: 9, variant: 'not' });

    expect(question).not.toBeNull();
    expect(question.variant).toBe('not');
    expect(question.prompt).toMatch(/^Which of the following is NOT related to .+\?$/u);
    expect(question.choices).toHaveLength(4);
    expect(question.choices[question.correctIndex]).toBe(question.answer);

    const topicByTerm = new Map(
      MULTI_TOPIC.map((definition) => [formatTerm(definition.term), definition.topic]),
    );
    const answerTopic = topicByTerm.get(question.answer);
    expect(answerTopic).not.toBe(question.topic);
    for (const choice of question.choices) {
      if (choice !== question.answer) {
        expect(topicByTerm.get(choice)).toBe(question.topic);
      }
    }
  });
});

describe('trueFalse', () => {
  it('builds grammatical true and sibling-false statements within one topic', () => {
    const definitions = FACTS.cs;
    const trueQuestion = buildTrueFalse(definitions, { seed: 11, variant: 'true' });
    const falseQuestion = buildTrueFalse(definitions, {
      seed: 11,
      variant: 'false',
      falseVariant: 'sibling',
    });

    expect(trueQuestion).not.toBeNull();
    expect(trueQuestion.answer).toBe(true);
    expect(trueQuestion.statement).toMatch(/[.!?]$/u);
    expect(trueQuestion.statement).toMatch(/\b(?:is|are)\b/u);

    expect(falseQuestion).not.toBeNull();
    expect(falseQuestion.answer).toBe(false);
    expect(falseQuestion.falseVariant).toBe('sibling');
    expect(falseQuestion.statement).toMatch(/[.!?]$/u);
    expect(falseQuestion.statement).toMatch(/\b(?:is|are)\b/u);
    expect(falseQuestion.distractor).toBeDefined();
    expect(falseQuestion.distractor.term).not.toBe(falseQuestion.source.term);
    expect(falseQuestion.distractor.definition).not.toBe(falseQuestion.source.definition);
    expect(falseQuestion.statement).toContain(falseQuestion.distractor.definition);
    expect(falseQuestion.topic).toBe(falseQuestion.source.topic);
  });

  it('builds a same-topic attribute swap', () => {
    const question = buildTrueFalse(ATTRIBUTE_FACTS, {
      seed: 3,
      variant: 'false',
      falseVariant: 'attribute',
    });

    expect(question).not.toBeNull();
    expect(question.falseVariant).toBe('attribute');
    expect(question.statement).toBe('States are arrows and events are nodes.');
    expect(question.answer).toBe(false);
    expect(question.topic).toBe('State Modeling');
  });

  it('builds a negation/inversion variant', () => {
    const question = buildTrueFalse(NEGATION_DEFINITIONS, {
      seed: 4,
      variant: 'false',
      falseVariant: 'negation',
    });

    expect(question).not.toBeNull();
    expect(question.falseVariant).toBe('negation');
    expect(question.statement).toMatch(/one-time/u);
    expect(question.statement).toMatch(/[.!?]$/u);
    expect(question.topic).toBe('Requirements');
  });

  it('never uses a cross-topic sibling', () => {
    for (let seed = 0; seed < 12; seed += 1) {
      const question = buildTrueFalse(MULTI_TOPIC, {
        seed,
        variant: 'false',
        falseVariant: 'sibling',
      });
      expect(question).not.toBeNull();
      expect(question.distractor).toBeDefined();
      expect(question.topic).toBe(question.source.topic);
    }
  });
});

describe('fillBlank', () => {
  it('blanks a key term inside a complete source sentence', () => {
    for (const facts of Object.values(FACTS)) {
      for (let seed = 0; seed < 12; seed += 1) {
        const question = buildFillBlank(facts, { seed });
        expect(question).not.toBeNull();
        expect(question.type).toBe('fill_in_blank');
        expect(question.prompt).toContain(BLANK);
        expect(question.prompt.toLowerCase()).not.toContain(question.answer.toLowerCase());
        expect(question.source.statement.toLowerCase()).toContain(question.answer.toLowerCase());
        expect(question.prompt).not.toBe(`_____ is ${question.source.definition}.`);
        expect(question.prompt.length).toBeGreaterThan(question.answer.length + 8);
        expect(question.prompt).not.toBe(
          `${BLANK} ${question.source.definition}.`,
        );
      }
    }
  });
});

describe('matchmaking', () => {
  it('creates five description-to-term items plus 3-4 same-topic distractors', () => {
    const question = buildMatchmaking(FACTS.biology, { seed: 13 });

    expect(question).not.toBeNull();
    expect(question.type).toBe('matchmaking');
    expect(question.items).toHaveLength(5);
    expect(question.termOptions.length).toBeGreaterThanOrEqual(8);
    expect(question.termOptions.length).toBeLessThanOrEqual(9);
    expect(question.distractorCount).toBeGreaterThanOrEqual(3);
    expect(question.distractorCount).toBeLessThanOrEqual(4);

    const answerOptions = question.termOptions.filter((option) => !option.isDistractor);
    const distractorOptions = question.termOptions.filter((option) => option.isDistractor);
    expect(answerOptions).toHaveLength(5);
    expect(distractorOptions).toHaveLength(question.distractorCount);
    expect(new Set(question.termOptions.map((option) => option.term)).size).toBe(
      question.termOptions.length,
    );
    expect(distractorOptions.every((option) => option.pairId === null)).toBe(true);

    for (const item of question.items) {
      expect(item.description).toBeTruthy();
      expect(item.acceptedAnswers).toContain(item.answer);
      const option = answerOptions.find((candidate) => candidate.pairId === item.id);
      expect(option).toBeDefined();
      expect(option.term).toBe(item.answer);
    }
  });

  it('refuses to fabricate distractors when fewer than eight terms exist', () => {
    expect(buildMatchmaking(FACTS.slides, { seed: 13 })).toBeNull();
  });
});

describe('enumeration', () => {
  const text = `
    Software Engineering
    The three types of interviews are closed, open, and structured.
  `;

  it('builds a count, kind, and order-insensitive item list', () => {
    const enumerations = extractEnumerations(text);
    const question = buildEnumeration(enumerations, { seed: 1 });

    expect(question).not.toBeNull();
    expect(question.type).toBe('enumeration');
    expect(question.prompt).toBe('Give the 3 types of interviews.');
    expect(question.answers).toEqual(['Closed', 'Open', 'Structured']);
    expect(question.items).toHaveLength(3);
    expect(question.partialCredit).toBe(true);
  });

  it('returns null when the source does not explicitly enumerate types, levels, or steps', () => {
    expect(buildEnumeration(FACTS.biology)).toBeNull();
    expect(buildEnumeration(FACTS.slides)).toBeNull();
    expect(buildEnumeration(FACTS.pptx)).toBeNull();
  });
});

describe('topic grouping and balance', () => {
  it('groups definitions by topic in first-seen order', () => {
    const groups = groupByTopic(MULTI_TOPIC);
    expect(groups.map((group) => group.topic)).toEqual(['Requirements', 'Architecture']);
  });

  it('prefers the least-used topic when counts are supplied', () => {
    const question = buildMultipleChoice(MULTI_TOPIC, {
      seed: 21,
      variant: 'definition',
      topicCounts: { Requirements: 4, Architecture: 0 },
    });

    expect(question).not.toBeNull();
    expect(question.topic).toBe('Architecture');
  });
});

describe('determinism and fixture coverage', () => {
  const builders = {
    multiple_choice: (facts) => buildMultipleChoice(facts, { seed: 99, variant: 'definition' }),
    true_false: (facts) => buildTrueFalse(facts, { seed: 99, variant: 'true' }),
    fill_in_blank: (facts) => buildFillBlank(facts, { seed: 99 }),
    identification: (facts) => buildIdentification(facts, { seed: 99 }),
    matchmaking: (facts) => buildMatchmaking(facts, { seed: 99 }),
  };

  it('returns identical output for the same seed', () => {
    for (const builder of Object.values(builders)) {
      expect(builder(FACTS.biology)).toEqual(builder(FACTS.biology));
    }
  });

  it('produces every applicable question type for every fixture', () => {
    for (const [fixtureName, facts] of Object.entries(FACTS)) {
      for (const [type, builder] of Object.entries(builders)) {
        if (type === 'matchmaking' && fixtureName === 'slides') {
          expect(builder(facts), `${type} on ${fixtureName}`).toBeNull();
          continue;
        }
        expect(builder(facts), `${type} on ${fixtureName}`).not.toBeNull();
      }
      expect(buildEnumeration(facts), `enumeration on ${fixtureName}`).toBeNull();
    }
  });
});
