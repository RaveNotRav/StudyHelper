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

const MIME = {
  pdf: 'application/pdf',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

/**
 * @param {string} name
 * @returns {Promise<Blob>}
 */
async function readFixture(name) {
  const bytes = await fs.readFile(path.join(fixtureDir, name));
  const extension = path.extname(name).slice(1).toLowerCase();
  return new File([bytes], name, { type: MIME[extension] || '' });
}

/**
 * @param {string} value
 * @param {number} [max]
 * @returns {string}
 */
function excerpt(value, max = 150) {
  const text = String(value ?? '').replace(/\s+/gu, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

/**
 * @param {number} clean
 * @param {number} total
 * @returns {string}
 */
function percent(clean, total) {
  return total === 0 ? 'n/a' : `${((clean / total) * 100).toFixed(1)}%`;
}

let fileNames;
try {
  fileNames = (await fs.readdir(fixtureDir))
    .filter((name) => /\.(?:pdf|pptx)$/iu.test(name))
    .sort((left, right) => left.localeCompare(right));
} catch (error) {
  console.error(`Cannot read ${fixtureDir}: ${error.message}`);
  process.exitCode = 1;
}

if (fileNames && fileNames.length === 0) {
  console.error(`No PDF or PPTX files found in ${fixtureDir}`);
  process.exitCode = 1;
}

if (fileNames && fileNames.length > 0) {
  console.log('Real-document quality baseline');
  console.log(`Files: ${fileNames.length}; request: 20 questions per file; mode: mixed; seed: 1`);
  console.log('');

  const summary = [];
  const allIssues = [];

  for (const name of fileNames) {
    const started = performance.now();
    let parsed;
    try {
      parsed = await parseFile(await readFixture(name));
    } catch (error) {
      console.log(`${name}: PARSE ERROR ${error?.code || ''} ${error?.message || error}`);
      console.log('');
      summary.push({ name, error: true });
      continue;
    }
    const parseMs = performance.now() - started;
    const quiz = generateQuiz(parsed, { mode: 'mixed', count: 20, seed: 1 });
    const checks = quiz.questions.map((question, index) => ({
      index,
      question,
      result: findQualityIssues(question),
    }));
    const flagged = checks.filter((entry) => !entry.result.clean);
    const clean = checks.length - flagged.length;
    const issueCounts = new Map();

    for (const entry of flagged) {
      for (const issue of entry.result.issues) {
        issueCounts.set(issue.code, (issueCounts.get(issue.code) || 0) + 1);
        allIssues.push({ file: name, index: entry.index + 1, issue });
      }
    }

    console.log(name);
    console.log(
      `  parsed in ${parseMs.toFixed(0)} ms | returned ${quiz.questions.length}/20 | clean ${clean}/${quiz.questions.length} (${percent(clean, quiz.questions.length)})`,
    );
    if (quiz.message) {
      console.log(`  message: ${quiz.message}`);
    }
    console.log(
      `  issue counts: ${[...issueCounts.entries()]
        .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
        .map(([code, count]) => `${code}=${count}`)
        .join(', ') || '(none)'}`,
    );
    console.log('  flagged questions:');
    if (flagged.length === 0) {
      console.log('    (none)');
    }
    for (const entry of flagged) {
      const codes = [...new Set(entry.result.issues.map((issue) => issue.code))].join(',');
      console.log(`    Q${entry.index + 1} [${entry.question.type}] ${codes} | ${excerpt(entry.question.prompt)}`);
    }
    console.log('');

    summary.push({
      name,
      total: quiz.questions.length,
      clean,
      issueCounts,
    });
  }

  console.log('Summary');
  for (const entry of summary) {
    if (entry.error) {
      console.log(`  ${entry.name}: parse error`);
    } else {
      console.log(
        `  ${entry.name}: ${entry.clean}/${entry.total} clean (${percent(entry.clean, entry.total)})`,
      );
    }
  }

  const totals = summary.reduce(
    (accumulator, entry) => {
      if (!entry.error) {
        accumulator.clean += entry.clean;
        accumulator.total += entry.total;
      }
      return accumulator;
    },
    { clean: 0, total: 0 },
  );
  console.log(`  OVERALL: ${totals.clean}/${totals.total} clean (${percent(totals.clean, totals.total)})`);
}
