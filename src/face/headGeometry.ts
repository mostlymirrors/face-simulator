/**
 * Turns the base topology into a sculpted head: canonical skull -> Gaussian deformers ->
 * lips -> inner-lip rings. Pure math (no Three.js), so it is unit-testable.
 */
import { buildBaseMesh, latticeDir, type BaseMesh, type SlitSpec } from './baseMesh';
import { BASE_DEFORMERS, EAR, EYE, MOUTH, SKIN } from './baseShape';
import { accumulate, resolveDeformers } from './deformers';
import { canonical, frontSurface, smoothstep, surfaceAlong, type Vec3 } from './headShape';

export interface HeadLandmarks {
  mouthCenter: Vec3;
  mouthCornerL: Vec3;
  mouthCornerR: Vec3;
  /** Eyeball centres. L is the head's left (+X). */
  eyeL: Vec3;
  eyeR: Vec3;
  earL: Vec3;
  earR: Vec3;
}

export interface HeadData {
  base: BaseMesh;
  positions: Float32Array;
  /** Linear-space RGB per vertex. */
  colors: Float32Array;
  landmarks: HeadLandmarks;
  mouthHalfWidth: number;
}

/** Pick the mesh row / columns that best match the target mouth height and width. */
export function chooseSlit(N: number): SlitSpec {
  const mid = N / 2;
  const p: Vec3 = [0, 0, 0];
  let row = 1;
  let bestError = Infinity;
  for (let j = 1; j < N; j++) {
    const d = latticeDir(N, mid, j, N);
    canonical(d[0], d[1], d[2], p);
    const error = Math.abs(p[1] - MOUTH.y);
    if (error < bestError) {
      bestError = error;
      row = j;
    }
  }
  let half = 1;
  while (half < mid - 2) {
    const d = latticeDir(N, mid + half + 1, row, N);
    canonical(d[0], d[1], d[2], p);
    if (p[0] > MOUTH.halfWidth) break;
    half++;
  }
  return { row, colMin: mid - half, colMax: mid + half };
}

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const hexToLinear = (hex: number): Vec3 => [
  srgbToLinear(((hex >> 16) & 255) / 255),
  srgbToLinear(((hex >> 8) & 255) / 255),
  srgbToLinear((hex & 255) / 255),
];
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export function computeHead(segments: number, innerRings = 3): HeadData {
  const base = buildBaseMesh(segments, chooseSlit(segments), innerRings);
  const n = base.vertexCount;
  const positions = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const canon = new Float32Array(n * 3);
  const p: Vec3 = [0, 0, 0];

  for (let i = 0; i < n; i++) {
    canonical(base.dirs[i * 3], base.dirs[i * 3 + 1], base.dirs[i * 3 + 2], p);
    canon.set(p, i * 3);
  }

  // The mouth line as a function of x, sampled from the upper-lip chain of the slit loop.
  const chain = base.slit.colMax - base.slit.colMin + 1;
  const lineX: number[] = [];
  const lineY: number[] = [];
  for (let k = 0; k < chain; k++) {
    const v = base.slitLoop[k];
    lineX.push(canon[v * 3]);
    lineY.push(canon[v * 3 + 1]);
  }
  const halfWidth = lineX[chain - 1];
  const mouthLineY = (x: number): number => {
    if (x <= lineX[0]) return lineY[0];
    if (x >= lineX[chain - 1]) return lineY[chain - 1];
    let k = 1;
    while (lineX[k] < x) k++;
    const t = (x - lineX[k - 1]) / (lineX[k] - lineX[k - 1]);
    return lineY[k - 1] + (lineY[k] - lineY[k - 1]) * t;
  };
  /** 1 at the middle of the mouth, falling to 0 at the corners. */
  const lipTaper = (x: number) => Math.sqrt(Math.max(0, 1 - (x / halfWidth) * (x / halfWidth)));

  const deformers = resolveDeformers(BASE_DEFORMERS);
  const skin = hexToLinear(SKIN.base);
  const lip = hexToLinear(SKIN.lip);
  const blush = hexToLinear(SKIN.blush);
  const inside = hexToLinear(SKIN.mouthInside);
  const disp: Vec3 = [0, 0, 0];

  for (let i = 0; i < n; i++) {
    if (base.ring[i] !== 0) continue;
    const x = canon[i * 3];
    const y = canon[i * 3 + 1];
    const z = canon[i * 3 + 2];
    disp[0] = disp[1] = disp[2] = 0;
    accumulate(deformers, x, y, z, disp);

    // Straighten the mouth: the mesh row the slit follows is slightly curved, so slide the
    // surrounding skin vertically until the lip line sits level at the target height.
    if (z > 0) {
      const sLine = y - mouthLineY(x);
      const beyond = Math.max(0, Math.abs(x) - halfWidth);
      disp[1] +=
        (MOUTH.y - mouthLineY(x)) *
        Math.exp(-(sLine * sLine) / (0.22 * 0.22)) *
        Math.exp(-(beyond * beyond) / (0.15 * 0.15));
    }

    let lipMask = 0;
    if (z > 0 && Math.abs(x) <= halfWidth) {
      const seam = base.seam[i];
      const s = seam === 0 ? y - mouthLineY(x) : 0;
      const side = seam === 1 ? 1 : seam === -1 ? -1 : Math.sign(s);
      if (Math.abs(s) < 0.4) {
        const taper = lipTaper(x);
        // Both lips share this term at the seam, so they meet exactly when closed.
        disp[2] += MOUTH.seamPush * taper * Math.exp(-(s * s) / (0.1 * 0.1));
        // Lips thin out towards the corners instead of ending in a square cut.
        const height = (side >= 0 ? MOUTH.upperHeight : MOUTH.lowerHeight) * (0.3 + 0.7 * taper);
        const bulge = side >= 0 ? MOUTH.upperBulge : MOUTH.lowerBulge;
        const q = Math.abs(s) / (height * 0.5);
        disp[2] += bulge * taper * q * Math.exp(1 - q);
        lipMask = smoothstep(height, height * 0.6, Math.abs(s)) * smoothstep(0, 0.55, taper);
      }
    }

    positions[i * 3] = x + disp[0];
    positions[i * 3 + 1] = y + disp[1];
    positions[i * 3 + 2] = z + disp[2];

    // Colour: skin, with warmer blush on cheeks and nose, and lip pigment.
    let blushAmount = 0;
    if (z > 0) {
      const cx = Math.abs(x) - 0.42;
      const cy = y + 0.36;
      blushAmount += 0.4 * Math.exp(-(cx * cx + cy * cy) / (0.2 * 0.2));
      const ny = y + 0.36;
      blushAmount += 0.35 * Math.exp(-(x * x + ny * ny) / (0.12 * 0.12));
    }
    const c = mix3(mix3(skin, blush, Math.min(1, blushAmount)), lip, lipMask);
    colors.set(c, i * 3);
  }

  // Inner-lip rings: hang off the lip edge, going back into the mouth and slightly apart.
  for (let i = 0; i < n; i++) {
    const r = base.ring[i];
    if (r === 0) continue;
    const parent = base.parent[i];
    const side = base.seam[i] === 1 ? 1 : base.seam[i] === -1 ? -1 : 0;
    const taper = lipTaper(canon[parent * 3]);
    positions[i * 3] = positions[parent * 3] * (1 - 0.03 * r);
    positions[i * 3 + 1] = positions[parent * 3 + 1] + side * 0.012 * r * taper;
    positions[i * 3 + 2] = positions[parent * 3 + 2] - 0.05 * r;
    colors.set(mix3(lip, inside, r / innerRings), i * 3);
  }

  const cornerR = base.slitLoop[0];
  const cornerL = base.slitLoop[chain - 1];
  const center = base.slitLoop[(chain - 1) / 2];
  const at = (v: number): Vec3 => [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]];

  const eyeSurface = frontSurface(EYE.x, EYE.y);
  const eyeL: Vec3 = [eyeSurface[0], eyeSurface[1], eyeSurface[2] - EYE.inset];
  const ear = surfaceAlong(EAR.dir);

  return {
    base,
    positions,
    colors,
    mouthHalfWidth: halfWidth,
    landmarks: {
      mouthCenter: at(center),
      mouthCornerL: at(cornerL),
      mouthCornerR: at(cornerR),
      eyeL,
      eyeR: [-eyeL[0], eyeL[1], eyeL[2]],
      earL: ear,
      earR: [-ear[0], ear[1], ear[2]],
    },
  };
}
