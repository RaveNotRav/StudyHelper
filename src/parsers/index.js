import {
  assertBlob,
  DOC_MIME,
  DOCX_MIME,
  extensionOf,
  fileType,
  PDF_MIME,
  PPTX_MIME,
} from './common.js';
import { ParserError, ParserErrorCode } from './errors.js';
import { parseDocx } from './docx.js';
import { parsePdf } from './pdf.js';
import { parsePptx } from './pptx.js';

export { ParserError, ParserErrorCode } from './errors.js';
export { parseDocx } from './docx.js';
export { loadPdfjs, parsePdf } from './pdf.js';
export { parsePptx } from './pptx.js';

export const TEXT_MIME = 'text/plain';
export const SUPPORTED_EXTENSIONS = Object.freeze(['pdf', 'pptx', 'docx', 'txt']);
export const SUPPORTED_MIME_TYPES = Object.freeze([PDF_MIME, PPTX_MIME, DOCX_MIME, TEXT_MIME]);

/**
 * Parse a plain-text File/Blob into the standard parsed document shape.
 *
 * @param {Blob} blob
 * @returns {Promise<{ blob: Blob, slides: object[], parsedText: string, pageCount: number }>}
 */
export async function parseText(blob) {
  assertBlob(blob, 'Text');
  const parsedText = (await blob.text()).replace(/\r\n?/gu, '\n').trim();
  if (!parsedText) {
    throw new ParserError(
      ParserErrorCode.EMPTY_TEXT,
      'The text file does not contain any readable text.',
    );
  }
  const normalizedBlob =
    blob instanceof Blob ? blob : new Blob([parsedText], { type: TEXT_MIME });
  return {
    blob: normalizedBlob,
    slides: [],
    parsedText,
    pageCount: 1,
  };
}

/**
 * Parse a supported PDF, PPTX, or TXT File/Blob.
 *
 * @param {Blob} file
 * @returns {Promise<object>}
 */
export async function parseFile(file) {
  assertBlob(file, 'PDF, PowerPoint, or Text');

  const extension = extensionOf(file.name);
  const type = fileType(file);

  if (extension === 'ppt') {
    throw new ParserError(
      ParserErrorCode.UNSUPPORTED_TYPE,
      'Legacy .ppt files are not supported. Save the presentation as .pptx and try again.',
    );
  }
  if (extension === 'doc' || type === DOC_MIME) {
    throw new ParserError(
      ParserErrorCode.UNSUPPORTED_TYPE,
      'Legacy .doc files are not supported. Save the document as .docx and try again.',
    );
  }
  if (extension === 'pdf') {
    return parsePdf(file);
  }
  if (extension === 'pptx') {
    return parsePptx(file);
  }
  if (extension === 'docx') {
    return parseDocx(file);
  }
  if (extension === 'txt') {
    return parseText(file);
  }
  if (type === PDF_MIME) {
    return parsePdf(file);
  }
  if (type === PPTX_MIME) {
    return parsePptx(file);
  }
  if (type === DOCX_MIME) {
    return parseDocx(file);
  }
  if (type === TEXT_MIME) {
    return parseText(file);
  }

  throw new ParserError(
    ParserErrorCode.UNSUPPORTED_TYPE,
    'Unsupported file type. Upload a PDF (.pdf), PowerPoint (.pptx), Word (.docx), or Text (.txt) file.',
  );
}
