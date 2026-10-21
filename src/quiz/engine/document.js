/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function textValue(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * @param {unknown} slides
 * @returns {string}
 */
function slidesText(slides) {
  if (!Array.isArray(slides)) {
    return '';
  }

  const parts = [];
  for (const slide of slides) {
    if (typeof slide === 'string') {
      parts.push(slide);
      continue;
    }
    if (!isRecord(slide)) {
      continue;
    }

    parts.push(textValue(slide.title));
    parts.push(textValue(slide.text));
    parts.push(textValue(slide.content));
    if (Array.isArray(slide.lines)) {
      parts.push(...slide.lines.map(textValue));
    }
  }

  return parts.filter(Boolean).join('\n');
}

/**
 * Resolve source text from a string or a stored document record.
 *
 * @param {unknown} document
 * @returns {string}
 */
export function documentText(document) {
  if (typeof document === 'string') {
    return document.trim();
  }
  if (!isRecord(document)) {
    return '';
  }

  const parsed = textValue(document.parsedText);
  if (parsed) {
    return parsed;
  }

  const direct = textValue(document.text) || textValue(document.content);
  if (direct) {
    return direct;
  }

  return slidesText(document.slides);
}
