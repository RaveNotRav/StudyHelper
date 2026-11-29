export const ParserErrorCode = Object.freeze({
  INVALID_FILE: 'INVALID_FILE',
  UNSUPPORTED_TYPE: 'UNSUPPORTED_TYPE',
  ENCRYPTED: 'ENCRYPTED',
  CORRUPT: 'CORRUPT',
  NO_SLIDES: 'NO_SLIDES',
  EMPTY_TEXT: 'EMPTY_TEXT',
  PARSE_FAILED: 'PARSE_FAILED',
});

export class ParserError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {{ cause?: unknown }} [options]
   */
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'ParserError';
    this.code = code;
    if (options.cause !== undefined) {
      this.cause = options.cause;
    }
  }
}

/**
 * @param {unknown} error
 * @returns {ParserError}
 */
export function mapPdfError(error) {
  if (error instanceof ParserError) {
    return error;
  }

  const name = String(error?.name ?? '');
  const message = String(error?.message ?? '');

  if (name === 'PasswordException' || /password/i.test(message)) {
    return new ParserError(
      ParserErrorCode.ENCRYPTED,
      'This PDF is password-protected. Remove the password and try again.',
      { cause: error },
    );
  }
  if (name === 'InvalidPDFException' || name === 'MissingPDFException') {
    return new ParserError(
      ParserErrorCode.CORRUPT,
      'The PDF file is damaged or is not a valid PDF.',
      { cause: error },
    );
  }

  return new ParserError(
    ParserErrorCode.PARSE_FAILED,
    'Failed to read the PDF file. Please try a different file.',
    { cause: error },
  );
}

/**
 * @param {unknown} error
 * @returns {ParserError}
 */
export function mapPptxError(error) {
  if (error instanceof ParserError) {
    return error;
  }

  return new ParserError(
    ParserErrorCode.CORRUPT,
    'Failed to parse the PowerPoint file. It may be damaged or invalid.',
    { cause: error },
  );
}
