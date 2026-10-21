import JSZip from 'jszip';
import {
  assertBlob,
  decodeXml,
  fileName,
  hasSignature,
  imageMimeType,
  readBytes,
  resolvePartPath,
} from './common.js';
import {
  mapPptxError,
  ParserError,
  ParserErrorCode,
} from './errors.js';

const ZIP_SIGNATURES = [
  [0x50, 0x4b, 0x03, 0x04],
  [0x50, 0x4b, 0x05, 0x06],
  [0x50, 0x4b, 0x07, 0x08],
];
const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

const PRESENTER_LINE =
  /^(?:presented|prepared|submitted|authored|compiled)\s+by\b|^(?:instructor|presenter|professor|lecturer|name|course|date|module|lecture|slide|page)\b/iu;
const BULLET_START = /^(?:[•▪◦■✓➢❑⚬●○]|[-*])\s+/u;

/**
 * @param {unknown} value
 * @returns {number}
 */
function wordCount(value) {
  return (String(value ?? '').match(/[a-z][a-z'-]*/giu) ?? []).length;
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function usableTitleLine(value) {
  const text = value.trim();
  return Boolean(
    text &&
      text.length <= 80 &&
      wordCount(text) <= 12 &&
      !BULLET_START.test(text) &&
      !/[.!?]$/u.test(text),
  );
}

/**
 * @param {string} body
 * @returns {number}
 */
function regexParagraphSize(body) {
  const sizes = [...body.matchAll(/\bsz="(\d+)"/gu)]
    .map((match) => Number(match[1]))
    .filter((size) => Number.isFinite(size) && size > 0);
  return sizes.length > 0 ? Math.max(...sizes) : 0;
}

/**
 * @param {string} xml
 * @returns {Array<{ text: string, size: number }>}
 */
function regexSlideParagraphs(xml) {
  const paragraphs = [...xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/giu)];
  const source = paragraphs.length > 0 ? paragraphs.map((match) => match[1]) : [xml];

  return source
    .map((paragraph) => ({
      text: [...paragraph.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/giu)]
        .map((match) => decodeXml(match[1]).trim())
        .filter(Boolean)
        .join('')
        .trim(),
      size: regexParagraphSize(paragraph),
    }))
    .filter((paragraph) => paragraph.text);
}

/**
 * @param {Element} paragraph
 * @returns {number}
 */
function domParagraphSize(paragraph) {
  const sizes = [...paragraph.getElementsByTagNameNS('*', 'rPr')]
    .map((node) => Number(node.getAttribute('sz')))
    .filter((size) => Number.isFinite(size) && size > 0);
  return sizes.length > 0 ? Math.max(...sizes) : 0;
}

/**
 * @param {string} xml
 * @returns {Array<{ text: string, size: number }>}
 */
function slideParagraphs(xml) {
  if (typeof DOMParser === 'undefined') {
    return regexSlideParagraphs(xml);
  }

  const document = new DOMParser().parseFromString(xml, 'application/xml');
  if (document.getElementsByTagName('parsererror').length > 0) {
    return regexSlideParagraphs(xml);
  }

  const paragraphs = [...document.getElementsByTagNameNS('*', 'p')]
    .map((paragraph) => ({
      text: [...paragraph.getElementsByTagNameNS('*', 't')]
        .map((node) => node.textContent?.trim() ?? '')
        .filter(Boolean)
        .join('')
        .trim(),
      size: domParagraphSize(paragraph),
    }))
    .filter((paragraph) => paragraph.text);

  if (paragraphs.length > 0) {
    return paragraphs;
  }

  const runs = [...document.getElementsByTagNameNS('*', 't')]
    .map((node) => node.textContent?.trim() ?? '')
    .filter(Boolean);
  return runs.length > 0
    ? runs.map((text) => ({ text, size: 0 }))
    : regexSlideParagraphs(xml);
}

/**
 * Pick the largest visual text block as the slide title. This handles decks
 * without title placeholders where the first paragraph is a presenter line.
 *
 * @param {Array<{ text: string, size: number }>} paragraphs
 * @param {number} index
 * @returns {{ title: string, body: string[] }}
 */
function slideTitle(paragraphs, index) {
  const fallback = paragraphs[0]?.text ?? '';
  const fallbackUsable = usableTitleLine(fallback);
  const maxSize = Math.max(0, ...paragraphs.map((paragraph) => paragraph.size));
  const candidates = paragraphs
    .map((paragraph, paragraphIndex) => ({ ...paragraph, paragraphIndex }))
    .filter(
      (paragraph) =>
        paragraph.size > 0 &&
        paragraph.size >= maxSize * 0.65 &&
        !PRESENTER_LINE.test(paragraph.text) &&
        usableTitleLine(paragraph.text),
    );

  let chosen = [];
  if (candidates.length > 0) {
    const first = candidates[0];
    chosen = [first];
    for (let paragraphIndex = first.paragraphIndex + 1; paragraphIndex < paragraphs.length; paragraphIndex += 1) {
      const paragraph = paragraphs[paragraphIndex];
      if (
        chosen.length >= 2 ||
        paragraph.size < maxSize * 0.75 ||
        PRESENTER_LINE.test(paragraph.text) ||
        wordCount(paragraph.text) > 3 ||
        !usableTitleLine(paragraph.text)
      ) {
        break;
      }
      chosen.push({ ...paragraph, paragraphIndex });
    }
  }

  if (chosen.length === 0) {
    return {
      title: fallbackUsable ? fallback : `Slide ${index + 1}`,
      body: fallbackUsable ? paragraphs.slice(1).map((paragraph) => paragraph.text) : paragraphs.map((paragraph) => paragraph.text),
    };
  }

  const chosenIndexes = new Set(chosen.map((paragraph) => paragraph.paragraphIndex));
  return {
    title: chosen.map((paragraph) => paragraph.text).join(' ').trim(),
    body: paragraphs
      .filter((_paragraph, paragraphIndex) => !chosenIndexes.has(paragraphIndex))
      .map((paragraph) => paragraph.text),
  };
}

/**
 * @param {string} tag
 * @param {string} name
 * @returns {string}
 */
function attribute(tag, name) {
  const match = tag.match(
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'iu'),
  );
  return decodeXml(match?.[1] ?? match?.[2] ?? '');
}

/**
 * @param {JSZip} zip
 * @param {string} path
 * @returns {JSZip.JSZipObject | null}
 */
function zipFile(zip, path) {
  const exact = zip.file(path);
  if (exact) {
    return exact;
  }

  const lower = path.toLowerCase();
  const key = Object.keys(zip.files).find(
    (candidate) => candidate.toLowerCase() === lower,
  );
  return key ? zip.file(key) : null;
}

/**
 * @param {JSZip} zip
 * @param {string} slidePath
 * @returns {Promise<Blob[]>}
 */
async function slideImages(zip, slidePath) {
  const slideName = slidePath.split('/').pop();
  const relsFile = zipFile(zip, `ppt/slides/_rels/${slideName}.rels`);
  if (!relsFile) {
    return [];
  }

  const relationships = await relsFile.async('string');
  const images = [];
  const seen = new Set();

  for (const match of relationships.matchAll(/<Relationship\b[^>]*>/giu)) {
    const tag = match[0];
    const type = attribute(tag, 'Type').toLowerCase();
    const target = attribute(tag, 'Target');
    if (!target || !type.endsWith('/image')) {
      continue;
    }

    const path = resolvePartPath('ppt/slides', target);
    if (seen.has(path)) {
      continue;
    }
    seen.add(path);

    const file = zipFile(zip, path);
    if (!file) {
      continue;
    }

    const bytes = await file.async('uint8array');
    images.push(new Blob([bytes], { type: imageMimeType(path) }));
  }

  return images;
}

/**
 * Parse a PPTX Blob into slides, text, and image Blobs.
 *
 * @param {Blob} blob
 * @returns {Promise<{ blob: Blob, slides: Array<{ title: string, text: string, images: Blob[] }>, parsedText: string, pageCount: number }>}
 */
export async function parsePptx(blob) {
  assertBlob(blob, 'PowerPoint');

  if (fileName(blob).toLowerCase().endsWith('.ppt')) {
    throw new ParserError(
      ParserErrorCode.UNSUPPORTED_TYPE,
      'Legacy .ppt files are not supported. Save the presentation as .pptx and try again.',
    );
  }

  const header = await readBytes(blob, OLE_SIGNATURE.length);
  if (hasSignature(header, OLE_SIGNATURE)) {
    throw new ParserError(
      ParserErrorCode.ENCRYPTED,
      'This PowerPoint file is password-protected or uses the legacy binary .ppt format. Save it as an unencrypted .pptx and try again.',
    );
  }
  if (!ZIP_SIGNATURES.some((signature) => hasSignature(header, signature))) {
    throw new ParserError(
      ParserErrorCode.CORRUPT,
      'The PowerPoint file is damaged or is not a valid .pptx file.',
    );
  }

  let zip;
  try {
    zip = await JSZip.loadAsync(await blob.arrayBuffer());
  } catch (error) {
    throw mapPptxError(error);
  }

  const slidePaths = Object.keys(zip.files)
    .filter((path) => /^ppt\/slides\/slide\d+\.xml$/iu.test(path))
    .sort((left, right) => {
      const leftNumber = Number(left.match(/slide(\d+)\.xml$/iu)?.[1] ?? 0);
      const rightNumber = Number(right.match(/slide(\d+)\.xml$/iu)?.[1] ?? 0);
      return leftNumber - rightNumber;
    });

  if (slidePaths.length === 0) {
    throw new ParserError(
      ParserErrorCode.NO_SLIDES,
      'The PowerPoint file does not contain any slides.',
    );
  }

  const slides = [];
  for (let index = 0; index < slidePaths.length; index += 1) {
    const path = slidePaths[index];
    const file = zipFile(zip, path);
    if (!file) {
      continue;
    }

    let xml;
    try {
      xml = await file.async('string');
    } catch (error) {
      throw mapPptxError(error);
    }

    const { title, body } = slideTitle(slideParagraphs(xml), index);
    let images;
    try {
      images = await slideImages(zip, path);
    } catch (error) {
      throw mapPptxError(error);
    }

    slides.push({
      title,
      text: body.join('\n'),
      images,
    });
  }

  if (slides.length === 0) {
    throw new ParserError(
      ParserErrorCode.NO_SLIDES,
      'The PowerPoint file does not contain any readable slides.',
    );
  }

  const parsedText = slides
    .map((slide, index) => `Slide ${index + 1}: ${slide.title}\n${slide.text}`.trim())
    .join('\n\n');

  return {
    blob,
    slides,
    parsedText,
    pageCount: slides.length,
  };
}
