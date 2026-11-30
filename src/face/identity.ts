/**
 * Resolves identity slider values into everything the mesh builder needs:
 * skull proportions, the final deformer stack, and part / lip / skin settings.
 * Pure function of the parameter values.
 */
import { defaultValues, type ParamValues } from '../state/schema';
import { BASE_DEFORMERS, EYE, MOUTH } from './baseShape';
import type { DeformerDef } from './deformers';
import { DEFAULT_SKULL, type SkullShape } from './headShape';
import { ADDITIVE, MODS } from './identityData';
import { skinPalette, type SkinPalette } from './skinTone';

export interface MouthShape {
  upperHeight: number;
  lowerHeight: number;
  upperBulge: number;
  lowerBulge: number;
  seamPush: number;
  /** Horizontal stretch of the mouth region (1 = default). */
  widthScale: number;
}

export interface EyeShape {
  x: number;
  y: number;
  radius: number;
  inset: number;
  /** One central eye instead of a pair. */
  cyclops: boolean;
  /** Lid tilt in radians; positive raises the outer corners. */
  tilt: number;
  /** 0..1: how far the upper lid hangs down at rest. */
  lidHeaviness: number;
  /** Angular radius of iris and pupil on the eyeball, radians. */
  irisAngle: number;
  pupilAngle: number;
  irisHue: number;
  /** 0 = round pupil, 1 = vertical slit. */
  pupilSlit: number;
}

export interface TeethShape {
  /** Crown size multiplier. */
  size: number;
  /** 0..1 */
  crooked: number;
  /** 0..1 */
  stain: number;
  /** 0..1: every tooth becomes a fang. */
  sharp: number;
}

/** Humanoid-only parts; every value is 0..1 and 0 means absent. */
export interface ExtrasShape {
  horns: number;
  hornCurl: number;
  tusks: number;
  crest: number;
  scales: number;
}

export interface EarShape {
  size: number;
  angle: number;
  pointiness: number;
  offsetY: number;
}

export interface ResolvedIdentity {
  skull: SkullShape;
  deformers: DeformerDef[];
  mouth: MouthShape;
  eye: EyeShape;
  ear: EarShape;
  teeth: TeethShape;
  extras: ExtrasShape;
  skin: SkinPalette;
  /** 0..1 eyebrow hair thickness (0 = none). */
  browHair: number;
  /** 0..1 skin age, used as a baseline for the wrinkle maps. */
  age: number;
  /** 0..1 muscle definition, used to strengthen the wrinkle maps. */
  muscle: number;
  /** 0..1 strength of the cheek / nose flush. */
  blush: number;
  /** Uniform scale of the head relative to the neck. */
  headScale: number;
}

const cloneDef = (d: DeformerDef): DeformerDef => ({
  ...d,
  at: 'front' in d.at ? { front: [d.at.front[0], d.at.front[1]] } : { dir: [...d.at.dir] },
  sigma: [...d.sigma],
  move: [...d.move],
});

