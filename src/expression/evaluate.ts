/**
 * Turns expression parameter values (AU sliders, rig sliders, exaggeration) into what the
 * head needs each frame: effective AU activations, a rig pose, and wrinkle weights.
 * Pure function.
 */
import { JAW_HARD_LIMIT, JAW_MAX_ANGLE, type RigPose } from '../face/pose';
import type { ParamValues } from '../state/schema';
import { AU_CHANNELS, WRINKLE_REGIONS, type WrinkleRegion } from './aus';

export interface ExpressionState {
  /** Effective activation per AU channel, in AU_CHANNELS order (exaggerated and limited). */
  activations: Float32Array;
  pose: RigPose;
  /** Wrinkle depth per region, [left, right]. */
  wrinkles: Record<WrinkleRegion, [number, number]>;
}

/** Approaches `limit` smoothly; nearly linear while well below it. */
export function softLimit(value: number, limit: number): number {
  if (!Number.isFinite(limit)) return value;
  return limit * Math.tanh(value / limit);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const MAX_WRINKLE = 2.5;

export function evaluateExpression(v: ParamValues): ExpressionState {
  const exaggeration = Math.max(0, v.exaggeration ?? 1);
  const activations = new Float32Array(AU_CHANNELS.length);
  const wrinkles = Object.fromEntries(WRINKLE_REGIONS.map((r) => [r, [0, 0]])) as Record<WrinkleRegion, [number, number]>;

  // Rig channels accumulated per side: index 0 = left, 1 = right.
  const upperLid = [0, 0];
  const lowerLid = [0, 0];
  let jawOpen = Math.max(0, v.jawOpen ?? 0) * exaggeration;
  let wideEye = 0;

  AU_CHANNELS.forEach((channel, i) => {
    const raw = Math.max(0, v[channel.id] ?? 0) * exaggeration;
    const a = softLimit(raw, channel.def.limit ?? Infinity);
    activations[i] = a;
    if (a === 0) return;
    const sides = channel.side === 1 ? [0] : channel.side === -1 ? [1] : [0, 1];
    const rig = channel.def.rig;
    for (const s of sides) {
      if (rig?.upperLid) upperLid[s] += rig.upperLid * a;
      if (rig?.lowerLid) lowerLid[s] += rig.lowerLid * a;
      for (const [region, weight] of Object.entries(channel.def.wrinkles ?? {})) {
        wrinkles[region as WrinkleRegion][s] += weight * a;
      }
    }
    if (rig?.jawOpen) jawOpen += rig.jawOpen * a;
    if (channel.def.au === 5) wideEye = Math.max(wideEye, a);
  });

  for (const region of WRINKLE_REGIONS) {
    wrinkles[region][0] = Math.min(MAX_WRINKLE, wrinkles[region][0]);
    wrinkles[region][1] = Math.min(MAX_WRINKLE, wrinkles[region][1]);
  }

  const tongue = clamp(v.tongueOut ?? 0, 0, 1);
  // The tongue cannot come out through closed teeth: sticking it out opens the jaw a little.
  jawOpen = Math.max(jawOpen, 0.32 * tongue);
  // Past the normal range the jaw keeps opening but saturates before it can hit the neck.
  const jawAngle = softLimit(jawOpen * JAW_MAX_ANGLE, JAW_HARD_LIMIT);

  const lid = (side: 0 | 1): { upper: number; lower: number } => {
    const blink = clamp((side === 0 ? v.blinkL : v.blinkR) ?? 0, 0, 1);
    const squint = Math.max(0, (side === 0 ? v.squintL : v.squintR) ?? 0) * exaggeration;
    const open = Math.min(0, upperLid[side]);
    const close = Math.max(0, upperLid[side]) + 0.3 * squint;
    // A blink always wins: widening is scaled away as the lid closes.
    const upper = clamp(blink + (1 - blink) * (Math.min(0.9, close) + open), -2, 1);
    const lower = clamp(blink + (1 - blink) * Math.min(0.92, lowerLid[side] + 0.7 * squint) + 0.35 * Math.min(0, upper), -1, 1);
    return { upper, lower };
  };
  const left = lid(0);
  const right = lid(1);

  return {
    activations,
    wrinkles,
    pose: {
      jawAngle,
      jawShift: 0.08 * clamp(v.jawShift ?? 0, -1, 1) * Math.min(2, Math.max(1, exaggeration)),
      // A real jaw glides forward as it opens; this also keeps the chin clear of the throat.
      jawThrust: 0.07 * clamp(v.jawThrust ?? 0, -1, 1) * Math.min(2, Math.max(1, exaggeration)) + 0.2 * Math.sin(Math.min(jawAngle, Math.PI / 2)),
      tongueOut: tongue,
      gazeYaw: 0.6 * clamp(v.gazeX ?? 0, -1, 1),
      gazePitch: 0.45 * clamp(v.gazeY ?? 0, -1, 1),
      upperLid: [left.upper, right.upper],
      lowerLid: [left.lower, right.lower],
      // Beyond 100%, startled eyes start to leave their sockets a little.
      eyePop: 0.035 * Math.min(2.5, Math.max(0, wideEye - 1)),
    },
  };
}
