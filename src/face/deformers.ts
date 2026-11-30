/**
 * Gaussian deformation fields. Each deformer displaces vertices near a landmark on the
 * canonical head, with smooth anisotropic falloff. Weights are always evaluated against
 * canonical positions, so the result does not depend on the order deformers are listed in.
 */
import { DEFAULT_SKULL, frontSurface, surfaceAlong, type SkullShape, type Vec3 } from './headShape';

export interface DeformerDef {
  id: string;
  /** Landmark: a front-of-face (x, y) or a direction from the head centre. */
  at: { front: [number, number] } | { dir: Vec3 };
  /** Gaussian radius along x, y, z. */
  sigma: Vec3;
  /** Displacement at the landmark. */
  move: Vec3;
  /** Also apply mirrored across x = 0. */
  mirror?: boolean;
}

export interface ResolvedDeformer {
  id: string;
  center: Vec3;
  invSigma2: Vec3;
  move: Vec3;
}

export function resolveLandmark(at: DeformerDef['at'], shape: SkullShape = DEFAULT_SKULL): Vec3 {
  return 'front' in at ? frontSurface(at.front[0], at.front[1], shape) : surfaceAlong(at.dir, shape);
}

export function resolveDeformers(
  defs: readonly DeformerDef[],
  shape: SkullShape = DEFAULT_SKULL,
): ResolvedDeformer[] {
  const out: ResolvedDeformer[] = [];
  for (const def of defs) {
    if (def.move[0] === 0 && def.move[1] === 0 && def.move[2] === 0) continue;
    const center = resolveLandmark(def.at, shape);
    const invSigma2: Vec3 = [
      1 / (def.sigma[0] * def.sigma[0]),
      1 / (def.sigma[1] * def.sigma[1]),
      1 / (def.sigma[2] * def.sigma[2]),
    ];
    out.push({ id: def.id, center, invSigma2, move: [...def.move] });
    if (def.mirror) {
      out.push({
        id: `${def.id}:mirror`,
        center: [-center[0], center[1], center[2]],
        invSigma2,
        move: [-def.move[0], def.move[1], def.move[2]],
      });
    }
  }
  return out;
}

export function gaussianWeight(d: ResolvedDeformer, x: number, y: number, z: number): number {
  const ex = x - d.center[0];
  const ey = y - d.center[1];
  const ez = z - d.center[2];
  const e = ex * ex * d.invSigma2[0] + ey * ey * d.invSigma2[1] + ez * ez * d.invSigma2[2];
  return e > 12 ? 0 : Math.exp(-e);
}

/** Add the summed displacement of all deformers at canonical point (x, y, z) to `out`. */
export function accumulate(
  deformers: readonly ResolvedDeformer[],
  x: number,
  y: number,
  z: number,
  out: Vec3,
): void {
  for (const d of deformers) {
    const w = gaussianWeight(d, x, y, z);
    if (w === 0) continue;
    out[0] += d.move[0] * w;
    out[1] += d.move[1] * w;
    out[2] += d.move[2] * w;
  }
}
