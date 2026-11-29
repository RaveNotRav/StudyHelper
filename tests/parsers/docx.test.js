// @vitest-environment node

import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  parseDocx,
  parseFile,
  ParserErrorCode,
} from '../../src/parsers/index.js';

async function createDocxFile(documentXml, name = 'lesson.docx', extraFiles = {}) {
  const zip = new JSZip();
  zip.file('word/document.xml', documentXml);
  for (const [entryPath, content] of Object.entries(extraFiles)) {
    zip.file(entryPath, content);
  }
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return new File([bytes], name, {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

describe('DOCX parser', () => {
  it('parses headings and paragraphs into structured study pages via parseFile()', async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Architecture</w:t></w:r></w:p>
          <w:p><w:r><w:t>Computer Architecture refers to attributes visible to a programmer.</w:t></w:r></w:p>
          <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Organization</w:t></w:r></w:p>
          <w:p><w:r><w:t>Computer Organization describes operational units &amp; interconnections.</w:t></w:r></w:p>
        </w:body>
      </w:document>`;

    const pngStub = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const file = await createDocxFile(xml, 'CompArch.docx', {
      'word/media/image1.png': pngStub,
    });

    const parsed = await parseFile(file);
    expect(parsed.pageCount).toBe(2);
    expect(parsed.slides).toHaveLength(2);
    expect(parsed.slides[0].title).toBe('Architecture');
    expect(parsed.slides[0].text).toContain('attributes visible to a programmer');
    expect(parsed.slides[0].images).toHaveLength(1);
    expect(parsed.slides[1].title).toBe('Organization');
    expect(parsed.slides[1].text).toContain('operational units & interconnections');
    expect(parsed.parsedText).toContain('Computer Architecture');
    expect(parsed.parsedText).toContain('Computer Organization');
    expect(parsed.blob).toBeInstanceOf(Blob);
  });

  it('rejects legacy binary .doc files with UNSUPPORTED_TYPE', async () => {
    const oleBytes = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00]);
    const legacyFile = new File([oleBytes], 'legacy.doc', {
      type: 'application/msword',
    });

    await expect(parseFile(legacyFile)).rejects.toMatchObject({
      code: ParserErrorCode.UNSUPPORTED_TYPE,
    });
    await expect(parseDocx(legacyFile)).rejects.toMatchObject({
      code: ParserErrorCode.UNSUPPORTED_TYPE,
    });
  });

  it('rejects corrupt archives and empty documents cleanly', async () => {
    const corrupt = new File(['not a zip file'], 'broken.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    await expect(parseDocx(corrupt)).rejects.toMatchObject({
      code: ParserErrorCode.CORRUPT,
    });

    const emptyXml = `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>`;
    const emptyDoc = await createDocxFile(emptyXml, 'empty.docx');
    expect(ParserErrorCode.EMPTY_TEXT).toBe('EMPTY_TEXT');
    await expect(parseDocx(emptyDoc)).rejects.toMatchObject({
      code: ParserErrorCode.EMPTY_TEXT,
    });

    const emptyTxt = new File(['   '], 'blank.txt', { type: 'text/plain' });
    await expect(parseFile(emptyTxt)).rejects.toMatchObject({
      code: ParserErrorCode.EMPTY_TEXT,
    });

    const legacyPpt = new File(
      [new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])],
      'slides.ppt',
      { type: 'application/vnd.ms-powerpoint' },
    );
    await expect(parseFile(legacyPpt)).rejects.toMatchObject({
      code: ParserErrorCode.UNSUPPORTED_TYPE,
    });
  });
});
