const BULLET_GLYPHS = /[•●▪▫◦‣·∙■□◾◽➢➤➔→⇒✓✔❑☐⚬○∗*]/u;
const BULLET_GLYPHS_ALL = /[•●▪▫◦‣·∙■□◾◽➢➤➔→⇒✓✔❑☐⚬○∗*]/gu;
const BULLET_PATTERN = /^\s*(?:[-–—]\s+|[oO]\s+|\d+[.)]\s+)/u;
const SENTENCE_BOUNDARY = /(?<=[.!?])\s+/u;
const SENTINEL = '\u0000';

const NON_TOPICS = new Set([
  'agenda',
  'conclusion',
  'conclusions',
  'example',
  'examples',
  'introduction',
  'learning objectives',
  'learning outcome',
  'learning outcomes',
  'learning target',
  'may include',
  'outline',
  'overview',
  'q&a',
  'questions',
  'references',
  'summary',
  'table of contents',
  'thank you',
  'the architectural model illustrates',
  'the end',
]);

const TOPIC_SMALL_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'by',
  'for',
  'from',
  'in',
  'of',
  'on',
  'or',
  'the',
  'to',
  'vs',
  'with',
]);

const TOPIC_ACRONYMS = new Set([
  'ADL',
  'ADLS',
  'AI',
  'API',
  'ATC',
  'CIM',
  'CLO',
  'MDA',
  'MVC',
  'PDF',
  'PIM',
  'PSM',
  'RE',
  'SRS',
  'TDD',
  'TLO',
  'UML',
]);

const MONTHS =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';

const ABBREVIATIONS = [
  'e.g.',
  'i.e.',
  'etc.',
  'vs.',
  'Dr.',
  'Mr.',
  'Mrs.',
  'Ms.',
  'Prof.',
  'Fig.',
  'No.',
  'Ph.D.',
  'U.S.',
  'U.K.',
];

const DATE_ONLY_PATTERNS = [
  new RegExp(`^(?:${MONTHS})\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s*\\d{4})?$`, 'i'),
  new RegExp(`^\\d{1,2}\\s+(?:${MONTHS})\\s+\\d{4}$`, 'i'),
  /^\d{4}-\d{2}-\d{2}(?:[t ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:z|[+-]\d{2}:?\d{2})?)?$/i,
  /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/,
  /^(?:spring|summer|fall|autumn|winter)\s+\d{4}$/i,
];

const STRUCTURAL_LABELS = new Set([
  'agenda',
  'discussion',
  'introduction',
  'key concepts',
  'key terms',
  'learning objectives',
  'outline',
  'overview',
  'questions',
  'q&a',
  'references',
  'summary',
  'the end',
  'thank you',
  'thanks',
]);

const KERNING_EXCLUDED_TAIL = new Set([
  'an', 'and', 'are', 'as', 'at', 'axis', 'be', 'bits', 'but', 'by', 'bytes',
  'can', 'code', 'data', 'do', 'edge', 'elements', 'file', 'for', 'form', 'from',
  'go', 'has', 'in', 'into', 'is', 'items', 'language', 'line', 'matrix', 'mode',
  'no', 'node', 'nodes', 'not', 'notation', 'of', 'on', 'or', 'page', 'part',
  'programming', 'so', 'step', 'that', 'the', 'this', 'tier', 'times', 'to',
  'tree', 'type', 'unit', 'up', 'use', 'user', 'value', 'values', 'variable',
  'variables', 'vector', 'view', 'was', 'when', 'will', 'with', 'work',
]);

const LIGATURE_EXCLUDED_PREFIX = new Set(['hi', 'lo', 'sci']);
const LIGATURE_STANDALONE_PREFIX = new Set([
  'an', 'and', 'are', 'as', 'at', 'be', 'been', 'but', 'by', 'can', 'did', 'do',
  'does', 'for', 'from', 'had', 'has', 'have', 'he', 'her', 'his', 'if', 'into',
  'is', 'it', 'its', 'may', 'must', 'my', 'no', 'not', 'on', 'or', 'our', 'she',
  'so', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they', 'this',
  'those', 'to', 'up', 'was', 'we', 'were', 'when', 'where', 'which', 'while',
  'who', 'will', 'with', 'you', 'your',
]);
const LIGATURE_STANDALONE_SUFFIX = new Set([
  'about', 'after', 'and', 'are', 'as', 'at', 'be', 'been', 'before', 'between',
  'but', 'by', 'can', 'code', 'data', 'during', 'file', 'for', 'form', 'from',
  'had', 'has', 'have', 'in', 'into', 'is', 'line', 'list', 'may', 'mode', 'must',
  'not', 'of', 'on', 'only', 'onto', 'or', 'over', 'page', 'part', 'room', 'step',
  'that', 'the', 'these', 'this', 'those', 'through', 'time', 'to', 'type',
  'under', 'was', 'were', 'when', 'where', 'which', 'while', 'who', 'will',
  'with', 'work',
]);

