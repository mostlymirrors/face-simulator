import { describe, expect, it } from 'vitest';
import { AliveLayer, blinkCurve } from '../src/expression/alive';
import { AU_CHANNELS } from '../src/expression/aus';
import { DRIVABLE_IDS, composeValues, emotionTarget, expandKey, expandRecipe } from '../src/expression/blend';
import { BASE_EMOTIONS } from '../src/expression/emotions.base';
import { NUANCED_EMOTIONS } from '../src/expression/emotions.nuanced';
import { evaluateExpression } from '../src/expression/evaluate';
import { ExpressionAnimator } from '../src/expression/transition';
import { DEFAULT_EMOTION, blendAfterBaseChange, sanitizeEmotion } from '../src/state/emotionState';
import { POSE_PARAMS } from '../src/state/schema';

const ALL = [...BASE_EMOTIONS, ...NUANCED_EMOTIONS];

describe('emotion recipes (data)', () => {
  it('has the eight base emotions and at least 30 nuanced states', () => {
    expect(BASE_EMOTIONS.map((e) => e.id)).toEqual(['neutral', 'happiness', 'sadness', 'anger', 'fear', 'surprise', 'disgust', 'contempt']);
    expect(NUANCED_EMOTIONS.filter((e) => e.id !== 'none').length).toBeGreaterThanOrEqual(30);
    expect(NUANCED_EMOTIONS[0].id).toBe('none');
  });

  it('includes the named states from the brief', () => {
    const ids = new Set(NUANCED_EMOTIONS.map((e) => e.id));
    for (const id of ['smug', 'wistful', 'schadenfreude', 'sheepish', 'seething', 'horrified', 'incredulous', 'pained-smile', 'duchenne', 'polite', 'suppressed-laughter', 'maniacal-glee', 'nauseated', 'flirtatious', 'skeptical', 'exhausted', 'ecstatic', 'betrayed', 'snarling-rage', 'terror-scream']) {
      expect(ids.has(id), id).toBe(true);
    }
  });

  it('ids are unique, labels present, every key resolves, values are sane', () => {
    const seen = new Set<string>();
    for (const recipe of ALL) {
      expect(seen.has(recipe.id), recipe.id).toBe(false);
      seen.add(recipe.id);
      expect(recipe.label.length).toBeGreaterThan(0);
      for (const [key, value] of Object.entries(recipe.values)) {
        expect(expandKey(key).length, `${recipe.id}: ${key}`).toBeGreaterThan(0);
        expect(Number.isFinite(value)).toBe(true);
        expect(Math.abs(value), `${recipe.id}: ${key}`).toBeLessThanOrEqual(1.25);
      }
    }
  });

  it('every non-empty recipe produces a visibly different face from neutral, and no two are identical', () => {
    const signatures = new Set<string>();
    for (const recipe of ALL) {
      const expanded = expandRecipe(recipe.values);
      if (recipe.id === 'neutral' || recipe.id === 'none') {
        expect(Object.values(expanded).every((v) => v === 0)).toBe(true);
        continue;
      }
      expect(Object.values(expanded).some((v) => Math.abs(v) >= 0.25), recipe.id).toBe(true);
      const signature = JSON.stringify(expanded);
      expect(signatures.has(signature), recipe.id).toBe(false);
      signatures.add(signature);
    }
  });

  it('contempt is one-sided', () => {
    const contempt = expandRecipe(BASE_EMOTIONS.find((e) => e.id === 'contempt')!.values);
    expect(contempt.AU14R).toBeGreaterThan(0);
    expect(contempt.AU14L).toBe(0);
  });
});

describe('recipe expansion', () => {
  it('expands shorthand to both sides and keeps explicit sides', () => {
    expect(expandKey('AU12')).toEqual(['AU12L', 'AU12R']);
    expect(expandKey('AU12L')).toEqual(['AU12L']);
    expect(expandKey('AU17')).toEqual(['AU17']);
    expect(expandKey('blink')).toEqual(['blinkL', 'blinkR']);
    expect(expandKey('gazeX')).toEqual(['gazeX']);
    expect(expandKey('AU99')).toEqual([]);
    expect(expandKey('exaggeration')).toEqual([]);
  });

  it('gives every drivable id a value', () => {
    const out = expandRecipe({ AU12: 0.5, AU14R: 1 });
    expect(Object.keys(out).sort()).toEqual([...DRIVABLE_IDS].sort());
    expect(out.AU12L).toBe(0.5);
    expect(out.AU12R).toBe(0.5);
    expect(out.AU14R).toBe(1);
    expect(out.AU14L).toBe(0);
    expect('exaggeration' in out).toBe(false);
  });
});

