import { normalizeWhitespace, stripBullet } from './text.js';

const PAGE_NUMBER =
  /^(?:\d+|page\s*\d+|\d+\s*(?:of|\/)\s*\d+|\d+\s*\|\s*p\s*a\s*g\s*e)$/iu;
const SCHOOL_HEADER =
  /^(?:cisc[-\s]|computer science department|department of|college of|university of|school of|software engineering\s*\d*\s*-\s*module|module\s*\d+\b.*lecture|lecture\s*\d+\b|course (?:code|title))/iu;
const PRESENTER_HEADING = /^(?:presented|prepared|submitted|created|authored|compiled)\s+by\b/iu;
const AUTHOR_LABEL =
  /^(?:author|instructor|presenter|professor|teacher|lecturer|name|course|date|updated|created|email|contact)\s*:/iu;
const PERSON_NAME = /^(?:dr|prof|mr|mrs|ms)\.?\s+[a-z][a-z .'-]{1,60}$/iu;
const FIGURE_CAPTION = /^(?:fig(?:ure)?|table|chart|exhibit)\s*\.?\s*\d+\b/iu;
const URL_OR_CITATION =
  /(?:https?:\/\/|www\.|doi:|\bdoi\.org\b|\bet\s+al\.?\b|\bretrieved\b|\bpp?\.\s*\d+)/iu;
const BULLET_LINE = /^\s*(?:[-*•▪◦■✓➢❑]|\d+[.)]|o)\s+/iu;

const SECTION_PATTERNS = [
  {
    label: 'devotional',
    pattern:
      /^(?:a reading of the holy gospel|holy gospel|gospel(?:\s+reading)?|prayers?|lasallian prayers?|reflection|devotional|scripture(?:\s+reading)?|let us pray|let us remember)\b/iu,
  },
  {
    label: 'references',
    pattern: /^(?:references?|bibliography|works cited|citations?|further reading|sources)\b/iu,
  },
  {
    label: 'learning outcomes',
    pattern:
      /^(?:learning\s+(?:outcomes?|objectives?|targets?|goals?)|course learning outcomes?|intended learning outcomes?|module outcomes?|(?:clo|tlo)s?\b|clo\/tlo outcomes?)\b/iu,
  },
  {
    label: 'seatwork/instructions',
    pattern:
      /^(?:seatwork|activities?\b(?!\s+(?:diagram|model))|exercises?|rubrics?|instructions?|assessment(?:\s+prompts?)?|enabling assessment|assignments?|quizzes?|group work|discussion questions?)\b/iu,
  },
  {
    label: 'closing/agenda',
    pattern:
      /^(?:thank you|thanks|questions?\s*\?*|q\s*&\s*a|agenda|outline|table of contents|title slide|cover slide)\b/iu,
  },
  {
    label: 'title/cover',
    pattern:
      /^(?:module\s*\d+|university|college|department|school|title slide|cover slide|title|cover)\b/iu,
  },
];

const EXCLUDED_CONTENT = [
  {
    label: 'devotional',
    pattern:
      /\b(?:prayers?|gospel(?:\s+reading)?|reflection|devotional|scripture|lasallian|holy gospel)\b/iu,
  },
  {
    label: 'presenter/author',
    pattern:
      /\b(?:presented|prepared|submitted|authored|compiled)\s+by\b|\b(?:instructor|presenter|professor|lecturer)\s*:|\b(?:dr|prof|mr|mrs|ms)\.?\s+[a-z]/iu,
  },
  {
    label: 'school/course header',
    pattern:
      /\b(?:cisc-computer science department|computer science department|software engineering\s*\d*\s*-\s*module|p\s*a\s*g\s*e|page\s*\d+)\b/iu,
  },
  {
    label: 'learning outcomes',
    pattern:
      /\b(?:learning\s+(?:outcomes?|objectives?|targets?)|course learning outcomes?|intended learning outcomes?|clo\/tlo|(?:clo|tlo)\s*\d+)\b/iu,
  },
  {
    label: 'references/citations',
    pattern: /(?:https?:\/\/|www\.|doi:|\bdoi\.org\b|\bet\s+al\.?\b|\b(?:references?|bibliography|works cited)\b)/iu,
  },
  {
    label: 'seatwork/instructions',
    pattern:
      /\b(?:seatwork|rubrics?|assessment prompts?|enabling assessment|instructions?:|discussion questions?)\b/iu,
  },
  {
    label: 'closing/agenda',
    pattern: /\b(?:thank you|q\s*&\s*a|agenda|table of contents)\b|questions\?/iu,
  },
  {
    label: 'title/cover',
    pattern:
      /^(?:module\s*\d+|title slide|cover slide|university of|college of|department of|school of)\b|\b(?:title|cover) slide\b/iu,
  },
  {
    label: 'figure/table',
    pattern: /\b(?:fig(?:ure)?|table|chart)\s*\.?\s*\d+\b/iu,
  },
];

