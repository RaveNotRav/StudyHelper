import JSZip from 'jszip';
import {
  assertBlob,
  baseName,
  decodeXml,
  DOCX_MIME,
  fileName,
  hasSignature,
  imageMimeType,
  readBytes,
} from './common.js';
import { ParserError, ParserErrorCode } from './errors.js';

const ZIP_SIGNATURES = [
  [0x50, 0x4b, 0x03, 0x04],
  [0x50, 0x4b, 0x05, 0x06],
  [0x50, 0x4b, 0x07, 0x08],
];
const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const MAX_PARAGRAPHS_PER_PAGE = 12;

/**
 * Extract structured paragraphs with heading detection from word/document.xml.
 *
 * @param {string} xml
 * @returns {Array<{ text: string, isHeading: boolean }>}
 */
function extractDocxParagraphs(xml) {
  const paragraphs = [];
  const pMatches = xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/giu);

  for (const match of pMatches) {
    const body = match[1];
    const styleMatch = body.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/iu);
    const styleVal = styleMatch ? styleMatch[1] : '';
    const isHeading = /^(?:Heading|Title|Subtitle)/iu.test(styleVal);

    const text = [...body.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/giu)]
      .map((t) => decodeXml(t[1]))
      .join('')
      .replace(/\s+/gu, ' ')
      .trim();

    if (text) {
      paragraphs.push({ text, isHeading });
    }
  }

  return paragraphs;
}

/**
 * Group extracted DOCX paragraphs into standardized study pages.
 *
 * @param {Array<{ text: string, isHeading: boolean }>} paragraphs
 * @param {string} fallbackTitle
 * @returns {Array<{ title: string, text: string, images: Blob[] }>}
 */
function buildDocxStudyPages(paragraphs, fallbackTitle) {
  const pages = [];
  let current = null;
  let bodyCount = 0;

  const flush = () => {
    if (current && (current.lines.length > 0 || current.title)) {
      pages.push({
        title: current.title || fallbackTitle,
        text: current.lines.join('\n'),
        images: [],
      });
    }
    current = null;
    bodyCount = 0;
  };

  for (const para of paragraphs) {
    if (para.isHeading) {
      if (current && current.lines.length > 0) {
        flush();
      }
      if (!current) {
        current = { title: para.text, lines: [] };
      } else {
        current.lines.push(para.text);
      }
      continue;
    }

    if (!current) {
      current = { title: fallbackTitle, lines: [] };
    }
    current.lines.push(para.text);
    bodyCount += 1;

    if (bodyCount >= MAX_PARAGRAPHS_PER_PAGE) {
      flush();
    }
  }

  flush();
  return pages;
}

/**
 * Parse a Word (.docx) Blob into standardized study pages and plain text.
 * Rejects legacy binary .doc files with ParserErrorCode.UNSUPPORTED_TYPE.
 *
 * @param {Blob} blob
 * @returns {Promise<{ blob: Blob, slides: Array<{ title: string, text: string, images: Blob[] }>, parsedText: string, pageCount: number }>}
 */
export async function parseDocx(blob) {
  assertBlob(blob, 'Word (.docx)');

  const header = await readBytes(blob, OLE_SIGNATURE.length);
  if (hasSignature(header, OLE_SIGNATURE)) {
    throw new ParserError(
      ParserErrorCode.UNSUPPORTED_TYPE,
      'Legacy .doc files are not supported. Save the document as .docx and try again.',
    );
  }
  if (!ZIP_SIGNATURES.some((sig) => hasSignature(header, sig))) {
    throw new ParserError(
      ParserErrorCode.CORRUPT,
      'The Word document is damaged or is not a valid .docx archive.',
    );
  }

  let zip;
  try {
    const buffer = await blob.arrayBuffer();
    zip = await JSZip.loadAsync(buffer);
  } catch (cause) {
    throw new ParserError(
      ParserErrorCode.CORRUPT,
      'Could not open the .docx archive. The file may be damaged.',
      { cause },
    );
  }

  const documentEntry = zip.file('word/document.xml');
  if (!documentEntry) {
    throw new ParserError(
      ParserErrorCode.CORRUPT,
      'This file is not a valid Word (.docx) document (missing word/document.xml).',
    );
  }

  const xml = await documentEntry.async('string');
  const paragraphs = extractDocxParagraphs(xml);
  if (paragraphs.length === 0) {
    throw new ParserError(
      ParserErrorCode.EMPTY_TEXT,
      'No readable text was found inside this Word document.',
    );
  }

  const fallbackTitle = baseName(fileName(blob)) || 'Word Document';
  const slides = buildDocxStudyPages(paragraphs, fallbackTitle);

  // Extract embedded media images if present and attach to the first page
  const mediaFiles = Object.keys(zip.files)
    .filter((entryPath) => /^word\/media\/.+\.(?:png|jpe?g|gif|webp|bmp|svg)$/iu.test(entryPath))
    .sort((a, b) => a.localeCompare(b));

  if (mediaFiles.length > 0 && slides.length > 0) {
    const mediaBlobs = [];
    for (const mediaPath of mediaFiles.slice(0, 12)) {
      const entry = zip.file(mediaPath);
      if (!entry) continue;
      const bytes = await entry.async('uint8array');
      mediaBlobs.push(new Blob([bytes], { type: imageMimeType(mediaPath) }));
    }
    slides[0].images = mediaBlobs;
  }

  const parsedText = paragraphs.map((p) => p.text).join('\n');
  const normalizedBlob =
    blob instanceof Blob ? blob : new Blob([await blob.arrayBuffer()], { type: DOCX_MIME });

  return {
    blob: normalizedBlob,
    slides,
    parsedText,
    pageCount: slides.length || 1,
  };
}
