/**
 * @param {unknown} seed
 * @returns {number}
 */
function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return seed >>> 0;
  }

  const text = String(seed ?? '');
  let hash = 2166136261;

  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

/**
 * Create a deterministic PRNG and helpers. The same seed always produces the
 * same sequence, so builders are reproducible.
 *
 * @param {number | string} [seed]
 * @returns {{
 *   next: () => number,
 *   int: (maxExclusive: number) => number,
 *   pick: <T>(items: T[]) => T | undefined,
 *   shuffle: <T>(items: T[]) => T[],
 *   sample: <T>(items: T[], count: number) => T[]
 * }}
 */
export function createRandom(seed = 0) {
  let state = hashSeed(seed);

  function next() {
    state = (state + 0x6d2b79f5) | 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }

  function int(maxExclusive) {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
      return 0;
    }
    return Math.floor(next() * maxExclusive);
  }

  function pick(items) {
    return items.length > 0 ? items[int(items.length)] : undefined;
  }

  function shuffle(items) {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swapIndex = int(index + 1);
      [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
    }
    return copy;
  }

  function sample(items, count) {
    return shuffle(items).slice(0, Math.max(0, count));
  }

  return { next, int, pick, shuffle, sample };
}
