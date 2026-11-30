import { describe, expect, it } from 'vitest';
import { LID, lowerLidAngle, upperLidAngle } from '../src/face/eyes';
import { computeHead, type HeadData } from '../src/face/headGeometry';
import { resolveIdentity } from '../src/face/identity';
import { applyJaw, jawWeightAt } from '../src/face/jaw';
import { layoutMouth } from '../src/face/mouthLayout';
import { JAW_HARD_LIMIT, JAW_MAX_ANGLE, poseFromValues } from '../src/face/pose';
import { createRng } from '../src/random/rng';
import { IDENTITY_PARAMS, POSE_PARAMS, defaultValues, type ParamValues } from '../src/state/schema';

describe('jaw weights', () => {
  it('separates the lips at the centre and shares the corners', () => {
    expect(jawWeightAt(0, -1, 0, 0)).toBe(1);
    expect(jawWeightAt(0, 1, 0, 0)).toBe(0);
    expect(jawWeightAt(0, -1, 1, 0)).toBeCloseTo(0.5);
    expect(jawWeightAt(0, 1, 1, 0)).toBeCloseTo(0.5);
  });

  it('is continuous across the mouth corner', () => {
    for (const s of [-0.2, -0.05, 0.05, 0.2]) {
      const inside = jawWeightAt(s, Math.sign(s), 1, 0);
      const outside = jawWeightAt(s, Math.sign(s), 1.0001, 0);
      expect(inside).toBeCloseTo(outside, 3);
    }
  });

  it('reaches 1 on the chin and 0 on the cheekbones, and stays in range', () => {
    expect(jawWeightAt(-0.45, -1, 0.5, 0)).toBeGreaterThan(0.99);
    expect(jawWeightAt(0.45, 1, 0.5, 0)).toBeLessThan(0.01);
    for (let s = -1; s <= 1; s += 0.1) {
      for (let across = 0; across <= 2; across += 0.25) {
        const w = jawWeightAt(s, Math.sign(s) || 1, across, Math.max(0, across - 1) * 0.27);
        expect(w).toBeGreaterThanOrEqual(0);
        expect(w).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('applyJaw', () => {
  const rest = new Float32Array([0, -1, 1, 0.2, 0.5, 0.3, 0, -1, 1]);
  const weights = new Float32Array([1, 1, 0]);

  it('is the identity for a neutral pose', () => {
    const out = new Float32Array(9);
    applyJaw(rest, weights, [0, 0, 0], { angle: 0, shift: 0, thrust: 0 }, out);
    expect([...out]).toEqual([...rest]);
  });

  it('rotates weighted vertices down and back about the hinge and leaves the rest', () => {
    const out = new Float32Array(9);
    applyJaw(rest, weights, [0, 0, 0], { angle: Math.PI / 2, shift: 0.1, thrust: 0 }, out);
    // (y, z) = (-1, 1) rotated a quarter turn: chin swings down and back.
    expect(out[0]).toBeCloseTo(0.1);
    expect(out[1]).toBeCloseTo(-1);
    expect(out[2]).toBeCloseTo(-1);
    expect([...out.slice(6)]).toEqual([0, -1, 1]);
    // Distance from the hinge axis is preserved.
    expect(Math.hypot(out[4], out[5])).toBeCloseTo(Math.hypot(0.5, 0.3));
  });
});

function openJaw(head: HeadData, angle: number): Float32Array {
  const out = new Float32Array(head.positions.length);
  applyJaw(head.positions, head.jawWeight, head.landmarks.jawHinge, { angle, shift: 0, thrust: 0 }, out);
  return out;
}

describe('jaw on the real head', () => {
  const head = computeHead(40);
  const { base } = head;
  const chain = base.slit.colMax - base.slit.colMin + 1;
  const mid = (chain - 1) / 2;

  it('weights are in range, 1 on the chin, 0 on the crown and the neck base', () => {
    let crown = 0;
    let neck = 0;
    let chin = 0;
    for (let i = 0; i < base.vertexCount; i++) {
      const w = head.jawWeight[i];
      expect(w).toBeGreaterThanOrEqual(0);
      expect(w).toBeLessThanOrEqual(1);
      if (head.positions[i * 3 + 1] > 0.3) crown = Math.max(crown, w);
      if (head.positions[i * 3 + 1] < -1.5) neck = Math.max(neck, w);
      if (base.dirs[i * 3 + 2] > 0.6 && Math.abs(head.positions[i * 3]) < 0.1 && head.positions[i * 3 + 1] < -0.9) {
        chin = Math.max(chin, w);
      }
    }
    expect(crown).toBeLessThan(0.02);
    expect(neck).toBeLessThan(0.02);
    expect(chin).toBeGreaterThan(0.95);
  });

  it('opening parts the lips in the middle but keeps the corners joined', () => {
    const posed = openJaw(head, JAW_MAX_ANGLE);
    const upper = base.slitLoop[mid];
    const lower = base.slitLoop[base.slitLoop.length - mid];
    expect(posed[upper * 3 + 1]).toBeCloseTo(head.positions[upper * 3 + 1], 6);
    expect(posed[upper * 3 + 1] - posed[lower * 3 + 1]).toBeGreaterThan(0.25);
    // The gap narrows steadily towards each corner (an oval, not a rectangle).
    let previous = Infinity;
    for (let k = mid; k < chain - 1; k++) {
      const gap = posed[base.slitLoop[k] * 3 + 1] - posed[base.slitLoop[base.slitLoop.length - k] * 3 + 1];
      expect(gap).toBeLessThanOrEqual(previous + 1e-6);
      expect(gap).toBeGreaterThan(0);
      previous = gap;
    }
  });

  it('stays finite at the hard limit', () => {
    for (const v of openJaw(head, JAW_HARD_LIMIT)) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('pose', () => {
  it('neutral values give a neutral pose', () => {
    const pose = poseFromValues(defaultValues(POSE_PARAMS));
    expect(pose.jawAngle).toBe(0);
    expect(pose.upperLid).toEqual([0, 0]);
    expect(pose.gazeYaw).toBe(0);
  });

  it('sticking the tongue out opens the jaw enough to let it through', () => {
    expect(poseFromValues({ tongueOut: 1, jawOpen: 0 }).jawAngle).toBeGreaterThan(0.15);
    expect(poseFromValues({ tongueOut: 1, jawOpen: 1 }).jawAngle).toBeCloseTo(JAW_MAX_ANGLE);
  });

  it('never exceeds the jaw hard limit', () => {
    expect(poseFromValues({ jawOpen: 50 }).jawAngle).toBe(JAW_HARD_LIMIT);
    expect(poseFromValues({ jawOpen: -3 }).jawAngle).toBe(0);
  });
});

describe('eyelids', () => {
  it('meet exactly when closed, whatever the heaviness or gaze', () => {
    for (const heavy of [0, 0.5, 1]) {
      for (const gaze of [-0.4, 0, 0.4]) {
        expect(upperLidAngle(1, heavy, gaze)).toBeCloseTo(LID.closed);
        expect(lowerLidAngle(1, gaze)).toBeCloseTo(LID.closed);
      }
    }
  });

  it('upper lid stays above the lower lid whenever the eye is not fully shut', () => {
    for (const lid of [-1, -0.5, 0, 0.5, 0.95]) {
      for (const heavy of [0, 0.5, 1]) {
        for (const gaze of [-0.45, 0, 0.45]) {
          expect(upperLidAngle(lid, heavy, gaze)).toBeGreaterThan(lowerLidAngle(Math.max(0, lid), gaze));
        }
      }
    }
  });

  it('heavy lids hang lower and wide eyes open further', () => {
    expect(upperLidAngle(0, 1, 0)).toBeLessThan(upperLidAngle(0, 0, 0));
    expect(upperLidAngle(-1, 0.2, 0)).toBeGreaterThan(upperLidAngle(0, 0.2, 0));
  });
});

describe('teeth stay behind the skin at rest', () => {
  function check(values: ParamValues, label: string) {
    // Head scale is applied to skin and parts alike, so test in unscaled space.
    const head = computeHead(48, resolveIdentity({ ...values, headScale: 0 }));
    const layout = layoutMouth(head.mouthInfo, head.identity.teeth);
    const { positions, base } = head;
    const probes: Array<[number, number, number]> = [];
    for (const arch of [layout.upper, layout.lower]) {
      for (const tooth of arch.teeth) {
        // Front face centre of the crown.
        probes.push([
          tooth.position[0] + Math.sin(tooth.yaw) * tooth.depth * 0.5,
          tooth.position[1],
          tooth.position[2] + Math.cos(tooth.yaw) * tooth.depth * 0.5,
        ]);
      }
      for (const p of arch.gumLine) probes.push([p[0], p[1], p[2] + 0.03]);
    }
    for (const [px, py, pz] of probes) {
      let nearest = Infinity;
      for (let i = 0; i < base.vertexCount; i++) {
        if (base.ring[i] !== 0 || positions[i * 3 + 2] <= 0) continue;
        if (Math.abs(positions[i * 3] - px) < 0.035 && Math.abs(positions[i * 3 + 1] - py) < 0.035) {
          nearest = Math.min(nearest, positions[i * 3 + 2]);
        }
      }
      if (Number.isFinite(nearest)) expect(pz, `${label}: probe at ${px.toFixed(2)}, ${py.toFixed(2)}`).toBeLessThan(nearest);
    }
    expect(layout.upper.teeth.length).toBe(14);
    expect(layout.lower.teeth.length).toBe(14);
  }

  it('default face', () => check(defaultValues(), 'default'));

  it('extreme mouths', () => {
    check({ ...defaultValues(), mouthWidth: 1, lipUpper: -1, lipLower: -1 }, 'wide thin');
    check({ ...defaultValues(), mouthWidth: -1, teethSize: 1 }, 'narrow big teeth');
    check({ ...defaultValues(), noseLength: 1, noseHook: 1, mouthPosY: 1 }, 'nose over mouth');
    check({ ...defaultValues(), fat: -1, jawWidth: -1, skinAge: 1, teethCrooked: 1 }, 'gaunt');
    check({ ...defaultValues(), mouthProjection: -1, chinJut: -1 }, 'receding');
  });

  it('random identities', () => {
    const rng = createRng('teeth-fuzz');
    for (let n = 0; n < 10; n++) {
      const values: ParamValues = {};
      for (const d of IDENTITY_PARAMS) values[d.id] = rng.range(d.min, d.max);
      check(values, `fuzz ${n}`);
    }
  });
});
