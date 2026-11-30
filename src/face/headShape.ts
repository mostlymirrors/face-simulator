/**
 * The "canonical" head: an analytic mapping from a unit-sphere direction to a smooth,
 * featureless skull + jaw + neck. Named landmarks and Gaussian deformers are defined on
 * this shape, so they are independent of mesh resolution.
 *
 * Rough dimensions: crown y = +1, eye line y = -0.06, mouth y = -0.65, chin y = -1.1,
 * neck cut y = -1.9, half-width 0.78, brow z = +0.9.
 */

export type Vec3 = [number, number, number];

export const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const NECK = { radiusX: 0.47, radiusZ: 0.48, centerZ: -0.16, top: -1.05, bottom: -1.8 };

/** Map a unit direction to the canonical head surface. */
export function canonical(dx: number, dy: number, dz: number, out: Vec3 = [0, 0, 0]): Vec3 {
  // Skull ellipsoid.
  let x = dx * 0.78;
  let y = dy;
  let z = dz * 0.93;

  // A little extra cranium at the back.
  z -= 0.07 * smoothstep(0, -1, dz) * smoothstep(-0.5, 0.4, dy);

  // Lower face: taper towards the jaw and stretch the front downwards into a chin.
  const lower = smoothstep(0.05, -0.95, dy);
  const front = smoothstep(-0.3, 0.5, dz);
  x *= 1 - 0.2 * lower - 0.12 * lower * front;
  y -= 0.3 * lower * front;

  // Neck: the bottom cap of the sphere is drawn out into a column under the skull.
  // The blend starts later at the front so the chin and jawline survive.
  const blendStart = lerp(-0.52, -0.72, front);
  const blendEnd = lerp(-0.82, -0.87, front);
  const w = smoothstep(blendStart, blendEnd, dy);
  if (w > 0) {
    const horizontal = Math.hypot(dx, dz);
    const cap = Math.min(1, horizontal / 0.3);
    const sinPhi = horizontal > 1e-6 ? dx / horizontal : 0;
    const cosPhi = horizontal > 1e-6 ? dz / horizontal : 1;
    // Start descending as soon as the blend starts, so rows do not bunch into a crease.
    const drop = smoothstep(blendStart - 0.05, -0.96, dy);
    const flare = lerp(0.9, 1.1, drop);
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
export function surfaceAlong(dir: Vec3): Vec3 {
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  return canonical(dir[0] / len, dir[1] / len, dir[2] / len);
}

/**
 * Canonical surface point on the front of the head with the given x and y.
 * Solved by fixed-point iteration (the mapping is close to a scaled identity there).
 */
export function frontSurface(x: number, y: number): Vec3 {
  let a = x;
  let b = y;
  const p: Vec3 = [0, 0, 0];
  for (let i = 0; i < 40; i++) {
    const r2 = a * a + b * b;
    if (r2 > 0.96) {
      const s = Math.sqrt(0.96 / r2);
      a *= s;
      b *= s;
    }
    canonical(a, b, Math.sqrt(Math.max(0, 1 - a * a - b * b)), p);
    a += (x - p[0]) * 0.8;
    b += (y - p[1]) * 0.8;
  }
  return canonical(a, b, Math.sqrt(Math.max(0, 1 - a * a - b * b)), p);
}
