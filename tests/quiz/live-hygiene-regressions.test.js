// @vitest-environment node

import { describe, expect, it } from 'vitest';
import {
  cleanTopic,
  extractDefinitions,
  extractFacts,
  filterLessonText,
  fixPdfKerning,
  hasUnbalancedDelimiters,
  parseDefinition,
  splitSentences,
  stripQuoteAttribution,
} from '../../src/quiz/extraction/index.js';
import {
  buildFillBlank,
  buildMultipleChoice,
  buildTrueFalse,
  classifyOptionSemantics,
  termWithArticle,
  withinWordLengthBand,
} from '../../src/quiz/builders/index.js';
import { falseStatementFor, statementFor } from '../../src/quiz/builders/statements.js';
import { generateQuiz } from '../../src/quiz/engine/index.js';
import { findQualityIssues } from '../../src/quiz/validation/quality.js';
import { reconstructPdfPage } from '../../src/parsers/pdf-layout.js';

describe('live-testing extraction & hygiene regressions', () => {
  it('filters Gospel Reading, Luke 9:1-6, Enabling Assessment, Self-Assessment, Algorithm Examples, and pseudocode steps', () => {
    const noisySlideDeck = [
      'Opening Prayer',
      'Gospel Reading: Luke 9:1-6 tells the disciples to proclaim the kingdom.',
      'Enabling Assessment: Complete the tracing worksheet by Friday.',
      'Self-Assessment: Rate your understanding of asymptotic complexity.',
      'Algorithm Example 1: W rite an algorithm to add two numbers entered by user.',
      'Algorithm Example 2: Find the largest among three numbers.',
      'Step 1: Start the procedure.',
      'Step 2: Declare variables num1, num2, and sum.',
      'Step 3: Read values num1 and num2 and Assign the result to sum.',
      'ALGORITHM DEFINITION Algorithm is a finite sequence of well-defined instructions to solve a specific problem.',
      'Pseudocode is an informal high-level description of the operating principle of an algorithm.',
      'Flowchart is a diagrammatic representation that illustrates a solution model to a given problem.',
      'Time complexity is the computational amount of time taken by an algorithm to run as a function of input length.',
      'Space complexity is the total amount of memory space required by an algorithm during execution.',
    ].join('\n');

    const filtered = filterLessonText(noisySlideDeck);
    expect(filtered).not.toMatch(/Luke\s+9:1-6|Gospel Reading|Enabling Assessment|Self-Assessment|Declare variables|Read values|Assign the result/iu);

    const defs = extractDefinitions(noisySlideDeck);
    const terms = defs.map((d) => d.term);

    // Deduplicated uppercase slide banner prefix
    expect(terms).toContain('Algorithm');
    expect(terms).not.toContain('ALGORITHM DEFINITION Algorithm');

    // No boilerplate or exercise terms extracted
    for (const bad of [
      'Gospel Reading',
      'Enabling Assessment',
      'Self-Assessment',
      'Algorithm Example 1',
      'Algorithm Example 2',
      'Step 1',
      'Step 2',
      'Step 3',
    ]) {
      expect(terms.some((t) => t.toLowerCase() === bad.toLowerCase())).toBe(false);
    }

    // End-to-end quiz must never contain Bible citations, pseudocode steps, or exercise boilerplate
    const quiz = generateQuiz(noisySlideDeck, { mode: 'mixed', count: 10, seed: 1 });
    const allText = quiz.questions
      .map((q) => [q.prompt, q.answer, ...(q.choices || [])].join(' '))
      .join('\n');
    expect(allText).not.toMatch(/Luke\s+9:1-6|Gospel|Enabling Assessment|Self-Assessment|Step\s+\d+:|Declare variables|W rite/iu);
  });

  it('repairs PDF kerning splits while preserving standalone letters and programming terms', () => {
    expect(fixPdfKerning('W rite an algorithm to sort numbers.')).toBe('Write an algorithm to sort numbers.');
    expect(fixPdfKerning('T his algorithm runs in linear time.')).toBe('This algorithm runs in linear time.');
    expect(fixPdfKerning('C programming uses pointers and X is a variable.')).toBe(
      'C programming uses pointers and X is a variable.',
    );

    const reconstructed = reconstructPdfPage([
      { str: 'W', transform: [1, 0, 0, 12, 10, 100], width: 8, height: 12 },
      { str: 'rite', transform: [1, 0, 0, 12, 20, 100], width: 20, height: 12, hasEOL: true },
    ]);
    expect(reconstructed).toBe('Write');
  });

  it('preserves single-letter initials when splitting sentences and sanitizes trailing quote attributions', () => {
    const sentences = splitSentences(
      'Donald E. Knuth defined computer science clearly. Algorithms are essential in computing.',
    );
    expect(sentences).toEqual([
      'Donald E. Knuth defined computer science clearly.',
      'Algorithms are essential in computing.',
    ]);

    expect(stripQuoteAttribution('the study of algorithms\u201c Donald E')).toBe(
      'the study of algorithms',
    );
    expect(hasUnbalancedDelimiters('using English statements) Step 1: Start')).toBe(true);
    expect(hasUnbalancedDelimiters('the study of algorithms\u201c Donald E')).toBe(true);
    expect(hasUnbalancedDelimiters('a well-defined computational procedure (finite)')).toBe(false);

    // Unbalanced parenthesis statement must be rejected by parseDefinition
    expect(
      parseDefinition('Pseudocode is written using English statements) Step 1: Start.'),
    ).toBeNull();

    // Trailing quote attribution gets cleaned into a valid definition
    const parsed = parseDefinition(
      'Computer science is "the study of algorithms" Donald E. Knuth.',
    );
    expect(parsed).not.toBeNull();
    expect(parsed.term).toBe('Computer science');
    expect(parsed.definition).toBe('the study of algorithms');
  });

  it('enforces semantic and word-length coherence for MCQ distractors', () => {
    expect(classifyOptionSemantics('Derived from the name of Muhammad ibn Musa al-Khwarizmi')).toBe(
      'origin_etymology',
    );
    expect(classifyOptionSemantics('Predicting the resources that the algorithm requires')).toBe(
      'action_gerund_phrase',
    );
    expect(classifyOptionSemantics('a finite sequence of well-defined instructions to solve a problem')).toBe(
      'definition_noun_phrase',
    );
    expect(withinWordLengthBand('a short phrase here', 'a finite sequence of well-defined instructions')).toBe(
      true,
    );

    const mixedPool = [
      {
        term: 'Algorithm',
        definition: 'a finite sequence of well-defined instructions for solving a problem',
        topic: 'Algorithms',
      },
      {
        term: 'Pseudocode',
        definition: 'an informal human-readable description of a computational algorithm',
        topic: 'Algorithms',
      },
      {
        term: 'Flowchart',
        definition: 'a visual diagram showing sequential workflow steps and decisions',
        topic: 'Algorithms',
      },
      {
        term: 'Heuristic',
        definition: 'a practical problem-solving method sufficient for an immediate goal',
        topic: 'Algorithms',
      },
      {
        term: 'Al-Khwarizmi Origin',
        definition: 'Derived from the name of Muhammad ibn Musa al-Khwarizmi',
        topic: 'Algorithms',
      },
      {
        term: 'Resource Prediction',
        definition: 'Predicting the resources that the algorithm requires',
        topic: 'Algorithms',
      },
      {
        term: 'Add Step',
        definition: 'Add num1 and num2 to obtain the total sum',
        topic: 'Algorithms',
      },
    ];

    for (let seed = 0; seed < 15; seed += 1) {
      const q = buildMultipleChoice(mixedPool, { seed, variant: 'definition' });
      if (!q) continue;
      const answerSem = classifyOptionSemantics(q.answer);
      if (answerSem === 'definition_noun_phrase') {
        expect(q.choices.join(' ')).not.toContain('Derived from the name');
        expect(q.choices.join(' ')).not.toContain('Add num1 and num2');
        expect(q.choices.join(' ')).not.toContain('Predicting the resources');
      }
    }
  });

  it('enforces declarative sentences and blocks detached hyphens or colon imperatives in fill_in_blank', () => {
    const badFacts = [
      {
        kind: 'definition',
        term: 'Example',
        definition: 'an algorithm to add two numbers',
        statement: 'Algorithm Example 1: Write an algorithm to add two numbers entered by user.',
        topic: 'Algorithms',
      },
      {
        kind: 'definition',
        term: 'High',
        definition: 'a conceptual abstraction layer',
        statement: 'A high - level analysis examines asymptotic growth rates.',
        topic: 'Algorithms',
      },
    ];
    expect(buildFillBlank(badFacts, { seed: 1 })).toBeNull();

    const goodFacts = [
      {
        kind: 'definition',
        term: 'Pseudocode',
        definition: 'an informal notation for expressing algorithms',
        statement: 'Engineers rely on Pseudocode to describe algorithmic logic before coding.',
        topic: 'Algorithms',
      },
    ];
    const q = buildFillBlank(goodFacts, { seed: 1 });
    expect(q).not.toBeNull();
    expect(q.prompt).toContain('_____');
    expect(q.prompt).not.toMatch(/_____\s*-|-\s*_____/u);
  });

  it('omits ungrammatical "the" before gerunds and uncountable disciplines', () => {
    expect(termWithArticle('computer science')).toBe('Computer Science');
    expect(termWithArticle('analyzing an algorithm')).toBe('Analyzing an Algorithm');
    expect(termWithArticle('software engineering')).toBe('Software Engineering');
    expect(termWithArticle('requirements validation')).toBe('Requirements Validation');
    // Countable multi-word terms still keep natural article
    expect(termWithArticle('cell membrane')).toBe('the cell membrane');
  });

  it('excludes boilerplate items from True/False cross-concept entity pools and flags unbalanced delimiters in quality audit', () => {
    const mixedWithBoilerplate = [
      { term: 'Gospel Reading', definition: 'Luke 9:1-6 scripture passage', topic: 'Intro' },
      { term: 'Enabling Assessment', definition: 'weekly rubric activity', topic: 'Intro' },
      { term: 'Algorithm', definition: 'a finite sequence of well-defined instructions', topic: 'Algorithms' },
      { term: 'Flowchart', definition: 'a visual diagram of algorithmic steps', topic: 'Algorithms' },
    ];

    for (let seed = 0; seed < 10; seed += 1) {
      const tf = buildTrueFalse(mixedWithBoilerplate, { seed, variant: 'false' });
      expect(tf).not.toBeNull();
      expect(tf.prompt).not.toMatch(/Gospel Reading|Luke 9:1-6|Enabling Assessment/iu);
    }

    const qualityResult = findQualityIssues({
      type: 'multiple_choice',
      prompt: 'What is Pseudocode in the context of Algorithms?',
      choices: [
        'Written using English statements) Step 1: Start',
        'A visual diagram of steps',
        'A formal compiled language',
        'A hardware circuit board',
      ],
      answer: 'Written using English statements) Step 1: Start',
    });
    expect(qualityResult.clean).toBe(false);
    expect(qualityResult.issues.map((i) => i.code)).toContain('unbalanced_delimiters');
  });

  it('exits title/cover & outcome skips on single-word headings and generates 30 questions across easy, medium, and hard for Computer Architecture modules', () => {
    const compArchModule = [
      'Module 1: Computer Architecture and Computer Organization',
      'Computer Architecture refers to the attributes of a system visible to a programmer.',
      'Learning Outcomes',
      '- Distinguish computer architecture from computer organization.',
      'Architecture',
      'Instruction Set Architecture defines the machine language interface between software and hardware.',
      'Microarchitecture describes the physical implementation of an instruction set inside a processor.',
      'Computer Organization refers to the operational units and their interconnections.',
      'Control Unit directs the operation of the processor using timing signals.',
      'Arithmetic Logic Unit (ALU) performs arithmetic calculations and logical operations.',
      'Memory',
      'Cache Memory stores frequently accessed instructions and data close to the processor.',
      'Main Memory stores active programs and working data for direct processor access.',
      'Virtual Memory maps logical program addresses to physical memory frames.',
      'Registers are ultra-fast storage locations inside the central processing unit.',
      'Program Counter holds the memory address of the next instruction to fetch.',
      'Instruction Register holds the currently fetched machine instruction during execution.',
      'Pipelining',
      'Pipelining is a technique that overlaps multiple instruction stages to increase throughput.',
      'System Bus connects the processor, memory, and peripheral devices for data transfer.',
      'Clock Cycle is the smallest interval of time governed by the system clock.',
      'Interrupt is a signal that temporarily suspends normal execution for an urgent event.',
      'Direct Memory Access (DMA) transfers blocks of data between peripherals and main memory.',
      'Locality of Reference describes the tendency of a processor to reuse nearby memory locations.',
    ].join('\n');

    const filtered = filterLessonText(compArchModule);
    expect(filtered).toContain('Computer Architecture refers to');
    expect(filtered).toContain('Instruction Set Architecture defines');
    expect(filtered).toContain('Cache Memory stores');
    expect(filtered).toContain('Pipelining is a technique');
    expect(filtered).not.toContain('Distinguish computer architecture');

    for (const difficulty of ['easy', 'medium', 'hard']) {
      const quiz = generateQuiz(compArchModule, {
        mode: 'mixed',
        count: 30,
        difficulty,
        seed: 1,
      });
      expect(quiz.questions).toHaveLength(30);
      const types = new Set(quiz.questions.map((q) => q.type));
      expect(types.has('multiple_choice')).toBe(true);
      expect(types.has('true_false')).toBe(true);
      expect(types.has('identification')).toBe(true);
      expect(types.has('fill_in_blank')).toBe(true);
    }
  }, 15000);

  it('rejects numeric/percentage/colon-list topics, clinical sub-labels, adverb/percentage blanks, and interrogative true/false fragments', () => {
    // Fix 1: Numeric, percentage, and colon-list topics rejected
    expect(cleanTopic('7')).toBe('');
    expect(cleanTopic('98-100%')).toBe('');
    expect(cleanTopic('10-40% carbohydrate: haptoglobin, alpha 1-antitrypsin')).toBe('');
    expect(cleanTopic('Glycoproteins: haptoglobin, alpha 1-antitrypsin')).toBe('');
    expect(cleanTopic('1.3 Plasma Proteins')).toBe('Plasma Proteins');

    // Fix 2: Clinical sub-labels & numeric/percentage terms blocked
    expect(
      parseDefinition(
        'Cause: unknown but usually preceded by children with viral infections who took aspirin.',
      ),
    ).toBeNull();
    expect(parseDefinition('Function: binds free hemoglobin in blood plasma.')).toBeNull();
    expect(
      parseDefinition('98-100% of unconjugated bilirubin is reabsorbed into the plasma.'),
    ).toBeNull();
    expect(parseDefinition('98-100%: percentage of unconjugated bilirubin reabsorbed.')).toBeNull();

    // Fix 3: Fill-in-the-blank never blanks adverbs/stopwords ("often") or percentages ("98-100%")
    const clinicalFactPool = [
      {
        kind: 'definition',
        term: 'Haptoglobin',
        definition: 'a plasma glycoprotein that binds free hemoglobin',
        statement: 'Haptoglobin is a plasma glycoprotein that binds free hemoglobin.',
        topic: 'Plasma Proteins',
      },
      {
        kind: 'fact',
        term: null,
        definition: null,
        statement:
          '10-40% carbohydrate: haptoglobin, alpha 1-antitrypsin, often contain long complex carbohydrate chain.',
        topic: 'Plasma Proteins',
      },
      {
        kind: 'fact',
        term: null,
        definition: null,
        statement: '98-100% of unconjugated bilirubin is reabsorbed into the plasma.',
        topic: 'Bilirubin Metabolism',
      },
    ];
    for (let seed = 0; seed < 15; seed += 1) {
      const fb = buildFillBlank(clinicalFactPool, { seed });
      if (!fb) continue;
      expect(fb.answer.toLowerCase()).not.toBe('often');
      expect(fb.answer).not.toMatch(/\d/u);
    }

    // Fix 4: Interrogative ("what is", "...?") fragments rejected in true/false
    const interrogativePool = [
      {
        term: 'Bilirubin',
        definition: 'what is produced during heme catabolism',
        statement: 'What is bilirubin produced during heme catabolism?',
        topic: 'Bilirubin Metabolism',
      },
      {
        term: 'Albumin',
        definition: 'what is the primary carrier protein in plasma',
        statement: 'Albumin is what is the primary carrier protein in plasma.',
        topic: 'Plasma Proteins',
      },
    ];
    expect(buildTrueFalse(interrogativePool, { seed: 1, variant: 'true' })).toBeNull();
    expect(buildTrueFalse(interrogativePool, { seed: 1, variant: 'false' })).toBeNull();

    // End-to-end clinical lecture snippet check
    const clinicalLecture = [
      'Plasma Proteins and Bilirubin Metabolism',
      '7',
      '98-100% of unconjugated bilirubin is reabsorbed into the plasma.',
      'Cause: unknown but usually preceded by children with viral infections who took aspirin.',
      '10-40% carbohydrate: haptoglobin, alpha 1-antitrypsin, often contain long complex carbohydrate chain.',
      'Haptoglobin is a plasma glycoprotein that binds free hemoglobin released during hemolysis.',
      'Albumin is the most abundant plasma protein that maintains colloidal osmotic pressure.',
      'Ceruloplasmin is a copper-carrying metalloprotein synthesized in the liver.',
      'Transferrin is a beta-globulin glycoprotein responsible for iron transport in blood plasma.',
      'Bilirubin is a yellow tetrapyrrole pigment formed during the catabolism of heme.',
      'Urobilinogen is a colorless compound formed by intestinal bacterial reduction of conjugated bilirubin.',
      'What is conjugated bilirubin?',
    ].join('\n');

    const quiz = generateQuiz(clinicalLecture, {
      mode: 'mixed',
      count: 20,
      difficulty: 'medium',
      seed: 1,
      strictCoreMixed: true,
    });
    expect(quiz.questions.length).toBeGreaterThan(0);

    for (const q of quiz.questions) {
      const topic = String(q.topic ?? '');
      expect(topic).not.toBe('7');
      expect(topic).not.toMatch(/^\d/u);
      expect(topic).not.toContain('10-40% carbohydrate:');

      const answerStr = String(q.answer ?? '').toLowerCase();
      expect(answerStr).not.toBe('cause');
      expect(answerStr).not.toBe('often');
      expect(answerStr).not.toContain('98-100%');

      if (q.type === 'true_false') {
        expect(q.statement).not.toMatch(/\bwhat\s+is\b|\?\s*$/iu);
      }
    }
  });

  it('rejoins split PDF ligatures without false merges and omits "The" before numbered terms', () => {
    expect(
      fixPdfKerning('The pro fi le 2 is monitored with viral load, ALT, and AFP.'),
    ).toBe('The profile 2 is monitored with viral load, ALT, and AFP.');
    expect(
      fixPdfKerning('A de fi nition of ef fi cient of fl ine con fl ict resolution uses di ff erent su ffi cient rules.'),
    ).toBe('A definition of efficient offline conflict resolution uses different sufficient rules.');
    expect(fixPdfKerning('A scu ffl e in the fi le sta ff room.')).toBe(
      'A scuffle in the file staff room.',
    );
    // Avoid false merges across real separate words
    expect(fixPdfKerning('Check end of line and if loop on Wi Fi or sci fi books.')).toBe(
      'Check end of line and if loop on Wi Fi or sci fi books.',
    );

    // Numbered labels must not get a prepended "The"
    expect(termWithArticle('profile 2', { capitalize: true })).toBe('Profile 2');
    expect(termWithArticle('type 1', { capitalize: true })).toBe('Type 1');
    expect(termWithArticle('stage 3', { capitalize: true })).toBe('Stage 3');
    expect(termWithArticle('phase 2', { capitalize: true })).toBe('Phase 2');
    expect(termWithArticle('module 1', { capitalize: true })).toBe('Module 1');

    expect(
      statementFor({
        term: 'profile 2',
        definition: 'monitored with viral load, ALT, and AFP',
      }),
    ).toBe('Profile 2 is monitored with viral load, ALT, and AFP.');

    expect(
      statementFor({
        term: 'profile 2',
        definition: 'monitored with viral load, ALT, and AFP',
        statement: 'The pro fi le 2 is monitored with viral load, ALT, and AFP.',
      }),
    ).toBe('Profile 2 is monitored with viral load, ALT, and AFP.');
  });

  it('rejects verb-led action terms, math-symbol fragments, and verb/preposition bullet topics in ML slides', () => {
    expect(
      parseDefinition(
        'Adds a Penalty: term to the loss function to discourage overly large model parameters.',
      ),
    ).toBeNull();
    expect(
      parseDefinition(
        'Controls Complexity: Balances fitting the training data with keeping the model simple.',
      ),
    ).toBeNull();
    expect(
      parseDefinition('y^ i is a combination of both L1 as well as L2 regularization.'),
    ).toBeNull();

    expect(cleanTopic('Learns noise as patterns')).toBe('');
    expect(cleanTopic('Controls complexity')).toBe('');
    expect(cleanTopic('During underfitting')).toBe('');
    expect(cleanTopic('Regularization Techniques')).toBe('Regularization Techniques');

    const mlSlides = [
      'Regularization Techniques',
      'Learns noise as patterns',
      'During underfitting',
      'Adds a Penalty: term to the loss function to discourage overly large model parameters.',
      'Controls Complexity: Balances fitting the training data with keeping the model simple.',
      'y^ i is a combination of both L1 as well as L2 regularization.',
      'Regularization is a technique that adds a penalty term to the loss function to prevent overfitting.',
      'Overfitting is a modeling error where a model memorizes training noise and generalizes poorly.',
      'Underfitting is a modeling error where a model is too simple to capture underlying data trends.',
      'Lasso is a regularization method that applies an L1 penalty to drive irrelevant weights to zero.',
      'Ridge is a regularization method that applies an L2 squared penalty to shrink model coefficients.',
      'Dropout is a neural network technique that randomly disables neurons during training iterations.',
      'Hyperparameter is an external configuration value chosen prior to model parameter training.',
    ].join('\n');

    const quiz = generateQuiz(mlSlides, {
      mode: 'mixed',
      count: 20,
      difficulty: 'medium',
      seed: 1,
      strictCoreMixed: true,
    });
    expect(quiz.questions.length).toBeGreaterThan(0);

    const blockedAnswers = new Set([
      'adds',
      'controls',
      'adds a penalty',
      'controls complexity',
      'y^ i',
    ]);

    for (const q of quiz.questions) {
      const answerLower = String(q.answer ?? '').trim().toLowerCase();
      expect(blockedAnswers.has(answerLower)).toBe(false);
      expect(q.prompt).not.toMatch(/\by\^\s*i\b/iu);
      expect(q.prompt).not.toContain('Learns noise as patterns');
      expect(q.prompt).not.toContain('During underfitting');
      expect(String(q.topic ?? '')).not.toBe('Learns noise as patterns');
      expect(String(q.topic ?? '')).not.toBe('During underfitting');
      expect(String(q.source?.term ?? '').toLowerCase()).not.toBe('adds a penalty');
      expect(String(q.source?.term ?? '').toLowerCase()).not.toBe('controls complexity');
      expect(String(q.source?.term ?? '').toLowerCase()).not.toBe('y^ i');
    }
  });

  it('generates 30 clean, zero-duplicate multi-angle mixed questions from a noisy ML/clinical slide deck', () => {
    const noisyDeck = [
      'Machine Learning Regularization',
      'Learns noise as patterns',
      'During underfitting',
      'Adds a Penalty: term to the loss function to discourage overly large model parameters.',
      'Controls Complexity: Balances fitting the training data with keeping the model simple.',
      'y^ i is a combination of both L1 as well as L2 regularization.',
      'The pro fi le 2 is monitored with viral load, ALT, and AFP.',
      'Regularization is a technique that adds a penalty term to the loss function to prevent overfitting.',
      'Overfitting is a modeling error where a model memorizes training noise and generalizes poorly.',
      'Underfitting is a modeling error where a model is too simple to capture underlying data trends.',
      'Lasso is a regularization method that applies an L1 penalty to drive irrelevant weights to zero.',
      'Ridge is a regularization method that applies an L2 squared penalty to shrink model coefficients.',
      'Dropout is a neural network technique that randomly disables neurons during training iterations.',
      'Hyperparameter is an external configuration value chosen prior to model parameter training.',
      'Cross-validation is a resampling procedure used to evaluate model generalization on unseen folds.',
      'Variance is the sensitivity of model predictions to fluctuations in the training dataset.',
      'Bias is the systematic error introduced by approximating a complex problem with a simpler model.',
      'Gradient is the vector of partial derivatives guiding iterative parameter updates during optimization.',
      'Normalization is the scaling of numerical input features into a standard consistent range.',
    ].join('\n');

    const quiz = generateQuiz(noisyDeck, {
      mode: 'mixed',
      count: 30,
      difficulty: 'medium',
      seed: 1,
      strictCoreMixed: true,
    });

    expect(quiz.questions).toHaveLength(30);
    const uniquePrompts = new Set(quiz.questions.map((q) => q.prompt.trim().toLowerCase()));
    expect(uniquePrompts.size).toBe(30);

    const types = new Set(quiz.questions.map((q) => q.type));
    expect(types.has('multiple_choice')).toBe(true);
    expect(types.has('true_false')).toBe(true);
    expect(types.has('fill_in_blank')).toBe(true);
    expect(types.has('identification')).toBe(true);

    for (const q of quiz.questions) {
      expect(findQualityIssues(q).clean).toBe(true);
      expect(q.prompt).not.toMatch(/pro fi le|The profile 2|\by\^\s*i\b/iu);
      expect(q.prompt).not.toContain('Learns noise as patterns');
      expect(q.prompt).not.toContain('During underfitting');
      expect(['adds', 'controls', 'y^ i']).not.toContain(String(q.answer ?? '').trim().toLowerCase());
    }
  }, 30000);

  it('prevents broken term + "is" + definition grammar ("is A <noun> <verb>", "is Add", "The model too complex", "A variance")', () => {
    // 1. termWithArticle omits articles on uncountable/abstract terms and adjective fragments
    expect(termWithArticle('variance', { capitalize: true })).toBe('Variance');
    expect(termWithArticle('bias', { capitalize: true })).toBe('Bias');
    expect(termWithArticle('overfitting', { capitalize: true })).toBe('Overfitting');
    expect(termWithArticle('underfitting', { capitalize: true })).toBe('Underfitting');
    expect(termWithArticle('regularization', { capitalize: true })).toBe('Regularization');
    expect(termWithArticle('model too complex', { capitalize: true })).toBe('Model Too Complex');

    // 2. statementFor / falseStatementFor skip finite-verb clauses after "is"
    expect(
      falseStatementFor(
        { term: 'model too complex', definition: 'a symptom of high capacity' },
        { term: 'overfitting', definition: 'A model has too many parameters and memorizes noise' },
      ),
    ).toBeNull();
    expect(
      statementFor({
        term: 'overfitting',
        definition: 'A model memorizes training noise instead of underlying patterns',
      }),
    ).toBeNull();

    // 3. Imperative base-verb definitions convert cleanly to gerunds instead of "is Add/Use/Control..."
    expect(
      falseStatementFor(
        { term: 'variance', definition: 'sensitivity to training fluctuations' },
        { term: 'noise injection', definition: 'Add small amounts of noise to training data' },
      ),
    ).toBe('Variance is adding small amounts of noise to training data.');
    expect(
      falseStatementFor(
        { term: 'bias', definition: 'systematic approximation error' },
        { term: 'regularization', definition: 'Control parameter magnitude to reduce overfitting' },
      ),
    ).toBe('Bias is controlling parameter magnitude to reduce overfitting.');

    // 4. Lowercases leading word after "is" while preserving acronyms (L1, CPU, API, MVC)
    expect(
      statementFor({
        term: 'overfitting',
        definition: 'A modeling error where a model learns noise',
      }),
    ).toBe('Overfitting is a modeling error where a model learns noise.');
    expect(
      statementFor({
        term: 'regularization',
        definition: 'L1 penalty regularization that drives irrelevant weights to zero',
      }),
    ).toBe('Regularization is L1 penalty regularization that drives irrelevant weights to zero.');

    // 5. End-to-end buildTrueFalse never produces broken concatenation grammar across seeds
    const mlDefinitions = [
      {
        term: 'model too complex',
        definition: 'A model has too many parameters and memorizes noise',
        topic: 'Regularization',
      },
      {
        term: 'variance',
        definition: 'sensitivity of predictions to fluctuations in the training set',
        topic: 'Regularization',
      },
      {
        term: 'bias',
        definition: 'systematic error from overly simplistic model assumptions',
        topic: 'Regularization',
      },
      {
        term: 'noise injection',
        definition: 'Add small amounts of noise to training inputs during optimization',
        topic: 'Regularization',
      },
      {
        term: 'regularization',
        definition: 'a penalty method that shrinks model weights to improve generalization',
        topic: 'Regularization',
      },
    ];

    for (let seed = 0; seed < 25; seed += 1) {
      for (const variant of ['true', 'false']) {
        const tf = buildTrueFalse(mlDefinitions, { seed, variant });
        if (!tf) continue;
        expect(tf.prompt).not.toMatch(/\bis\s+A\s+[a-z]+\s+(?:is|are|has|have|can|will|does|memorizes|uses)\b/u);
        expect(tf.prompt).not.toMatch(/\bis\s+(?:Add|Use|Create|Reduce|Increase|Prevent|Control)\b/u);
        expect(tf.prompt).not.toMatch(/\bThe\s+model\s+too\s+complex\b/iu);
        expect(tf.prompt).not.toMatch(/\bA\s+variance\b/iu);
      }
    }
  });
});
