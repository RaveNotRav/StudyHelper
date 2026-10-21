// @vitest-environment node

import { describe, expect, it } from 'vitest';
import {
  answerVariants,
  buildFillBlank,
  buildIdentification,
  formatTerm,
  purposeClause,
  wordCount,
} from '../../src/quiz/builders/index.js';

const PURPOSE_DEFINITIONS = [
  {
    term: 'Version control',
    definition: 'a system that tracks changes to files over time',
    statement: 'Version control is a system that tracks changes to files over time.',
    topic: 'Developer Tools',
  },
];

describe('identification', () => {
  it('uses natural phrasing, consistent capitalization, and accepted-answer variants', () => {
    const question = buildIdentification([PURPOSE_DEFINITIONS[0]], {
      seed: 2,
      promptVariant: 'description',
    });

    expect(question).not.toBeNull();
    expect(question.prompt).toMatch(/^Which term is described by:/u);
    expect(question.prompt).not.toContain(question.answer.toLowerCase());
    expect(question.answer).toBe(formatTerm(question.source.term));
    expect(question.acceptedAnswers).toEqual(
      expect.arrayContaining(['Version Control', 'Version control']),
    );
  });

  it('adds acronym and full-form answers', () => {
    const mvc = {
      term: 'Model-View-Controller (MVC)',
      definition: 'an architectural pattern that separates the user interface from application logic',
      statement:
        'Model-View-Controller (MVC) is an architectural pattern that separates the user interface from application logic.',
      topic: 'Architecture',
    };
    const question = buildIdentification([mvc], {
      seed: 2,
      promptVariant: 'cloze',
    });

    expect(question).not.toBeNull();
    expect(question.prompt).toMatch(/^_____ refers to /u);
    expect(question.acceptedAnswers).toContain('MVC');
    expect(question.acceptedAnswers).toContain('Model-View-Controller');
    expect(question.answer).toBe('Model-View-Controller (MVC)');
    expect(wordCount(question.answer)).toBeLessThanOrEqual(8);
  });

  it('accepts singular, plural, and reordered enumeration-style answers', () => {
    const variants = answerVariants('Closed and Open Interview');
    expect(variants).toContain('Closed Interviews and Open Interviews');
    expect(variants).toContain('Open and Closed Interview');
  });
});

describe('language quality guards', () => {
  it('does not treat mutable or passive properties as purposes', () => {
    expect(purposeClause('an ordered collection that can be changed')).toBeNull();
    expect(purposeClause('a value that is stored in memory')).toBeNull();
    expect(purposeClause('a tool that checks source code for errors')).toBe(
      'checks source code for errors',
    );
  });

  it('does not blank a colon heading instead of a complete sentence', () => {
    const question = buildFillBlank(
      [
        {
          term: 'Nucleus',
          definition: 'the organelle that contains genetic material',
          statement: 'The nucleus: the organelle that contains genetic material.',
          topic: 'Cells',
        },
        {
          term: 'Cytoplasm',
          definition: 'the jelly-like fluid inside the cell',
          statement: 'The cytoplasm fills the jelly-like fluid inside the cell.',
          topic: 'Cells',
        },
      ],
      { seed: 1 },
    );

    expect(question).not.toBeNull();
    expect(question.prompt).not.toMatch(/^The _____\s*:/u);
    expect(question.source.term).toBe('Cytoplasm');
  });
});
