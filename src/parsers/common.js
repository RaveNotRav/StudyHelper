import { ParserError, ParserErrorCode } from './errors.js';

export const PDF_MIME = 'application/pdf';
export const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';
export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const DOC_MIME = 'application/msword';

const IMAGE_MIME = Object.freeze({
  bmp: 'image/bmp',
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  webp: 'image/webp',
});

/**
 * @param {unknown} value
 * @returns {value is Blob}
 */
export function isBlob(value) {
  return (
    value instanceof Blob ||
    Object.prototype.toString.call(value) === '[object Blob]'
  );
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function fileName(value) {
  return typeof value?.name === 'string' ? value.name.trim() : '';
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function fileType(value) {
  return typeof value?.type === 'string' ? value.type.toLowerCase() : '';
}

/**
 * @param {Blob} blob
 * @param {string} label
 */
export function assertBlob(blob, label) {
  if (!isBlob(blob)) {
    throw new ParserError(
      ParserErrorCode.INVALID_FILE,
      `Expected a ${label} file.`,
    );
  }
}

/**
 * @param {Blob} blob
 * @param {number} [maxBytes]
 * @returns {Promise<Uint8Array>}
 */
export async function readBytes(blob, maxBytes = 8) {
  const buffer = await blob.slice(0, maxBytes).arrayBuffer();
  return new Uint8Array(buffer);
}

/**
 * @param {Uint8Array} bytes
 * @param {number[]} signature
 * @param {number} [offset]
 * @returns {boolean}
 */
export function hasSignature(bytes, signature, offset = 0) {
  if (bytes.length < offset + signature.length) {
    return false;
  }
  return signature.every((value, index) => bytes[offset + index] === value);
}

/**
 * @param {string} name
 * @returns {string}
 */
export function extensionOf(name) {
  const clean = String(name ?? '').split(/[?#]/u)[0];
  const index = clean.lastIndexOf('.');
  return index === -1 ? '' : clean.slice(index + 1).toLowerCase();
}

/**
 * @param {string} name
 * @returns {string}
 */
export function baseName(name) {
  const clean = String(name ?? '').split(/[\\/]/u).pop() ?? '';
  return clean.replace(/\.[^./\\]+$/u, '');
}

/**
 * @param {string} name
 * @returns {string}
 */
export function imageMimeType(name) {
  return IMAGE_MIME[extensionOf(name)] ?? 'application/octet-stream';
}

/**
 * @param {string} value
 * @returns {string}
 */
export function decodeXml(value) {
  return String(value ?? '')
    .replace(/&#x([0-9a-f]+);/giu, (_, code) =>
      String.fromCodePoint(parseInt(code, 16)),
    )
    .replace(/&#(\d+);/gu, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&amp;/gu, '&');
}

/**
 * Resolve a relationship target against a part directory without node:path.
 *
 * @param {string} directory
 * @param {string} target
 * @returns {string}
 */
export function resolvePartPath(directory, target) {
  const value = String(target ?? '').replace(/\\/gu, '/');
  const segments = value.startsWith('/')
    ? value.slice(1).split('/')
    : `${directory}/${value}`.split('/');
  const parts = [];

  for (const segment of segments) {
    if (!segment || segment === '.') {
      continue;
    }
    if (segment === '..') {
      parts.pop();
    } else {
      parts.push(segment);
    }
  }

  return parts.join('/');
}
