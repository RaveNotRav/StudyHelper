import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const fixtureDir = path.join(root, 'tests/fixtures/real');
const importLocal = (relativePath) =>
  import(pathToFileURL(path.join(root, relativePath)).href);

const { parseFile } = await importLocal('src/parsers/index.js');
const { auditLessonText, EXCLUSION_CATEGORIES } = await importLocal(
  'src/quiz/extraction/exclusions.js',
);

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
function excerpt(value, max = 220) {
  const text = String(value ?? '').replace(/\s+/gu, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

const fileNames = (await fs.readdir(fixtureDir))
  .filter((name) => /\.(?:pdf|pptx)$/iu.test(name))
  .sort((left, right) => left.localeCompare(right));

for (const name of fileNames) {
  const parsed = await parseFile(await readFixture(name));
  const audit = auditLessonText(parsed.parsedText ?? '');
  const sectionsByCategory = new Map(EXCLUSION_CATEGORIES.map((category) => [category, []]));
  const linesByCategory = new Map(EXCLUSION_CATEGORIES.map((category) => [category, []]));

  for (const section of audit.sections) {
    sectionsByCategory.get(section.category)?.push(section);
  }
  for (const line of audit.lines) {
    linesByCategory.get(line.category)?.push(line);
  }

  console.log(`=== ${name} ===`);
  for (const category of EXCLUSION_CATEGORIES) {
    const sections = sectionsByCategory.get(category) ?? [];
    const lines = linesByCategory.get(category) ?? [];
    const sectionLineCount = sections.reduce((total, section) => total + section.lines.length, 0);
    console.log(
      `${category}: ${sections.length} section(s), ${sections.length + lines.length} line item(s), ${sectionLineCount} section line(s)`,
    );
    for (const section of sections) {
      console.log(`  SECTION L${section.line}: ${excerpt(section.heading)}`);
      for (const line of section.lines) {
        console.log(`    L${line.line}: ${excerpt(line.text)}`);
      }
    }
    for (const line of lines) {
      console.log(`  LINE L${line.line}: ${excerpt(line.text)}`);
    }
  }
  console.log('');
}
