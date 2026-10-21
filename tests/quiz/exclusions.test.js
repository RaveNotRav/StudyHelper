// @vitest-environment node

import { describe, expect, it } from 'vitest';
import {
  auditLessonText,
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

  it('does not treat lesson sentences as excluded section headings', () => {
    const text = [
      'Requirements Engineering',
      'They rely on alternative methods that better fit their workflow.',
      'activities.',
      'Example: Air traffic controllers adjust their strategies.',
      'sources. It retrieves, stores, updates, and deletes data.',
      'question or a requirements proposal, or by working together on a prototype',
      'system.',
      '2030',
    ].join('\n');
    const filtered = filterLessonText(text);

    expect(filtered).toContain('activities.');
    expect(filtered).toContain('sources. It retrieves');
    expect(filtered).toContain('question or a requirements proposal');
    expect(filtered).toContain('2030');
  });

  it('ends an outcomes section at the split Learning Content heading', () => {
    const filtered = filterLessonText(
      [
        'Learning Objectives',
        'By the end of this lesson, the students',
        '01 — Define architectural design.',
        'Learning',
        'Content',
        'Architectural design is the critical link between design and requirements.',
      ].join('\n'),
    );

    expect(filtered).toContain('Learning\nContent');
    expect(filtered).toContain('Architectural design is the critical link');
    expect(filtered).not.toContain('01 — Define');
  });

  it('keeps citation lines inside a references section', () => {
    const filtered = filterLessonText(
      [
        'References',
        'Atlee, Proc. Conf. on Future of Software Engineering, IEEE Computer Society.',
        'Mastering the Requirements Process, 3rd ed. Addison-Wesley.',
        'Requirements Engineering',
        'Stakeholders describe the services the system must provide.',
      ].join('\n'),
    );

    expect(filtered).toContain('Requirements Engineering');
    expect(filtered).toContain('Stakeholders describe the services');
    expect(filtered).not.toMatch(/Atlee|Mastering the Requirements/iu);
  });

  it('audits categories and does not classify an inline year as a header', () => {
    const audit = auditLessonText(
      [
        'Prepared by: Dr. Ana Ruiz',
        'Figure 2. A system model',
        '1.5. REFERENCES:',
        'Atlee, Proc. Conf. 2007.',
        'Requirements Engineering',
        'Published in 2030.',
      ].join('\n'),
    );

    expect(audit.lines).toContainEqual({
      category: 'presenter',
      line: 1,
      text: 'Prepared by: Dr. Ana Ruiz',
    });
    expect(audit.lines).toContainEqual({
      category: 'captions',
      line: 2,
      text: 'Figure 2. A system model',
    });
    expect(audit.sections).toContainEqual(
      expect.objectContaining({ category: 'references', heading: '1.5. REFERENCES:' }),
    );
    expect(audit.lines.some((line) => line.text === 'Published in 2030.')).toBe(false);
  });

  it('detects excluded content in question fields and terms', () => {
    expect(containsExcludedContent('What does the Gospel Reading say?')).toBe(true);
    expect(containsExcludedContent('Which term is described by: "Prepared by Dr. Ruiz"?')).toBe(true);
    expect(containsExcludedContent('What is Figure 3?')).toBe(true);
    expect(containsExcludedContent('Questions?')).toBe(true);
    expect(containsExcludedContent('What are If the Answer to Any of These Questions?')).toBe(false);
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
