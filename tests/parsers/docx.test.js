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

  it('parses lists, tables, <w:br/>/<w:tab/> spacing, strips <mc:Fallback>, and maps inline images per page', async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:document
        xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
        xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"
        xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
        xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <w:body>
          <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Memory Hierarchy</w:t></w:r></w:p>
          <w:p>
            <w:r><w:t>Fast</w:t><w:br/><w:t>Cache</w:t><w:tab/><w:t>Memory</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>
            <w:r><w:t>Stores frequently accessed instructions</w:t></w:r>
          </w:p>
          <mc:AlternateContent>
            <mc:Choice Requires="wps">
              <w:p><w:r><w:t>Unique callout note</w:t></w:r></w:p>
            </mc:Choice>
            <mc:Fallback>
              <w:p><w:r><w:t>Unique callout note</w:t></w:r></w:p>
            </mc:Fallback>
          </mc:AlternateContent>
          <w:tbl>
            <w:tr>
              <w:tc><w:p><w:r><w:t>Level</w:t></w:r></w:p></w:tc>
              <w:tc><w:p><w:r><w:t>Latency</w:t></w:r></w:p></w:tc>
            </w:tr>
            <w:tr>
              <w:tc><w:p><w:r><w:t>L1 Cache</w:t></w:r></w:p></w:tc>
              <w:tc><w:p><w:r><w:t>1 ns</w:t></w:r></w:p></w:tc>
            </w:tr>
          </w:tbl>
          <w:p><w:r><w:drawing><a:blip r:embed="rIdImg1"/></w:drawing></w:r></w:p>

          <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Pipelining</w:t></w:r></w:p>
          <w:p><w:r><w:t>Pipelining overlaps instruction stages to improve throughput.</w:t></w:r></w:p>
          <w:p><w:r><w:drawing><a:blip r:embed="rIdImg2"/></w:drawing></w:r></w:p>
        </w:body>
      </w:document>`;

    const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page1.png"/>
        <Relationship Id="rIdImg2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page2.png"/>
      </Relationships>`;

    const png1 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x01]);
    const png2 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x02, 0x03]);

    const file = await createDocxFile(xml, 'Structured_Arch.docx', {
      'word/_rels/document.xml.rels': relsXml,
      'word/media/page1.png': png1,
      'word/media/page2.png': png2,
    });

    const parsed = await parseDocx(file);
    expect(parsed.slides).toHaveLength(2);

    // Page 1: spacing, bullet, deduplicated fallback, table blocks, and page1.png
    const page1 = parsed.slides[0];
    expect(page1.title).toBe('Memory Hierarchy');
    expect(page1.text).toContain('Fast Cache Memory');
    expect(page1.text).not.toContain('FastCache');
    expect(page1.text).toContain('• Stores frequently accessed instructions');
    expect(page1.text.match(/Unique callout note/gu)).toHaveLength(1);
    expect(page1.blocks.some((b) => b.kind === 'list' && b.text.startsWith('• '))).toBe(true);
    const tableBlocks = page1.blocks.filter((b) => b.kind === 'table_row');
    expect(tableBlocks).toHaveLength(2);
    expect(tableBlocks[0]).toMatchObject({ text: 'Level | Latency', cells: ['Level', 'Latency'] });
    expect(tableBlocks[1]).toMatchObject({ text: 'L1 Cache | 1 ns', cells: ['L1 Cache', '1 ns'] });
    expect(page1.images).toHaveLength(1);
    expect(page1.images[0].size).toBe(png1.length);

    // Page 2: gets only its own inline image page2.png
    const page2 = parsed.slides[1];
    expect(page2.title).toBe('Pipelining');
    expect(page2.images).toHaveLength(1);
    expect(page2.images[0].size).toBe(png2.length);
  });
});