/**
 * @param {unknown} value
 * @returns {string}
 */
function lineValue(value) {
  return normalizeWhitespace(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isBulletLine(value) {
  return BULLET_LINE.test(String(value ?? ''));
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function slideTitle(value) {
  const line = lineValue(value);
  const match = line.match(/^slide\s*\d+\s*:\s*(.+)$/iu);
  return match ? lineValue(match[1]) : '';
}

/**
 * @param {unknown} value
 * @returns {{ label: string, pattern: RegExp } | null}
 */
function sectionMatch(value) {
  const title = stripBullet(lineValue(value))
    .replace(/^\d+(?:\.\d+)*[.)]?\s*/u, '')
    .replace(/^[-–—]\s*/u, '')
    .trim();
  if (!title) {
    return null;
  }
  return SECTION_PATTERNS.find((entry) => entry.pattern.test(title)) ?? null;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isExcludedSectionHeading(value) {
  return Boolean(sectionMatch(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isExcludedLine(value) {
  const raw = String(value ?? '');
  const line = lineValue(raw);
  if (!line) {
    return true;
  }
  const title = slideTitle(line);
  if (title && sectionMatch(title)) {
    return true;
  }
  const candidate = title || stripBullet(line);
  return (
    PAGE_NUMBER.test(candidate) ||
    SCHOOL_HEADER.test(candidate) ||
    PRESENTER_HEADING.test(candidate) ||
    AUTHOR_LABEL.test(candidate) ||
    PERSON_NAME.test(candidate) ||
    FIGURE_CAPTION.test(candidate) ||
    URL_OR_CITATION.test(candidate)
  );
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function looksLikeLessonHeading(value, allowSingleWord = false) {
  const raw = String(value ?? '');
  const line = lineValue(raw);
  if (!line || isBulletLine(raw)) {
    return false;
  }
  const title = slideTitle(line);
  const candidate = title || stripBullet(line);
  if (!candidate || sectionMatch(candidate) || isExcludedLine(line)) {
    return false;
  }
  if (/[.!?]$/u.test(candidate)) {
    return false;
  }
  if (/^\d+(?:\.\d+)*[.)]?\s+\S/u.test(candidate)) {
    return true;
  }

  const words = candidate.match(/[a-z][a-z'-]*/giu) ?? [];
  if (words.length === 0 || words.length > 14) {
    return false;
  }
  if (words.length === 1) {
    return allowSingleWord && words[0].length >= 3 && /^[A-Z]/u.test(candidate);
  }
  const titleWords = words.filter((word) => /^[A-Z]/u.test(word)).length;
  const allCaps = words.length >= 2 && words.every((word) => word === word.toUpperCase());
  return allCaps || titleWords >= Math.ceil(words.length * 0.6);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isShortHeadingFragment(value) {
  const line = stripBullet(lineValue(value));
  if (!line || /[.!?]$/u.test(line)) {
    return false;
  }
  const words = line.match(/[a-z][a-z'-]*/giu) ?? [];
  return words.length > 0 && words.length <= 3;
}

/**
 * Remove excluded lines and whole non-lesson sections from source text.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function filterLessonText(value) {
  const lines = String(value ?? '').split(/\r?\n/u);
  const output = [];
  let skipping = '';

  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index];
    const line = lineValue(rawLine);
    if (!line) {
      if (!skipping) {
        output.push('');
      }
      continue;
    }

    const title = slideTitle(line);
    const section = sectionMatch(title || stripBullet(line));
    if (section) {
      skipping = section.label;
      continue;
    }

    const nextLine = lineValue(lines[index + 1]);
    if (isShortHeadingFragment(line) && isShortHeadingFragment(nextLine)) {
      const joinedSection = sectionMatch(`${stripBullet(line)} ${stripBullet(nextLine)}`);
      if (joinedSection) {
        skipping = joinedSection.label;
        index += 1;
        continue;
      }
    }

    if (skipping) {
      if (looksLikeLessonHeading(line, skipping === 'closing/agenda')) {
        skipping = '';
        output.push(rawLine);
      }
      continue;
    }

    if (isExcludedLine(line) || FIGURE_CAPTION.test(stripBullet(line))) {
      continue;
    }
    output.push(rawLine);
  }

  return output.join('\n').trim();
}

/**
 * Find excluded non-lesson content in a short question field.
 *
 * @param {unknown} value
 * @returns {string[]}
 */
export function findExcludedContent(value) {
  const text = lineValue(value);
  if (!text) {
    return [];
  }

  return EXCLUDED_CONTENT.filter((entry) => entry.pattern.test(text)).map(
    (entry) => entry.label,
  );
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function containsExcludedContent(value) {
  return findExcludedContent(value).length > 0;
}
