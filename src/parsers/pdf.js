import {
  assertBlob,
  hasSignature,
  PDF_MIME,
  readBytes,
} from './common.js';
import {
  mapPdfError,
  ParserError,
  ParserErrorCode,
} from './errors.js';

const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d];
let pdfjsPromise;

/**
 * @returns {boolean}
 */
function usePdfWorker() {
  return (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof DOMMatrix !== 'undefined'
  );
}

/**
 * @returns {Promise<object>}
 */
async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      if (!usePdfWorker()) {
        return import(/* @vite-ignore */ 'pdfjs-dist/legacy/build/pdf.mjs');
      }

      const pdfjs = await import('pdfjs-dist/build/pdf.mjs');
      const worker = await import(
        'pdfjs-dist/build/pdf.worker.min.mjs?url'
      );
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      return pdfjs;
    })();
  }

  return pdfjsPromise;
}

/**
 * @param {object[]} items
 * @returns {string}
 */
function pageText(items) {
  const parts = [];

  for (const item of items) {
    if (!item || typeof item.str !== 'string') {
      continue;
    }
    if (item.str) {
      parts.push(item.str);
    }
    if (item.hasEOL) {
      parts.push('\n');
    } else if (item.str) {
      parts.push(' ');
    }
  }

  return parts
    .join('')
    .replace(/[ \t]+\n/gu, '\n')
    .replace(/\s+([,.;:!?])/gu, '$1')
    .replace(/[ \t]{2,}/gu, ' ')
    .replace(/\n{3,}/gu, '\n\n')
    .trim();
}

/**
 * Parse a PDF Blob into plain text. The original Blob is returned unchanged.
 *
 * @param {Blob} blob
 * @returns {Promise<{ blob: Blob, slides: object[], parsedText: string, pageCount: number }>}
 */
export async function parsePdf(blob) {
  assertBlob(blob, 'PDF');

  const header = await readBytes(blob, PDF_SIGNATURE.length);
  if (!hasSignature(header, PDF_SIGNATURE)) {
    throw new ParserError(
      ParserErrorCode.CORRUPT,
      'The PDF file is damaged or is not a valid PDF.',
    );
  }

  let pdfjs;
  try {
    pdfjs = await loadPdfjs();
  } catch (error) {
    throw mapPdfError(error);
  }

  const data = new Uint8Array(await blob.arrayBuffer());
  const loadingTask = pdfjs.getDocument({
    data,
    useWorkerFetch: false,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
  });

  try {
    const document = await loadingTask.promise;
    const pages = [];

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(pageText(content.items ?? []));
      page.cleanup();
    }

    return {
      blob: blob instanceof Blob ? blob : new Blob([data], { type: PDF_MIME }),
      slides: [],
      parsedText: pages.filter(Boolean).join('\n\n'),
      pageCount: document.numPages,
    };
  } catch (error) {
    throw mapPdfError(error);
  } finally {
    await loadingTask.destroy();
  }
}
