// @vitest-environment node

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  cleanTopic,
  extractDefinitions,
  extractEnumerations,
  extractFacts,
  isMetadataLine,
  parseDefinition,
} from '../../src/quiz/extraction/index.js';

const FIXTURE_DIR = fileURLToPath(new URL('../fixtures/text/', import.meta.url));

function fixture(name) {
  return readFileSync(FIXTURE_DIR + name, 'utf8');
}

function allStatements(facts) {
  return facts.map((fact) => fact.statement).join('\n');
}

describe('metadata filtering', () => {
  it.each([
    'Prepared by Dr. Ana Ruiz',
    'Prepared by: Dr. Maya Patel',
    'Instructor: Prof. Lin Chen',
    'Dr. Ana Ruiz',
    'Prof. Lin Chen',
    'Slide 3',
    'Slide 2: Key Terms',
    'Page 2 of 10',
    '3 of 10',
    'September 12, 2026',
    'October 3, 2026',
    'Date: October 3, 2026',
    'Thank you!',
    'Questions?',
    'Q&A',
    'Summary',
  ])('filters %s', (line) => {
    expect(isMetadataLine(line)).toBe(true);
  });

  it('keeps definition sentences and facts that contain ordinary words', () => {
    expect(isMetadataLine('Photosynthesis is the process by which plants convert light energy.')).toBe(
      false,
    );
    expect(isMetadataLine('Dr. Smith discovered penicillin in 1928.')).toBe(false);
    expect(isMetadataLine('The course covers cellular respiration.')).toBe(false);
  });
});

describe('definition patterns', () => {
  it('handles bullets, is/are, refers to, is defined as, and colon forms', () => {
    const facts = extractFacts(`
      • Osmosis refers to the movement of water across a semipermeable membrane.
      - Enzymes are proteins that catalyze chemical reactions.
      * A variable is defined as a named storage location in memory.
      The nucleus: the organelle that contains genetic material.
    `);

    expect(facts.map((fact) => fact.term)).toEqual([
      'Osmosis',
      'Enzymes',
      'variable',
      'nucleus',
    ]);
    expect(facts.every((fact) => fact.kind === 'definition')).toBe(true);
  });

  it('parses a colon definition without leaving the copula in the answer', () => {
    expect(parseDefinition('Mitochondria: the powerhouse of the cell.')).toEqual({
      kind: 'definition',
      term: 'Mitochondria',
      definition: 'the powerhouse of the cell',
      statement: 'Mitochondria: the powerhouse of the cell.',
    });
  });

  it('extracts usable bullet facts when no definition pattern applies', () => {
    const facts = extractFacts(
      '• Aerobic respiration requires oxygen and produces carbon dioxide and water.',
    );

    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({ kind: 'fact', term: null, definition: null });
  });
});

describe('real-document definition hardening', () => {
  it('strips common PDF bullet glyphs and normalizes all-caps topics', () => {
    const facts = extractFacts(`
      1.3 REQUIREMENT ENGINEERING
      ■ Requirements elicitation is an iterative process that can be represented as a spiral of activities.
      ➢ System requirements are expanded versions of user requirements.
    `);

    expect(facts).toHaveLength(2);
    expect(facts[0]).toMatchObject({
      term: 'Requirements elicitation',
      topic: 'Requirement Engineering',
    });
    expect(facts[1]).toMatchObject({
      term: 'System requirements',
      topic: 'Requirement Engineering',
    });
    expect(facts.map((fact) => fact.statement).join(' ')).not.toMatch(/[■➢]/u);
  });

  it('rejects terms that span a sentence and weak adjective definitions', () => {
    const definitions = extractDefinitions(`
      System stakeholders include anyone who is affected by the system in some way.
      The user requirement is quite general.
      If the answer to any of these questions is no, you should probably not go ahead with the project.
      Software system requirements are often classified as functional or non-functional requirements:
    `);

    expect(definitions).toEqual([]);
  });

  it('repairs duplicated heading terms and repeated colon terms', () => {
    const definitions = extractDefinitions(`
      Feasibility studies A feasibility study is a short, focused study that should take place early in the RE process.
      Ethnography: Ethnography is an observational technique that can be used to understand operational processes.
    `);
    const byTerm = new Map(definitions.map((fact) => [fact.term, fact]));

    expect(byTerm.get('Feasibility study')).toBeDefined();
    expect(byTerm.get('Ethnography')?.definition).toMatch(/^an observational technique/u);
  });

  it('deduplicates definitions whose terms differ only by case', () => {
    const definitions = extractDefinitions(`
      User Requirements: the high-level abstract requirements.
      User requirements are statements of what services the system should provide.
    `);

    expect(definitions).toHaveLength(1);
    expect(definitions[0].definition).toBe('the high-level abstract requirements');
  });

  it('cleans numbered and structural topic labels', () => {
    expect(cleanTopic('1.3 REQUIREMENT ENGINEERING')).toBe('Requirement Engineering');
    expect(cleanTopic('1.4. CONCLUSION:')).toBe('');
    expect(cleanTopic('SYSTEM MAINTENANCE ENGINEERS:')).toBe('System Maintenance Engineers');
    expect(cleanTopic('BOX AND LINE Diagrams')).toBe('Box and Line Diagrams');
    expect(cleanTopic('Types of Non-Functional requirements:')).toBe(
      'Types of Non-Functional requirements',
    );
  });
});