/**
 * Repair PDF kerning & ligature splits such as "W rite" -> "Write",
 * "pro fi le" -> "profile", "de fi nition" -> "definition", and "of fl ine" -> "offline".
 *
 * @param {unknown} value
 * @returns {string}
 */
export function fixPdfKerning(value) {
  let text = String(value ?? '');

  // 1. Interior split ligatures: prefix + space + (ffi|ffl|fi|fl|ff) + space + suffix
  text = text.replace(
    /\b([A-Za-z]{1,12})\s+(ffi|ffl|fi|fl|ff)\s+([a-z]{1,14})\b/gu,
    (match, prefix, lig, suffix) => {
      const lowPrefix = prefix.toLowerCase();
      const lowSuffix = suffix.toLowerCase();
      if (
        (lig === 'fi' && LIGATURE_EXCLUDED_PREFIX.has(lowPrefix)) ||
        LIGATURE_STANDALONE_PREFIX.has(lowPrefix) ||
        (lowPrefix === 'a' && lig !== 'ff') ||
        (lowPrefix === 'of' && lig !== 'fl') ||
        (lowPrefix === 'in' && lig === 'fi' && lowSuffix === 'le') ||
        LIGATURE_STANDALONE_SUFFIX.has(lowSuffix)
      ) {
        return match;
      }
      return `${prefix}${lig}${suffix}`;
    },
  );

  // 2. Leading split ligatures: (ffi|ffl|fi|fl|ff) + space + suffix (e.g. "fi le" -> "file")
  text = text.replace(
    /(?<![A-Za-z])(ffi|ffl|fi|fl|ff)\s+([a-z]{2,})\b/gu,
    (match, lig, suffix, offset, full) => {
      if (lig === 'fi') {
        const before = full.slice(Math.max(0, offset - 6), offset).trim().toLowerCase();
        const prevWord = before.split(/\s+/u).pop() ?? '';
        if (LIGATURE_EXCLUDED_PREFIX.has(prevWord)) {
          return match;
        }
      }
      if (LIGATURE_STANDALONE_SUFFIX.has(suffix.toLowerCase())) {
        return match;
      }
      return `${lig}${suffix}`;
    },
  );

  // 3. Trailing split ligatures: prefix + space + (ffi|ffl|fi|fl|ff) (e.g. "sta ff" -> "staff")
  text = text.replace(
    /\b([A-Za-z]{1,12})\s+(ffi|ffl|fi|fl|ff)\b/gu,
    (match, prefix, lig) => {
      const lowPrefix = prefix.toLowerCase();
      if (
        (lig === 'fi' && LIGATURE_EXCLUDED_PREFIX.has(lowPrefix)) ||
        LIGATURE_STANDALONE_PREFIX.has(lowPrefix) ||
        lowPrefix === 'a' ||
        lowPrefix === 'of' ||
        lowPrefix === 'in'
      ) {
        return match;
      }
      return `${prefix}${lig}`;
    },
  );

  // 4. Single uppercase-letter splits (e.g. "W rite" -> "Write")
  return text.replace(
    /\b([B-HJ-Z])\s+([a-z]{2,})\b/gu,
    (match, letter, rest) => (KERNING_EXCLUDED_TAIL.has(rest) ? match : `${letter}${rest}`),
  );
}

/**
 * Check whether text contains unbalanced parentheses, brackets, or double quotes.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function hasUnbalancedDelimiters(value) {
  const text = String(value ?? '');
  let parenDepth = 0;
  let bracketDepth = 0;
  let curlyDepth = 0;
  let straightQuotes = 0;

  for (const ch of text) {
    if (ch === '(') parenDepth += 1;
    else if (ch === ')') {
      parenDepth -= 1;
      if (parenDepth < 0) return true;
    } else if (ch === '[') bracketDepth += 1;
    else if (ch === ']') {
      bracketDepth -= 1;
      if (bracketDepth < 0) return true;
    } else if (ch === '\u201c') curlyDepth += 1;
    else if (ch === '\u201d') {
      curlyDepth -= 1;
      if (curlyDepth < 0) return true;
    } else if (ch === '"') {
      straightQuotes += 1;
    }
  }

  return parenDepth !== 0 || bracketDepth !== 0 || curlyDepth !== 0 || straightQuotes % 2 !== 0;
}

/**
 * Strip trailing author attribution after a quote (e.g. '..." — Donald E. Knuth' or '..." Donald E.').
 *
 * @param {unknown} value
 * @returns {string}
 */
