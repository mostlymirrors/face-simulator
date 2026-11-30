/**
 * What each identity slider does to the mesh, as plain data.
 *
 * Two mechanisms:
 *  - MODS reshape deformers that already exist in the base face (bigger nose, wider chin).
 *  - ADDITIVE adds new deformers whose displacement is multiplied by the slider value
 *    (hooked nose, jowls, eye bags). At value 0 they contribute nothing.
 *
 * Sliders that drive the skull proportions, the eyeballs, ears, lips and skin colour are
 * mapped in identity.ts, because they feed things that are not deformers.
 */
import type { DeformerDef } from './deformers';
import type { Vec3 } from './headShape';

export interface DeformerMod {
  /** Base deformer ids this applies to. */
  targets: string[];
  /** Exponential rates: displacement is multiplied by exp(value * rate), per axis. */
  move?: Vec3;
  /** Exponential rates for the falloff radius, per axis. */
  sigma?: Vec3;
  /** Landmark shift per unit of value (x is "outward" for mirrored deformers). */
  shift?: [number, number];
  /** Displacement added per unit of value. */
  add?: Vec3;
}

export const MODS: Record<string, DeformerMod[]> = {
  noseSize: [
    { targets: ['noseBridge', 'noseTip', 'nostril'], move: [0.7, 0.7, 0.8], sigma: [0.45, 0.3, 0] },
    { targets: ['nostril'], shift: [0.05, 0] },
  ],
  noseWidth: [
    { targets: ['noseTip', 'noseBridge'], sigma: [0.6, 0, 0] },
    { targets: ['nostril'], shift: [0.07, 0], sigma: [0.3, 0, 0] },
  ],
  noseLength: [
    { targets: ['noseTip', 'nostril', 'noseUnder'], shift: [0, -0.08] },
    { targets: ['noseBridge'], shift: [0, -0.04], sigma: [0, 0.25, 0] },
  ],
  noseProjection: [{ targets: ['noseTip', 'nostril', 'noseBridge'], move: [0, 0, 0.8] }],
  nosePosY: [{ targets: ['noseBridge', 'noseTip', 'nostril', 'noseUnder'], shift: [0, 0.08] }],
  noseBridge: [{ targets: ['noseBridge'], move: [0, 0, 1.0] }],
  noseTip: [{ targets: ['noseTip'], sigma: [0.45, 0.45, 0], move: [0, 0, 0.3] }],
  nostrilFlare: [{ targets: ['nostril'], add: [0.07, 0, 0.02], sigma: [0.35, 0.2, 0], shift: [0.035, 0] }],

  eyeSize: [{ targets: ['eyeSocket'], sigma: [0.45, 0.45, 0], move: [0, 0, 0.35] }],
  eyeSpacing: [
    { targets: ['eyeSocket'], shift: [0.1, 0] },
    { targets: ['browRidge'], shift: [0.05, 0] },
  ],
  eyeHeight: [{ targets: ['eyeSocket'], shift: [0, 0.1] }],
  eyeSocket: [{ targets: ['eyeSocket'], move: [0, 0, 0.6] }],

  browHeight: [{ targets: ['browRidge', 'glabella'], shift: [0, 0.08] }],
  browThickness: [
    { targets: ['browRidge'], move: [0, 0, 0.9], sigma: [0, 0.3, 0] },
    { targets: ['glabella'], move: [0, 0, 0.6] },
  ],

  philtrum: [{ targets: ['philtrum'], move: [0, 0, 1.6] }],

  chinJut: [{ targets: ['chin'], add: [0, 0, 0.2] }],
  chinWidth: [{ targets: ['chin'], sigma: [0.6, 0, 0] }],
  chinSize: [{ targets: ['chin'], move: [0.8, 0.8, 0.8], sigma: [0.2, 0.2, 0] }],

  cheekbones: [{ targets: ['cheekbone'], move: [1.2, 1.2, 1.2] }],
  cheekboneHeight: [{ targets: ['cheekbone'], shift: [0, 0.08] }],

  foreheadBulge: [{ targets: ['forehead'], add: [0, 0, 0.12] }],
};

