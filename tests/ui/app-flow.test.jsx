// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { AppShell } from '../../src/AppShell.jsx';
import { DB_NAME, closeDatabase } from '../../src/db/schema.js';
import { listDocuments } from '../../src/db/documents.js';
import { listQuizResults } from '../../src/db/quizzes.js';

const LESSON_TEXT = `
Software Engineering Fundamentals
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
Encapsulation is the bundling of data with the methods that operate on that data.
Polymorphism is the provision of a single interface to entities of different types.
Inheritance is a mechanism where a new class derives properties from an existing class.
Abstraction is the process of hiding implementation details while exposing essential features.
Modularity is the degree to which a system's components may be separated and recombined.
Cohesion is a measure of how strongly related the responsibilities of a single module are.
Coupling is the degree of interdependence between software modules.
Refactoring is the process of restructuring existing code without changing its external behavior.
Regression testing is re-running functional and non-functional tests to ensure previously developed software still performs after a change.

System Performance and Capacity Planning
Calculation formulas:
Availability = MTBF / (MTBF + MTTR)
Throughput = Requests / Time
Speed = Distance / Time
Given a quantitative benchmark, calculate the exact performance indicators.
`;

function deleteDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

describe('AppShell UI & IndexedDB integration flow', () => {
  beforeEach(async () => {
    closeDatabase();
    await deleteDatabase();
  });

  afterEach(async () => {
    cleanup();
    closeDatabase();
    await deleteDatabase();
  });

  it('uploads a lesson, persists in IndexedDB, generates 30-question quizzes across difficulties, scores all types, and saves history', async () => {
    render(<AppShell />);

    // Verify header and empty library
    expect(screen.getByText('StudyHelper')).toBeInTheDocument();
    expect(screen.getByText('Offline Personal Learning Suite')).toBeInTheDocument();
    expect(await screen.findByText(/No lessons saved yet/i)).toBeInTheDocument();

    // Toggle theme
    const themeBtn = screen.getByRole('button', { name: /Switch to dark theme/i });
    fireEvent.click(themeBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    // Upload TXT lesson file
    const fileInput = screen.getByTestId('file-upload-input');
    const file = new File([LESSON_TEXT], 'Engineering_And_Performance.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    // Wait for saved document card & Math badge
    expect(await screen.findByText('Engineering_And_Performance')).toBeInTheDocument();
    expect(screen.getByText(/Math \/ Formulas/i)).toBeInTheDocument();
    expect(screen.getByText('1 Saved File')).toBeInTheDocument();

    const storedDocs = await listDocuments();
    expect(storedDocs).toHaveLength(1);
    expect(storedDocs[0].hasMath).toBe(true);

    // Open Quiz Config Modal for Easy, Medium, Hard checks
    fireEvent.click(screen.getByRole('button', { name: /Start Quiz/i }));
    expect(screen.getByRole('dialog', { name: /Configure Quiz/i })).toBeInTheDocument();

    // Test generating 30-question quiz on Easy, then returning to Library, then Hard, then Medium
    for (const diffLabel of ['Easy', 'Hard', 'Medium']) {
      fireEvent.click(screen.getByRole('button', { name: diffLabel }));
      fireEvent.click(screen.getByRole('button', { name: /Generate Quiz/i }));

      expect(await screen.findByText(/Question 1 of 30/i)).toBeInTheDocument();

      if (diffLabel !== 'Medium') {
        fireEvent.click(screen.getByRole('button', { name: /Exit Quiz/i }));
        fireEvent.click(await screen.findByRole('button', { name: /Start Quiz/i }));
      }
    }

    // Walk through all 30 questions on Medium, answering every type encountered
    const seenTypes = new Set();
    for (let i = 0; i < 30; i += 1) {
      expect(screen.getByText(new RegExp(`Question ${i + 1} of 30`, 'i'))).toBeInTheDocument();

      if (screen.queryByPlaceholderText(/Type your 1-word answer/i)) {
        seenTypes.add('identification');
        expect(screen.getByText(/Hint: 1-word answer/i)).toBeInTheDocument();
        fireEvent.change(screen.getByPlaceholderText(/Type your 1-word answer/i), {
          target: { value: 'MVC' },
        });
      } else if (screen.queryByPlaceholderText(/Type the missing word/i)) {
        seenTypes.add('fill_in_blank');
        fireEvent.change(screen.getByPlaceholderText(/Type the missing word/i), {
          target: { value: 'validation' },
        });
      } else if (screen.queryByPlaceholderText(/Enter calculated result/i)) {
        seenTypes.add('problem_solving');
        fireEvent.change(screen.getByPlaceholderText(/Enter calculated result/i), {
          target: { value: '0.5' },
        });
      } else if (screen.queryByRole('button', { name: 'True' })) {
        seenTypes.add('true_false');
        fireEvent.click(screen.getByRole('button', { name: 'True' }));
      } else {
        seenTypes.add('multiple_choice');
        const choiceButtons = screen.getAllByRole('button').filter((btn) =>
          /^[A-D]/.test(btn.textContent?.trim() || ''),
        );
        expect(choiceButtons.length).toBe(4);
        fireEvent.click(choiceButtons[0]);
      }

      if (i < 29) {
        fireEvent.click(screen.getByRole('button', { name: /Next/i }));
      } else {
        fireEvent.click(screen.getByRole('button', { name: /Submit Quiz/i }));
      }
    }

    // All 5 question types should appear in a quantitative mixed quiz
    expect(seenTypes.has('multiple_choice')).toBe(true);
    expect(seenTypes.has('true_false')).toBe(true);
    expect(seenTypes.has('identification')).toBe(true);
    expect(seenTypes.has('fill_in_blank')).toBe(true);
    expect(seenTypes.has('problem_solving')).toBe(true);

    // Verify Results screen
    expect(await screen.findByText(/% Score/i)).toBeInTheDocument();
    expect(screen.getByText(/Breakdown by Question Type/i)).toBeInTheDocument();
    expect(screen.getByText(/Question Review/i)).toBeInTheDocument();

    // Verify Quiz History persisted in IndexedDB and displayed in History view
    await waitFor(async () => {
      const savedResults = await listQuizResults();
      expect(savedResults).toHaveLength(1);
      expect(savedResults[0].maxScore).toBe(30);
      expect(savedResults[0].difficulty).toBe('medium');
    });

    fireEvent.click(screen.getByRole('button', { name: /History/i }));
    expect(await screen.findByText(/Quiz History \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText('Engineering_And_Performance')).toBeInTheDocument();

    // Cascade delete from Library
    fireEvent.click(screen.getByRole('button', { name: /Library/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Delete Engineering_And_Performance/i }));
    expect(await screen.findByText(/No lessons saved yet/i)).toBeInTheDocument();
    expect(await listDocuments()).toHaveLength(0);
    expect(await listQuizResults()).toHaveLength(0);
  }, 45000);

  it('clamps question count to available questions on concise modules and avoids silent count mismatch', async () => {
    const conciseText = [
      'Computer Architecture and Computer Organization are two key concepts in computer science.',
      'Computer Architecture refers to the attributes of a system visible to a programmer.',
      'Computer Organization refers to the operational units and their interconnections.',
      'Memory stores data and instructions for the processor.',
    ].join('\n');

    render(<AppShell />);
    expect(await screen.findByText(/No lessons saved yet/i)).toBeInTheDocument();

    const fileInput = screen.getByTestId('file-upload-input');
    const file = new File([conciseText], 'Concise_Architecture.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(await screen.findByText('Concise_Architecture')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Start Quiz/i }));
    expect(screen.getByRole('dialog', { name: /Configure Quiz/i })).toBeInTheDocument();

    // Should show concise-module cap badge and disable 20/30 presets
    const badge = await screen.findByText(/unique questions available for this lesson/i);
    const match = badge.textContent?.match(/Up to (\d+) unique questions/i);
    expect(match).not.toBeNull();
    const available = Number(match[1]);
    expect(available).toBeGreaterThanOrEqual(4);
    expect(available).toBeLessThan(30);

    expect(screen.getByRole('button', { name: '30' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '20' })).toBeDisabled();

    const customInput = screen.getByLabelText('Custom');
    expect(customInput).toHaveAttribute('max', String(available));
    expect(Number(customInput.value)).toBe(available);

    // Generating quiz must match the exact clamped count in QuizRunner
    fireEvent.click(screen.getByRole('button', { name: /Generate Quiz/i }));
    expect(await screen.findByText(new RegExp(`Question 1 of ${available}`, 'i'))).toBeInTheDocument();
  }, 15000);
});
