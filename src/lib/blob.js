/**
 * @param {string} value
 * @returns {boolean}
 */
export function isDataUrl(value) {
  return typeof value === 'string' && value.startsWith('data:') && value.includes(',');
}

/**
 * Read a Blob or File as a data URL.
 *
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
export function blobToDataUrl(blob) {
  if (!(blob instanceof Blob)) {
    return Promise.reject(new TypeError('Expected a Blob or File'));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read Blob'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Convert a data URL into a Blob. Supports base64 and percent-encoded payloads.
 *
 * @param {string} dataUrl
 * @returns {Blob}
 */
export function dataUrlToBlob(dataUrl) {
  if (!isDataUrl(dataUrl)) {
    throw new TypeError('Invalid data URL');
  }

  const commaIndex = dataUrl.indexOf(',');
  const metadata = dataUrl.slice(5, commaIndex);
  const payload = dataUrl.slice(commaIndex + 1);
  const parts = metadata.split(';');
  const mimeType = parts[0] || 'text/plain';
  const isBase64 = parts.some((part) => part.trim().toLowerCase() === 'base64');

  let bytes;
  if (isBase64) {
    let binary;
    try {
      binary = globalThis.atob(payload.replace(/\s/g, ''));
    } catch (error) {
      throw new TypeError('Invalid base64 payload in data URL', { cause: error });
    }

    bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
  } else {
    try {
      bytes = new TextEncoder().encode(decodeURIComponent(payload));
    } catch (error) {
      throw new TypeError('Invalid percent-encoded payload in data URL', { cause: error });
    }
  }

  return new Blob([bytes], { type: mimeType });
}
