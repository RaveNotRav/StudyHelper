const FILE_SIZE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];

/**
 * @param {number} value
 * @param {number} decimals
 * @returns {string}
 */
function toFixedTrimmed(value, decimals) {
  return value
    .toFixed(decimals)
    .replace(/\.0+$/, '')
    .replace(/(\.\d*[1-9])0+$/, '$1');
}

/**
 * Format a byte count with binary units.
 *
 * @param {number} bytes
 * @param {{ base?: number, decimals?: number }} [options]
 * @returns {string}
 */
export function formatFileSize(bytes, options = {}) {
  const { base = 1024, decimals = 1 } = options;

  if (!Number.isFinite(base) || base <= 1) {
    throw new TypeError('base must be a finite number greater than 1');
  }
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 6) {
    throw new TypeError('decimals must be an integer between 0 and 6');
  }

  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) {
    return '0 B';
  }

  const exponent = Math.min(
    Math.floor(Math.log(value) / Math.log(base)),
    FILE_SIZE_UNITS.length - 1,
  );
  const scaled = value / base ** exponent;
  const precision = exponent === 0 ? 0 : decimals;

  return `${toFixedTrimmed(scaled, precision)} ${FILE_SIZE_UNITS[exponent]}`;
}

/**
 * @param {unknown} value
 * @returns {Date | null}
 */
function toDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
  }

  if (typeof value !== 'string' && typeof value !== 'number') {
    return null;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Format a date using Intl.
 *
 * @param {string | number | Date} value
 * @param {Intl.DateTimeFormatOptions & { locale?: string }} [options]
 * @returns {string}
 */
export function formatDate(value, options = {}) {
  const date = toDate(value);
  if (!date) {
    return '';
  }

  const { locale, ...formatOptions } = options;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    ...formatOptions,
  }).format(date);
}

/**
 * Format a date and time using Intl.
 *
 * @param {string | number | Date} value
 * @param {Intl.DateTimeFormatOptions & { locale?: string }} [options]
 * @returns {string}
 */
export function formatDateTime(value, options = {}) {
  const date = toDate(value);
  if (!date) {
    return '';
  }

  const { locale, ...formatOptions } = options;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    ...formatOptions,
  }).format(date);
}

/**
 * Format seconds as `M:SS` or `H:MM:SS`.
 *
 * @param {number} totalSeconds
 * @returns {string}
 */
export function formatDuration(totalSeconds) {
  const value = Number(totalSeconds);
  const seconds = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
  }

  return `${minutes}:${String(remainder).padStart(2, '0')}`;
}

/**
 * Truncate text to a maximum length, including the suffix.
 *
 * @param {unknown} text
 * @param {number} [maxLength]
 * @param {string} [suffix]
 * @returns {string}
 */
export function truncate(text, maxLength = 80, suffix = '\u2026') {
  if (!Number.isInteger(maxLength) || maxLength < 0) {
    throw new TypeError('maxLength must be a non-negative integer');
  }

  const value = String(text ?? '');
  if (value.length <= maxLength) {
    return value;
  }
  if (maxLength === 0) {
    return '';
  }
  if (suffix.length >= maxLength) {
    return suffix.slice(0, maxLength);
  }

  return `${value.slice(0, maxLength - suffix.length).trimEnd()}${suffix}`;
}
