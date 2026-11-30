import { describe, expect, it } from 'vitest';
import { BASE_DEFORMERS, EYE } from '../src/face/baseShape';
import { computeHead } from '../src/face/headGeometry';
import { resolveIdentity } from '../src/face/identity';
import { ADDITIVE, MODS } from '../src/face/identityData';
import { rotateHue, skinPalette } from '../src/face/skinTone';
import { createRng } from '../src/random/rng';
import { IDENTITY_PARAMS, PARAM_BY_ID, defaultValues, type ParamValues } from '../src/state/schema';

const allAt = (t: number): ParamValues => {
  const v: ParamValues = {};
  for (const d of IDENTITY_PARAMS) v[d.id] = t >= 0 ? d.default + (d.max - d.default) * t : d.default + (d.default - d.min) * t;
  return v;
};

function checkHead(values: ParamValues) {
  const head = computeHead(24, resolveIdentity(values));
  for (const v of head.positions) expect(Number.isFinite(v)).toBe(true);
  for (const v of head.colors) {
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(1);
  }
  // Lips still meet exactly, whatever the sliders say.
  const { base, positions } = head;
  const chain = base.slit.colMax - base.slit.colMin + 1;
  for (let k = 1; k < chain - 1; k++) {
    const upper = base.slitLoop[k];
    const lower = base.slitLoop[base.slitLoop.length - k];
    for (let c = 0; c < 3; c++) expect(positions[lower * 3 + c]).toBeCloseTo(positions[upper * 3 + c], 5);
  }
  if (!head.identity.eye.cyclops) expect(head.landmarks.eyes[0][0]).toBeGreaterThan(head.identity.eye.radius);
  return head;
}

describe('identity data', () => {
  it('only references parameters and deformers that exist', () => {
    const baseIds = new Set(BASE_DEFORMERS.map((d) => d.id));
    for (const [param, mods] of Object.entries(MODS)) {
      expect(PARAM_BY_ID.has(param), param).toBe(true);
      for (const mod of mods) for (const t of mod.targets) expect(baseIds.has(t), `${param} -> ${t}`).toBe(true);
    }
    for (const param of Object.keys(ADDITIVE)) expect(PARAM_BY_ID.has(param), param).toBe(true);
  });
});

describe('resolveIdentity', () => {
  it('defaults reproduce the base face exactly', () => {
    const id = resolveIdentity(defaultValues());
    expect(id.deformers).toEqual(BASE_DEFORMERS);
    expect(id.eye.x).toBeCloseTo(EYE.x);
    expect(id.eye.radius).toBeCloseTo(EYE.radius);
    expect(id.headScale).toBe(1);
    expect(id.mouth.widthScale).toBe(1);
    expect(id.skull.jawTaper).toBe(1);
  });

  it('does not mutate the base data', () => {
    const before = JSON.stringify(BASE_DEFORMERS);
    resolveIdentity(allAt(1));
    expect(JSON.stringify(BASE_DEFORMERS)).toBe(before);
  });

  it('keeps the eyeballs apart at every extreme', () => {
    const id = resolveIdentity({ ...defaultValues(), eyeSize: 1, eyeSpacing: -1 });
    expect(id.eye.x).toBeGreaterThan(id.eye.radius);
  });

  it('every slider changes something', () => {
    const baseline = JSON.stringify(resolveIdentity(defaultValues()));
    for (const def of IDENTITY_PARAMS) {
      const changed = JSON.stringify(resolveIdentity({ ...defaultValues(), [def.id]: def.max }));
      expect(changed, def.id).not.toBe(baseline);
    }
  });
});

describe('head under extreme identities', () => {
  it('stays finite with lips closed at all-max, all-min and half', () => {
    checkHead(allAt(1));
    checkHead(allAt(-1));
    checkHead(allAt(0.5));
  });

  it('stays finite for random slider combinations', () => {
    const rng = createRng('identity-fuzz');
    for (let i = 0; i < 12; i++) {
      const values: ParamValues = {};
      for (const d of IDENTITY_PARAMS) values[d.id] = rng.range(d.min, d.max);
      checkHead(values);
    }
  });

  it('head scale grows the skull but leaves the neck base alone', () => {
    const small = computeHead(24, resolveIdentity(defaultValues()));
    const big = computeHead(24, resolveIdentity({ ...defaultValues(), headScale: 1 }));
    let topSmall = -Infinity;
    let topBig = -Infinity;
    let bottomSmall = Infinity;
    let bottomBig = Infinity;
    for (let i = 1; i < small.positions.length; i += 3) {
      topSmall = Math.max(topSmall, small.positions[i]);
      topBig = Math.max(topBig, big.positions[i]);
      bottomSmall = Math.min(bottomSmall, small.positions[i]);
      bottomBig = Math.min(bottomBig, big.positions[i]);
    }
    expect(topBig).toBeGreaterThan(topSmall + 0.5);
    expect(bottomBig).toBeCloseTo(bottomSmall, 5);
  });
});

describe('skin palette', () => {
  it('gets darker as tone increases', () => {
    const lum = (t: number) => {
      const c = skinPalette(t, 0, 0.4).base;
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    for (let t = 0; t < 1; t += 0.1) expect(lum(t + 0.1)).toBeLessThan(lum(t));
  });

  it('hue rotation is periodic and preserves grey', () => {
    const c: [number, number, number] = [0.8, 0.5, 0.3];
    const full = rotateHue(c, 360);
    for (let i = 0; i < 3; i++) expect(full[i]).toBeCloseTo(c[i], 6);
    expect(rotateHue([0.5, 0.5, 0.5], 123)).toEqual([0.5, 0.5, 0.5]);
    const green = rotateHue(c, 90);
    expect(green[1]).toBeGreaterThan(green[0]);
  });
});
