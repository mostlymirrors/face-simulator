/**
 * The default human face, as plain data: a stack of Gaussian deformers on the canonical
 * head, plus lip and eye proportions. Identity sliders (Phase 2) modulate these numbers.
 */
import type { DeformerDef } from './deformers';

export const MOUTH = {
  /** Target height of the mouth line on the canonical head. */
  y: -0.65,
  /** Target half-width; the actual corner snaps to the nearest mesh column inside this. */
  halfWidth: 0.27,
  upperHeight: 0.07,
  lowerHeight: 0.09,
  upperBulge: 0.036,
  lowerBulge: 0.05,
  seamPush: 0.02,
};

export const EYE = {
  x: 0.3,
  y: -0.06,
  radius: 0.13,
  /** How far the eyeball centre sits behind the undeformed skin surface. */
  inset: 0.16,
};

export const EAR = {
  dir: [0.985, -0.1, -0.1] as [number, number, number],
};

export const BASE_DEFORMERS: DeformerDef[] = [
  { id: 'forehead', at: { front: [0, 0.48] }, sigma: [0.45, 0.3, 0.4], move: [0, 0, 0.03] },
  { id: 'browRidge', at: { front: [0.25, 0.13] }, sigma: [0.23, 0.075, 0.3], move: [0, 0, 0.11], mirror: true },
  { id: 'glabella', at: { front: [0, 0.1] }, sigma: [0.11, 0.09, 0.3], move: [0, 0, 0.05] },
  { id: 'eyeSocket', at: { front: [0.3, -0.06] }, sigma: [0.16, 0.1, 0.3], move: [0, 0, -0.19], mirror: true },
  { id: 'noseBridge', at: { front: [0, -0.14] }, sigma: [0.065, 0.2, 0.3], move: [0, 0, 0.15] },
  { id: 'noseTip', at: { front: [0, -0.37] }, sigma: [0.115, 0.115, 0.3], move: [0, -0.01, 0.2] },
  { id: 'nostril', at: { front: [0.13, -0.41] }, sigma: [0.07, 0.065, 0.3], move: [0.03, 0, 0.09], mirror: true },
  { id: 'noseUnder', at: { front: [0, -0.51] }, sigma: [0.12, 0.04, 0.3], move: [0, 0.02, -0.04] },
  { id: 'cheekbone', at: { front: [0.5, -0.22] }, sigma: [0.2, 0.14, 0.3], move: [0.03, 0, 0.07], mirror: true },
  { id: 'cheek', at: { front: [0.42, -0.55] }, sigma: [0.22, 0.22, 0.3], move: [0.02, 0, 0.03], mirror: true },
  { id: 'muzzle', at: { front: [0, -0.66] }, sigma: [0.3, 0.2, 0.3], move: [0, 0, 0.06] },
  { id: 'mentalCrease', at: { front: [0, -0.85] }, sigma: [0.2, 0.05, 0.3], move: [0, 0, -0.04] },
  { id: 'chin', at: { front: [0, -1.03] }, sigma: [0.2, 0.14, 0.3], move: [0, -0.07, 0.22] },
  { id: 'jawAngle', at: { dir: [0.75, -0.55, 0.05] }, sigma: [0.25, 0.2, 0.25], move: [0.06, -0.04, 0], mirror: true },
  { id: 'temple', at: { dir: [0.8, 0.25, 0.5] }, sigma: [0.2, 0.2, 0.25], move: [-0.03, 0, 0], mirror: true },
];

/** Skin palette (sRGB hex). */
export const SKIN = {
  base: 0xd9a488,
  lip: 0xb25a55,
  blush: 0xcf7868,
  mouthInside: 0x5a1f24,
};
