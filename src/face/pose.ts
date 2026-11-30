/**
 * The rig pose: the low-level channels that move the non-skin parts of the head each
 * frame. Produced by expression/evaluate.ts from the sliders and Action Units.
 */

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
  /** Per eye [left, right]: -2 bulging wide, -1 wide, 0 neutral, 1 closed. */
  upperLid: [number, number];
  /** Per eye [left, right]: -1 dropped, 0 neutral, 1 raised to meet the upper lid. */
  lowerLid: [number, number];
  /** How far the eyeballs push forward out of their sockets, head units. */
  eyePop: number;
}

/** Jaw angle at "Jaw open" = 1 and 100% exaggeration. */
export const JAW_MAX_ANGLE = 0.55;
/** The jaw angle saturates towards this however hard it is pushed. */
export const JAW_HARD_LIMIT = 0.95;

export const NEUTRAL_POSE: RigPose = {
  jawAngle: 0,
  jawShift: 0,
  jawThrust: 0,
  tongueOut: 0,
  gazeYaw: 0,
  gazePitch: 0,
  upperLid: [0, 0],
  lowerLid: [0, 0],
  eyePop: 0,
};
