/**
 * Deterministic PRNG, so a reshuffle preview can be reproduced from its seed. The same seed must
 * always deal the same classes: an administrator who reviews a preview and then applies it has to
 * get the arrangement they approved.
 *
 * mulberry32 — small and fast; the quality needed here is repeatability, not cryptographic strength.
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
