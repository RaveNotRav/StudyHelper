import { describe, expect, it } from 'vitest';
import { blobToDataUrl, dataUrlToBlob, isDataUrl } from '../../src/lib/blob.js';

function readBlob(blob, method) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader[method](blob);
  });
}

describe('isDataUrl', () => {
  it('recognises data URLs', () => {
    expect(isDataUrl('data:text/plain,hello')).toBe(true);
    expect(isDataUrl('data:image/png;base64,AAAA')).toBe(true);
  });

  it('rejects other values', () => {
    expect(isDataUrl('https://example.com')).toBe(false);
    expect(isDataUrl('data:text/plain')).toBe(false);
    expect(isDataUrl(null)).toBe(false);
  });
});

describe('blobToDataUrl', () => {
  it('reads a Blob as a base64 data URL', async () => {
    const dataUrl = await blobToDataUrl(new Blob(['hello'], { type: 'text/plain' }));

    expect(dataUrl).toBe('data:text/plain;base64,aGVsbG8=');
  });

  it('reads a File with its MIME type', async () => {
    const file = new File(['{"ok":true}'], 'data.json', { type: 'application/json' });
    const dataUrl = await blobToDataUrl(file);

    expect(dataUrl.startsWith('data:application/json;base64,')).toBe(true);
  });

  it('rejects non-Blob values', async () => {
    await expect(blobToDataUrl('hello')).rejects.toThrow(TypeError);
  });
});

describe('dataUrlToBlob', () => {
  it('round-trips text', async () => {
    const blob = dataUrlToBlob('data:text/plain;base64,aGVsbG8=');

    expect(blob.type).toBe('text/plain');
    expect(await readBlob(blob, 'readAsText')).toBe('hello');
  });

  it('decodes percent-encoded payloads', async () => {
    const blob = dataUrlToBlob('data:text/plain,hello%20world');

    expect(await readBlob(blob, 'readAsText')).toBe('hello world');
  });

  it('preserves binary bytes', async () => {
    const blob = dataUrlToBlob('data:application/octet-stream;base64,AAEC/w==');
    const buffer = await readBlob(blob, 'readAsArrayBuffer');

    expect(Array.from(new Uint8Array(buffer))).toEqual([0, 1, 2, 255]);
  });

  it('ignores charset parameters but keeps the MIME type', async () => {
    const blob = dataUrlToBlob('data:text/plain;charset=utf-8;base64,aGVsbG8=');

    expect(blob.type).toBe('text/plain');
    expect(await readBlob(blob, 'readAsText')).toBe('hello');
  });

  it('tolerates whitespace in base64 payloads', async () => {
    const blob = dataUrlToBlob('data:text/plain;base64,aGVs\nbG8=');

    expect(await readBlob(blob, 'readAsText')).toBe('hello');
  });

  it('creates an empty Blob for an empty payload', () => {
    const blob = dataUrlToBlob('data:text/plain;base64,');

    expect(blob.size).toBe(0);
    expect(blob.type).toBe('text/plain');
  });

  it('rejects malformed data URLs', () => {
    expect(() => dataUrlToBlob('hello')).toThrow(TypeError);
    expect(() => dataUrlToBlob('data:text/plain')).toThrow(TypeError);
    expect(() => dataUrlToBlob('data:text/plain;base64,!!!!')).toThrow(TypeError);
    expect(() => dataUrlToBlob('data:text/plain,%E0%A4%A')).toThrow(TypeError);
  });
});
