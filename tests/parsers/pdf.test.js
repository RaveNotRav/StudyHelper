// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { generateQuiz } from '../../src/quiz/engine/index.js';
import { mapPdfError, ParserErrorCode } from '../../src/parsers/errors.js';
import { parseFile, parsePdf } from '../../src/parsers/index.js';
import { makePdf } from './pdf-fixture.js';

function pdfFixture() {
  return makePdf([
    [
      'Cell Biology',
      'Photosynthesis is the process by which plants convert light energy into chemical energy.',
      'Cellular respiration is the process by which cells release energy from glucose.',
    ],
    [
      'Genetics',
      'DNA is the molecule that stores genetic information.',
      'A gene is a sequence of DNA that codes for a protein.',
    ],
  ]);
}

describe('PDF parser', () => {
  it('extracts text and page count while preserving the source Blob', async () => {
    const blob = pdfFixture();
    const result = await parsePdf(blob);

    expect(result.blob).toBe(blob);
    expect(result.pageCount).toBe(2);
    expect(result.slides).toEqual([]);
    expect(result.parsedText).toContain('Cell Biology');
    expect(result.parsedText).toContain('Photosynthesis');
    expect(result.parsedText).toContain('Genetics');
    expect(result.parsedText).toContain('DNA');
  });

  it('feeds parsed PDF text into the quiz engine', async () => {
    const result = await parsePdf(pdfFixture());
    const quiz = generateQuiz(result, {
      mode: 'mixed',
      count: 4,
      seed: 2,
    });

    expect(quiz.questions.length).toBeGreaterThan(0);
    expect(new Set(quiz.questions.map((question) => question.topic))).toEqual(
      new Set(['Cell Biology', 'Genetics']),
    );
  });

  it('rejects damaged PDFs with a clear error', async () => {
    const blob = new Blob(['%PDF-1.7\nnot a real pdf'], {
      type: 'application/pdf',
    });

    await expect(parsePdf(blob)).rejects.toMatchObject({
      name: 'ParserError',
      code: ParserErrorCode.CORRUPT,
    });
  });

  it('maps password failures to an encrypted-file error', () => {
    const error = new Error('No password given');
    error.name = 'PasswordException';

    expect(mapPdfError(error).code).toBe(ParserErrorCode.ENCRYPTED);
  });

  it('dispatches PDF files and rejects unsupported files', async () => {
    const file = new File([await pdfFixture().arrayBuffer()], 'notes.pdf', {
      type: 'application/pdf',
    });

    const parsed = await parseFile(file);
    expect(parsed.pageCount).toBe(2);

    const legacy = new File(['legacy'], 'slides.ppt', {
      type: 'application/vnd.ms-powerpoint',
    });
    await expect(parseFile(legacy)).rejects.toMatchObject({
      code: ParserErrorCode.UNSUPPORTED_TYPE,
    });

    const unsupported = new File(['text'], 'notes.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    await expect(parseFile(unsupported)).rejects.toMatchObject({
      code: ParserErrorCode.UNSUPPORTED_TYPE,
    });
  });
});
