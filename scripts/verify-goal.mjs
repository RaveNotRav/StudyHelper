/**
 * Automated Verification Gate for StudyHelper Goal Contract.
 * Programmatically enforces all 6 Hard Exit Criteria.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const fixtureDir = path.join(root, 'tests/fixtures/real');
const importLocal = (relativePath) =>
  import(pathToFileURL(path.join(root, relativePath)).href);

const { parseFile } = await importLocal('src/parsers/index.js');
const { generateQuiz } = await importLocal('src/quiz/engine/index.js');
const { findQualityIssues } = await importLocal('src/quiz/validation/quality.js');
const { compareAnswers, scoreQuestion } = await importLocal('src/quiz/scoring/index.js');
const { detectQuantitativeLesson, extractMathFormulas } = await importLocal('src/quiz/extraction/index.js');
const { buildProblemSolving } = await importLocal('src/quiz/builders/index.js');

const MIME = {
  pdf: 'application/pdf',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

async function readFixture(name) {
  const bytes = await fs.readFile(path.join(fixtureDir, name));
  const extension = path.extname(name).slice(1).toLowerCase();
  return new File([bytes], name, { type: MIME[extension] || '' });
}

const deficits = [];
const passes = [];

function assert(condition, ruleId, message, details = {}) {
  if (!condition) {
    deficits.push({ ruleId, message, details });
  } else {
    passes.push({ ruleId, message });
  }
}

console.log('='.repeat(70));
console.log('STARTING AUTOMATED VERIFICATION: STUDYHELPER GOAL CONTRACT');
console.log('='.repeat(70));

// ---------------------------------------------------------------------------
// Criterion 1: Lightweight & Purely Deterministic (No AI/ML Bloat)
// ---------------------------------------------------------------------------
console.log('\n[Gate 1] Checking Lightweight & Deterministic Architecture...');
const pkgRaw = await fs.readFile(path.join(root, 'package.json'), 'utf8');
const pkg = JSON.parse(pkgRaw);
const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };

const FORBIDDEN_AI_PACKAGES = [
  'llama',
  'node-llama-cpp',
  'openai',
  'anthropic',
  '@google/generative-ai',
  'langchain',
  'transformers',
  'onnxruntime-node',
  'tensorflow',
  '@tensorflow/tfjs',
  'torch',
];

for (const dep of Object.keys(allDeps)) {
  const isForbidden = FORBIDDEN_AI_PACKAGES.some((f) => dep.toLowerCase().includes(f));
  assert(!isForbidden, 'CRITERION_1_NO_AI_PACKAGES', `Forbidden AI/ML dependency detected: ${dep}`);
}
assert(Boolean(allDeps.mathjs), 'CRITERION_1_MATHJS_INSTALLED', 'mathjs must be installed for deterministic calculations');

// Check no eval() in src/
async function scanNoEval(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'vendor') {
        await scanNoEval(full);
      }
    } else if (entry.name.endsWith('.js') || entry.name.endsWith('.jsx')) {
      const content = await fs.readFile(full, 'utf8');
      const hasDirectEval = /\beval\s*\(/u.test(content);
      assert(!hasDirectEval, 'CRITERION_1_NO_EVAL', `Direct eval() found in ${path.relative(root, full)}`);
    }
  }
}
await scanNoEval(path.join(root, 'src'));

// ---------------------------------------------------------------------------
// Criterion 2, 3, 4, 6: Real Fixture Quiz Generation & Quality Audit
// ---------------------------------------------------------------------------
console.log('\n[Gate 2, 3, 4, 6] Evaluating Real Fixtures Across Difficulties...');
const realFiles = (await fs.readdir(fixtureDir))
  .filter((f) => /\.(pdf|pptx)$/i.test(f))
  .sort((a, b) => a.localeCompare(b));

assert(realFiles.length >= 5, 'FIXTURES_PRESENT', `Expected at least 5 real fixtures, found ${realFiles.length}`);

const DIFFICULTIES = ['easy', 'medium', 'hard'];
const ALLOWED_CORE_TYPES = new Set([
  'multiple_choice',
  'identification',
  'fill_in_blank',
  'true_false',
  'problem_solving',
]);

let totalCleanQuestions = 0;
let totalAuditedQuestions = 0;
let shortPromptCount = 0;
let answerLeakCount = 0;
let naiveNegationCount = 0;

for (const fileName of realFiles) {
  const fileBlob = await readFixture(fileName);
  const parsed = await parseFile(fileBlob);
  const isQuantitative = detectQuantitativeLesson(parsed.parsedText);

  // Pure conceptual lessons must yield 0 problem-solving items
  assert(
    !isQuantitative,
    'CRITERION_2_CONCEPTUAL_FIXTURE',
    `${fileName} is conceptual and should not be flagged as quantitative`
  );

  for (const difficulty of DIFFICULTIES) {
    const quiz = generateQuiz(parsed, { count: 30, mode: 'mixed', difficulty, seed: 1 });

    // Hard Exit Criterion 2: Exactly 30 valid questions
    assert(
      quiz.questions.length === 30,
      'CRITERION_2_EXACT_30_QUESTIONS',
      `${fileName} [${difficulty}] returned ${quiz.questions.length} questions (expected exactly 30)`,
      { fileName, difficulty, returned: quiz.questions.length }
    );

    const typeCounts = new Map();
    for (const q of quiz.questions) {
      typeCounts.set(q.type, (typeCounts.get(q.type) || 0) + 1);

      // No question types outside the 5 allowed
      assert(
        ALLOWED_CORE_TYPES.has(q.type),
        'CRITERION_2_ALLOWED_TYPES',
        `Disallowed question type ${q.type} in ${fileName} [${difficulty}]`
      );

      // Pure conceptual lessons MUST produce 0 problem-solving items
      if (!isQuantitative) {
        assert(
          q.type !== 'problem_solving',
          'CRITERION_2_ZERO_PROBLEM_SOLVING_ON_CONCEPTUAL',
          `Conceptual file ${fileName} produced a problem_solving question`
        );
      }

      // Hard Exit Criterion 3: Strict 1-Word Identification Rule
      if (q.type === 'identification') {
        const canonical = String(q.answer || '').trim();
        const wordTokens = canonical.split(/\s+/u);
        assert(
          wordTokens.length === 1 && !canonical.includes('/') && !canonical.includes('\\'),
          'CRITERION_3_STRICT_1_WORD_ID',
          `Identification answer "${canonical}" in ${fileName} [${difficulty}] is not strictly 1 word`,
          { prompt: q.prompt, answer: canonical }
        );
      }

      // Hard Exit Criterion 6: Check multiple-choice has 4 distinct options
      if (q.type === 'multiple_choice') {
        assert(
          Array.isArray(q.choices) && q.choices.length === 4,
          'CRITERION_6_MCQ_4_CHOICES',
          `MCQ prompt "${q.prompt.slice(0, 40)}..." in ${fileName} does not have exactly 4 choices`
        );
        const uniqueChoices = new Set(q.choices.map((c) => (typeof c === 'object' ? c.text : c).trim().toLowerCase()));
        assert(
          uniqueChoices.size === 4,
          'CRITERION_6_MCQ_DISTINCT_CHOICES',
          `MCQ prompt "${q.prompt.slice(0, 40)}..." has duplicate choices`
        );
      }

      // Hard Exit Criterion 6: False T/F must not use naive "not" insertion
      if (q.type === 'true_false' && q.answer === false) {
        if (q.falseVariant === 'negation') {
          naiveNegationCount += 1;
          assert(
            false,
            'CRITERION_6_NO_NAIVE_NEGATION',
            `False T/F statement uses naive negation in ${fileName}`
          );
        }
      }

      // Quality checks (short_prompt, leaks, excluded content)
      const quality = findQualityIssues(q);
      totalAuditedQuestions += 1;
      if (quality.clean) {
        totalCleanQuestions += 1;
      } else {
        for (const issue of quality.issues) {
          if (issue.code === 'short_prompt') shortPromptCount += 1;
          if (issue.code === 'answer_leak') answerLeakCount += 1;
        }
      }

      // Word count of prompt must be >= 8 words
      const promptWords = q.prompt.trim().split(/\s+/u).length;
      assert(
        promptWords >= 8,
        'CRITERION_6_PROMPT_MIN_8_WORDS',
        `Prompt in ${fileName} [${q.type}] has ${promptWords} words (< 8 words): "${q.prompt}"`
      );
    }

    // Balanced mix of all 4 core types
    const coreTypes = ['multiple_choice', 'identification', 'fill_in_blank', 'true_false'];
    for (const coreType of coreTypes) {
      const countForType = typeCounts.get(coreType) || 0;
      assert(
        countForType >= 3,
        'CRITERION_2_BALANCED_CORE_TYPES',
        `${fileName} [${difficulty}] lacks balanced representation for ${coreType} (${countForType} questions)`,
        { fileName, difficulty, coreType, countForType }
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Criterion 5: Strictly Lesson-Grounded Answer Checking & Math Tolerance
// ---------------------------------------------------------------------------
console.log('\n[Gate 5] Testing Lesson-Grounded Scoring & Math Evaluations...');

// Conceptual lesson-grounded scoring check
const sampleQ = {
  type: 'identification',
  answer: 'Validation',
  acceptedAnswers: ['Validation', 'validation'],
  source: { term: 'Validation', definition: 'checking user needs', topic: 'Requirements' },
};
const correctScore = scoreQuestion(sampleQ, 'Validation');
assert(correctScore.correct === true, 'CRITERION_5_CONCEPTUAL_MATCH', 'Exact canonical answer should be correct');

const ungroundedScore = scoreQuestion(sampleQ, 'Verification and unrelated engineering process');
assert(ungroundedScore.correct === false, 'CRITERION_5_UNGROUNDED_REJECTED', 'Ungrounded external terms must be rejected');

// Math / Problem-Solving evaluations via mathjs
const mockFormula = [
  {
    name: 'Throughput',
    formula: 'Throughput = Requests / Time',
    targetVariable: 'Throughput',
    expression: 'Requests / Time',
    variables: ['Requests', 'Time'],
    statement: 'Throughput = Requests / Time',
    topic: 'Performance',
  },
];

const easyProb = buildProblemSolving(mockFormula, { seed: 42, difficulty: 'easy' });
assert(Boolean(easyProb), 'CRITERION_4_PROBLEM_SOLVING_EASY', 'Failed to generate easy problem-solving question');
assert(easyProb.prompt.split(/\s+/u).length >= 8, 'CRITERION_6_MATH_PROMPT_LENGTH', 'Math prompt must be >= 8 words');

const medProb = buildProblemSolving(mockFormula, { seed: 42, difficulty: 'medium' });
assert(Boolean(medProb), 'CRITERION_4_PROBLEM_SOLVING_MED', 'Failed to generate medium problem-solving question');

const hardProb = buildProblemSolving(mockFormula, { seed: 42, difficulty: 'hard' });
assert(Boolean(hardProb), 'CRITERION_4_PROBLEM_SOLVING_HARD', 'Failed to generate hard reverse problem-solving question');

// Numeric tolerance evaluations
// Easy tolerance ±2%
const easyExpected = '100';
assert(
  compareAnswers(easyExpected, '101.5', { type: 'problem_solving', difficulty: 'easy' }).correct,
  'CRITERION_5_TOLERANCE_EASY_PASS',
  '101.5 should be accepted for 100 at easy tolerance (within 2%)'
);
assert(
  !compareAnswers(easyExpected, '103', { type: 'problem_solving', difficulty: 'easy' }).correct,
  'CRITERION_5_TOLERANCE_EASY_FAIL',
  '103 must be rejected for 100 at easy tolerance (> 2%)'
);

// Medium tolerance ±1%
assert(
  compareAnswers(easyExpected, '100.8', { type: 'problem_solving', difficulty: 'medium' }).correct,
  'CRITERION_5_TOLERANCE_MED_PASS',
  '100.8 should be accepted for 100 at medium tolerance (within 1%)'
);
assert(
  !compareAnswers(easyExpected, '101.5', { type: 'problem_solving', difficulty: 'medium' }).correct,
  'CRITERION_5_TOLERANCE_MED_FAIL',
  '101.5 must be rejected for 100 at medium tolerance (> 1%)'
);

// Hard tolerance ±0.5%
assert(
  compareAnswers(easyExpected, '100.3', { type: 'problem_solving', difficulty: 'hard' }).correct,
  'CRITERION_5_TOLERANCE_HARD_PASS',
  '100.3 should be accepted for 100 at hard tolerance (within 0.5%)'
);
assert(
  !compareAnswers(easyExpected, '100.8', { type: 'problem_solving', difficulty: 'hard' }).correct,
  'CRITERION_5_TOLERANCE_HARD_FAIL',
  '100.8 must be rejected for 100 at hard tolerance (> 0.5%)'
);

// Numeric equivalences
assert(
  compareAnswers('0.5', '1/2', { type: 'problem_solving' }).correct,
  'CRITERION_5_NUMERIC_FRACTION_EQUIV',
  '1/2 must equal 0.5'
);
assert(
  compareAnswers('0.5', '50%', { type: 'problem_solving' }).correct,
  'CRITERION_5_PERCENT_EQUIV',
  '50% must equal 0.5'
);
assert(
  compareAnswers('1000', '1,000', { type: 'problem_solving' }).correct,
  'CRITERION_5_COMMA_EQUIV',
  '1,000 must equal 1000'
);

// ---------------------------------------------------------------------------
// Quality Baseline Summary
// ---------------------------------------------------------------------------
const cleanRate = totalAuditedQuestions > 0 ? (totalCleanQuestions / totalAuditedQuestions) * 100 : 0;
assert(
  cleanRate >= 98.0,
  'CRITERION_6_CLEAN_RATE_98',
  `Overall quality baseline clean rate is ${cleanRate.toFixed(1)}% (must be >= 98.0%)`
);
assert(shortPromptCount === 0, 'CRITERION_6_ZERO_SHORT_PROMPT', `Found ${shortPromptCount} short_prompt defects`);
assert(answerLeakCount === 0, 'CRITERION_6_ZERO_ANSWER_LEAK', `Found ${answerLeakCount} answer_leak defects`);
assert(naiveNegationCount === 0, 'CRITERION_6_ZERO_NAIVE_NEGATION', `Found ${naiveNegationCount} naive_negation defects`);

// ---------------------------------------------------------------------------
// FINAL REPORT
// ---------------------------------------------------------------------------
console.log('\n' + '='.repeat(70));
console.log('VERIFICATION SUMMARY REPORT');
console.log('='.repeat(70));
console.log(`Total Checks Executed : ${passes.length + deficits.length}`);
console.log(`Passed Checks         : ${passes.length}`);
console.log(`Deficits Found        : ${deficits.length}`);
console.log(`Audited Real Questions: ${totalAuditedQuestions}`);
console.log(`Clean Questions       : ${totalCleanQuestions} (${cleanRate.toFixed(1)}%)`);
console.log(`Short Prompts (<8w)   : ${shortPromptCount}`);
console.log(`Answer Leaks          : ${answerLeakCount}`);
console.log(`Naive Negations       : ${naiveNegationCount}`);

if (deficits.length > 0) {
  console.error('\n❌ FAIL: THE FOLLOWING EXIT GATES FAILED:');
  for (const [idx, d] of deficits.entries()) {
    console.error(`\n[Deficit ${idx + 1}] Rule: ${d.ruleId}`);
    console.error(`Message: ${d.message}`);
    if (Object.keys(d.details || {}).length > 0) {
      console.error(`Details: ${JSON.stringify(d.details, null, 2)}`);
    }
  }
  process.exit(1);
} else {
  console.log('\n✅ PASS: ALL 6 HARD EXIT CRITERIA MET WITH 100% COMPLIANCE');
  process.exit(0);
}
