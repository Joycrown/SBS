/**
 * Deterministic PRNG so fixtures and shuffle previews are reproducible in tests.
 * mulberry32 — small, fast, adequate for fixture generation.
 */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(random: () => number, items: readonly T[]): T {
  const index = Math.floor(random() * items.length);
  const value = items[index] ?? items[0];

  if (value === undefined) {
    throw new Error('pick called with an empty list');
  }

  return value;
}

export function randomInt(random: () => number, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}