describe('lecture fixtures', () => {
  it('extracts at least 10 definitions from the biology lecture', () => {
    // The fixture contains 12 explicit definitions; 10 leaves room for two
    // ambiguous lines while still proving useful yield.
    const text = fixture('biology-definitions.txt');
    const facts = extractFacts(text);
    const definitions = extractDefinitions(text);
    const byTerm = new Map(definitions.map((fact) => [fact.term.toLowerCase(), fact]));

    expect(definitions.length).toBeGreaterThanOrEqual(10);
    expect(byTerm.get('photosynthesis')).toMatchObject({
      definition: 'the process by which plants convert light energy into chemical energy',
    });
    expect(byTerm.get('osmosis')).toMatchObject({
      definition: 'the movement of water across a semipermeable membrane',
    });
    expect(byTerm.get('dna')).toMatchObject({
      definition: 'the molecule that stores genetic information',
    });
    expect(byTerm.get('cell membrane')).toBeDefined();
    expect(byTerm.get('nucleus')).toBeDefined();
    expect(new Set(definitions.map((fact) => fact.term.toLowerCase())).size).toBe(
      definitions.length,
    );
    expect(allStatements(facts)).not.toMatch(
      /prepared by|ana ruiz|slide \d|september 12|thank you|questions\?/i,
    );
  });

  it('extracts at least 10 definitions from the CS lecture', () => {
    // The fixture contains 12 explicit definitions; 10 allows for two
    // ambiguous lines without weakening the useful-yield threshold.
    const text = fixture('cs-programming.txt');
    const facts = extractFacts(text);
    const definitions = extractDefinitions(text);
    const terms = definitions.map((fact) => fact.term.toLowerCase());

    expect(definitions.length).toBeGreaterThanOrEqual(10);
    expect(terms).toEqual(
      expect.arrayContaining([
        'variable',
        'function',
        'algorithm',
        'recursion',
        'object',
        'time complexity of an algorithm',
        'compiler',
      ]),
    );
    expect(allStatements(facts)).not.toMatch(
      /instructor|lin chen|lecture 6|march 4|introduction to programming/i,
    );
  });

  it('extracts bullets, definitions, and facts from the slide deck', () => {
    // The deck has five definitions and two factual bullets; requiring seven
    // proves bullets and non-definition facts both survive extraction.
    const text = fixture('lecture-slides.txt');
    const facts = extractFacts(text);
    const definitions = extractDefinitions(text);
    const terms = definitions.map((fact) => fact.term.toLowerCase());

    expect(facts.length).toBeGreaterThanOrEqual(7);
    expect(terms).toEqual(
      expect.arrayContaining([
        'atp',
        'glycolysis',
        'krebs cycle',
        'electron transport',
        'fermentation',
      ]),
    );
    expect(
      facts.some(
        (fact) =>
          fact.kind === 'fact' &&
          /aerobic respiration requires oxygen/i.test(fact.statement),
      ),
    ).toBe(true);
    expect(allStatements(facts)).not.toMatch(
      /prepared by|maya patel|slide \d|date:|october 3|summary|thank you|questions\?/i,
    );
  });

  it('reproduces the eight-sentence PPTX case with a useful yield', () => {
    // The fixture contains eight complete definition sentences. Requiring six
    // tolerates up to two ambiguous parses while proving the old zero-result
    // PPTX path no longer produces an empty fact set.
    const text = fixture('eight-sentence-pptx.txt');
    const facts = extractFacts(text);
    const definitions = extractDefinitions(text);

    expect(definitions.length).toBeGreaterThanOrEqual(6);
    expect(facts.length).toBeGreaterThanOrEqual(6);
    expect(definitions.every((fact) => fact.definition.length > 10)).toBe(true);
    expect(allStatements(facts)).not.toMatch(
      /prepared by|ana ruiz|slide \d|september 12|thank you|questions\?/i,
    );
  });

  it('is deterministic for the same input', () => {
    const text = fixture('lecture-slides.txt');

    const first = extractFacts(text);
    const second = extractFacts(text);

    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});

describe('topics and enumerations', () => {
  it('assigns each fact to the nearest section or slide title', () => {
    const facts = extractFacts(`
      Cell Biology
      Photosynthesis is the process by which plants convert light energy.
      Genetics
      DNA is the molecule that stores genetic information.
      Slide 2: Key Terms
      ATP is the molecule that carries usable energy in cells.
    `);

    expect(facts.map((fact) => fact.topic)).toEqual([
      'Cell Biology',
      'Genetics',
      'Key Terms',
    ]);
  });

  it('extracts explicit types, levels, and steps with their items', () => {
    const enumerations = extractEnumerations(`
      Software Engineering
      The three types of interviews are closed, open, and structured.
      There are four levels of testing: unit, integration, system, and acceptance.
    `);

    expect(enumerations).toHaveLength(2);
    expect(enumerations[0]).toMatchObject({
      term: 'interviews',
      enumerationKind: 'types',
      items: ['closed', 'open', 'structured'],
      topic: 'Software Engineering',
    });
    expect(enumerations[1]).toMatchObject({
      term: 'testing',
      enumerationKind: 'levels',
      items: ['unit', 'integration', 'system', 'acceptance'],
    });
  });

  it('does not treat an enumeration sentence as a definition', () => {
    const text = 'The three types of interviews are closed, open, and structured.';

    expect(extractDefinitions(text)).toEqual([]);
    expect(extractEnumerations(text)).toHaveLength(1);
  });
});
