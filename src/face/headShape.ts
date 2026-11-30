/**
 * The "canonical" head: an analytic mapping from a unit-sphere direction to a smooth,
 * featureless skull + jaw + neck. Named landmarks and Gaussian deformers are defined on
 * this shape, so they are independent of mesh resolution.
 *
 * Rough default dimensions: crown y = +1, eye line y = -0.06, mouth y = -0.65,
 * chin y = -1.1, neck cut y = -1.8, half-width 0.78, brow z = +0.9.
 */

export type Vec3 = [number, number, number];

export const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const NECK = { radiusX: 0.47, radiusZ: 0.48, centerZ: -0.16, top: -1.05, bottom: -1.8 };

/** Overall skull proportions. All 1 (and chinDrop 0.3) is the default human. */
export interface SkullShape {
  width: number;
  depth: number;
  /** Vertical stretch of everything above the eye line. */
  craniumHeight: number;
  /** Extra width above the eye line. */
  upperWidth: number;
  /** How strongly the head narrows towards the chin (0 = no taper, negative = flares). */
  jawTaper: number;
  /** How far the front of the face is drawn downwards into a chin. */
  chinDrop: number;
  neckRadius: number;
}

export const DEFAULT_SKULL: SkullShape = {
  width: 1,
  depth: 1,
  craniumHeight: 1,
  upperWidth: 1,
  jawTaper: 1,
  chinDrop: 0.3,
  neckRadius: 1,
};

/** 0 on the skull, rising to 1 on the neck column. */
export function neckWeight(_dx: number, dy: number, dz: number): number {
  const front = smoothstep(-0.3, 0.5, dz);
  return smoothstep(lerp(-0.52, -0.72, front), lerp(-0.82, -0.87, front), dy);
}

/** Map a unit direction to the canonical head surface. */
export function canonical(
  dx: number,
  dy: number,
  dz: number,
  out: Vec3 = [0, 0, 0],
  shape: SkullShape = DEFAULT_SKULL,
): Vec3 {
  // Skull ellipsoid.
  let x = dx * 0.78 * shape.width;
  let y = dy > 0 ? dy * shape.craniumHeight : dy;
  let z = dz * 0.93 * shape.depth;

  x *= 1 + (shape.upperWidth - 1) * smoothstep(-0.1, 0.5, dy);

  // A little extra cranium at the back.
  z -= 0.07 * smoothstep(0, -1, dz) * smoothstep(-0.5, 0.4, dy);

  // Lower face: taper towards the jaw and stretch the front downwards into a chin.
  const lower = smoothstep(0.05, -0.95, dy);
  const front = smoothstep(-0.3, 0.5, dz);
  x *= 1 - (0.2 + 0.12 * front) * lower * shape.jawTaper;
  y -= shape.chinDrop * lower * front;

  // Neck: the bottom cap of the sphere is drawn out into a column under the skull.
  // The blend starts later at the front so the chin and jawline survive.
  const w = neckWeight(dx, dy, dz);
  if (w > 0) {
    const blendStart = lerp(-0.52, -0.72, front);
    const horizontal = Math.hypot(dx, dz);
    const cap = Math.min(1, horizontal / 0.3);
    const sinPhi = horizontal > 1e-6 ? dx / horizontal : 0;
    const cosPhi = horizontal > 1e-6 ? dz / horizontal : 1;
    // Start descending as soon as the blend starts, so rows do not bunch into a crease.
    const drop = smoothstep(blendStart - 0.05, -0.96, dy);
    const flare = lerp(0.9, 1.1, drop) * shape.neckRadius;
    const nx = NECK.radiusX * flare * cap * sinPhi;
    const ny = lerp(NECK.top, NECK.bottom, drop);
    const nz = NECK.centerZ + NECK.radiusZ * flare * cap * cosPhi;
    x = lerp(x, nx, w);
    y = lerp(y, ny, w);
    z = lerp(z, nz, w);
  }

  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
}

/** Canonical surface point for an arbitrary (not necessarily unit) direction. */
export function surfaceAlong(dir: Vec3, shape: SkullShape = DEFAULT_SKULL): Vec3 {
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  return canonical(dir[0] / len, dir[1] / len, dir[2] / len, [0, 0, 0], shape);
}

/**
 * Canonical surface point on the front of the head with the given x and y.
 * Solved by damped fixed-point iteration (the mapping is close to a scaled identity there).
 * Targets outside the face silhouette settle on the nearest reachable point.
 */
export function frontSurface(x: number, y: number, shape: SkullShape = DEFAULT_SKULL): Vec3 {
  let a = x;
  let b = y;
  const p: Vec3 = [0, 0, 0];
  for (let i = 0; i < 60; i++) {
    const r2 = a * a + b * b;
    if (r2 > 0.96) {
      const s = Math.sqrt(0.96 / r2);
      a *= s;
      b *= s;
    }
    canonical(a, b, Math.sqrt(Math.max(0, 1 - a * a - b * b)), p, shape);
    a += (x - p[0]) * 0.7;
    b += (y - p[1]) * 0.7;
  }
  const r2 = a * a + b * b;
  if (r2 > 0.96) {
    const s = Math.sqrt(0.96 / r2);
    a *= s;
    b *= s;
  }
  return canonical(a, b, Math.sqrt(Math.max(0, 1 - a * a - b * b)), p, shape);
}