describe('blending', () => {
  const happy = expandRecipe(BASE_EMOTIONS.find((e) => e.id === 'happiness')!.values);
  const smug = expandRecipe(NUANCED_EMOTIONS.find((e) => e.id === 'smug')!.values);

  it('blend 0 is the base, blend 1 is the nuanced, 0.5 is halfway', () => {
    const at = (blend: number) => emotionTarget({ base: 'happiness', nuanced: 'smug', blend, intensity: 1 });
    for (const id of DRIVABLE_IDS) {
      expect(at(0)[id]).toBeCloseTo(happy[id]);
      expect(at(1)[id]).toBeCloseTo(smug[id]);
      expect(at(0.5)[id]).toBeCloseTo((happy[id] + smug[id]) / 2);
    }
  });

  it('with no nuanced state the blend slider is ignored', () => {
    const a = emotionTarget({ base: 'happiness', nuanced: 'none', blend: 1, intensity: 1 });
    for (const id of DRIVABLE_IDS) expect(a[id]).toBeCloseTo(happy[id]);
  });

  it('intensity scales everything; zero is neutral', () => {
    const half = emotionTarget({ base: 'happiness', nuanced: 'none', blend: 0, intensity: 0.5 });
    const zero = emotionTarget({ base: 'anger', nuanced: 'seething', blend: 0.7, intensity: 0 });
    for (const id of DRIVABLE_IDS) {
      expect(half[id]).toBeCloseTo(happy[id] / 2);
      expect(zero[id]).toBeCloseTo(0);
    }
  });

  it('clamps blend and tolerates unknown ids', () => {
    const over = emotionTarget({ base: 'happiness', nuanced: 'smug', blend: 7, intensity: 1 });
    const unknown = emotionTarget({ base: 'nope', nuanced: 'nope', blend: 0.5, intensity: 1 });
    for (const id of DRIVABLE_IDS) {
      expect(over[id]).toBeCloseTo(smug[id]);
      expect(unknown[id]).toBe(0);
    }
  });

  it('manual sliders are offsets on top; exaggeration comes only from the sliders', () => {
    const emotion = emotionTarget({ base: 'happiness', nuanced: 'none', blend: 0, intensity: 1 });
    const out = composeValues(emotion, { AU12L: -0.4, AU4L: 0.3, exaggeration: 2.5 }, { blinkL: 1 });
    expect(out.AU12L).toBeCloseTo(0.6);
    expect(out.AU12R).toBeCloseTo(1);
    expect(out.AU4L).toBeCloseTo(0.3);
    expect(out.blinkL).toBe(1);
    expect(out.exaggeration).toBe(2.5);
    // A negative offset can cancel a preset's AU but never drive it below zero in effect.
    const cancelled = evaluateExpression(composeValues(emotion, { AU12L: -1, AU12R: -1 }));
    const index = AU_CHANNELS.findIndex((c) => c.id === 'AU12L');
    expect(cancelled.activations[index]).toBe(0);
  });

  it('every preset evaluates to a finite pose at 100% and 350%', () => {
    for (const base of BASE_EMOTIONS) {
      for (const nuanced of NUANCED_EMOTIONS) {
        for (const exaggeration of [1, 3.5]) {
          const target = emotionTarget({ base: base.id, nuanced: nuanced.id, blend: 0.5, intensity: 1.5 });
          const state = evaluateExpression(composeValues(target, { exaggeration }));
          for (const a of state.activations) expect(Number.isFinite(a)).toBe(true);
          for (const v of Object.values(state.pose).flat()) expect(Number.isFinite(v)).toBe(true);
        }
      }
    }
  });
});

describe('transitions', () => {
  it('eases towards the target without overshooting and then settles exactly', () => {
    const animator = new ExpressionAnimator(['a', 'b']);
    animator.setTarget({ a: 1, b: -0.5 });
    let previous = 0;
    let frames = 0;
    while (animator.step(1 / 60, 5)) {
      expect(animator.current.a).toBeGreaterThan(previous);
      expect(animator.current.a).toBeLessThanOrEqual(1);
      previous = animator.current.a;
      if (++frames > 2000) throw new Error('never settled');
    }
    expect(animator.current).toEqual({ a: 1, b: -0.5 });
    expect(animator.moving).toBe(false);
    // About 63% of the way after 1/speed seconds.
    const timed = new ExpressionAnimator(['a']);
    timed.setTarget({ a: 1 });
    for (let i = 0; i < 12; i++) timed.step(1 / 60, 5);
    expect(timed.current.a).toBeCloseTo(1 - Math.exp(-1), 2);
  });

  it('is frame-rate independent', () => {
    const fast = new ExpressionAnimator(['a']);
    const slow = new ExpressionAnimator(['a']);
    fast.setTarget({ a: 1 });
    slow.setTarget({ a: 1 });
    for (let i = 0; i < 60; i++) fast.step(1 / 120, 4);
    for (let i = 0; i < 15; i++) slow.step(1 / 30, 4);
    expect(fast.current.a).toBeCloseTo(slow.current.a, 6);
  });

  it('retargets mid-move without a jump, snaps on request, and ignores unknown ids', () => {
    const animator = new ExpressionAnimator(['a']);
    animator.setTarget({ a: 1, zzz: 9 });
    animator.step(0.1, 5);
    const before = animator.current.a;
    animator.setTarget({ a: 0 });
    expect(animator.current.a).toBe(before);
    animator.step(0.01, 5);
    expect(animator.current.a).toBeLessThan(before);
    animator.setTarget({ a: 0.7 });
    animator.snap();
    expect(animator.current).toEqual({ a: 0.7 });
  });

  it('does not move at zero speed or zero time', () => {
    const animator = new ExpressionAnimator(['a']);
    animator.setTarget({ a: 1 });
    animator.step(0, 5);
    animator.step(1, 0);
    expect(animator.current.a).toBe(0);
  });
});

