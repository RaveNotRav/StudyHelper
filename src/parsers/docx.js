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
const MAX_EMBEDDED_IMAGES = 24;
const IMAGE_MEDIA_PATH = /^word\/media\/.+\.(?:png|jpe?g|gif|webp|bmp|svg)$/iu;

/**
 * Parse word/_rels/document.xml.rels into a relationship ID -> word/media/* path map.
 *
 * @param {string} relsXml
 * @returns {Map<string, string>}
 */
function extractImageRelationships(relsXml) {
  const map = new Map();
  if (!relsXml) return map;

  for (const match of relsXml.matchAll(/<Relationship\b([^>]*?)\/?>/giu)) {
    const attrs = match[1];
    const idMatch = attrs.match(/\bId="([^"]+)"/iu);
    const targetMatch = attrs.match(/\bTarget="([^"]+)"/iu);
    if (!idMatch || !targetMatch) continue;

    const rawTarget = targetMatch[1].replace(/\\/gu, '/').replace(/^\/+/u, '');
    const normalized = rawTarget.startsWith('word/')
      ? rawTarget
      : rawTarget.startsWith('../')
        ? rawTarget.replace(/^\.\.\//u, '')
        : `word/${rawTarget}`;

    if (IMAGE_MEDIA_PATH.test(normalized)) {
      map.set(idMatch[1], normalized);
    }
  }

  return map;
}

/**
 * Extract readable text from a `<w:p>` body while preserving `<w:br/>`, `<w:cr/>`, and `<w:tab/>` spacing.
 *
 * @param {string} pBody
 * @returns {string}
 */
function extractParagraphText(pBody) {
  const tokens = pBody.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:(?:br|cr|tab)\b[^>]*\/?>/giu);
  const parts = [];

  for (const token of tokens) {
    if (token[1] !== undefined) {
      parts.push(decodeXml(token[1]));
    } else {
      parts.push(' ');
    }
  }

  return parts.join('').replace(/\s+/gu, ' ').trim();
}

/**
 * Extract embedded image relationship IDs (`<a:blip r:embed="rId..."/>` or `<v:imagedata r:id="rId..."/>`).
 *
 * @param {string} xmlFragment
 * @returns {string[]}
 */
function extractEmbeddedRelIds(xmlFragment) {
  const ids = [];
  for (const match of xmlFragment.matchAll(/\b(?:r:embed|r:id)="([^"]+)"/giu)) {
    if (match[1]) ids.push(match[1]);
  }
  return ids;
}

/**
 * Extract ordered structured blocks (headings, lists, table rows, paragraphs, inline images)
 * from word/document.xml, stripping `<mc:Fallback>` so text-box content is never duplicated.
 *
 * @param {string} xml
 * @returns {Array<{
 *   kind: 'heading' | 'list' | 'table_row' | 'paragraph' | 'image_only',
 *   text: string,
 *   cells?: string[],
 *   imageRelIds: string[]
 * }>}
 */
function extractDocxBlocks(xml) {
  const cleanedXml = xml.replace(/<mc:Fallback\b[^>]*>[\s\S]*?<\/mc:Fallback>/giu, '');
  const bodyMatch = cleanedXml.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/iu);
  const scope = bodyMatch ? bodyMatch[1] : cleanedXml;

  const blocks = [];
  const topLevel = scope.matchAll(/<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>([\s\S]*?)<\/w:p>/giu);

  for (const match of topLevel) {
    const raw = match[0];

    if (/^<w:tbl\b/iu.test(raw)) {
      for (const rowMatch of raw.matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/giu)) {
        const rowBody = rowMatch[1];
        const cells = [];
        const rowRelIds = [];

        for (const cellMatch of rowBody.matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/giu)) {
          const cellBody = cellMatch[1];
          const cellParts = [];
          for (const pMatch of cellBody.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/giu)) {
            const cellText = extractParagraphText(pMatch[1]);
            if (cellText) cellParts.push(cellText);
          }
          const combinedCell = cellParts.join(' ').replace(/\s+/gu, ' ').trim();
          if (combinedCell) {
            cells.push(combinedCell);
          }
          rowRelIds.push(...extractEmbeddedRelIds(cellBody));
        }

        if (cells.length > 0) {
          blocks.push({
            kind: 'table_row',
            text: cells.join(' | '),
            cells,
            imageRelIds: rowRelIds,
          });
        } else if (rowRelIds.length > 0) {
          blocks.push({
            kind: 'image_only',
            text: '',
            imageRelIds: rowRelIds,
          });
        }
      }
      continue;
    }

    const pBody = match[1] ?? '';
    const styleMatch = pBody.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/iu);
    const styleVal = styleMatch ? styleMatch[1] : '';
    const isHeading = /^(?:Heading|Title|Subtitle)/iu.test(styleVal);
    const isList = /<w:numPr\b/iu.test(pBody) || /^List/iu.test(styleVal);
    const rawText = extractParagraphText(pBody);
    const imageRelIds = extractEmbeddedRelIds(pBody);

    if (!rawText) {
      if (imageRelIds.length > 0) {
        blocks.push({ kind: 'image_only', text: '', imageRelIds });
      }
      continue;
    }

    if (isHeading) {
      blocks.push({ kind: 'heading', text: rawText, imageRelIds });
    } else if (isList) {
      const cleanedItem = rawText.replace(/^[•▪◦■✓➢❑\-*]\s+/u, '');
      blocks.push({ kind: 'list', text: `• ${cleanedItem}`, imageRelIds });
    } else {
      blocks.push({ kind: 'paragraph', text: rawText, imageRelIds });
    }
  }

  return blocks;
}

