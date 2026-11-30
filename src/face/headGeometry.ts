/**
 * Turns the base topology into a sculpted head: canonical skull -> Gaussian deformers ->
 * lips -> inner-lip rings -> head scale. Pure math (no Three.js), so it is unit-testable.
 */
import { buildBaseMesh, latticeDir, type BaseMesh, type SlitSpec } from './baseMesh';
import type { AuAnchors } from './auDeltas';
import { EAR, EYE, MOUTH } from './baseShape';
import { accumulate, resolveDeformers } from './deformers';
import { jawWeightAt } from './jaw';
import { DEFAULT_SKULL, NECK, canonical, frontSurface, neckWeight, smoothstep, surfaceAlong, type Vec3 } from './headShape';
import { resolveIdentity, type ResolvedIdentity } from './identity';

export interface HeadLandmarks {
  mouthCenter: Vec3;
  mouthCornerL: Vec3;
  mouthCornerR: Vec3;
  /** Eyeball centres: [left (+X), right], or a single entry for a cyclops. */
  eyes: Vec3[];
  /** A point on the jaw's hinge axis (the axis runs along X). */
  jawHinge: Vec3;
  earL: Vec3;
  earR: Vec3;
}

export interface HeadData {
  base: BaseMesh;
  identity: ResolvedIdentity;
  positions: Float32Array;
  /** Linear-space RGB per vertex. */
  colors: Float32Array;
  /** Landmarks in unscaled head space (before headScale; parts are scaled as a group). */
  landmarks: HeadLandmarks;
  mouthHalfWidth: number;
  /** Point the head scales about: where the skull meets the neck. */
  scalePivot: Vec3;
  /** Extent of the finished head, for camera framing. */
  bounds: HeadBounds;
  /** Per vertex, 0..1: how much it moves with the lower jaw. */
  jawWeight: Float32Array;
  /** What the teeth and tongue need to know to sit safely behind the lips. */
  mouthInfo: MouthInfo;
  /** Canonical position per vertex (before identity deformers); AU fields are evaluated here. */
  canon: Float32Array;
  /** Where AU landmarks sit for this identity. */
  auAnchors: AuAnchors;
  /** Per-vertex head-scale factor (1 on the neck, headScale on the skull). */
  scaleK: Float32Array;
  /** Face-projection UVs for the wrinkle maps, following the identity's features. */
  uvs: Float32Array;
  /** 1 on the face, fading to 0 round the sides: where wrinkle maps may show. */
  frontMask: Float32Array;
}

export interface MouthInfo {
  /** Lip seam centre and corner, unscaled head space. */
  center: Vec3;
  cornerX: number;
  cornerZ: number;
  /** Rearmost skin z around the mouth, in buckets of |x| (bucket i covers i*step .. (i+1)*step). */
  clearance: number[];
  clearanceStep: number;
}

export interface HeadBounds {
  minY: number;
  maxY: number;
  halfWidth: number;
}

/**
 * Pick the mesh row / columns that best match the target mouth height and width.
 * Always measured on the DEFAULT skull so topology never changes while sliders move.
 */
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

const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const INNER_RINGS = 3;

/** The patch of the default face (canonical x / y) that the wrinkle textures cover. */
export const UV_WINDOW = { x: 0.9, yMin: -1.3, yMax: 1.1 };

const defaultCanonCache = new Map<number, Float32Array>();

/** Canonical positions on the default skull, cached per resolution (used for UVs). */
function getDefaultCanon(segments: number): Float32Array {
  let cached = defaultCanonCache.get(segments);
  if (!cached) {
    const base = getBaseMesh(segments);
    cached = new Float32Array(base.vertexCount * 3);
    const p: Vec3 = [0, 0, 0];
    for (let i = 0; i < base.vertexCount; i++) {
      canonical(base.dirs[i * 3], base.dirs[i * 3 + 1], base.dirs[i * 3 + 2], p, DEFAULT_SKULL);
      cached.set(p, i * 3);
    }
    defaultCanonCache.set(segments, cached);
  }
  return cached;
}
const baseCache = new Map<number, BaseMesh>();

/** Topology only depends on resolution, so it is built once per resolution. */
export function getBaseMesh(segments: number): BaseMesh {
  let base = baseCache.get(segments);
  if (!base) {
    base = buildBaseMesh(segments, chooseSlit(segments), INNER_RINGS);
    baseCache.set(segments, base);
  }
  return base;
}