export function resolveIdentity(input: ParamValues = defaultValues()): ResolvedIdentity {
  const p = (id: string): number => input[id] ?? 0;
  const age = p('skinAge');
  const fat = p('fat');

  const skull: SkullShape = {
    ...DEFAULT_SKULL,
    width: Math.exp(0.25 * p('headWidth')) * (1 + 0.06 * fat),
    depth: Math.exp(0.2 * p('headDepth')),
    craniumHeight: Math.exp(0.3 * p('foreheadHeight')),
    upperWidth: 1 + 0.2 * p('foreheadWidth'),
    jawTaper: 1 - 0.9 * p('jawWidth') - 0.25 * fat,
    chinDrop: 0.3 + 0.2 * p('jawLength'),
    neckRadius: Math.exp(0.4 * p('neckThickness')) * (1 + 0.25 * fat),
  };

  // Eyes first: deformers anchored to the eyes need to know where they ended up.
  const cyclops = p('cyclops') >= 0.5;
  const radius = EYE.radius * Math.exp(0.45 * p('eyeSize')) * (cyclops ? 1.5 : 1);
  const irisAngle = Math.min(1.1, 0.5 * Math.exp(0.4 * p('irisSize')));
  const eye: EyeShape = {
    cyclops,
    tilt: 0.35 * p('eyeTilt'),
    lidHeaviness: input.lidHeaviness ?? 0.2,
    irisAngle,
    pupilAngle: Math.min(irisAngle * 0.85, 0.2 * Math.exp(0.6 * p('pupilSize'))),
    irisHue: input.irisHue ?? 95,
    pupilSlit: p('pupilSlit'),
    // Never let the two eyeballs run into each other.
    x: cyclops ? 0 : Math.max(radius + 0.025, EYE.x + 0.1 * p('eyeSpacing')),
    y: EYE.y + 0.1 * p('eyeHeight'),
    radius,
    inset: EYE.inset - 0.08 * p('eyeBulge') + 0.05 * p('eyeSocket') + (radius - EYE.radius) * 0.6,
  };
  const eyeDx = eye.x - EYE.x;
  const eyeDy = eye.y - EYE.y;

  const deformers = BASE_DEFORMERS.map(cloneDef);
  const byId = new Map(deformers.map((d) => [d.id, d]));

  // Pass 1: multiplicative changes and landmark shifts (these commute between sliders).
  for (const [paramId, mods] of Object.entries(MODS)) {
    const v = p(paramId);
    if (v === 0) continue;
    for (const mod of mods) {
      for (const target of mod.targets) {
        const d = byId.get(target);
        if (!d) continue;
        for (let a = 0; a < 3; a++) {
          if (mod.move) d.move[a] *= Math.exp(v * mod.move[a]);
          if (mod.sigma) d.sigma[a] *= Math.exp(v * mod.sigma[a]);
        }
        if (mod.shift && 'front' in d.at) {
          d.at.front[0] += v * mod.shift[0];
          d.at.front[1] += v * mod.shift[1];
        }
      }
    }
  }
  // The socket deformer follows the clamped eye position, not the raw slider.
  const socket = byId.get('eyeSocket');
  if (socket && 'front' in socket.at) {
    socket.at.front[0] = eye.x;
    socket.at.front[1] = eye.y;
    if (cyclops) {
      socket.mirror = false;
      socket.sigma[0] *= 1.5;
      socket.sigma[1] *= 1.5;
    }
  }
  // Pass 2: additive offsets, after all scaling, so slider order never matters.
  for (const [paramId, mods] of Object.entries(MODS)) {
    const v = p(paramId);
    if (v === 0) continue;
    for (const mod of mods) {
      if (!mod.add) continue;
      for (const target of mod.targets) {
        const d = byId.get(target);
        if (!d) continue;
        for (let a = 0; a < 3; a++) d.move[a] += v * mod.add[a];
      }
    }
  }

  for (const [paramId, extras] of Object.entries(ADDITIVE)) {
    const v = p(paramId);
    if (v === 0) continue;
    for (const extra of extras) {
      const d = cloneDef(extra);
      d.id = `${paramId}:${extra.id}`;
      d.move = [extra.move[0] * v, extra.move[1] * v, extra.move[2] * v];
      if (extra.anchor === 'eye' && 'front' in d.at) {
        d.at.front[0] += eyeDx;
        d.at.front[1] += eyeDy;
      }
      deformers.push(d);
    }
  }

  const thinning = 1 - 0.35 * age;
  const upper = Math.exp(0.8 * p('lipUpper')) * thinning;
  const lower = Math.exp(0.8 * p('lipLower')) * thinning;
  const mouth: MouthShape = {
    upperHeight: MOUTH.upperHeight * upper,
    lowerHeight: MOUTH.lowerHeight * lower,
    upperBulge: MOUTH.upperBulge * upper,
    lowerBulge: MOUTH.lowerBulge * lower,
    seamPush: MOUTH.seamPush,
    widthScale: Math.exp(0.55 * p('mouthWidth')),
  };

  const ear: EarShape = {
    size: Math.exp(0.6 * p('earSize')) * (1 + 0.25 * age),
    angle: 0.62 + 0.6 * p('earAngle'),
    pointiness: p('earPointiness'),
    offsetY: 0.12 * p('earHeight'),
  };

  const teeth: TeethShape = {
    size: Math.exp(0.45 * p('teethSize')),
    crooked: p('teethCrooked'),
    stain: input.teethStain ?? 0.15,
    sharp: p('teethSharp'),
  };

  return {
    skull,
    deformers,
    mouth,
    eye,
    ear,
    teeth,
    extras: {
      horns: p('horns'),
      hornCurl: input.hornCurl ?? 0.4,
      tusks: p('tusks'),
      crest: p('crest'),
      scales: p('scales'),
    },
    browHair: input.eyebrows ?? 0.5,
    age,
    muscle: p('muscle'),
    skin: skinPalette(input.skinTone ?? 0.25, p('skinHue'), input.skinBlush ?? 0.4, p('skinGrey')),
    blush: input.skinBlush ?? 0.4,
    headScale: Math.exp(0.45 * p('headScale')),
  };
}
