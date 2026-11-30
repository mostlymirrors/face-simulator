/**
 * Base head topology: a cube-sphere (six N x N grids sharing their edge vertices) whose
 * vertex density is concentrated on the face, with a real topological slit for the mouth.
 *
 * This module is pure topology plus unit-sphere directions. All sculpting happens later.
 *
 * Coordinates: +Y up, +Z out of the face, +X towards the head's left ear.
 */

/** The cube's +Z face is tilted down by this angle so its centre sits mid-face. */
export const FACE_TILT = Math.asin(0.3);
/** 0 = uniform sphere; higher pulls vertices towards the face (must stay below 1). */
export const CONCENTRATION = 0.32;

export interface SlitSpec {
  /** Lattice row on the +Z face (0..N) along which the mouth is cut. */
  row: number;
  /** Lattice columns of the mouth corners; vertices strictly between are split in two. */
  colMin: number;
  colMax: number;
}

export interface BaseMesh {
  segments: number;
  vertexCount: number;
  /** Unit-sphere direction per vertex (xyz). Inner-lip ring vertices copy their parent's. */
  dirs: Float32Array;
  index: Uint32Array;
  /** +1 upper lip edge, -1 lower lip edge, 2 mouth corner, 0 elsewhere. */
  seam: Int8Array;
  /** 0 for skin; r >= 1 for the r-th inner-lip ring extruded back into the mouth. */
  ring: Uint8Array;
  /** For ring vertices, the slit-loop skin vertex they hang from; -1 otherwise. */
  parent: Int32Array;
  /** Skin vertices around the mouth opening: upper lip left-to-right, then lower lip back. */
  slitLoop: Int32Array;
  slit: SlitSpec;
}

/** Unit direction for a lattice point (a, b, c in 0..N, on the cube surface). */
export function latticeDir(N: number, a: number, b: number, c: number): [number, number, number] {
  // tan() warp gives an equal-angle grid, which avoids bunching at cube corners.
  const warp = (t: number) => Math.tan(((t / N) * 2 - 1) * (Math.PI / 4));
  let x = warp(a);
  let y = warp(b);
  let z = warp(c);
  let len = Math.hypot(x, y, z);
  x /= len;
  y /= len;
  z /= len;

  // Tilt about X so the +Z cube face looks along the face direction F.
  const ca = Math.cos(FACE_TILT);
  const sa = Math.sin(FACE_TILT);
  const ty = y * ca - z * sa;
  const tz = y * sa + z * ca;

  // Pull every point towards F and re-normalise: a smooth bijection of the sphere that
  // packs more vertices into the face and fewer into the back of the skull.
  y = ty - CONCENTRATION * sa;
  z = tz + CONCENTRATION * ca;
  len = Math.hypot(x, y, z);
  return [x / len, y / len, z / len];
}

// Each face: which lattice axis is fixed (and at 0 or N), and the u / v axes, chosen so
// that u x v points outward. Triangles are then wound counter-clockwise seen from outside.
const FACES: ReadonlyArray<{ fixed: 0 | 1 | 2; high: boolean; u: 0 | 1 | 2; v: 0 | 1 | 2 }> = [
  { fixed: 2, high: true, u: 0, v: 1 }, // +Z (face)
  { fixed: 2, high: false, u: 1, v: 0 }, // -Z
  { fixed: 0, high: true, u: 1, v: 2 }, // +X
  { fixed: 0, high: false, u: 2, v: 1 }, // -X
  { fixed: 1, high: true, u: 2, v: 0 }, // +Y
  { fixed: 1, high: false, u: 0, v: 2 }, // -Y
];

export function buildBaseMesh(N: number, slit: SlitSpec, innerRings = 3): BaseMesh {
  if (N < 4 || N % 2 !== 0) throw new Error(`segments must be an even number >= 4, got ${N}`);
  if (slit.row <= 0 || slit.row >= N) throw new Error('slit row must be inside the front face');
  if (slit.colMin < 1 || slit.colMax > N - 1 || slit.colMax - slit.colMin < 2) {
    throw new Error('slit columns must be inside the front face and span at least 2 cells');
  }

  const side = N + 1;
  const ids = new Map<number, number>();
  const dirs: number[] = [];
  const seam: number[] = [];

  const isSlitInterior = (a: number, b: number, c: number) =>
    c === N && b === slit.row && a > slit.colMin && a < slit.colMax;
  const isCorner = (a: number, b: number, c: number) =>
    c === N && b === slit.row && (a === slit.colMin || a === slit.colMax);

  /** `lower` selects the lower-lip copy of a split vertex; ignored everywhere else. */
  const vertex = (a: number, b: number, c: number, lower: boolean): number => {
    const interior = isSlitInterior(a, b, c);
    let key = (a * side + b) * side + c;
    if (interior && lower) key = -key - 1;
    let id = ids.get(key);
    if (id === undefined) {
      id = seam.length;
      ids.set(key, id);
      const d = latticeDir(N, a, b, c);
      dirs.push(d[0], d[1], d[2]);
      seam.push(interior ? (lower ? -1 : 1) : isCorner(a, b, c) ? 2 : 0);
    }
    return id;
  };

  const index: number[] = [];
  const abc = [0, 0, 0];
  for (const face of FACES) {
    const isFront = face.fixed === 2 && face.high;
    for (let j = 0; j < N; j++) {
      // Cells below the slit row attach to the lower-lip copies.
      const lower = isFront && j < slit.row;
      for (let i = 0; i < N; i++) {
        const at = (di: number, dj: number) => {
          abc[face.fixed] = face.high ? N : 0;
          abc[face.u] = i + di;
          abc[face.v] = j + dj;
          return vertex(abc[0], abc[1], abc[2], lower);
        };
        const v00 = at(0, 0);
        const v10 = at(1, 0);
        const v11 = at(1, 1);
        const v01 = at(0, 1);
        index.push(v00, v10, v11, v00, v11, v01);
      }
    }
  }

  // Mouth opening loop: upper lip corner-to-corner, then the lower lip coming back.
  // The skin surface walks this loop "forwards", so the inner tube must walk it backwards
  // to keep one consistent orientation (its faces then point into the mouth cavity).
  const loop: number[] = [];
  for (let a = slit.colMin; a <= slit.colMax; a++) loop.push(vertex(a, slit.row, N, false));
  for (let a = slit.colMax - 1; a > slit.colMin; a--) loop.push(vertex(a, slit.row, N, true));

  const skinCount = seam.length;
  const ring: number[] = new Array(skinCount).fill(0);
  const parent: number[] = new Array(skinCount).fill(-1);

  let previous = loop;
  for (let r = 1; r <= innerRings; r++) {
    const current: number[] = [];
    for (const skinVertex of loop) {
      const id = seam.length;
      dirs.push(dirs[skinVertex * 3], dirs[skinVertex * 3 + 1], dirs[skinVertex * 3 + 2]);
      seam.push(seam[skinVertex]);
      ring.push(r);
      parent.push(skinVertex);
      current.push(id);
    }
    for (let k = 0; k < loop.length; k++) {
      const k2 = (k + 1) % loop.length;
      const p = previous[k];
      const q = previous[k2];
      const p2 = current[k];
      const q2 = current[k2];
      index.push(q, p, p2, q, p2, q2);
    }
    previous = current;
  }

  return {
    segments: N,
    vertexCount: seam.length,
    dirs: new Float32Array(dirs),
    index: new Uint32Array(index),
    seam: new Int8Array(seam),
    ring: new Uint8Array(ring),
    parent: new Int32Array(parent),
    slitLoop: new Int32Array(loop),
    slit,
  };
}
