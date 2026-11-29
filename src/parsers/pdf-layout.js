const BULLET_START = /^(?:[•▪◦■✓➢❑⚬●○]|[-*])\s+/u;
const TERMINAL = /[.!?]["')\]]*$/u;
const NO_MERGE_AFTER = /[:;]$/u;
const HYPHEN_END = /[-–—]$/u;
const PAGE_HEADER =
  /^(?:\d+\s*\|\s*p\s*a\s*g\s*e|page\s*\d+|\d+\s*(?:of|\/)\s*\d+|cisc[-\s]|computer science department|department of|college of|university of|school of|software engineering\s*\d*\s*-\s*module|module\s*\d+\b.*lecture|lecture\s*\d+)\b/iu;

/**
 * @param {unknown} value
 * @param {number} fallback
 * @returns {number}
 */
function numberValue(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * @param {string} value
 * @returns {number}
 */
function wordCount(value) {
  return (value.match(/[a-z][a-z'-]*/giu) ?? []).length;
}

const KERNING_EXCLUDED_TAIL = new Set([
  'an', 'and', 'are', 'as', 'at', 'axis', 'be', 'bits', 'but', 'by', 'bytes',
  'can', 'code', 'data', 'do', 'edge', 'elements', 'file', 'for', 'form', 'from',
  'go', 'has', 'in', 'into', 'is', 'items', 'language', 'line', 'matrix', 'mode',
  'no', 'node', 'nodes', 'not', 'notation', 'of', 'on', 'or', 'page', 'part',
  'programming', 'so', 'step', 'that', 'the', 'this', 'tier', 'times', 'to',
  'tree', 'type', 'unit', 'up', 'use', 'user', 'value', 'values', 'variable',
  'variables', 'vector', 'view', 'was', 'when', 'will', 'with', 'work',
]);

/**
 * Repair single-letter PDF kerning splits such as "W rite" -> "Write".
 *
 * @param {string} value
 * @returns {string}
 */
export function fixPdfKerning(value) {
  return String(value ?? '').replace(
    /\b([B-HJ-Z])\s+([a-z]{2,})\b/gu,
    (match, letter, rest) => (KERNING_EXCLUDED_TAIL.has(rest) ? match : `${letter}${rest}`),
  );
}

/**
 * @param {string} value
 * @returns {string}
 */
function cleanLine(value) {
  return fixPdfKerning(
    value
      .replace(/\s+/gu, ' ')
      .replace(/\s+([,.;:!?])/gu, '$1')
      .trim(),
  );
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function isHeadingFragment(value) {
  const text = value.trim();
  if (
    !text ||
    BULLET_START.test(text) ||
    text.length > 60 ||
    /[.!?;:,]$/u.test(text)
  ) {
    return false;
  }
  const count = wordCount(text);
  return count >= 1 && count <= 3;
}

/**
 * @param {object} left
 * @param {object} right
 * @returns {boolean}
 */
function sameFontSize(left, right) {
  const larger = Math.max(left.size, right.size) || 1;
  return Math.abs(left.size - right.size) <= larger * 0.3;
}

/**
 * Join headings that PDF extraction split across adjacent text boxes.
 *
 * @param {object[]} lines
 * @returns {object[]}
 */
function mergeSplitHeadings(lines) {
  const merged = [...lines];
  let index = 0;

  while (index < merged.length - 1) {
    const left = merged[index];
    const right = merged[index + 1];
    const leftText = left.text.trim();
    const rightText = right.text.trim();
    const leftParts = left.parts ?? 1;

    if (
      leftParts < 3 &&
      isHeadingFragment(leftText) &&
      isHeadingFragment(rightText) &&
      sameFontSize(left, right) &&
      wordCount(`${leftText} ${rightText}`) <= 5
    ) {
      const addingLowercase = /^[a-z]/u.test(rightText);
      if (leftParts < 2 || addingLowercase) {
        merged.splice(index, 2, {
          ...left,
          text: cleanLine(`${leftText} ${rightText}`),
          size: Math.max(left.size, right.size),
          parts: leftParts + 1,
        });
        continue;
      }
    }
    index += 1;
  }

  return merged;
}

/**
 * @param {object} previous
 * @param {object} next
 * @returns {boolean}
 */
function isWrappedContinuation(previous, next) {
  const before = previous.text.trim();
  const after = next.text.trim();
  if (!before || !after || BULLET_START.test(after) || TERMINAL.test(before)) {
    return false;
  }
  if (NO_MERGE_AFTER.test(before) || PAGE_HEADER.test(before)) {
    return false;
  }
  if (previous.size > 0 && next.size > 0) {
    if (previous.size > next.size * 1.35 || next.size > previous.size * 1.4) {
      return false;
    }
  }
  if (HYPHEN_END.test(before) || /[,;]$/u.test(before)) {
    return true;
  }
  if (BULLET_START.test(before) && !BULLET_START.test(after)) {
    return true;
  }
  return /^[a-z(]/u.test(after);
}

/**
 * @param {object[]} lines
 * @returns {object[]}
 */
function mergeWrappedLines(lines) {
  const merged = [];

  for (const line of lines) {
    const previous = merged[merged.length - 1];
    if (previous && isWrappedContinuation(previous, line)) {
      const glue = HYPHEN_END.test(previous.text.trim()) ? '' : ' ';
      previous.text = cleanLine(`${previous.text}${glue}${line.text}`);
      previous.size = Math.max(previous.size, line.size);
      previous.parts = 1;
    } else {
      merged.push({ ...line });
    }
  }

  return merged;
}

/**
 * Reconstruct readable lines from pdf.js text items using their positions.
 * The function groups same-baseline fragments, joins split headings, and
 * merges wrapped continuation lines without changing source text semantics.
 *
 * @param {object[]} items
 * @returns {string}
 */
export function reconstructPdfPage(items) {
  const lines = [];
  let current = null;

  const flush = () => {
    if (!current) {
      return;
    }
    const text = cleanLine(current.text);
    if (text) {
      lines.push({ ...current, text });
    }
    current = null;
  };

  for (const item of Array.isArray(items) ? items : []) {
    const raw = typeof item?.str === 'string' ? item.str : '';
    if (!raw.trim()) {
      if (item?.hasEOL) {
        flush();
      }
      continue;
    }

    const transform = Array.isArray(item.transform) ? item.transform : [];
    const x = numberValue(transform[4], 0);
    const y = numberValue(transform[5], 0);
    const width = Math.max(0, numberValue(item.width, 0));
    const height =
      Math.abs(numberValue(item.height, 0)) ||
      Math.abs(numberValue(transform[3], 0)) ||
      10;
    const right = x + (width || raw.trim().length * height * 0.5);
    const text = raw.trim();

    if (!current) {
      current = { text, left: x, right, size: height, parts: 1 };
    } else {
      const tolerance = Math.min(16, Math.max(1.5, Math.min(current.size, height) * 0.5));
      const maxGap = Math.max(60, Math.min(current.size, height) * 5);
      const sameBaseline =
        Math.abs(y - current.y) <= tolerance &&
        x >= current.left - 2 &&
        x - current.right <= maxGap;

      if (sameBaseline) {
        if (/^[,.;:!?)\]}]/u.test(text)) {
          current.text += text;
        } else {
          current.text += ` ${text}`;
        }
        current.right = Math.max(current.right, right);
        current.size = Math.max(current.size, height);
      } else {
        flush();
        current = { text, left: x, right, size: height, parts: 1 };
      }
    }

    current.y = y;
    if (item.hasEOL) {
      flush();
    }
  }

  flush();
  return mergeWrappedLines(mergeSplitHeadings(lines))
    .map((line) => line.text)
    .join('\n');
}