describe('alive layer', () => {
  const run = (seed: string, seconds: number) => {
    const layer = new AliveLayer(seed);
    const frames = [];
    for (let i = 0; i < seconds * 60; i++) frames.push(layer.step(1 / 60));
    return frames;
  };

  it('is deterministic for a seed and differs between seeds', () => {
    expect(JSON.stringify(run('x', 20))).toBe(JSON.stringify(run('x', 20)));
    expect(JSON.stringify(run('x', 20))).not.toBe(JSON.stringify(run('y', 20)));
  });

  it('blinks several times a minute, fully, and both eyes together', () => {
    const frames = run('blinks', 60);
    let blinks = 0;
    let wasClosed = false;
    for (const f of frames) {
      const closed = (f.values.blinkL ?? 0) > 0.9;
      expect(f.values.blinkL ?? 0).toBe(f.values.blinkR ?? 0);
      if (closed && !wasClosed) blinks++;
      wasClosed = closed;
    }
    expect(blinks).toBeGreaterThanOrEqual(8);
    expect(blinks).toBeLessThanOrEqual(40);
  });

  it('keeps every value small, finite and addressed to real parameters', () => {
    const ids = new Set(POSE_PARAMS.map((p) => p.id));
    let gazeMoved = false;
    let micro = false;
    for (const f of run('bounds', 90)) {
      for (const [id, value] of Object.entries(f.values)) {
        expect(ids.has(id), id).toBe(true);
        expect(Number.isFinite(value)).toBe(true);
        expect(Math.abs(value)).toBeLessThanOrEqual(1);
        if (id.startsWith('AU') && id !== 'AU25' && value > 0.05) micro = true;
      }
      if (Math.abs(f.values.gazeX) > 0.05) gazeMoved = true;
      for (const v of Object.values(f.head)) expect(Math.abs(v)).toBeLessThan(0.06);
    }
    expect(gazeMoved).toBe(true);
    expect(micro).toBe(true);
  });

  it('blink curve closes fast, opens slower, and is zero outside the blink', () => {
    expect(blinkCurve(-1)).toBe(0);
    expect(blinkCurve(0)).toBe(0);
    expect(blinkCurve(0.09)).toBe(1);
    expect(blinkCurve(0.2)).toBeGreaterThan(0);
    expect(blinkCurve(0.2)).toBeLessThan(1);
    expect(blinkCurve(5)).toBe(0);
  });
});

describe('emotion state', () => {
  it('sanitizes untrusted input', () => {
    expect(sanitizeEmotion(null)).toEqual(DEFAULT_EMOTION);
    expect(sanitizeEmotion({ base: 'anger', nuanced: 'seething', intensity: 9, blend: -3, speed: 'fast', alive: 'yes' })).toEqual({
      base: 'anger',
      nuanced: 'seething',
      intensity: 1.5,
      blend: 0,
      speed: DEFAULT_EMOTION.speed,
      alive: false,
    });
    expect(sanitizeEmotion({ base: '<script>', nuanced: 42 }).base).toBe('neutral');
    expect(sanitizeEmotion({ base: '<script>', nuanced: 42 }).nuanced).toBe('none');
  });

  it('choosing a base emotion under a full-blend nuanced state meets in the middle', () => {
    expect(blendAfterBaseChange({ ...DEFAULT_EMOTION, nuanced: 'smug', blend: 1 })).toBe(0.5);
    expect(blendAfterBaseChange({ ...DEFAULT_EMOTION, nuanced: 'smug', blend: 0.3 })).toBe(0.3);
    expect(blendAfterBaseChange({ ...DEFAULT_EMOTION, nuanced: 'none', blend: 1 })).toBe(1);
  });
});
