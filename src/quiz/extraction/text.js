const BULLET_PATTERN = /^\s*(?:[•●▪◦‣·*]|[-–—]|\d+[.)])\s+/u;
const SENTENCE_BOUNDARY = /(?<=[.!?])\s+/u;
const SENTINEL = '\u0000';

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

/**
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeWhitespace(value) {
  return String(value ?? '')
    .replace(/\s+/gu, ' ')
    .trim();
}

/**
 * @param {unknown} line
 * @returns {string}
 */
export function stripBullet(line) {
  return normalizeWhitespace(String(line ?? '').replace(BULLET_PATTERN, ''));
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
  if (/[.!?]$/u.test(text)) {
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
    const bullet = BULLET_PATTERN.test(rawLine);
    const line = stripBullet(rawLine);

    if (!line) {
      continue;
    }

    const slideTitle = line.match(/^slide\s*\d+\s*:\s*(.+)$/iu);
    if (slideTitle) {
      topic = normalizeWhitespace(slideTitle[1]);
      continue;
    }

    if (isMetadataLine(line)) {
      continue;
    }

    if (isLikelyHeading(line)) {
      topic = line;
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