export function computeHead(segments: number, identity: ResolvedIdentity = resolveIdentity()): HeadData {
  const base = getBaseMesh(segments);
  const { skull, mouth, eye, skin } = identity;
  const n = base.vertexCount;
  const positions = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const canon = new Float32Array(n * 3);
  const p: Vec3 = [0, 0, 0];

  for (let i = 0; i < n; i++) {
    canonical(base.dirs[i * 3], base.dirs[i * 3 + 1], base.dirs[i * 3 + 2], p, skull);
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
  const mouthY = lineY[(chain - 1) / 2];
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

  const deformers = resolveDeformers(identity.deformers, skull);
  const disp: Vec3 = [0, 0, 0];
  const scalePivot: Vec3 = [0, NECK.top, NECK.centerZ];
  const scale = identity.headScale;
  const eyeSurface = frontSurface(eye.x, eye.y, skull);
  const noseSurface = frontSurface(0, -0.38, skull);
  const bounds: HeadBounds = { minY: Infinity, maxY: -Infinity, halfWidth: 0 };
  const jawWeight = new Float32Array(n);
  const scaleK = new Float32Array(n).fill(scale);
  const uvs = new Float32Array(n * 2);
  const frontMask = new Float32Array(n);
  const defaultCanon = getDefaultCanon(segments);
  const browDef = identity.deformers.find((d) => d.id === 'browRidge');
  const noseDef = identity.deformers.find((d) => d.id === 'noseTip');
  const browY = browDef && 'front' in browDef.at ? browDef.at.front[1] : 0.13;
  const noseDy = (noseDef && 'front' in noseDef.at ? noseDef.at.front[1] : -0.37) + 0.37;
  const eyeDx = eye.cyclops ? 0 : eye.x - EYE.x;
  const eyeDy = eye.y - EYE.y;
  const browThickness = identity.browHair;
  const HAIR: Vec3 = [0.035, 0.022, 0.016];
  const CLEAR_STEP = 0.06;
  const clearance: number[] = new Array(14).fill(Infinity);

  for (let i = 0; i < n; i++) {
    if (base.ring[i] !== 0) continue;
    const x = canon[i * 3];
    const y = canon[i * 3 + 1];
    const z = canon[i * 3 + 2];
    disp[0] = disp[1] = disp[2] = 0;
    accumulate(deformers, x, y, z, disp);

    let lipMask = 0;
    // Face-only effects fade out smoothly towards the side of the head (no hard edge).
    const frontFade = smoothstep(0, 0.3, z);
    if (z > -0.15) {
      const sJaw = y - mouthLineY(x);
      const seamJaw = base.seam[i];
      const sideJaw = seamJaw === 1 ? 1 : seamJaw === -1 ? -1 : sJaw >= 0 ? 1 : -1;
      const w = jawWeightAt(seamJaw === 0 ? sJaw : 0, sideJaw, Math.abs(x) / halfWidth, Math.max(0, Math.abs(x) - halfWidth));
      // The throat follows the jaw part of the way, fading to nothing down the neck, so the
      // skin under the chin compresses instead of folding through itself.
      const neck = neckWeight(base.dirs[i * 3], base.dirs[i * 3 + 1], base.dirs[i * 3 + 2]);
      const throat = 1 + (0.8 * smoothstep(NECK.top - 0.4, NECK.top, y) - 1) * neck * neck;
      jawWeight[i] = w * smoothstep(-0.15, 0.3, z) * throat;
    }
    if (z > 0) {
      const sLine = y - mouthLineY(x);
      const beyond = Math.max(0, Math.abs(x) - halfWidth);

      // Straighten the mouth: the mesh row the slit follows is slightly curved, so slide
      // the surrounding skin vertically until the lip line sits level.
      disp[1] +=
        frontFade *
        (mouthY - mouthLineY(x)) *
        Math.exp(-(sLine * sLine) / (0.22 * 0.22)) *
        Math.exp(-(beyond * beyond) / (0.15 * 0.15));

      // Mouth width: stretch the region around the lips sideways.
      if (mouth.widthScale !== 1) {
        disp[0] +=
          frontFade *
          x *
          (mouth.widthScale - 1) *
          Math.exp(-(sLine * sLine) / (0.28 * 0.28)) *
          Math.exp(-(beyond * beyond) / (0.25 * 0.25));
      }

      if (Math.abs(x) <= halfWidth) {
        const seam = base.seam[i];
        const s = seam === 0 ? sLine : 0;
        const side = seam === 1 ? 1 : seam === -1 ? -1 : Math.sign(s);
        if (Math.abs(s) < 0.5) {
          const taper = lipTaper(x);
          // Both lips share this term at the seam, so they meet exactly when closed.
          disp[2] += mouth.seamPush * taper * Math.exp(-(s * s) / (0.1 * 0.1));
          // Lips thin out towards the corners instead of ending in a square cut.
          const height = (side >= 0 ? mouth.upperHeight : mouth.lowerHeight) * (0.3 + 0.7 * taper);
          const bulge = side >= 0 ? mouth.upperBulge : mouth.lowerBulge;
          const q = Math.abs(s) / (height * 0.5);
          disp[2] += bulge * taper * q * Math.exp(1 - q);
          lipMask = smoothstep(height, height * 0.6, Math.abs(s)) * smoothstep(0, 0.55, taper);
        }
      }
    }

    // Record how far back the skin reaches around the mouth, so teeth can stay behind it.
    if (z > 0 && Math.abs(y - mouthLineY(x)) < 0.24) {
      const bucket = Math.floor(Math.abs(x + disp[0]) / CLEAR_STEP);
      if (bucket < clearance.length && z + disp[2] < clearance[bucket]) clearance[bucket] = z + disp[2];
    }

    // Scale the head (not the neck) about the top of the neck.
    const k = 1 + (scale - 1) * (1 - neckWeight(base.dirs[i * 3], base.dirs[i * 3 + 1], base.dirs[i * 3 + 2]));
    scaleK[i] = k;
    positions[i * 3] = scalePivot[0] + (x + disp[0] - scalePivot[0]) * k;
    positions[i * 3 + 1] = scalePivot[1] + (y + disp[1] - scalePivot[1]) * k;
    positions[i * 3 + 2] = scalePivot[2] + (z + disp[2] - scalePivot[2]) * k;

    // Colour: skin, with a warmer flush on cheeks and nose, and lip pigment.
    let flush = 0;
    if (z > 0) {
      const cx = Math.abs(x) - (eyeSurface[0] + 0.12);
      const cy = y - (eyeSurface[1] - 0.3);
      flush += 1.0 * Math.exp(-(cx * cx + cy * cy) / (0.2 * 0.2));
      const ny = y - noseSurface[1];
      flush += 0.9 * Math.exp(-(x * x + ny * ny) / (0.12 * 0.12));
    }
    let c = mix3(mix3(skin.base, skin.blush, Math.min(1, flush * identity.blush * frontFade)), skin.lip, lipMask);

    // Eyebrows are painted into the skin, so they move with every brow Action Unit.
    if (browThickness > 0 && z > 0) {
      const ax = Math.abs(x);
      const arch = browY + 0.025 - 0.3 * (ax - (eye.x || 0.2)) * (ax - (eye.x || 0.2));
      const half = 0.012 + 0.04 * browThickness;
      const inner = eye.cyclops ? 1 : smoothstep(0.05, 0.11, ax);
      const outer = smoothstep((eye.x || 0.2) + 0.26, (eye.x || 0.2) + 0.16, ax);
      const hair = smoothstep(half, half * 0.35, Math.abs(y - arch)) * inner * outer * Math.min(1, browThickness * 6);
      if (hair > 0) c = mix3(c, HAIR, 0.88 * hair);
    }
    colors.set(c, i * 3);

    // Wrinkle-map UVs: a front projection of the DEFAULT face, slid so that the patterns
    // drawn around the default eyes / brows / nose land on this identity's features.
    {
      const ux0 = defaultCanon[i * 3];
      const uy0 = defaultCanon[i * 3 + 1];
      const sideSign = ux0 >= 0 ? 1 : -1;
      let ux = ux0;
      let uy = uy0;
      const ex = ux0 - sideSign * (EYE.x + eyeDx);
      const ey = uy0 - (EYE.y + eyeDy);
      const ge = Math.exp(-(ex * ex + ey * ey) / (0.3 * 0.3));
      ux -= sideSign * eyeDx * ge;
      uy -= eyeDy * ge;
      const by = uy0 - browY;
      uy -= (browY - 0.13) * Math.exp(-(by * by) / (0.2 * 0.2));
      const ny = uy0 - (-0.3 + noseDy);
      uy -= noseDy * Math.exp(-(ux0 * ux0) / (0.3 * 0.3) - (ny * ny) / (0.25 * 0.25));
      uvs[i * 2] = (ux + UV_WINDOW.x) / (2 * UV_WINDOW.x);
      uvs[i * 2 + 1] = (uy - UV_WINDOW.yMin) / (UV_WINDOW.yMax - UV_WINDOW.yMin);
      frontMask[i] = smoothstep(-0.05, 0.3, base.dirs[i * 3 + 2]);
    }

    // Widest horizontal reach in any direction, so 3/4 and profile views fit a long nose too.
    const px = Math.max(Math.abs(positions[i * 3]), Math.abs(positions[i * 3 + 2]));
    const py = positions[i * 3 + 1];
    if (px > bounds.halfWidth) bounds.halfWidth = px;
    if (py > bounds.maxY) bounds.maxY = py;
    if (py < bounds.minY) bounds.minY = py;
  }
  // Horns and crest are separate meshes that rise above the skull.
  const { horns, hornCurl, crest } = identity.extras;
  const hornRise = horns > 0.02 ? (0.25 + 0.55 * horns) * (0.85 - 0.35 * hornCurl) : 0;
  const crestRise = crest > 0.02 ? 0.3 * crest : 0;
  bounds.maxY += Math.max(hornRise, crestRise) * scale;
  // Leave room for the ears, which are separate meshes.
  bounds.halfWidth += 0.22 * identity.ear.size * Math.max(0.3, Math.sin(Math.max(0, identity.ear.angle))) * scale;

  // Inner-lip rings: hang off the lip edge, going back into the mouth and slightly apart.
  for (let i = 0; i < n; i++) {
    const r = base.ring[i];
    if (r === 0) continue;
    const parent = base.parent[i];
    const side = base.seam[i] === 1 ? 1 : base.seam[i] === -1 ? -1 : 0;
    const taper = lipTaper(canon[parent * 3]);
    positions[i * 3] = positions[parent * 3] * (1 - 0.03 * r);
    positions[i * 3 + 1] = positions[parent * 3 + 1] + side * 0.012 * r * taper * scale;
    positions[i * 3 + 2] = positions[parent * 3 + 2] - 0.05 * r * scale;
    jawWeight[i] = jawWeight[parent];
    uvs[i * 2] = uvs[parent * 2];
    uvs[i * 2 + 1] = uvs[parent * 2 + 1];
    colors.set(mix3(skin.lip, skin.inside, r / INNER_RINGS), i * 3);
  }

  // Landmarks are reported in unscaled head space; undo the head scale for mesh-derived ones.
  const unscaled = (v: number): Vec3 => [
    scalePivot[0] + (positions[v * 3] - scalePivot[0]) / scale,
    scalePivot[1] + (positions[v * 3 + 1] - scalePivot[1]) / scale,
    scalePivot[2] + (positions[v * 3 + 2] - scalePivot[2]) / scale,
  ];
  const eyeL: Vec3 = [eyeSurface[0], eyeSurface[1], eyeSurface[2] - eye.inset];
  const ear = surfaceAlong(EAR.dir, skull);
  // Effective jaw pivot: below and just in front of the ear (mid-ramus rather than the
  // joint itself), which swings the chin mostly downwards instead of back into the neck.
  const jawHinge: Vec3 = [0, ear[1] - 0.3, ear[2] + 0.08];
  ear[1] += identity.ear.offsetY;
  const cornerL = unscaled(base.slitLoop[chain - 1]);
  const mouthCenter = unscaled(base.slitLoop[(chain - 1) / 2]);

  return {
    base,
    identity,
    positions,
    colors,
    mouthHalfWidth: halfWidth * mouth.widthScale,
    scalePivot,
    bounds,
    jawWeight,
    canon,
    scaleK,
    uvs,
    frontMask,
    auAnchors: { skull, mouthHalfWidth: halfWidth, mouthY, eyeX: eye.x, eyeY: eye.y, browY, noseDy },
    mouthInfo: {
      center: mouthCenter,
      cornerX: cornerL[0],
      cornerZ: cornerL[2],
      clearance,
      clearanceStep: CLEAR_STEP,
    },
    landmarks: {
      mouthCenter,
      mouthCornerL: cornerL,
      mouthCornerR: unscaled(base.slitLoop[0]),
      eyes: eye.cyclops ? [eyeL] : [eyeL, [-eyeL[0], eyeL[1], eyeL[2]]],
      jawHinge,
      earL: ear,
      earR: [-ear[0], ear[1], ear[2]],
    },
  };
}