/** `anchor: 'eye'` makes a deformer follow the eyes when they are moved by other sliders. */
export type AdditiveDef = DeformerDef & { anchor?: 'eye' };

export const ADDITIVE: Record<string, AdditiveDef[]> = {
  noseHook: [
    { id: 'hookDroop', at: { front: [0, -0.43] }, sigma: [0.09, 0.08, 0.3], move: [0, -0.12, -0.02] },
    { id: 'hookHump', at: { front: [0, -0.18] }, sigma: [0.06, 0.08, 0.3], move: [0, 0, 0.06] },
  ],
  eyeTilt: [
    { id: 'tiltOuterUp', at: { front: [0.43, 0.01] }, sigma: [0.07, 0.05, 0.3], move: [0, 0, -0.08], mirror: true, anchor: 'eye' },
    { id: 'tiltInnerDown', at: { front: [0.18, -0.12] }, sigma: [0.06, 0.05, 0.3], move: [0, 0, -0.06], mirror: true, anchor: 'eye' },
    { id: 'tiltOuterFill', at: { front: [0.43, -0.13] }, sigma: [0.07, 0.05, 0.3], move: [0, 0, 0.05], mirror: true, anchor: 'eye' },
    { id: 'tiltInnerFill', at: { front: [0.18, 0.01] }, sigma: [0.06, 0.05, 0.3], move: [0, 0, 0.04], mirror: true, anchor: 'eye' },
  ],
  browSlope: [
    { id: 'slopeInner', at: { front: [0.13, 0.14] }, sigma: [0.1, 0.08, 0.3], move: [0, -0.07, 0.02], mirror: true },
    { id: 'slopeOuter', at: { front: [0.42, 0.15] }, sigma: [0.12, 0.08, 0.3], move: [0, 0.07, 0], mirror: true },
  ],
  mouthPosY: [{ id: 'mouthShift', at: { front: [0, -0.65] }, sigma: [0.45, 0.2, 0.4], move: [0, 0.1, 0] }],
  mouthProjection: [{ id: 'muzzlePush', at: { front: [0, -0.66] }, sigma: [0.3, 0.22, 0.3], move: [0, 0, 0.13] }],
  jawWidth: [{ id: 'jawFlare', at: { dir: [0.75, -0.55, 0.05] }, sigma: [0.25, 0.2, 0.25], move: [0.08, 0, 0], mirror: true }],
  cheekFullness: [
    { id: 'cheekFill', at: { front: [0.42, -0.58] }, sigma: [0.22, 0.22, 0.3], move: [0.06, -0.02, 0.08], mirror: true },
  ],
  foreheadSlope: [{ id: 'foreheadBack', at: { front: [0, 0.68] }, sigma: [0.5, 0.3, 0.4], move: [0, 0, -0.15] }],

  // Soft tissue. Negative values hollow the same regions out.
  fat: [
    { id: 'fatCheek', at: { front: [0.45, -0.5] }, sigma: [0.24, 0.24, 0.3], move: [0.1, -0.03, 0.08], mirror: true },
    { id: 'fatJowl', at: { front: [0.38, -0.86] }, sigma: [0.2, 0.18, 0.3], move: [0.08, -0.08, 0.05], mirror: true },
    { id: 'fatChin', at: { dir: [0, -0.78, 0.62] }, sigma: [0.35, 0.2, 0.3], move: [0, -0.14, 0.1] },
    { id: 'fatBrow', at: { front: [0.3, 0.05] }, sigma: [0.2, 0.08, 0.3], move: [0, -0.01, 0.03], mirror: true },
    { id: 'fatNape', at: { dir: [0, -0.5, -0.85] }, sigma: [0.4, 0.2, 0.3], move: [0, -0.03, -0.1] },
  ],

  // Visible musculature and bone: ridges where muscles sit, hollows between them.
  muscle: [
    { id: 'masseter', at: { dir: [0.72, -0.5, 0.35] }, sigma: [0.14, 0.2, 0.16], move: [0.07, 0, 0.02], mirror: true },
    { id: 'subZygomatic', at: { front: [0.44, -0.45] }, sigma: [0.1, 0.09, 0.3], move: [-0.03, 0, -0.05], mirror: true },
    { id: 'zygomaticRidge', at: { front: [0.5, -0.22] }, sigma: [0.16, 0.06, 0.3], move: [0.02, 0, 0.04], mirror: true },
    { id: 'temporalHollow', at: { dir: [0.8, 0.25, 0.5] }, sigma: [0.16, 0.18, 0.2], move: [-0.04, 0, -0.02], mirror: true },
    { id: 'browBone', at: { front: [0.25, 0.13] }, sigma: [0.2, 0.05, 0.3], move: [0, 0, 0.04], mirror: true },
    { id: 'jawCorner', at: { dir: [0.75, -0.55, 0.05] }, sigma: [0.14, 0.12, 0.16], move: [0.06, -0.04, 0], mirror: true },
    { id: 'neckCord', at: { dir: [0.3, -0.9, 0.3] }, sigma: [0.07, 0.45, 0.12], move: [0.03, 0, 0.06], mirror: true },
    { id: 'neckHollow', at: { dir: [0, -0.9, 0.42] }, sigma: [0.09, 0.3, 0.15], move: [0, 0, -0.04] },
    { id: 'chinBoss', at: { front: [0.09, -1.03] }, sigma: [0.07, 0.08, 0.3], move: [0, 0, 0.03], mirror: true },
  ],

  // Gravity. Fine wrinkles arrive with the normal maps in Phase 4; this is the sag.
  skinAge: [
    { id: 'ageJowl', at: { front: [0.33, -0.93] }, sigma: [0.13, 0.12, 0.3], move: [0.03, -0.08, 0.03], mirror: true },
    { id: 'ageFoldUpper', at: { front: [0.2, -0.47] }, sigma: [0.045, 0.06, 0.3], move: [0, 0, -0.035], mirror: true },
    { id: 'ageFoldLower', at: { front: [0.29, -0.6] }, sigma: [0.045, 0.07, 0.3], move: [0, 0, -0.035], mirror: true },
    { id: 'ageMarionette', at: { front: [0.3, -0.79] }, sigma: [0.035, 0.08, 0.3], move: [0, 0, -0.028], mirror: true },
    { id: 'ageBag', at: { front: [0.3, -0.21] }, sigma: [0.1, 0.035, 0.3], move: [0, -0.01, 0.04], mirror: true, anchor: 'eye' },
    { id: 'ageBagCrease', at: { front: [0.3, -0.275] }, sigma: [0.12, 0.028, 0.3], move: [0, 0, -0.022], mirror: true, anchor: 'eye' },
    { id: 'ageTemple', at: { dir: [0.8, 0.25, 0.5] }, sigma: [0.16, 0.18, 0.2], move: [-0.035, 0, -0.02], mirror: true },
    { id: 'ageCheekHollow', at: { front: [0.47, -0.45] }, sigma: [0.12, 0.12, 0.3], move: [-0.02, 0, -0.04], mirror: true },
    { id: 'ageNoseDroop', at: { front: [0, -0.42] }, sigma: [0.1, 0.08, 0.3], move: [0, -0.05, 0.02] },
    { id: 'ageBrowDroop', at: { front: [0.38, 0.1] }, sigma: [0.14, 0.07, 0.3], move: [0, -0.03, 0.01], mirror: true },
    { id: 'ageFurrow1', at: { front: [0, 0.3] }, sigma: [0.3, 0.024, 0.3], move: [0, 0, -0.012] },
    { id: 'ageFurrow2', at: { front: [0, 0.42] }, sigma: [0.32, 0.024, 0.3], move: [0, 0, -0.012] },
    { id: 'ageFurrow3', at: { front: [0, 0.54] }, sigma: [0.28, 0.024, 0.3], move: [0, 0, -0.01] },
    { id: 'ageWattle', at: { dir: [0, -0.85, 0.5] }, sigma: [0.12, 0.25, 0.2], move: [0, -0.04, 0.07] },
  ],
};
