/**
 * Jaw hinge. Each skin vertex has a weight 0..1 saying how much it belongs to the lower
 * jaw; posing rotates it about the hinge axis by (angle * weight), which bends smoothly
 * through the cheeks instead of shearing. Pure math.
 */
import type { Vec3 } from './headShape';

/**
 * Jaw weight for a point on the face, from its position relative to the mouth line.
 *
 * @param s        signed height above the mouth line (canonical units)
 * @param side     +1 upper lip side, -1 lower lip side (only matters between the corners)
 * @param across   |x| / mouth half-width (0 centre, 1 corner, >1 beyond the corner)
 * @param beyond   distance past the mouth corner, 0 when between the corners
 */
export function jawWeightAt(s: number, side: number, across: number, beyond: number): number {
  const band = 0.12 + 0.6 * beyond;
  const g = Math.exp(-(s * s) / (band * band));
  if (across <= 1) {
    // Between the corners the slit separates the lips completely at the centre, while
    // the corners themselves travel half way: that makes the opening an oval.
    const c = across * across * across;
    return side < 0 ? 1 - 0.5 * c * g : 0.5 * c * g;
  }
  return s < 0 ? 1 - 0.5 * g : 0.5 * g;
}

export interface JawPose {
  angle: number;
  shift: number;
  thrust: number;
}

/** Write posed positions into `out`. `rest` and `out` may be the same length arrays. */
export function applyJaw(
  rest: Float32Array,
  weights: Float32Array,
  hinge: Vec3,
  pose: JawPose,
  out: Float32Array,
): void {
  const n = weights.length;
  if (pose.angle === 0 && pose.shift === 0 && pose.thrust === 0) {
    out.set(rest);
    return;
  }
  const hy = hinge[1];
  const hz = hinge[2];
  for (let i = 0; i < n; i++) {
    const w = weights[i];
    const x = rest[i * 3];
    const y = rest[i * 3 + 1];
    const z = rest[i * 3 + 2];
    if (w === 0) {
      out[i * 3] = x;
      out[i * 3 + 1] = y;
      out[i * 3 + 2] = z;
      continue;
    }
    const a = pose.angle * w;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const ry = y - hy;
    const rz = z - hz;
    out[i * 3] = x + pose.shift * w;
    out[i * 3 + 1] = hy + ry * ca - rz * sa;
    out[i * 3 + 2] = hz + ry * sa + rz * ca + pose.thrust * w;
  }
}
