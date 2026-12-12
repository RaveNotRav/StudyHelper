// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import JSZip from 'jszip';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { AppShell } from '../../src/AppShell.jsx';
import { INSPIRATIONAL_QUOTES } from '../../src/components/QuizGeneratingView.jsx';
import { DB_NAME, closeDatabase, openDatabase } from '../../src/db/schema.js';
import { resetOpenRouterGuards } from '../../src/quiz/engine/index.js';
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
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    configure({ asyncUtilTimeout: 6000 });
    resetOpenRouterGuards();
    // Default jsdom UI tests run offline so they exercise deterministic fallback without live API calls
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('offline test environment'));
    cleanup();
    HTMLCanvasElement.prototype.getContext = () => null;
    closeDatabase();
    await deleteDatabase();
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    globalThis.fetch = originalFetch;
    cleanup();
    closeDatabase();
    await deleteDatabase();
  });

  it('uploads a lesson, persists in IndexedDB, generates 30-question quizzes across difficulties, scores all types, and saves history', async () => {
    render(<AppShell />);

    // Verify header and empty library
    expect(screen.getByText('StudyHelper')).toBeInTheDocument();
    expect(screen.getByText('Turn Notes Into Knowledge')).toBeInTheDocument();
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

      if (screen.queryByRole('textbox', { name: 'Identification answer' })) {
        seenTypes.add('identification');
        expect(screen.queryByText(/Hint: 1-word answer/i)).not.toBeInTheDocument();
        expect(screen.getByPlaceholderText('Type your answer...')).toBeInTheDocument();
        fireEvent.change(screen.getByRole('textbox', { name: 'Identification answer' }), {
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
  }, 90000);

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
  }, 30000);

  it('opens any uploaded lesson in the Unified Study Viewer with review-only Pen & Highlighter annotations persisted offline', async () => {
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    zip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
       <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
         <w:body>
           <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Processor Architecture</w:t></w:r></w:p>
           <w:p><w:r><w:t>Control Unit directs processor operations using timing signals.</w:t></w:r></w:p>
           <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Memory Hierarchy</w:t></w:r></w:p>
           <w:p><w:r><w:t>Cache Memory stores frequently accessed instructions near the processor.</w:t></w:r></w:p>
         </w:body>
       </w:document>`,
    );
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const docxFile = new File([bytes], 'Desktop_Study_Notes.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });

    window.localStorage.clear();
    render(<AppShell />);
    expect(await screen.findByText(/No lessons saved yet/i)).toBeInTheDocument();

    // Upload .docx file
    fireEvent.change(screen.getByTestId('file-upload-input'), {
      target: { files: [docxFile] },
    });
    expect(await screen.findByText('Desktop_Study_Notes')).toBeInTheDocument();

    // Open in Unified Study Viewer via Study button
    fireEvent.click(screen.getByRole('button', { name: /Study Desktop_Study_Notes/i }));
    expect(await screen.findByRole('toolbar', { name: /Study Material Review Toolbar/i })).toBeInTheDocument();
    expect(screen.getByText('Study Page 1 of 2')).toBeInTheDocument();
    expect(screen.getByText('Study Page 2 of 2')).toBeInTheDocument();
    expect(screen.getByText('Processor Architecture')).toBeInTheDocument();

    // Default Read/Scroll mode disables pointer events on overlay canvas
    const canvas1 = screen.getByTestId('study-annotation-canvas-1');
    expect(canvas1.style.pointerEvents).toBe('none');

    // Switch to Highlighter & choose Sky Blue, then draw a stroke
    fireEvent.click(screen.getByRole('button', { name: 'Highlighter' }));
    fireEvent.click(screen.getByRole('button', { name: 'Color Sky Blue' }));
    expect(canvas1.style.pointerEvents).toBe('auto');

    fireEvent.pointerDown(canvas1, { clientX: 20, clientY: 30 });
    fireEvent.pointerMove(canvas1, { clientX: 80, clientY: 35 });
    fireEvent.pointerUp(canvas1);

    expect(await screen.findByText('1 annotation')).toBeInTheDocument();

    // Verify offline localStorage persistence
    const storedDocs = await listDocuments();
    const storageKey = `studyhelper:annotations:${storedDocs[0].id}`;
    const saved = JSON.parse(window.localStorage.getItem(storageKey) || '{}');
    expect(saved[1]).toHaveLength(1);
    expect(saved[1][0].tool).toBe('highlighter');
    expect(saved[1][0].color).toBe('#38bdf8');
    expect(saved[1][0].opacity).toBe(0.35);

    // Zoom control clamps cleanly between 50% and 200%
    const zoomInBtn = screen.getByRole('button', { name: 'Zoom in' });
    const zoomOutBtn = screen.getByRole('button', { name: 'Zoom out' });
    fireEvent.click(zoomInBtn);
    expect(screen.getByText('125%')).toBeInTheDocument();
    fireEvent.click(zoomInBtn);
    fireEvent.click(zoomInBtn);
    fireEvent.click(zoomInBtn);
    expect(screen.getByText('200%')).toBeInTheDocument();
    expect(zoomInBtn).toBeDisabled();
    for (let i = 0; i < 6; i += 1) fireEvent.click(zoomOutBtn);
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(zoomOutBtn).toBeDisabled();

    // All 5 color swatches are selectable
    for (const swatch of ['Yellow', 'Emerald', 'Sky Blue', 'Rose', 'Dark Ink']) {
      fireEvent.click(screen.getByRole('button', { name: `Color ${swatch}` }));
    }

    // Undo removes the stroke
    fireEvent.click(screen.getByRole('button', { name: /Undo annotation/i }));
    expect(await screen.findAllByText('Ready for review')).toHaveLength(2);

    // Draw a fast 2-point Pen stroke across canvas and verify Eraser hits the midpoint segment
    canvas1.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 100,
      height: 100,
      right: 100,
      bottom: 100,
      x: 0,
      y: 0,
      toJSON: () => {},
    });
    fireEvent.click(screen.getByRole('button', { name: 'Pen' }));
    fireEvent.pointerDown(canvas1, { clientX: 10, clientY: 50 });
    fireEvent.pointerMove(canvas1, { clientX: 90, clientY: 50 });
    fireEvent.pointerUp(canvas1);
    expect(await screen.findByText('1 annotation')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Eraser' }));
    fireEvent.pointerDown(canvas1, { clientX: 50, clientY: 50 });
    fireEvent.pointerUp(canvas1);
    expect(await screen.findAllByText('Ready for review')).toHaveLength(2);

    // Draw again and verify Clear Annotations + Start Quiz from DocumentViewer
    fireEvent.click(screen.getByRole('button', { name: 'Pen' }));
    fireEvent.pointerDown(canvas1, { clientX: 15, clientY: 15 });
    fireEvent.pointerUp(canvas1);
    expect(await screen.findByText('1 annotation')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Clear Annotations/i }));
    expect(await screen.findAllByText('Ready for review')).toHaveLength(2);

    // Re-add one stroke before leaving to verify cascade delete cleans localStorage + binary blob
    fireEvent.pointerDown(canvas1, { clientX: 10, clientY: 10 });
    fireEvent.pointerUp(canvas1);
    expect(await screen.findByText('1 annotation')).toBeInTheDocument();

    // Launch Start Quiz directly from DocumentViewer toolbar
    fireEvent.click(screen.getByRole('button', { name: /Start Quiz/i }));
    expect(screen.getByRole('dialog', { name: /Configure Quiz/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

    fireEvent.click(screen.getByRole('button', { name: /Back to Library/i }));

    // Upload a second lesson (.txt) and verify multi-select Start Quiz (2 selected)
    const secondTxt = new File(
      ['Cache Memory stores frequently accessed instructions near the CPU.'],
      'Cache_Notes.txt',
      { type: 'text/plain' },
    );
    fireEvent.change(screen.getByTestId('file-upload-input'), {
      target: { files: [secondTxt] },
    });
    expect(await screen.findByText('Cache_Notes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Select Desktop_Study_Notes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select Cache_Notes' }));
    expect(screen.getByRole('button', { name: /Start Quiz \(2 selected\)/i })).toBeInTheDocument();

    // Verify cascade delete removes document, files-store entry in IndexedDB, and localStorage annotations
    const docId = storedDocs[0].id;
    const readFileRecord = async (id) => {
      const db = await openDatabase();
      return new Promise((resolve, reject) => {
        const req = db.transaction('files', 'readonly').objectStore('files').get(id);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error);
      });
    };
    expect(await readFileRecord(docId)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Delete Desktop_Study_Notes/i }));
    await waitFor(async () => {
      expect(await readFileRecord(docId)).toBeNull();
    });
    expect(window.localStorage.getItem(storageKey)).toBeNull();

    // Clean up second doc
    fireEvent.click(screen.getByRole('button', { name: /Delete Cache_Notes/i }));
    expect(await screen.findByText(/No lessons saved yet/i)).toBeInTheDocument();
  }, 30000);

  it('preserves selected question count (10 / custom 5) when switching to Identification or other single modes without inflating count', async () => {
    const idRichLesson = [
      'Systems Engineering Glossary',
      'Encapsulation is the bundling of data with the methods that operate on that data.',
      'Polymorphism is the provision of a single interface to entities of different types.',
      'Inheritance is a mechanism where a new class derives properties from an existing class.',
      'Abstraction is the process of hiding implementation details while exposing essential features.',
      'Modularity is the degree to which system components may be separated and recombined.',
      'Cohesion is a measure of how strongly related responsibilities inside a module are.',
      'Coupling is the degree of interdependence between separate software modules.',
      'Pipelining is a processor technique that overlaps multiple instruction execution stages.',
      'Caching is the storage of frequently accessed data in fast temporary memory.',
      'Virtualization is the creation of virtual versions of physical hardware resources.',
      'Concurrency is the ability of a system to handle multiple tasks overlapping in time.',
      'Parallelism is the simultaneous execution of multiple computations on separate cores.',
      'Deadlock is a state where competing processes wait indefinitely for held resources.',
      'Semaphore is a synchronization variable used to control access to shared resources.',
      'Mutex is a mutual exclusion lock ensuring only one thread accesses critical data.',
      'Scheduler is the operating system component that assigns processor time to processes.',
      'Kernel is the core component of an operating system managing hardware resources.',
      'Compiler is a program that translates high-level source code into machine code.',
      'Interpreter is a program that executes high-level instructions directly without compilation.',
      'Linker is a utility that combines compiled object files into an executable program.',
    ].join('\n');

    render(<AppShell />);
    expect(await screen.findByText(/No lessons saved yet/i)).toBeInTheDocument();

    const fileInput = screen.getByTestId('file-upload-input');
    const file = new File([idRichLesson], 'Systems_Glossary.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(await screen.findByText('Systems_Glossary')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Start Quiz/i }));
    expect(screen.getByRole('dialog', { name: /Configure Quiz/i })).toBeInTheDocument();

    // Select 10 in Mixed mode, then switch to 1-Word Identification (availableCount >= 16, < 30)
    fireEvent.click(screen.getByRole('button', { name: '10' }));
    const customInput = screen.getByLabelText('Custom');
    expect(Number(customInput.value)).toBe(10);

    fireEvent.click(screen.getByRole('button', { name: '1-Word Identification' }));
    // Available identification count is > 10 (e.g. 16-20), yet selected count MUST remain 10
    expect(Number(customInput.getAttribute('max'))).toBeGreaterThanOrEqual(16);
    expect(Number(customInput.value)).toBe(10);

    fireEvent.click(screen.getByRole('button', { name: /Generate Quiz/i }));
    expect(await screen.findByText(/Question 1 of 10/i)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Identification answer' })).toBeInTheDocument();

    // Exit, test custom count 5 across Multiple Choice and Hard difficulty
    fireEvent.click(screen.getByRole('button', { name: /Exit Quiz/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Start Quiz/i }));
    const customInput2 = screen.getByLabelText('Custom');
    fireEvent.change(customInput2, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Multiple Choice' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hard' }));
    expect(Number(customInput2.value)).toBe(5);

    fireEvent.click(screen.getByRole('button', { name: /Generate Quiz/i }));
    expect(await screen.findByText(/Question 1 of 5/i)).toBeInTheDocument();
  }, 30000);

  it('uses built-in OpenRouter AI when online and falls back seamlessly on 429 rate-limit', async () => {
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'test-ui-primary-key');
    let resolveFetch;
    globalThis.fetch = vi.fn().mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );

    render(<AppShell />);
    expect(await screen.findByText(/No lessons saved yet/i)).toBeInTheDocument();

    const notes = [
      'Computer Architecture',
      'Cache Memory stores frequently accessed instructions near the processor.',
      'Pipelining overlaps instruction stages to improve processor throughput.',
      'Registers are ultra-fast storage locations inside the processor core.',
    ].join('\n');
    const file = new File([notes], 'AI_Arch_Notes.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByTestId('file-upload-input'), { target: { files: [file] } });
    expect(await screen.findByText('AI_Arch_Notes')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Start Quiz/i }));
    expect(screen.getByRole('dialog', { name: /Configure Quiz/i })).toBeInTheDocument();
    const customInput = screen.getByLabelText('Custom');
    fireEvent.change(customInput, { target: { value: '2' } });

    fireEvent.click(screen.getByRole('button', { name: /Generate Quiz/i }));

    // Dedicated waiting screen appears immediately with centered spinner + inspirational quote
    expect(INSPIRATIONAL_QUOTES).toHaveLength(20);
    expect(screen.queryByRole('dialog', { name: /Configure Quiz/i })).not.toBeInTheDocument();
    expect(await screen.findByTestId('quiz-generating-view')).toBeInTheDocument();
    const spinnerWell = screen.getByTestId('quiz-generating-spinner');
    expect(spinnerWell).toBeInTheDocument();
    expect(spinnerWell.querySelector('.conic-sweep-spinner')).not.toBeNull();
    expect(screen.getByText(/Crafting your quiz questions.../i)).toBeInTheDocument();
    expect(screen.getByText(/Powered by AI/i)).toBeInTheDocument();

    const quoteRegion = screen.getByRole('status');
    expect(
      INSPIRATIONAL_QUOTES.some((q) => quoteRegion.textContent?.includes(q.text)),
    ).toBe(true);

    resolveFetch({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                questions: [
                  {
                    type: 'true_false',
                    prompt: 'Cache Memory stores frequently accessed instructions close to the processor.',
                    answer: true,
                    topic: 'Computer Architecture',
                  },
                  {
                    type: 'identification',
                    prompt: 'What technique overlaps multiple instruction stages to boost throughput?',
                    answer: 'Pipelining',
                    topic: 'Computer Architecture',
                  },
                ],
              }),
            },
          },
        ],
      }),
    });

    expect(await screen.findByText(/Question 1 of 2/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Cache Memory stores frequently accessed instructions close to the processor/i),
    ).toBeInTheDocument();

    // Now simulate 429 rate limit -> must fall back automatically to deterministic quiz
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ error: 'rate limited' }),
    });
    fireEvent.click(screen.getByRole('button', { name: /Exit Quiz/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Start Quiz/i }));
    fireEvent.change(screen.getByLabelText('Custom'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Quiz/i }));
    expect(await screen.findByText(/Question 1 of 2/i)).toBeInTheDocument();
  }, 30000);

  it('renders structured .docx tables/bullets in DocumentViewer and collapses the sticky toolbar on phone viewports', async () => {
    const originalInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 390,
    });

    try {
      const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
        <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
          <w:body>
            <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Operating Systems</w:t></w:r></w:p>
            <w:p>
              <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>
              <w:r><w:t>Kernel manages CPU scheduling and virtual memory</w:t></w:r>
            </w:p>
            <w:tbl>
              <w:tr>
                <w:tc><w:p><w:r><w:t>Component</w:t></w:r></w:p></w:tc>
                <w:tc><w:p><w:r><w:t>Role</w:t></w:r></w:p></w:tc>
              </w:tr>
              <w:tr>
                <w:tc><w:p><w:r><w:t>Scheduler</w:t></w:r></w:p></w:tc>
                <w:tc><w:p><w:r><w:t>Assigns CPU time slices</w:t></w:r></w:p></w:tc>
              </w:tr>
            </w:tbl>
          </w:body>
        </w:document>`;

      const zip = new JSZip();
      zip.file('word/document.xml', xml);
      const docxBytes = await zip.generateAsync({ type: 'uint8array' });
      const docxFile = new File([docxBytes], 'OS_Guide.docx', {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });

      render(<AppShell />);
      expect(await screen.findByText(/No lessons saved yet/i)).toBeInTheDocument();

      fireEvent.change(screen.getByTestId('file-upload-input'), { target: { files: [docxFile] } });
      expect(await screen.findByText('OS_Guide')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Study/i }));

      // Structured .docx heading, bullet list item, and HTML table render cleanly
      expect(await screen.findByText('Operating Systems')).toBeInTheDocument();
      expect(screen.getByText(/• Kernel manages CPU scheduling and virtual memory/i)).toBeInTheDocument();
      expect(screen.getByRole('table')).toBeInTheDocument();
      expect(screen.getByText('Scheduler')).toBeInTheDocument();
      expect(screen.getByText('Assigns CPU time slices')).toBeInTheDocument();

      // Mobile (< 768px) toolbar starts collapsed with a single compact top bar
      const toggleBtn = screen.getByTestId('toggle-study-tools');
      expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('button', { name: /^Pen$/i })).not.toBeInTheDocument();

      // Expanding reveals annotation and zoom tools, and clicking again collapses cleanly
      fireEvent.click(toggleBtn);
      expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByRole('button', { name: /^Pen$/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Zoom in/i })).toBeInTheDocument();

      fireEvent.click(toggleBtn);
      expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('button', { name: /^Pen$/i })).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: originalInnerWidth,
      });
    }
  }, 20000);
});
