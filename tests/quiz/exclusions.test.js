// @vitest-environment node

import { describe, expect, it } from 'vitest';
import {
  containsExcludedContent,
  filterLessonText,
  findExcludedContent,
} from '../../src/quiz/extraction/exclusions.js';
import { findQualityIssues } from '../../src/quiz/validation/quality.js';

const LESSON = 'Requirements Engineering\nStakeholders describe the services the system must provide.';

describe('lesson content exclusions', () => {
  it.each([
    ['devotional', 'Gospel Reading\nA reading from the holy gospel.\nReflection\nPray for guidance.'],
    ['learning outcomes', 'Learning Outcomes\n- Define requirements\n- Explain elicitation'],
    ['learning outcomes split lines', 'Learning\nOutcomes\n- Define requirements\n- Explain elicitation'],
    ['seatwork', 'Seatwork 1: System Model\nInstructions: Answer the following items.\nRubric: 10 points'],
    ['references', 'References\n[1] Atlee, J. Requirements Engineering. 2005.\nhttps://example.com/paper'],
    ['closing', 'Thank you\nQuestions?'],
    ['presenter', 'Presented by Dr. Ana Ruiz\nPrepared by: Prof. Lin Chen'],
    ['school headers', 'CISC-COMPUTER SCIENCE DEPARTMENT\nSoftware Engineering 2 - Module 1 Lecture\n3 | P a g e'],
  ])('removes %s sections and preserves the next lesson', (_name, excluded) => {
    const filtered = filterLessonText(`${excluded}\n${LESSON}\nSystem maintenance\nMaintenance keeps the system operational.`);

    expect(filtered).toContain('Stakeholders describe the services');
    expect(filtered).toContain('Maintenance keeps the system operational.');
    expect(filtered).not.toMatch(/gospel|reflection|learning outcomes|seatwork|rubric|atlee|thank you|questions\?|ana ruiz|lin chen|cisc|p a g e/iu);
  });

  it('removes numbered references and learning-outcome headings', () => {
    const filtered = filterLessonText(
      '1.1 LEARNING OUTCOMES:\n- Define requirements\n1.5. REFERENCES:\nAtlee, J. 2005.\n1.3 REQUIREMENT ENGINEERING\nStakeholders provide requirements.',
    );

    expect(filtered).toBe('1.3 REQUIREMENT ENGINEERING\nStakeholders provide requirements.');
  });

  it('removes figure and table captions without dropping lesson text', () => {
    const filtered = filterLessonText(
      'Figure 3. System architecture\nRequirements Engineering\nStakeholders describe the services.\nTable 1. Requirement types',
    );

    expect(filtered).toContain('Stakeholders describe the services.');
    expect(filtered).not.toMatch(/figure\s*3|table\s*1/iu);
  });

  it('removes cover and title-slide lines', () => {
    const filtered = filterLessonText(
      'Module 1\nSoftware Engineering 2\nPrepared by Dr. Ana Ruiz\nRequirements Engineering\nStakeholders describe the services.',
    );

    expect(filtered).toContain('Requirements Engineering');
    expect(filtered).toContain('Stakeholders describe the services.');
    expect(filtered).not.toMatch(/module\s*1|prepared by|ana ruiz/iu);
  });

  it('detects excluded content in question fields and terms', () => {
    expect(containsExcludedContent('What does the Gospel Reading say?')).toBe(true);
    expect(containsExcludedContent('Which term is described by: "Prepared by Dr. Ruiz"?')).toBe(true);
    expect(containsExcludedContent('What is Figure 3?')).toBe(true);
    expect(containsExcludedContent('What is asked under Questions?')).toBe(true);
    expect(containsExcludedContent('Module 1: Course Title')).toBe(true);
    expect(containsExcludedContent('What is CLO 2?')).toBe(true);
    expect(findExcludedContent('See https://example.com for details')).toContain(
      'references/citations',
    );
    expect(containsExcludedContent('What is a functional requirement?')).toBe(false);
  });

  it('makes the quality harness fail a question with excluded content', () => {
    const question = {
      type: 'multiple_choice',
      prompt: 'What is described in the Gospel Reading?',
      choices: [
        'A devotional reading',
        'A requirements process',
        'A system model',
        'An architecture view',
      ],
      answer: 'A devotional reading',
      source: {
        term: 'Gospel Reading',
        definition: 'A devotional reading',
        topic: 'Reflection',
      },
    };
    const result = findQualityIssues(question);

    expect(result.clean).toBe(false);
    expect(result.issues.map((issue) => issue.code)).toContain('excluded_content');
  });
});
