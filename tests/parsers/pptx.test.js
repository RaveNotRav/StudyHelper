import { describe, expect, it } from 'vitest';
import { generateQuiz } from '../../src/quiz/engine/index.js';
import { ParserErrorCode } from '../../src/parsers/errors.js';
import {
  parseFile,
  parsePptx,
} from '../../src/parsers/index.js';
import { makePptx, TINY_PNG } from './pptx-fixture.js';

const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

async function pptxFixture() {
  return makePptx(
    [
      {
        lines: [
          'Cell Biology',
          'Photosynthesis is the process by which plants convert light energy into chemical energy.',
          'Cellular respiration is the process by which cells release energy from glucose.',
        ],
        images: ['image1.png', 'image2.png'],
      },
      {
        lines: [
          'Genetics',
          'DNA is the molecule that stores genetic information.',
          'A gene is a sequence of DNA that codes for a protein.',
        ],
        images: ['image1.png'],
      },
    ],
    {
      'image1.png': TINY_PNG,
      'image2.png': TINY_PNG,
    },
  );
}

describe('PPTX parser', () => {
  it('extracts titles, text, counts, and every slide image as a Blob', async () => {
    const file = await pptxFixture();
    const result = await parsePptx(file);

    expect(result.blob).toBe(file);
    expect(result.pageCount).toBe(2);
    expect(result.slides).toHaveLength(2);
    expect(result.slides[0].title).toBe('Cell Biology');
    expect(result.slides[0].text).toContain('Photosynthesis');
    expect(result.slides[0].images).toHaveLength(2);
    expect(result.slides[0].images.every((image) => image instanceof Blob)).toBe(
      true,
    );
    expect(result.slides[0].images.every((image) => image.type === 'image/png')).toBe(
      true,
    );
    expect(result.slides[1].title).toBe('Genetics');
    expect(result.slides[1].text).toContain('DNA');
    expect(result.slides[1].images).toHaveLength(1);
    expect(result.parsedText).toContain('Slide 1: Cell Biology');
    expect(result.parsedText).toContain('Slide 2: Genetics');
  });

  it('feeds slide titles and text into the quiz engine', async () => {
    const result = await parsePptx(await pptxFixture());
    const quiz = generateQuiz(result, {
      mode: 'mixed',
      count: 4,
      seed: 2,
    });

    expect(quiz.questions.length).toBeGreaterThan(0);
    expect(
      new Set(quiz.questions.map((question) => question.topic)),
    ).toEqual(new Set(['Cell Biology', 'Genetics']));
  });

  it('parses through the shared file dispatcher', async () => {
    const result = await parseFile(await pptxFixture());
    expect(result.pageCount).toBe(2);
  });

  it('rejects encrypted or legacy PowerPoint containers', async () => {
    const ole = new File(
      [Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])],
      'protected.pptx',
      { type: PPTX_MIME },
    );

    await expect(parsePptx(ole)).rejects.toMatchObject({
      name: 'ParserError',
      code: ParserErrorCode.ENCRYPTED,
    });
  });

  it('rejects damaged and slide-less PowerPoint files', async () => {
    const damaged = new File(
      [Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0])],
      'damaged.pptx',
      { type: PPTX_MIME },
    );
    await expect(parsePptx(damaged)).rejects.toMatchObject({
      code: ParserErrorCode.CORRUPT,
    });

    const empty = await makePptx([]);
    await expect(parsePptx(empty)).rejects.toMatchObject({
      code: ParserErrorCode.NO_SLIDES,
    });
  });
});
