/** Seeded, reproducible random numbers. Same seed => same sequence, on every device. */

/** Hash any string to a 32-bit unsigned integer (xmur3-style mixing). */
export function hashSeed(seed: string | number): number {
  const str = String(seed);
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform float in [min, max). */
  range(min: number, max: number): number;
  /** Uniform integer in [min, max] inclusive. */
  int(min: number, max: number): number;
  /** Approximately normal, mean 0, standard deviation 1. */
  gaussian(): number;
  /** Uniformly chosen element. */
  pick<T>(items: readonly T[]): T;
  /** True with the given probability. */
  chance(p: number): boolean;
  /** Independent child generator; does not advance this generator's sequence. */
  fork(label: string): Rng;
}

export function createRng(seed: string | number): Rng {
  const seedHash = hashSeed(seed);
  let state = seedHash;

  // mulberry32
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const rng: Rng = {
    next,
    range: (min, max) => min + (max - min) * next(),
    int: (min, max) => Math.floor(min + (max - min + 1) * next()),
    gaussian: () => {
      // Box-Muller; 1 - next() keeps the log argument away from zero.
      const u = 1 - next();
      const v = next();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    pick: (items) => items[Math.floor(next() * items.length)],
    chance: (p) => next() < p,
    fork: (label) => createRng(`${seedHash}:${label}`),
  };
  return rng;
}

/** A short, URL-friendly random seed for "new face" buttons (not itself reproducible). */
export function randomSeedString(): string {
  return Math.floor(Math.random() * 0xffffffff)
    .toString(36)
    .padStart(6, '0');
}
