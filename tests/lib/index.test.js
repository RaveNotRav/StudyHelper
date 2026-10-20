import { describe, expect, it } from 'vitest';
import * as lib from '../../src/lib/index.js';

describe('src/lib public API', () => {
  it('exports the documented helpers', () => {
    expect(Object.keys(lib).sort()).toEqual(
      [
        'blobToDataUrl',
        'createAttemptId',
        'createDocumentId',
        'createFileId',
        'createId',
        'createQuestionId',
        'createQuizId',
        'dataUrlToBlob',
        'formatDate',
        'formatDateTime',
        'formatDuration',
        'formatFileSize',
        'isDataUrl',
        'truncate',
      ].sort(),
    );
  });

  it('exposes callable helpers', () => {
    expect(lib.createId('doc')).toMatch(/^doc_/);
    expect(lib.formatFileSize(1024)).toBe('1 KB');
    expect(lib.isDataUrl('data:text/plain,ok')).toBe(true);
  });
});
