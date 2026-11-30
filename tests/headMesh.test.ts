import { describe, expect, it } from 'vitest';
import { buildBaseMesh, latticeDir } from '../src/face/baseMesh';
import { chooseSlit, computeHead } from '../src/face/headGeometry';
import { frontSurface } from '../src/face/headShape';

function edgeStats(index: Uint32Array) {
  const directed = new Map<string, number>();
  for (let t = 0; t < index.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = index[t + e];
      const b = index[t + ((e + 1) % 3)];
      const key = `${a}>${b}`;
      directed.set(key, (directed.get(key) ?? 0) + 1);
    }
  }
  let duplicated = 0;
  let boundary = 0;
  for (const [key, count] of directed) {
    if (count > 1) duplicated++;
    const [a, b] = key.split('>');
    if (!directed.has(`${b}>${a}`)) boundary++;
  }
  return { duplicated, boundary };
}

describe('base mesh topology', () => {
  const N = 16;
  const slit = { row: 5, colMin: 5, colMax: 11 };
  const rings = 3;
  const mesh = buildBaseMesh(N, slit, rings);

  it('has the expected vertex count (cube sphere + split lip + inner rings)', () => {
    const sphere = 6 * N * N + 2;
    const split = slit.colMax - slit.colMin - 1;
    const loop = 2 * (slit.colMax - slit.colMin);
    expect(mesh.slitLoop.length).toBe(loop);
    expect(mesh.vertexCount).toBe(sphere + split + rings * loop);
  });

  it('is consistently oriented: no directed edge is used twice', () => {
    expect(edgeStats(mesh.index).duplicated).toBe(0);
  });

  it('is closed except for the back edge of the inner-lip tube', () => {
    expect(edgeStats(mesh.index).boundary).toBe(mesh.slitLoop.length);
  });

  it('without inner rings, the only open edges are the mouth slit', () => {
    const bare = buildBaseMesh(N, slit, 0);
    expect(edgeStats(bare.index).boundary).toBe(bare.slitLoop.length);
  });

  it('marks upper and lower lip edges and exactly two corners', () => {
    const count = (value: number) => mesh.seam.filter((s, i) => s === value && mesh.ring[i] === 0).length;
    const split = slit.colMax - slit.colMin - 1;
    expect(count(1)).toBe(split);
    expect(count(-1)).toBe(split);
    expect(count(2)).toBe(2);
  });

  it('produces unit directions', () => {
    for (let i = 0; i < mesh.vertexCount; i++) {
      const len = Math.hypot(mesh.dirs[i * 3], mesh.dirs[i * 3 + 1], mesh.dirs[i * 3 + 2]);
      expect(len).toBeCloseTo(1, 5);
    }
  });

  it('faces outward (positive signed volume)', () => {
    const d = mesh.dirs;
    let volume = 0;
    const bare = buildBaseMesh(N, slit, 0);
    for (let t = 0; t < bare.index.length; t += 3) {
      const [a, b, c] = [bare.index[t] * 3, bare.index[t + 1] * 3, bare.index[t + 2] * 3];
      volume +=
        d[a] * (d[b + 1] * d[c + 2] - d[b + 2] * d[c + 1]) -
        d[a + 1] * (d[b] * d[c + 2] - d[b + 2] * d[c]) +
        d[a + 2] * (d[b] * d[c + 1] - d[b + 1] * d[c]);
    }
    expect(volume / 6).toBeGreaterThan(3.5);
  });

  it('rejects invalid input', () => {
    expect(() => buildBaseMesh(7, slit)).toThrow();
    expect(() => buildBaseMesh(N, { row: 0, colMin: 5, colMax: 11 })).toThrow();
    expect(() => buildBaseMesh(N, { row: 5, colMin: 8, colMax: 9 })).toThrow();
  });

  it('concentrates vertices on the face', () => {
    const front = latticeDir(N, N / 2, N / 2, N);
    const next = latticeDir(N, N / 2 + 1, N / 2, N);
    const back = latticeDir(N, N / 2, N / 2, 0);
    const backNext = latticeDir(N, N / 2 + 1, N / 2, 0);
    const gap = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    expect(gap(front, next)).toBeLessThan(gap(back, backNext) * 0.7);
  });
});

describe('sculpted head', () => {
  it('chooses a symmetric slit near the target mouth', () => {
    for (const N of [40, 56, 72]) {
      const slit = chooseSlit(N);
      expect(slit.colMin + slit.colMax).toBe(N);
      expect(slit.row).toBeLessThan(N / 2);
    }
  });

  it('is finite, left-right symmetric, and closed-lipped at rest', () => {
    const head = computeHead(40);
    const { positions, base } = head;
    for (const v of positions) expect(Number.isFinite(v)).toBe(true);

    // Lips meet: every lower-lip edge vertex coincides with an upper-lip edge vertex.
    const chain = base.slit.colMax - base.slit.colMin + 1;
    for (let k = 1; k < chain - 1; k++) {
      const upper = base.slitLoop[k];
      const lower = base.slitLoop[base.slitLoop.length - k];
      for (let c = 0; c < 3; c++) expect(positions[lower * 3 + c]).toBeCloseTo(positions[upper * 3 + c], 6);
    }

    expect(head.landmarks.mouthCornerL[0]).toBeCloseTo(-head.landmarks.mouthCornerR[0], 5);
    expect(head.landmarks.mouthCenter[0]).toBeCloseTo(0, 5);
    expect(head.landmarks.eyes[0][0]).toBeCloseTo(-head.landmarks.eyes[1][0], 6);
  });

  it('frontSurface lands on the requested x, y', () => {
    const p = frontSurface(0.3, -0.6);
    expect(p[0]).toBeCloseTo(0.3, 3);
    expect(p[1]).toBeCloseTo(-0.6, 3);
    expect(p[2]).toBeGreaterThan(0.4);
  });
});
