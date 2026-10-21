// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { findQualityIssues, isCleanQuestion } from '../../src/quiz/validation/quality.js';

function question(overrides = {}) {
  return {
    type: 'multiple_choice',
    prompt: 'Which statement describes the repository architecture?',
    choices: [
      'A shared data store used by several subsystems',
      'A layered user interface arrangement',
      'A sequence of independent filters',
      'A client and server split',
    ],
    answer: 'A shared data store used by several subsystems',
    source: {
      term: 'Repository architecture',
      definition: 'A shared data store used by several subsystems',
      topic: 'Architecture',
    },
    ...overrides,
  };
}

function codes(value) {
  return findQualityIssues(value).issues.map((issue) => issue.code);
}

describe('real-document quality checks', () => {
  it('accepts a clean question', () => {
    expect(isCleanQuestion(question())).toBe(true);
  });

  it('flags fragment endings', () => {
    expect(codes(question({ prompt: 'Which statement describes the repository with.' }))).toContain(
      'fragment_ending',
    );
  });

  it('flags prompts under six words', () => {
    expect(codes(question({ prompt: 'What is it?' }))).toContain('short_prompt');
  });

  it('flags weak terms and terms that are labels', () => {
    expect(codes(question({ source: { term: 'These', topic: 'Architecture' } }))).toContain(
      'weak_term',
    );
    expect(codes(question({ source: { term: 'Figure 3', topic: 'Architecture' } }))).toContain(
      'term_label',
    );
  });

  it('flags bullet symbols and page headers', () => {
    expect(codes(question({ prompt: 'Which statement describes ❑ the repository architecture?' }))).toContain(
      'bullet_symbol',
    );
    expect(codes(question({ prompt: 'Why is 3 | P a g e shown in this question?' }))).toContain(
      'page_header',
    );
  });

  it('flags figures, years, and citations', () => {
    expect(codes(question({ prompt: 'What does Figure 2 describe for the architecture?' }))).toContain(
      'figure_label',
    );
    expect(codes(question({ prompt: 'What changed in 1996 for the architecture?' }))).toContain(
      'year_or_citation',
    );
    expect(codes(question({ prompt: 'What does https://example.com say about architecture?' }))).toContain(
      'year_or_citation',
    );
  });

  it('flags all-caps headings', () => {
    expect(codes(question({ prompt: 'SYSTEM ARCHITECTURE describes which design concern?' }))).toContain(
      'all_caps_heading',
    );
  });

  it('checks matching terms and descriptions', () => {
    const matching = {
      type: 'matchmaking',
      prompt: 'Match each description with the correct term.',
      items: [{ description: 'A description that ends with the', answer: 'As A' }],
      pairs: [{ term: 'As A', definition: 'A description that ends with the' }],
      termOptions: [{ term: 'As A' }, { term: 'This' }],
      topic: 'Architecture',
    };
    const found = codes(matching);
    expect(found).toContain('fragment_ending');
    expect(found).toContain('weak_term');
  });
});
