import { describe, expect, it } from 'vitest';
import { createRng, hashSeed } from '../src/random/rng';

describe('seeded rng', () => {
  it('produces the same sequence for the same seed', () => {
    const a = createRng('goblin-42');
    const b = createRng('goblin-42');
    for (let i = 0; i < 200; i++) expect(a.next()).toBe(b.next());
  });

  it('produces different sequences for different seeds', () => {
    const a = createRng('a');
    const b = createRng('b');
    const same = Array.from({ length: 20 }, () => a.next() === b.next()).filter(Boolean).length;
    expect(same).toBe(0);
  });

  it('treats numeric and string seeds with the same text identically', () => {
    expect(hashSeed(123)).toBe(hashSeed('123'));
    expect(createRng(123).next()).toBe(createRng('123').next());
  });

  it('stays inside [0, 1) and is roughly uniform', () => {
    const rng = createRng('uniform');
    let sum = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / n).toBeGreaterThan(0.48);
    expect(sum / n).toBeLessThan(0.52);
  });

  it('range and int respect their bounds', () => {
    const rng = createRng('bounds');
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const r = rng.range(-3, 5);
      expect(r).toBeGreaterThanOrEqual(-3);
      expect(r).toBeLessThan(5);
      const k = rng.int(2, 6);
      expect(Number.isInteger(k)).toBe(true);
      expect(k).toBeGreaterThanOrEqual(2);
      expect(k).toBeLessThanOrEqual(6);
      seen.add(k);
    }
    expect([...seen].sort()).toEqual([2, 3, 4, 5, 6]);
  });

  it('gaussian has mean ~0 and standard deviation ~1', () => {
    const rng = createRng('bell');
    const n = 20000;
    let sum = 0;
    let sumSq = 0;
    for (let i = 0; i < n; i++) {
      const v = rng.gaussian();
      expect(Number.isFinite(v)).toBe(true);
      sum += v;
      sumSq += v * v;
    }
    const mean = sum / n;
    expect(Math.abs(mean)).toBeLessThan(0.05);
    expect(Math.sqrt(sumSq / n - mean * mean)).toBeGreaterThan(0.95);
    expect(Math.sqrt(sumSq / n - mean * mean)).toBeLessThan(1.05);
  });

  it('fork is reproducible and does not disturb the parent sequence', () => {
    const a = createRng('parent');
    const b = createRng('parent');
    const childA = a.fork('nose');
    expect(childA.next()).toBe(createRng('parent').fork('nose').next());
    expect(a.fork('nose').next()).not.toBe(a.fork('ears').next());
    expect(a.next()).toBe(b.next());
  });

  it('pick returns members of the list', () => {
    const rng = createRng('pick');
    const items = ['a', 'b', 'c'] as const;
    for (let i = 0; i < 100; i++) expect(items).toContain(rng.pick(items));
  });
});
