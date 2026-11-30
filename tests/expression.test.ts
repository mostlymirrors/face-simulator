import { describe, expect, it } from 'vitest';
import { AUS, AU_CHANNELS, AU_CHANNEL_INDEX, WRINKLE_REGIONS } from '../src/expression/aus';
import { evaluateExpression, softLimit } from '../src/expression/evaluate';
import { applyAuDeltas, buildAuDeltas } from '../src/face/auDeltas';
import { lowerLidAngle, upperLidAngle } from '../src/face/eyes';
import { computeHead } from '../src/face/headGeometry';
import { resolveIdentity } from '../src/face/identity';
import { applyJaw } from '../src/face/jaw';
import { JAW_HARD_LIMIT, JAW_MAX_ANGLE } from '../src/face/pose';
import { createRng } from '../src/random/rng';
import { IDENTITY_PARAMS, POSE_PARAMS, defaultValues, type ParamValues } from '../src/state/schema';
import { mirrorId } from '../src/ui/pane';

const REQUIRED = [1, 2, 4, 5, 6, 7, 9, 10, 12, 14, 15, 16, 17, 18, 20, 22, 23, 24, 25, 26, 27, 28];
const neutral = () => defaultValues(POSE_PARAMS);
const act = (state: ReturnType<typeof evaluateExpression>, id: string) => state.activations[AU_CHANNEL_INDEX.get(id)!];

describe('AU data', () => {
  it('implements every required Action Unit exactly once', () => {
    expect(AUS.map((a) => a.au).sort((a, b) => a - b)).toEqual(REQUIRED);
  });

  it('has left and right channels for the asymmetric ones, and a slider for each channel', () => {
    for (const au of [1, 2, 4, 5, 6, 7, 9, 10, 12, 14, 15, 20]) {
      expect(AU_CHANNEL_INDEX.has(`AU${au}L`), `AU${au}L`).toBe(true);
      expect(AU_CHANNEL_INDEX.has(`AU${au}R`), `AU${au}R`).toBe(true);
    }
    const ids = new Set(POSE_PARAMS.map((p) => p.id));
    for (const c of AU_CHANNELS) expect(ids.has(c.id), c.id).toBe(true);
    for (const id of ['exaggeration', 'jawOpen', 'jawShift', 'tongueOut', 'gazeX', 'gazeY', 'blinkL', 'blinkR', 'squintL', 'squintR']) {
      expect(ids.has(id), id).toBe(true);
    }
  });

  it('every AU does something, and wrinkle regions are known', () => {
    for (const def of AUS) {
      expect(def.fields.length > 0 || def.rig !== undefined, `AU${def.au}`).toBe(true);
      for (const region of Object.keys(def.wrinkles ?? {})) expect(WRINKLE_REGIONS).toContain(region);
      for (const field of def.fields) {
        expect(field.move !== undefined || field.squeeze !== undefined).toBe(true);
        if (def.sided) expect(field.mirror).toBeUndefined();
      }
    }
  });

  it('pairs left and right ids', () => {
    expect(mirrorId('AU12L')).toBe('AU12R');
    expect(mirrorId('blinkR')).toBe('blinkL');
    expect(mirrorId('AU17')).toBeNull();
  });
});

describe('softLimit', () => {
  it('is near-linear when small, monotonic, and never passes the limit', () => {
    expect(softLimit(0.2, 1.5)).toBeCloseTo(0.2, 2);
    let previous = -1;
    for (let v = 0; v <= 10; v += 0.25) {
      const out = softLimit(v, 1.5);
      expect(out).toBeGreaterThan(previous);
      expect(out).toBeLessThan(1.5);
      previous = out;
    }
    expect(softLimit(3, Infinity)).toBe(3);
  });
});