export function stripQuoteAttribution(value) {
  let text = String(value ?? '').trim();
  if (!text) return '';

  // Clean paired quote + trailing author attribution, e.g. 'is "the study of algorithms" Donald E. Knuth.'
  text = text.replace(
    /["\u201c]([^"\u201c\u201d]{3,})["\u201c\u201d]\s*(?:[-–—]\s*)?[A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]*){0,4}\s*\.?$/u,
    '$1',
  );

  // Clean unpaired trailing quote + author attribution, e.g. 'the study of algorithms“ Donald E'
  text = text.replace(
    /["\u201c\u201d]\s*(?:[-–—]\s*)?[A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]*){0,4}\s*\.?$/u,
    '',
  );

  // Strip balanced outer quotes if the whole string was quoted
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith('\u201c') && text.endsWith('\u201d'))
  ) {
    text = text.slice(1, -1).trim();
  }

  return text.trim();
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeWhitespace(value) {
  return fixPdfKerning(
    String(value ?? '')
      .normalize('NFKC')
      .replace(/[\u200b-\u200d\ufeff]/gu, '')
      .replace(/\s+/gu, ' ')
      .trim(),
  );
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function hasBullet(value) {
  return BULLET_GLYPHS.test(value) || BULLET_PATTERN.test(value);
}

/**
 * @param {unknown} line
 * @returns {string}
 */
export function stripBullet(line) {
  const withoutGlyphs = String(line ?? '').replace(BULLET_GLYPHS_ALL, ' ');
  return normalizeWhitespace(withoutGlyphs.replace(BULLET_PATTERN, ''));
}

/**
 * @param {string} value
 * @returns {string}
 */
function titleCaseTopic(value) {
  const words = value.split(' ');
  return words
    .map((word, index) => {
      if (TOPIC_ACRONYMS.has(word.toUpperCase())) {
        return word.toUpperCase();
      }
      if (index > 0 && TOPIC_SMALL_WORDS.has(word.toLowerCase())) {
        return word.toLowerCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

const TOPIC_VERB_OR_PREP_START =
  /^(?:adds|controls|balances|prevents|reduces|improves|increases|decreases|uses|creates|allows|provides|handles|manages|enables|supports|ensures|learns|causes|shows|defines|describes|requires|produces|performs|stores|connects|helps|keeps|makes|takes|gives|sets|fits|penalizes|minimizes|maximizes|shrinks|avoids|applies|checks|tracks|captures|separates|combines|evaluates|organizes|contains|includes|depends|relies|focuses|involves|during|when|while|where|after|before|because|since|although|though|if|unless|until|without|within|through|between|among|into|onto|upon|under|over|about|toward|towards|against|despite|throughout)\s+/iu;

/**
 * Normalize a section heading into a display topic and discard structural labels.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function cleanTopic(value) {
  let topic = stripBullet(normalizeWhitespace(value))
    .replace(/^slide\s*\d+\s*:\s*/iu, '')
    .replace(/^\d+(?:\.\d+)*[.)]?\s+/u, '')
    .replace(/^\d+(?:\.\d+)*[.)]\s*/u, '')
    .replace(/[.:;]+$/u, '')
    .trim();

  if (!topic || /[?]$/u.test(topic)) {
    return '';
  }

  if (topic.includes('>')) {
    topic = topic.split('>').pop().trim();
  }

  topic = topic
    .replace(/^(?:example|note)\s*:\s*/iu, '')
    .replace(/^(?:the\s+)?(?:architectural|system)\s+model\s+illustrates$/iu, '')
    .trim();

  const lower = topic.toLowerCase();
  const alphaCount = (topic.match(/[A-Za-z]/gu) ?? []).length;
  if (
    !topic ||
    alphaCount < 2 ||
    /^\d+(?:\s*[-–—]\s*\d+)?%?/u.test(topic) ||
    /:[^:\n]*,/u.test(topic) ||
    /[=^_*+<>\\]/u.test(topic) ||
    TOPIC_VERB_OR_PREP_START.test(topic) ||
    NON_TOPICS.has(lower) ||
    /^slide\s*\d+/iu.test(lower) ||
    /^(?:it|this|that|these|those|they|we|you)\s+(?:is|are|was|were|can|will|has|have)\b/iu.test(
      topic,
    ) ||
    /\b(?:with|of|the|is|a)\s*$/iu.test(topic)
  ) {
    return '';
  }

  const words = topic.match(/[A-Za-z][A-Za-z'-]*/gu) ?? [];
  const capsWords = words.filter((word) => word.length >= 2 && word === word.toUpperCase());
  const hasCapsRun = /(?:\b[A-Z]{2,}\b[^A-Za-z]+){2}/u.test(topic);
  const isAllCaps = words.length > 0 && capsWords.length === words.length;
  const isMostlyCaps = capsWords.length >= 2 && capsWords.length / words.length >= 0.5;

  return isAllCaps || hasCapsRun || isMostlyCaps ? titleCaseTopic(topic) : topic;
}

/**
 * @param {string} line
 * @returns {boolean}
 */
function isDateOnly(line) {
  return DATE_ONLY_PATTERNS.some((pattern) => pattern.test(line));
}

/**
 * Detect slide metadata, author/date lines, and structural slide headings.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isMetadataLine(value) {
  const line = stripBullet(value);
  if (!line) {
    return true;
  }

  const lower = line.toLowerCase().replace(/[.!?]+$/u, '').trim();

  if (/^(?:slide|page)\s*\d+\b/iu.test(line)) {
    return true;
  }
  if (/^\d+(?:\s*(?:of|\/)\s*\d+)?$/u.test(line)) {
    return true;
  }
  if (
    /^(?:prepared|presented|created|authored|written|compiled)\s+by\b/iu.test(line)
  ) {
    return true;
  }
  if (
    /^(?:author|instructor|presenter|professor|teacher|name|course|date|updated|created|lecture|semester|term|class|topic|unit|chapter|email|contact|organization|institution)\s*:/iu.test(
      line,
    )
  ) {
    return true;
  }
  if (
    /^(?:dr|prof|mr|mrs|ms)\.?\s+[a-z][a-z .'-]*$/iu.test(line) &&
    line.split(/\s+/u).length <= 6
  ) {
    return true;
  }
  if (/^(?:lecture|class|unit|chapter)\s+\d+\b/iu.test(line)) {
    return true;
  }
  if (isDateOnly(lower)) {
    return true;
  }
  if (STRUCTURAL_LABELS.has(lower)) {
    return true;
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(line) || /^https?:\/\//iu.test(line)) {
    return true;
  }

  return false;
}

/**
 * @param {string} text
 * @returns {string}
 */
function protectAbbreviations(text) {
  let protectedText = text;

  for (const abbreviation of ABBREVIATIONS) {
    const escaped = abbreviation.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    protectedText = protectedText.replace(
      new RegExp(escaped, 'giu'),
      (match) => match.replace(/\./gu, SENTINEL),
    );
  }

  // Protect single-letter middle/first initials like "Donald E. Knuth" or "J. R. Smith"
  protectedText = protectedText.replace(/\b([A-Z])\.(?=\s+[A-Z])/gu, `$1${SENTINEL}`);

  return protectedText.replace(/(\d)\.(\d)/gu, `$1${SENTINEL}$2`);
}

/**
 * Split text on sentence-ending punctuation while preserving common abbreviations.
 *
 * @param {unknown} value
 * @returns {string[]}
 */
export function splitSentences(value) {
  const text = normalizeWhitespace(value);
  if (!text) {
    return [];
  }

  return protectAbbreviations(text)
    .split(SENTENCE_BOUNDARY)
    .map((sentence) => normalizeWhitespace(sentence.replaceAll(SENTINEL, '.')))
    .filter(Boolean);
}

/**
 * @param {string} text
 * @returns {boolean}
 */
export function isLikelyHeading(text) {
  const words = text.match(/[a-z][a-z'-]*/giu) ?? [];
  if (words.length === 0) {
    return true;
  }
  if (/[.!?]$/u.test(text) || TOPIC_VERB_OR_PREP_START.test(text)) {
    return false;
  }
  if (words.length <= 4) {
    return true;
  }

  const titleWords = words.filter((word) => /^[A-Z]/u.test(word)).length;
  return titleWords >= Math.ceil(words.length * 0.6);
}

/**
 * Turn raw lecture text or slide text into sentence units, preserving bullets.
 * Headings update the topic carried by subsequent units.
 *
 * @param {unknown} text
 * @returns {Array<{ text: string, bullet: boolean, topic: string }>}
 */
export function splitIntoUnits(text) {
  const units = [];
  const lines = String(text ?? '').split(/\r?\n/u);
  let topic = '';

  for (const rawLine of lines) {
    const bullet = hasBullet(rawLine);
    const line = stripBullet(rawLine);

    if (!line) {
      continue;
    }

    const slideTitle = line.match(/^slide\s*\d+\s*:\s*(.+)$/iu);
    if (slideTitle) {
      const cleaned = cleanTopic(slideTitle[1]);
      if (cleaned) {
        topic = cleaned;
      }
      continue;
    }

    if (isMetadataLine(line)) {
      continue;
    }

    if (isLikelyHeading(line)) {
      const cleaned = cleanTopic(line);
      if (cleaned) {
        topic = cleaned;
      }
      continue;
    }

    for (const sentence of splitSentences(line)) {
      if (!isMetadataLine(sentence)) {
        units.push({ text: sentence, bullet, topic });
      }
    }
  }

  return units;
}
