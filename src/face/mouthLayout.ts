/**
 * Where the teeth, gums, palate and tongue go. Pure math: given how far back the skin
 * reaches around the mouth, lay out both dental arches so that nothing can poke through
 * the lips or cheeks at rest.
 */
import { createRng } from '../random/rng';
import type { MouthInfo } from './headGeometry';
import type { Vec3 } from './headShape';
import type { TeethShape } from './identity';

export interface ToothPlacement {
  /** Centre of the crown. */
  position: Vec3;
  /** Rotation about Y so the tooth faces outwards along the arch. */
  yaw: number;
  /** Crookedness: extra pitch / roll in radians. */
  pitch: number;
  roll: number;
  width: number;
  height: number;
  depth: number;
  /** 0 = flat incisor edge, 1 = fang. */
  pointy: number;
}

export interface ArchLayout {
  teeth: ToothPlacement[];
  /** Gum line, running from the right end of the arch to the left. */
  gumLine: Vec3[];
  /** y of the biting edge and of the gum line. */
  biteY: number;
  rootY: number;
}

export interface MouthLayout {
  upper: ArchLayout;
  lower: ArchLayout;
  /** Arch half-width and front / depth, used for the palate, floor and tongue. */
  halfWidth: number;
  frontZ: number;
  depth: number;
}

/** Relative width, height, depth and pointiness: incisors, canine, premolars, molars. */
const TOOTH_TYPES = [
  { w: 1.0, h: 1.0, d: 0.5, pointy: 0 },
  { w: 0.82, h: 0.9, d: 0.5, pointy: 0.05 },
  { w: 0.88, h: 1.1, d: 0.7, pointy: 0.75 },
  { w: 0.8, h: 0.85, d: 0.85, pointy: 0.3 },
  { w: 0.8, h: 0.8, d: 0.9, pointy: 0.2 },
  { w: 1.15, h: 0.74, d: 1.0, pointy: 0.05 },
  { w: 1.1, h: 0.7, d: 1.0, pointy: 0.05 },
];

/** Gap kept between the skin and the front of the teeth. */
export const SKIN_MARGIN = 0.035;

/** Rearmost skin z at |x|, taking the neighbouring buckets into account. */
export function clearanceAt(info: MouthInfo, x: number): number {
  const i = Math.floor(Math.abs(x) / info.clearanceStep);
  let min = Infinity;
  for (let k = i - 1; k <= i + 1; k++) {
    if (k >= 0 && k < info.clearance.length) min = Math.min(min, info.clearance[k]);
  }
  return Number.isFinite(min) ? min : info.center[2];
}

export function layoutMouth(info: MouthInfo, shape: TeethShape): MouthLayout {
  const halfWidth = Math.max(0.1, info.cornerX - 0.03);
  const frontZ = clearanceAt(info, 0) - SKIN_MARGIN;
  // Deep enough that the arch passes well inside the mouth corner.
  const depth = Math.min(0.5, Math.max(0.14, (frontZ - (info.cornerZ - 0.08)) / 0.564));
  const mouthY = info.center[1];

  /** Front face of the dental arch at x: an ellipse, pulled back wherever skin is close. */
  const archZ = (x: number, inset: number): number => {
    const t = Math.min(0.999, Math.abs(x) / (halfWidth * 1.02));
    const ellipse = frontZ - depth * (1 - Math.sqrt(1 - t * t));
    return Math.min(ellipse, clearanceAt(info, x) - SKIN_MARGIN) - inset;
  };

  const buildArch = (upper: boolean): ArchLayout => {
    // Lower arch sits a little inside the upper one (a slight overbite).
    const inset = upper ? 0 : 0.03;
    const reach = halfWidth * (upper ? 0.97 : 0.93);
    const crown = Math.min(0.135, (upper ? 0.095 : 0.078) * shape.size);
    const biteY = upper ? mouthY - 0.014 : mouthY - 0.008;
    const rootY = upper ? biteY + crown : biteY - crown;

    // Walk the arch from the centre outwards by arc length.
    const STEPS = 96;
    const xs: number[] = [0];
    const zs: number[] = [archZ(0, inset)];
    const arc: number[] = [0];
    for (let k = 1; k <= STEPS; k++) {
      const x = (reach * k) / STEPS;
      const z = archZ(x, inset);
      xs.push(x);
      zs.push(z);
      arc.push(arc[k - 1] + Math.hypot(x - xs[k - 1], z - zs[k - 1]));
    }
    const total = arc[STEPS];
    const unit = total / TOOTH_TYPES.reduce((sum, t) => sum + t.w, 0);
    const sample = (s: number): { x: number; z: number; nx: number; nz: number } => {
      let k = 1;
      while (k < STEPS && arc[k] < s) k++;
      const f = (s - arc[k - 1]) / Math.max(1e-9, arc[k] - arc[k - 1]);
      const tx = xs[k] - xs[k - 1];
      const tz = zs[k] - zs[k - 1];
      const len = Math.hypot(tx, tz) || 1;
      // Outward normal of a curve running towards +x with z falling away.
      return { x: xs[k - 1] + tx * f, z: zs[k - 1] + tz * f, nx: -tz / len, nz: tx / len };
    };

    const rng = createRng(upper ? 'teeth-upper' : 'teeth-lower');
    const teeth: ToothPlacement[] = [];
    let cursor = 0;
    for (const type of TOOTH_TYPES) {
      const width = type.w * unit;
      const at = sample(cursor + width / 2);
      cursor += width;
      const depthSize = Math.min(0.07, 0.05 * type.d + 0.01);
      const height = crown * type.h;
      for (const side of [1, -1]) {
        const wobble = shape.crooked;
        // Crooked teeth lean and twist, but only ever move further back, never forward.
        const back = depthSize / 2 + wobble * rng.range(0, 0.02);
        teeth.push({
          position: [
            side * (at.x - at.nx * back),
            (upper ? rootY - height / 2 : rootY + height / 2) + wobble * rng.range(-0.012, 0.012),
            at.z - at.nz * back,
          ],
          yaw: side * Math.atan2(at.nx, at.nz) + wobble * rng.range(-0.4, 0.4),
          pitch: wobble * rng.range(-0.1, 0.25),
          roll: wobble * rng.range(-0.3, 0.3),
          width: width * 0.94,
          height,
          depth: depthSize,
          pointy: Math.max(type.pointy, shape.sharp * 0.9),
        });
      }
    }

    const gumLine: Vec3[] = [];
    const GUM_STEPS = 24;
    for (let k = -GUM_STEPS; k <= GUM_STEPS; k++) {
      const s = (Math.abs(k) / GUM_STEPS) * total;
      const at = sample(s);
      gumLine.push([Math.sign(k) * (at.x - at.nx * 0.03), rootY, at.z - at.nz * 0.03]);
    }
    return { teeth, gumLine, biteY, rootY };
  };

  return { upper: buildArch(true), lower: buildArch(false), halfWidth, frontZ, depth };
}
