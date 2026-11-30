/**
 * The rig pose: the low-level channels that actually move the head each frame.
 * Sliders (and, from Phase 4, Action Units) are converted into one of these.
 */
import type { ParamValues } from '../state/schema';

export interface RigPose {
  /** Jaw rotation in radians (positive opens). */
  jawAngle: number;
  /** Sideways jaw slide, head units (positive = character's left). */
  jawShift: number;
  /** Forward jaw slide, head units. */
  jawThrust: number;
  /** 0..1 */
  tongueOut: number;
  /** Eyeball yaw / pitch in radians (positive yaw = character's left, positive pitch = up). */
  gazeYaw: number;
  gazePitch: number;
  /** Per eye [left, right]: -1 wide open, 0 neutral, 1 closed. */
  upperLid: [number, number];
  /** Per eye [left, right]: 0 neutral, 1 raised to meet the upper lid. */
  lowerLid: [number, number];
}

export const JAW_MAX_ANGLE = 0.55;
export const JAW_HARD_LIMIT = 1.0;

export const NEUTRAL_POSE: RigPose = {
  jawAngle: 0,
  jawShift: 0,
  jawThrust: 0,
  tongueOut: 0,
  gazeYaw: 0,
  gazePitch: 0,
  upperLid: [0, 0],
  lowerLid: [0, 0],
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function poseFromValues(v: ParamValues): RigPose {
  const tongue = clamp(v.tongueOut ?? 0, 0, 1);
  // The tongue cannot come out through closed teeth: sticking it out opens the jaw a little.
  const open = Math.max(v.jawOpen ?? 0, 0.32 * tongue);
  const blinkL = clamp(v.blinkL ?? 0, 0, 1);
  const blinkR = clamp(v.blinkR ?? 0, 0, 1);
  const jawAngle = clamp(open * JAW_MAX_ANGLE, 0, JAW_HARD_LIMIT);
  return {
    jawAngle,
    jawShift: 0.08 * (v.jawShift ?? 0),
    // A real jaw glides forward as it opens; this also keeps the chin clear of the throat.
    jawThrust: 0.07 * (v.jawThrust ?? 0) + 0.2 * Math.sin(jawAngle),
    tongueOut: tongue,
    gazeYaw: 0.6 * (v.gazeX ?? 0),
    gazePitch: 0.45 * (v.gazeY ?? 0),
    upperLid: [blinkL, blinkR],
    lowerLid: [blinkL, blinkR],
  };
}