/**
 * Group extracted DOCX blocks into standardized study pages while preserving
 * structured block metadata and per-page image paths.
 *
 * @param {ReturnType<typeof extractDocxBlocks>} blocks
 * @param {string} fallbackTitle
 * @param {Map<string, string>} relMap
 * @returns {{
 *   pages: Array<{ title: string, text: string, lines: string[], blocks: Array<object>, images: Blob[], _imagePaths: string[] }>,
 *   referencedMedia: Set<string>
 * }}
 */
function buildDocxStudyPages(blocks, fallbackTitle, relMap) {
  const pages = [];
  const referencedMedia = new Set();
  let current = null;
  let bodyCount = 0;

  const ensureCurrent = (title = fallbackTitle) => {
    if (!current) {
      current = { title, lines: [], blocks: [], imagePaths: new Set() };
    }
  };

  const attachRelImages = (relIds) => {
    if (!current || !relIds || relIds.length === 0) return;
    for (const rId of relIds) {
      const mediaPath = relMap.get(rId);
      if (mediaPath) {
        current.imagePaths.add(mediaPath);
        referencedMedia.add(mediaPath);
      }
    }
  };

  const flush = () => {
    if (current && (current.lines.length > 0 || current.title || current.imagePaths.size > 0)) {
      pages.push({
        title: current.title || fallbackTitle,
        text: current.lines.join('\n'),
        lines: [...current.lines],
        blocks: [...current.blocks],
        images: [],
        _imagePaths: [...current.imagePaths],
      });
    }
    current = null;
    bodyCount = 0;
  };

  for (const block of blocks) {
    if (block.kind === 'heading') {
      if (current && current.lines.length > 0) {
        flush();
      }
      if (!current) {
        ensureCurrent(block.text);
      } else {
        current.lines.push(block.text);
        current.blocks.push({ kind: 'heading', text: block.text });
      }
      attachRelImages(block.imageRelIds);
      continue;
    }

    if (block.kind === 'image_only') {
      ensureCurrent(fallbackTitle);
      attachRelImages(block.imageRelIds);
      continue;
    }

    ensureCurrent(fallbackTitle);
    current.lines.push(block.text);
    current.blocks.push(
      block.cells
        ? { kind: block.kind, text: block.text, cells: block.cells }
        : { kind: block.kind, text: block.text },
    );
    attachRelImages(block.imageRelIds);
    bodyCount += 1;

    if (bodyCount >= MAX_PARAGRAPHS_PER_PAGE) {
      flush();
    }
  }

  flush();
  return { pages, referencedMedia };
}

/**
 * Parse a Word (.docx) Blob into standardized study pages and plain text.
 * Rejects legacy binary .doc files with ParserErrorCode.UNSUPPORTED_TYPE.
 *
 * @param {Blob} blob
 * @returns {Promise<{ blob: Blob, slides: Array<{ title: string, text: string, lines: string[], blocks: Array<object>, images: Blob[] }>, parsedText: string, pageCount: number }>}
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
  const relsEntry = zip.file('word/_rels/document.xml.rels');
  const relsXml = relsEntry ? await relsEntry.async('string') : '';
  const relMap = extractImageRelationships(relsXml);

  const blocks = extractDocxBlocks(xml);
  const textBlocks = blocks.filter((b) => b.text);
  if (textBlocks.length === 0) {
    throw new ParserError(
      ParserErrorCode.EMPTY_TEXT,
      'No readable text was found inside this Word document.',
    );
  }

  const fallbackTitle = baseName(fileName(blob)) || 'Word Document';
  const { pages, referencedMedia } = buildDocxStudyPages(blocks, fallbackTitle, relMap);

  // Load media blobs on demand and attach to the pages where they appear
  const blobCache = new Map();
  let loadedCount = 0;
  const loadMediaBlob = async (mediaPath) => {
    if (blobCache.has(mediaPath)) return blobCache.get(mediaPath);
    if (loadedCount >= MAX_EMBEDDED_IMAGES) return null;
    const entry = zip.file(mediaPath);
    if (!entry) return null;
    const bytes = await entry.async('uint8array');
    const mediaBlob = new Blob([bytes], { type: imageMimeType(mediaPath) });
    blobCache.set(mediaPath, mediaBlob);
    loadedCount += 1;
    return mediaBlob;
  };

  for (const page of pages) {
    for (const mediaPath of page._imagePaths) {
      const mediaBlob = await loadMediaBlob(mediaPath);
      if (mediaBlob) page.images.push(mediaBlob);
    }
    delete page._imagePaths;
  }

  // Fallback: attach unreferenced word/media/* files to page 1
  const allMediaFiles = Object.keys(zip.files)
    .filter((entryPath) => IMAGE_MEDIA_PATH.test(entryPath) && !referencedMedia.has(entryPath))
    .sort((a, b) => a.localeCompare(b));

  if (allMediaFiles.length > 0 && pages.length > 0) {
    for (const mediaPath of allMediaFiles) {
      const mediaBlob = await loadMediaBlob(mediaPath);
      if (mediaBlob) pages[0].images.push(mediaBlob);
    }
  }

  const parsedText = textBlocks.map((b) => b.text).join('\n');
  const normalizedBlob =
    blob instanceof Blob ? blob : new Blob([await blob.arrayBuffer()], { type: DOCX_MIME });

  return {
    blob: normalizedBlob,
    slides: pages,
    parsedText,
    pageCount: pages.length || 1,
  };
}
