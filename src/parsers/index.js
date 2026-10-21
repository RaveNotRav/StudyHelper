import {
  assertBlob,
  extensionOf,
  fileType,
  PDF_MIME,
  PPTX_MIME,
} from './common.js';
import { ParserError, ParserErrorCode } from './errors.js';
import { parsePdf } from './pdf.js';
import { parsePptx } from './pptx.js';

export { ParserError, ParserErrorCode } from './errors.js';
export { parsePdf } from './pdf.js';
export { parsePptx } from './pptx.js';

export const SUPPORTED_EXTENSIONS = Object.freeze(['pdf', 'pptx']);
export const SUPPORTED_MIME_TYPES = Object.freeze([PDF_MIME, PPTX_MIME]);

/**
 * Parse a supported PDF or PPTX File/Blob.
 *
 * @param {Blob} file
 * @returns {Promise<object>}
 */
export async function parseFile(file) {
  assertBlob(file, 'PDF or PowerPoint');

  const extension = extensionOf(file.name);
  const type = fileType(file);

  if (extension === 'ppt') {
    throw new ParserError(
      ParserErrorCode.UNSUPPORTED_TYPE,
      'Legacy .ppt files are not supported. Save the presentation as .pptx and try again.',
    );
  }
  if (extension === 'pdf') {
    return parsePdf(file);
  }
  if (extension === 'pptx') {
    return parsePptx(file);
  }
  if (type === PDF_MIME) {
    return parsePdf(file);
  }
  if (type === PPTX_MIME) {
    return parsePptx(file);
  }

  throw new ParserError(
    ParserErrorCode.UNSUPPORTED_TYPE,
    'Unsupported file type. Upload a PDF (.pdf) or PowerPoint (.pptx) file.',
  );
}
