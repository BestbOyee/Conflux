/**
 * Deterministic pseudo-random number generator (mulberry32).
 *
 * Simulation and visual code must never use Math.random(). Both the seeded
 * demonstration constellation and the star field use this generator so that
 * identical seeds always produce identical results.
 */

export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
