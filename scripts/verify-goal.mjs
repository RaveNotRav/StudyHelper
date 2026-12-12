/**
 * Automated Verification Gate for StudyHelper Goal Contract.
 * Programmatically enforces all 6 Hard Exit Criteria.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import JSZip from 'jszip';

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
// Criterion 1: Built-In OpenRouter AI + Lightweight Deterministic Fallback
// ---------------------------------------------------------------------------
console.log('\n[Gate 1] Checking Lightweight Architecture, OpenRouter Wiring & Branding...');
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

const headerSrc = await fs.readFile(path.join(root, 'src/components/Header.jsx'), 'utf8');
assert(
  headerSrc.includes('Turn Notes Into Knowledge'),
  'CRITERION_1_BRAND_TAGLINE',
  'Header.jsx must render the "Turn Notes Into Knowledge" brand tagline'
);

const openRouterSrc = await fs.readFile(path.join(root, 'src/quiz/engine/openrouter.js'), 'utf8');
assert(
  openRouterSrc.includes('nvidia/nemotron-3-ultra-550b-a55b:free') &&
    openRouterSrc.includes('https://openrouter.ai/api/v1/chat/completions'),
  'CRITERION_1_OPENROUTER_WIRING',
  'src/quiz/engine/openrouter.js must wire nvidia/nemotron-3-ultra-550b-a55b:free against OpenRouter REST API'
);
assert(
  openRouterSrc.includes('OPENROUTER_BACKUP_MODEL') &&
    openRouterSrc.includes('nvidia/nemotron-3.5-lightning:free') &&
    openRouterSrc.includes('VITE_OPENROUTER_BACKUP_API_KEY') &&
    openRouterSrc.includes('redactSecrets'),
  'CRITERION_1_OPENROUTER_FAILOVER_AND_REDACTION',
  'src/quiz/engine/openrouter.js must wire OPENROUTER_BACKUP_MODEL (nvidia/nemotron-3.5-lightning:free), VITE_OPENROUTER_BACKUP_API_KEY, and redactSecrets'
);
assert(
  openRouterSrc.includes('VITE_OPENROUTER_API_KEY') &&
    !/sk-or-v1-[A-Za-z0-9_-]{20,}/u.test(openRouterSrc) &&
    !/AQ\.[A-Za-z0-9_-]{20,}/u.test(openRouterSrc),
  'CRITERION_1_NO_HARDCODED_KEY',
  'OpenRouter API keys must be read from env vars and never hardcoded in src/'
);

const electronMainSrc = await fs.readFile(path.join(root, 'electron/main.js'), 'utf8');
assert(
  /devTools\s*:\s*isDev\b/u.test(electronMainSrc),
  'CRITERION_1_ELECTRON_DEVTOOLS_GUARD',
  'electron/main.js must enforce devTools: isDev inside BrowserWindow webPreferences'
);

const gitignoreSrc = await fs.readFile(path.join(root, '.gitignore'), 'utf8');
assert(
  /^\.env\.local$/mu.test(gitignoreSrc),
  'CRITERION_1_ENV_LOCAL_IGNORED',
  '.env.local must be listed in .gitignore'
);

// Recursive tracked-file secret scan across repo code/docs
const SECRET_PATTERNS = [/sk-or-v1-[A-Za-z0-9_-]{20,}/u, /AQ\.[A-Za-z0-9_-]{20,}/u];
const SECRET_SCAN_FILES = ['README.md', 'GOAL.md', 'index.html', 'package.json'];
const SECRET_SCAN_DIRS = ['src', 'electron', 'scripts', 'tests'];
const SECRET_SCAN_SKIP_DIRS = new Set(['node_modules', 'MyApp', 'real', 'reference']);

async function scanFileForSecrets(fullPath) {
  let content;
  try {
    content = await fs.readFile(fullPath, 'utf8');
  } catch {
    return;
  }
  const leaked = SECRET_PATTERNS.some((pattern) => pattern.test(content));
  assert(
    !leaked,
    'CRITERION_1_NO_SECRET_LEAKS',
    `Hardcoded secret token detected in ${path.relative(root, fullPath)}`
  );
}

async function scanDirForSecrets(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!SECRET_SCAN_SKIP_DIRS.has(entry.name)) {
        await scanDirForSecrets(path.join(dir, entry.name));
      }
    } else if (/\.(?:js|jsx|mjs|cjs|ts|tsx|json|md|html|css)$/iu.test(entry.name)) {
      await scanFileForSecrets(path.join(dir, entry.name));
    }
  }
}

for (const relFile of SECRET_SCAN_FILES) {
  await scanFileForSecrets(path.join(root, relFile));
}
for (const relDir of SECRET_SCAN_DIRS) {
  await scanDirForSecrets(path.join(root, relDir));
}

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
// Criterion 7: Multi-Format (.docx) Parsing & Computer Architecture 30-Question Guarantee
// ---------------------------------------------------------------------------
console.log('\n[Gate 7] Verifying Multi-Format (.docx) & 30-Question Module Coverage...');

const COMP_ARCH_DOCX_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Module 1: Computer Architecture and Computer Organization</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Architecture</w:t></w:r></w:p>
    <w:p><w:r><w:t>Computer Architecture refers to the attributes of a system visible to a programmer.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Instruction Set Architecture defines the machine language interface between software and hardware.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Microarchitecture describes the physical implementation of an instruction set inside a processor.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Computer Organization refers to the operational units and their interconnections that realize architectural specifications.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Control Unit directs the operation of the processor by generating timing and control signals.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Arithmetic Logic Unit (ALU) performs arithmetic calculations and bitwise logical operations.</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Memory</w:t></w:r></w:p>
    <w:p><w:r><w:t>Cache Memory is a small high-speed static memory that stores frequently accessed instructions and data.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Main Memory stores active programs and working data for direct processor access.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Virtual Memory maps logical program addresses to physical memory frames using page tables.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Registers are ultra-fast storage locations located directly inside the central processing unit.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Program Counter holds the memory address of the next instruction to be fetched.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Instruction Register holds the currently fetched machine instruction during decoding and execution.</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Pipelining</w:t></w:r></w:p>
    <w:p><w:r><w:t>Pipelining is a technique that overlaps the execution of multiple instructions to increase throughput.</w:t></w:r></w:p>
    <w:p><w:r><w:t>System Bus connects the processor, memory, and input-output devices for data transfer.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Clock Cycle is the smallest interval of time governed by the system clock signal.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Interrupt is a hardware or software signal that temporarily suspends normal execution to handle an urgent event.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Direct Memory Access (DMA) transfers blocks of data between peripherals and main memory without continuous processor intervention.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Locality of Reference describes the tendency of a processor to access the same memory locations repeatedly over short periods.</w:t></w:r></w:p>
  </w:body>
</w:document>`;

const zip = new JSZip();
zip.file('word/document.xml', COMP_ARCH_DOCX_XML);
const docxBytes = await zip.generateAsync({ type: 'uint8array' });
const docxFile = new File([docxBytes], 'Computer_Architecture.docx', {
  type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
});
const parsedDocx = await parseFile(docxFile);

assert(
  parsedDocx.pageCount >= 3 && parsedDocx.slides.length >= 3,
  'CRITERION_7_DOCX_PARSE',
  `DOCX parser should extract structured study pages (got ${parsedDocx.slides.length})`
);

for (const difficulty of DIFFICULTIES) {
  const compArchQuiz = generateQuiz(parsedDocx, { count: 30, mode: 'mixed', difficulty, seed: 1 });
  assert(
    compArchQuiz.questions.length === 30,
    'CRITERION_7_COMP_ARCH_30_QUESTIONS',
    `Computer Architecture DOCX [${difficulty}] produced ${compArchQuiz.questions.length} questions instead of 30`
  );
  for (const q of compArchQuiz.questions) {
    if (q.type === 'identification') {
      const canonical = String(q.answer || '').trim();
      assert(
        canonical.split(/\s+/u).length === 1 && !canonical.includes('/'),
        'CRITERION_7_COMP_ARCH_1_WORD_ID',
        `Computer Architecture ID answer "${canonical}" is not strictly 1 word`
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Criterion 8: Unified Desktop Study Viewer & Review-Only Pen/Highlighter Toolkit
// ---------------------------------------------------------------------------
console.log('\n[Gate 8] Verifying Unified Desktop Study Viewer & Annotation Toolkit...');

const viewerPath = path.join(root, 'src/components/DocumentViewer.jsx');
const appShellPath = path.join(root, 'src/AppShell.jsx');
const libraryPath = path.join(root, 'src/components/LibraryView.jsx');

const [viewerSrc, appShellSrc, librarySrc] = await Promise.all([
  fs.readFile(viewerPath, 'utf8'),
  fs.readFile(appShellPath, 'utf8'),
  fs.readFile(libraryPath, 'utf8'),
]);

assert(
  viewerSrc.includes('study-annotation-canvas') &&
    viewerSrc.includes('Highlighter') &&
    viewerSrc.includes('PenTool') &&
    viewerSrc.includes('Eraser') &&
    viewerSrc.includes('studyhelper:annotations:'),
  'CRITERION_8_DOCUMENT_VIEWER_TOOLKIT',
  'DocumentViewer.jsx must provide Pen, Highlighter, Eraser, normalized canvas overlay, and localStorage persistence'
);
assert(
  appShellSrc.includes("activeView === 'reader'") &&
    appShellSrc.includes('DocumentViewer') &&
    appShellSrc.includes('ANNOTATION_STORAGE_PREFIX'),
  'CRITERION_8_APPSHELL_READER_WIRED',
  'AppShell.jsx must wire DocumentViewer into reader view and clean up annotations on delete'
);
assert(
  librarySrc.includes('onStudyDocument') && librarySrc.includes('.docx'),
  'CRITERION_8_LIBRARY_STUDY_AND_DOCX',
  'LibraryView.jsx must expose Study button and .docx upload support'
);

// ---------------------------------------------------------------------------
// Criterion 9: Packaged Desktop Application Freshness (StudyHelper.exe & app.asar)
// ---------------------------------------------------------------------------
console.log('\n[Gate 9] Verifying Packaged Desktop Executable Freshness...');

const distIndexPath = path.join(root, 'dist/index.html');
const exePath = path.join(root, 'dist-electron/win-unpacked/StudyHelper.exe');
const asarPath = path.join(root, 'dist-electron/win-unpacked/resources/app.asar');

let distStat = null;
let exeStat = null;
let asarStat = null;
try {
  [distStat, exeStat, asarStat] = await Promise.all([
    fs.stat(distIndexPath),
    fs.stat(exePath),
    fs.stat(asarPath),
  ]);
} catch {
  // Handled by asserts below
}

assert(Boolean(exeStat && exeStat.size > 0), 'CRITERION_9_DESKTOP_EXE_EXISTS', `Missing packaged desktop executable: ${exePath}`);
assert(Boolean(asarStat && asarStat.size > 0), 'CRITERION_9_APP_ASAR_EXISTS', `Missing packaged desktop app.asar: ${asarPath}`);
assert(
  Boolean(distStat && asarStat && asarStat.mtimeMs >= distStat.mtimeMs - 2000),
  'CRITERION_9_APP_ASAR_FRESH',
  `Packaged app.asar must be fresher than dist/index.html (asar=${asarStat?.mtime?.toISOString()}, dist=${distStat?.mtime?.toISOString()})`
);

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
  console.log('\n✅ PASS: ALL 9 HARD EXIT CRITERIA MET WITH 100% COMPLIANCE');
  process.exit(0);
}