describe('evaluateExpression', () => {
  it('is fully neutral at defaults', () => {
    const state = evaluateExpression(neutral());
    expect([...state.activations].every((a) => a === 0)).toBe(true);
    expect(state.pose.jawAngle).toBe(0);
    expect(state.pose.upperLid).toEqual([0, 0]);
    expect(state.pose.lowerLid).toEqual([0, 0]);
    expect(state.pose.eyePop).toBe(0);
    for (const r of WRINKLE_REGIONS) expect(state.wrinkles[r]).toEqual([0, 0]);
  });

  it('exaggeration multiplies free AUs linearly and saturates limited ones', () => {
    const at = (ex: number) => evaluateExpression({ ...neutral(), AU12L: 0.8, AU24: 1, exaggeration: ex });
    expect(act(at(1), 'AU12L')).toBeCloseTo(0.8);
    expect(act(at(3), 'AU12L')).toBeCloseTo(2.4);
    expect(act(at(0), 'AU12L')).toBe(0);
    expect(act(at(3), 'AU24')).toBeLessThan(1.3);
    expect(act(at(3), 'AU24')).toBeGreaterThan(act(at(1), 'AU24'));
  });

  it('keeps left and right independent', () => {
    const state = evaluateExpression({ ...neutral(), AU12L: 1, AU2R: 1, AU6L: 1 });
    expect(act(state, 'AU12R')).toBe(0);
    expect(state.wrinkles.nasolabial[0]).toBeGreaterThan(0);
    expect(state.wrinkles.nasolabial[1]).toBe(0);
    expect(state.wrinkles.forehead[1]).toBeGreaterThan(0);
    expect(state.wrinkles.forehead[0]).toBe(0);
    expect(state.pose.lowerLid[0]).toBeGreaterThan(0);
    expect(state.pose.lowerLid[1]).toBe(0);
  });

  it('unsided AUs wrinkle both sides', () => {
    const state = evaluateExpression({ ...neutral(), AU17: 1 });
    expect(state.wrinkles.chin[0]).toBeCloseTo(state.wrinkles.chin[1]);
    expect(state.wrinkles.chin[0]).toBeGreaterThan(0);
  });

  it('jaw: AU26 and AU27 open it, the slider adds, and it saturates below the hard limit', () => {
    const jaw = (v: ParamValues) => evaluateExpression({ ...neutral(), ...v }).pose.jawAngle;
    expect(jaw({ AU26: 1 })).toBeGreaterThan(0.15);
    expect(jaw({ AU27: 1 })).toBeGreaterThan(jaw({ AU26: 1 }));
    expect(jaw({ jawOpen: 1 })).toBeCloseTo(JAW_HARD_LIMIT * Math.tanh(JAW_MAX_ANGLE / JAW_HARD_LIMIT));
    expect(jaw({ jawOpen: 1, AU27: 1, exaggeration: 3.5 })).toBeLessThan(JAW_HARD_LIMIT);
    expect(jaw({ jawOpen: 1, exaggeration: 3 })).toBeGreaterThan(jaw({ jawOpen: 1 }));
  });

  it('sticking the tongue out opens the jaw enough to let it through', () => {
    expect(evaluateExpression({ ...neutral(), tongueOut: 1 }).pose.jawAngle).toBeGreaterThan(0.15);
  });

  it('lids: AU5 widens, blink overrides it, and the lids never cross', () => {
    const lids = (v: ParamValues) => evaluateExpression({ ...neutral(), ...v }).pose;
    expect(lids({ AU5L: 1 }).upperLid[0]).toBeCloseTo(-1);
    expect(lids({ AU5L: 1 }).upperLid[1]).toBe(0);
    expect(lids({ AU5L: 1, blinkL: 1 }).upperLid[0]).toBe(1);
    expect(lids({ AU5L: 1, AU5R: 1, exaggeration: 3 }).eyePop).toBeGreaterThan(0);
    expect(lids({ AU5L: 1 }).eyePop).toBe(0);

    const rng = createRng('lid-fuzz');
    const ids = ['AU5L', 'AU6L', 'AU7L', 'blinkL', 'squintL', 'exaggeration', 'gazeY'];
    for (let n = 0; n < 300; n++) {
      const v: ParamValues = { ...neutral() };
      for (const id of ids) v[id] = id === 'exaggeration' ? rng.range(0, 3.5) : id === 'gazeY' ? rng.range(-1, 1) : rng.range(0, 1);
      const pose = evaluateExpression(v).pose;
      for (const heavy of [0, 0.5, 1]) {
        const upper = upperLidAngle(pose.upperLid[0], heavy, pose.gazePitch);
        const lower = lowerLidAngle(pose.lowerLid[0], pose.gazePitch);
        expect(upper, JSON.stringify(v)).toBeGreaterThanOrEqual(lower - 1e-9);
      }
    }
  });

  it('never produces NaN or negative activations for random input', () => {
    const rng = createRng('expr-fuzz');
    for (let n = 0; n < 50; n++) {
      const v: ParamValues = {};
      for (const p of POSE_PARAMS) v[p.id] = rng.range(p.min - 1, p.max + 1);
      const state = evaluateExpression(v);
      for (const a of state.activations) {
        expect(Number.isFinite(a)).toBe(true);
        expect(a).toBeGreaterThanOrEqual(0);
      }
      for (const value of Object.values(state.pose).flat()) expect(Number.isFinite(value)).toBe(true);
    }
  });
});

