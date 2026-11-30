import { describe, expect, it, vi } from 'vitest';
import { clampParam, denormalize, normalize, sanitizeValues } from '../src/state/clamp';
import { GROUPS, IDENTITY_PARAMS, defaultValues, type ParamDef } from '../src/state/schema';
import { ParamStore } from '../src/state/store';

const def: ParamDef = { id: 'x', group: 'nose', label: 'X', min: -1, max: 1, default: 0.25, step: 0.01 };

describe('schema', () => {
  it('has unique ids, valid ranges and known groups', () => {
    const ids = new Set<string>();
    const groups = new Set<string>(GROUPS.map((g) => g.id));
    for (const p of IDENTITY_PARAMS) {
      expect(ids.has(p.id)).toBe(false);
      ids.add(p.id);
      expect(p.min).toBeLessThan(p.max);
      expect(p.default).toBeGreaterThanOrEqual(p.min);
      expect(p.default).toBeLessThanOrEqual(p.max);
      expect(p.step).toBeGreaterThan(0);
      expect(groups.has(p.group)).toBe(true);
      expect(p.label.length).toBeGreaterThan(0);
    }
  });

  it('every group has at least one parameter', () => {
    for (const g of GROUPS) expect(IDENTITY_PARAMS.some((p) => p.group === g.id)).toBe(true);
  });
});

describe('clamping', () => {
  it('clamps to the range', () => {
    expect(clampParam(def, 5)).toBe(1);
    expect(clampParam(def, -5)).toBe(-1);
    expect(clampParam(def, 0.5)).toBe(0.5);
    expect(clampParam(def, Infinity)).toBe(1);
    expect(clampParam(def, -Infinity)).toBe(-1);
  });

  it('falls back to the default for NaN and non-numbers', () => {
    expect(clampParam(def, NaN)).toBe(0.25);
    expect(clampParam(def, '0.9')).toBe(0.25);
    expect(clampParam(def, null)).toBe(0.25);
    expect(clampParam(def, undefined)).toBe(0.25);
  });

  it('sanitizes untrusted input: drops unknown keys, fills missing, clamps', () => {
    const out = sanitizeValues(IDENTITY_PARAMS, { noseSize: 99, bogus: 1, skinTone: 'dark', eyeSize: -0.5 });
    expect(out.noseSize).toBe(1);
    expect(out.eyeSize).toBe(-0.5);
    expect(out.skinTone).toBe(0.25);
    expect('bogus' in out).toBe(false);
    expect(Object.keys(out).sort()).toEqual(IDENTITY_PARAMS.map((p) => p.id).sort());
    expect(sanitizeValues(IDENTITY_PARAMS, null)).toEqual(defaultValues());
    expect(sanitizeValues(IDENTITY_PARAMS, 'garbage')).toEqual(defaultValues());
  });

  it('ignores inherited properties in untrusted input', () => {
    const out = sanitizeValues([{ ...def, id: 'toString' }], {});
    expect(out.toString).toBe(0.25);
  });

  it('normalize and denormalize are inverses and stay in range', () => {
    for (const v of [-1, -0.3, 0, 0.25, 1]) expect(denormalize(def, normalize(def, v))).toBeCloseTo(v, 10);
    expect(normalize(def, 7)).toBe(1);
    expect(denormalize(def, 2)).toBe(1);
    expect(denormalize(def, -2)).toBe(-1);
  });
});

describe('ParamStore', () => {
  it('starts at defaults', () => {
    expect(new ParamStore(IDENTITY_PARAMS).snapshot()).toEqual(defaultValues());
  });

  it('clamps writes and reports unknown ids', () => {
    const store = new ParamStore(IDENTITY_PARAMS);
    expect(store.set('noseSize', 3)).toBe(true);
    expect(store.get('noseSize')).toBe(1);
    expect(store.set('nope', 1)).toBe(false);
    expect(store.setMany({ noseSize: -9, eyeSize: 0.2, nope: 1 })).toBe(2);
    expect(store.get('noseSize')).toBe(-1);
    expect(store.get('eyeSize')).toBe(0.2);
  });

  it('notifies once per batch with the changed ids', () => {
    const store = new ParamStore(IDENTITY_PARAMS);
    const listener = vi.fn();
    store.onChange(listener);
    store.setMany({ noseSize: 0.5, eyeSize: 0.5 });
    expect(listener).toHaveBeenCalledTimes(1);
    expect([...listener.mock.calls[0][0]].sort()).toEqual(['eyeSize', 'noseSize']);
  });

  it('resets one group or everything', () => {
    const store = new ParamStore(IDENTITY_PARAMS);
    store.setMany({ noseSize: 0.5, eyeSize: 0.5 });
    store.reset('nose');
    expect(store.get('noseSize')).toBe(0);
    expect(store.get('eyeSize')).toBe(0.5);
    store.reset();
    expect(store.snapshot()).toEqual(defaultValues());
  });

  it('touch re-clamps values written directly by a UI binding', () => {
    const store = new ParamStore(IDENTITY_PARAMS);
    store.values.noseSize = 42;
    store.touch('noseSize');
    expect(store.get('noseSize')).toBe(1);
  });

  it('unsubscribes', () => {
    const store = new ParamStore(IDENTITY_PARAMS);
    const listener = vi.fn();
    const off = store.onChange(listener);
    off();
    store.set('noseSize', 0.3);
    expect(listener).not.toHaveBeenCalled();
  });
});
