// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { reconstructPdfPage } from '../../src/parsers/pdf-layout.js';

/**
 * @param {string} str
 * @param {number} x
 * @param {number} y
 * @param {{ width?: number, height?: number, hasEOL?: boolean }} [options]
 * @returns {object}
 */
function item(str, x, y, options = {}) {
  const height = options.height ?? 24;
  return {
    str,
    width: options.width ?? str.length * height * 0.5,
    height,
    hasEOL: options.hasEOL ?? false,
    transform: [1, 0, 0, height, x, y],
  };
}

describe('PDF layout reconstruction', () => {
  it('joins same-baseline fragments into one readable line', () => {
    const text = reconstructPdfPage([
      item('The', 0, 100),
      item('system', 35, 100),
      item('works.', 90, 100),
    ]);

    expect(text).toBe('The system works.');
  });

  it('merges wrapped sentence and bullet continuations', () => {
    const text = reconstructPdfPage([
      item('The architectural patterns are a', 0, 100),
      item('are used to translate texts.', 0, 72),
      item('• The system transfers identified objects from the', 0, 40),
      item('delivery conveyor to the packaging station.', 12, 12),
    ]);

    expect(text).toContain(
      'The architectural patterns are a are used to translate texts.',
    );
    expect(text).toContain(
      '• The system transfers identified objects from the delivery conveyor to the packaging station.',
    );
  });

  it('joins split headings without merging a heading into body text', () => {
    const text = reconstructPdfPage([
      item('Learning', 0, 190, { height: 100 }),
      item('Outcomes', 0, 80, { height: 110 }),
      item('Architectural Design', 0, 10, { height: 40 }),
      item('The output of the design process is an architectural model.', 0, -30, {
        height: 24,
      }),
    ]);

    expect(text.split('\n')).toEqual([
      'Learning Outcomes',
      'Architectural Design',
      'The output of the design process is an architectural model.',
    ]);
  });

  it('does not attach a page header to the following lesson text', () => {
    const text = reconstructPdfPage([
      item('Software Engineering 2 - Module 1 Lecture', 0, 100, { height: 12 }),
      item('explains these differences as arising from varied perspectives.', 0, 72, {
        height: 12,
      }),
    ]);

    expect(text.split('\n')).toEqual([
      'Software Engineering 2 - Module 1 Lecture',
      'explains these differences as arising from varied perspectives.',
    ]);
  });

  it('does not merge a bulleted list item into the next bullet', () => {
    const text = reconstructPdfPage([
      item('• First item', 0, 100),
      item('• Second item', 0, 72),
      item('• Third item', 0, 44),
    ]);

    expect(text.split('\n')).toEqual(['• First item', '• Second item', '• Third item']);
  });
});