describe('AU deltas on the mesh', () => {
  const head = computeHead(40);
  const deltas = buildAuDeltas(head.canon, head.jawWeight, head.scaleK, head.auAnchors);
  const { base } = head;
  const chain = base.slit.colMax - base.slit.colMin + 1;
  const mid = (chain - 1) / 2;
  const upperMid = base.slitLoop[mid];
  const lowerMid = base.slitLoop[base.slitLoop.length - mid];
  const cornerL = base.slitLoop[chain - 1];
  const cornerR = base.slitLoop[0];

  const posed = (values: ParamValues): Float32Array => {
    const state = evaluateExpression({ ...neutral(), ...values });
    const displaced = new Float32Array(head.positions.length);
    applyAuDeltas(head.positions, deltas, state.activations, displaced);
    const out = new Float32Array(head.positions.length);
    applyJaw(displaced, head.jawWeight, head.landmarks.jawHinge, { angle: state.pose.jawAngle, shift: state.pose.jawShift, thrust: state.pose.jawThrust }, out);
    return out;
  };
  const moved = (p: Float32Array, v: number, axis: number) => p[v * 3 + axis] - head.positions[v * 3 + axis];

  it('every channel with fields moves some vertices, and none moves the back of the head', () => {
    AU_CHANNELS.forEach((channel, c) => {
      if (channel.def.fields.length === 0) return;
      expect(deltas[c].indices.length, channel.id).toBeGreaterThan(10);
      for (const i of deltas[c].indices) expect(base.dirs[i * 3 + 2], channel.id).toBeGreaterThan(-0.6);
    });
  });

  it('neutral activations reproduce the rest mesh exactly', () => {
    expect([...posed({})]).toEqual([...head.positions]);
  });

  it('left smile moves only the left corner: up and out', () => {
    const p = posed({ AU12L: 1 });
    expect(moved(p, cornerL, 0)).toBeGreaterThan(0.04);
    expect(moved(p, cornerL, 1)).toBeGreaterThan(0.04);
    expect(Math.abs(moved(p, cornerR, 0))).toBeLessThan(0.002);
    expect(Math.abs(moved(p, cornerR, 1))).toBeLessThan(0.002);
  });

  it('left and right channels are mirror images', () => {
    const left = posed({ AU12L: 1, AU4L: 1 });
    const right = posed({ AU12R: 1, AU4R: 1 });
    expect(moved(right, cornerR, 0)).toBeCloseTo(-moved(left, cornerL, 0), 4);
    expect(moved(right, cornerR, 1)).toBeCloseTo(moved(left, cornerL, 1), 4);
  });

  it('upper lip raiser lifts the upper lip and leaves the lower lip alone', () => {
    const p = posed({ AU10L: 1, AU10R: 1 });
    expect(moved(p, upperMid, 1)).toBeGreaterThan(0.03);
    expect(Math.abs(moved(p, lowerMid, 1))).toBeLessThan(1e-4);
  });

  it('lower lip depressor does the opposite', () => {
    const p = posed({ AU16: 1 });
    expect(moved(p, lowerMid, 1)).toBeLessThan(-0.02);
    expect(Math.abs(moved(p, upperMid, 1))).toBeLessThan(1e-4);
  });

  it('closed-mouth AUs never push the lower lip above the upper lip, even at 350%', () => {
    for (const id of ['AU17', 'AU18', 'AU23', 'AU24', 'AU28', 'AU12L', 'AU15L', 'AU20L', 'AU14L']) {
      for (const ex of [1, 2.5, 3.5]) {
        const twin = mirrorId(id);
        const p = posed({ [id]: 1, ...(twin ? { [twin]: 1 } : {}), exaggeration: ex });
        for (let k = 1; k < chain - 1; k++) {
          const up = base.slitLoop[k];
          const low = base.slitLoop[base.slitLoop.length - k];
          expect(p[up * 3 + 1] - p[low * 3 + 1], `${id} at ${ex}`).toBeGreaterThanOrEqual(-1e-5);
        }
      }
    }
  });

  it('pucker narrows the mouth without folding it, even at 350%', () => {
    for (const ex of [1, 3.5]) {
      const p = posed({ AU18: 1, exaggeration: ex });
      expect(p[cornerL * 3]).toBeLessThan(head.positions[cornerL * 3]);
      // x must keep increasing along the upper lip from the right corner to the left.
      for (let k = 1; k < chain; k++) {
        expect(p[base.slitLoop[k] * 3], `ex ${ex}`).toBeGreaterThan(p[base.slitLoop[k - 1] * 3]);
      }
    }
  });

  it('brow raisers lift the brow and brow lowerer drops it', () => {
    // Find the vertex nearest the left inner brow.
    let brow = 0;
    let best = Infinity;
    for (let i = 0; i < base.vertexCount; i++) {
      if (base.ring[i] || head.canon[i * 3 + 2] < 0) continue;
      const d = Math.hypot(head.canon[i * 3] - 0.14, head.canon[i * 3 + 1] - head.auAnchors.browY);
      if (d < best) {
        best = d;
        brow = i;
      }
    }
    expect(moved(posed({ AU1L: 1 }), brow, 1)).toBeGreaterThan(0.04);
    expect(moved(posed({ AU4L: 1 }), brow, 1)).toBeLessThan(-0.03);
    expect(Math.abs(moved(posed({ AU1R: 1 }), brow, 1))).toBeLessThan(0.01);
  });

  it('stays finite for random expressions on random identities', () => {
    const rng = createRng('au-mesh-fuzz');
    for (let n = 0; n < 6; n++) {
      const identity: ParamValues = {};
      for (const d of IDENTITY_PARAMS) identity[d.id] = rng.range(d.min, d.max);
      const h = computeHead(24, resolveIdentity(identity));
      const d = buildAuDeltas(h.canon, h.jawWeight, h.scaleK, h.auAnchors);
      const v: ParamValues = {};
      for (const p of POSE_PARAMS) v[p.id] = rng.range(p.min, p.max);
      const state = evaluateExpression(v);
      const out = new Float32Array(h.positions.length);
      applyAuDeltas(h.positions, d, state.activations, out);
      for (const value of out) expect(Number.isFinite(value)).toBe(true);
    }
  });
});
