import { describe, expect, it } from 'vitest';
import { BASE_EMOTIONS } from '../src/expression/emotions.base';
import { NUANCED_EMOTIONS } from '../src/expression/emotions.nuanced';
import { computeHead } from '../src/face/headGeometry';
import { resolveIdentity } from '../src/face/identity';
import { layoutMouth } from '../src/face/mouthLayout';
import { ARCHETYPES, CHAOS_ID, HUMANOID_KINDS } from '../src/random/archetypes';
import { applyLocks, generateIdentity, isFaceKind, mutateIdentity, pickHumanoidKind, randomExpression } from '../src/random/randomize';
import { DEFAULT_EMOTION } from '../src/state/emotionState';
import { GROUPS, IDENTITY_PARAMS, PARAM_BY_ID, POSE_PARAMS, defaultValues } from '../src/state/schema';
import { cleanSeed, decodeState, encodeState, type AppState } from '../src/state/urlState';

const inRange = (values: Record<string, number>) => {
  for (const def of IDENTITY_PARAMS) {
    expect(values[def.id], def.id).toBeGreaterThanOrEqual(def.min);
    expect(values[def.id], def.id).toBeLessThanOrEqual(def.max);
  }
};

describe('archetype data', () => {
  it('covers the requested humanoids, with unique ids', () => {
    const ids = HUMANOID_KINDS.map((k) => k.id);
    for (const id of ['goblin', 'ogre', 'elfin', 'grey', 'lizard', 'orc', 'cyclops', CHAOS_ID]) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('only uses real parameters, with ranges inside the slider limits', () => {
    for (const archetype of ARCHETYPES) {
      for (const [id, range] of Object.entries(archetype.ranges)) {
        const def = PARAM_BY_ID.get(id);
        expect(def, `${archetype.id}: ${id}`).toBeDefined();
        const [lo, hi] = typeof range === 'number' ? [range, range] : range;
        expect(lo, `${archetype.id}: ${id}`).toBeLessThanOrEqual(hi);
        expect(lo, `${archetype.id}: ${id}`).toBeGreaterThanOrEqual(def!.min);
        expect(hi, `${archetype.id}: ${id}`).toBeLessThanOrEqual(def!.max);
      }
    }
  });
});

describe('generateIdentity', () => {
  it('is reproducible: same seed and kind, same face', () => {
    for (const kind of ['human', ...HUMANOID_KINDS.map((k) => k.id)]) {
      expect(generateIdentity('abc', kind)).toEqual(generateIdentity('abc', kind));
    }
  });

  it('differs between seeds and between kinds', () => {
    expect(generateIdentity('a', 'human')).not.toEqual(generateIdentity('b', 'human'));
    expect(generateIdentity('a', 'human')).not.toEqual(generateIdentity('a', 'goblin'));
  });

  it('always returns every identity parameter, clamped', () => {
    for (const kind of ['human', ...HUMANOID_KINDS.map((k) => k.id)]) {
      for (let n = 0; n < 40; n++) {
        const values = generateIdentity(`seed-${n}`, kind);
        expect(Object.keys(values).sort()).toEqual(IDENTITY_PARAMS.map((p) => p.id).sort());
        inRange(values);
      }
    }
  });

  it('humans have no creature parts and natural skin', () => {
    for (let n = 0; n < 60; n++) {
      const v = generateIdentity(`human-${n}`, 'human');
      for (const id of ['horns', 'tusks', 'crest', 'scales', 'cyclops', 'pupilSlit', 'skinGrey', 'skinHue', 'earPointiness', 'teethSharp']) {
        expect(v[id], id).toBe(0);
      }
    }
  });

  it('archetypes land inside their ranges', () => {
    for (const archetype of ARCHETYPES) {
      for (let n = 0; n < 25; n++) {
        const v = generateIdentity(`arch-${n}`, archetype.id);
        for (const [id, range] of Object.entries(archetype.ranges)) {
          const [lo, hi] = typeof range === 'number' ? [range, range] : range;
          // Values are snapped to the slider step, so they may sit half a step outside.
          const slack = PARAM_BY_ID.get(id)!.step / 2 + 1e-9;
          expect(v[id], `${archetype.id}: ${id}`).toBeGreaterThanOrEqual(lo - slack);
          expect(v[id], `${archetype.id}: ${id}`).toBeLessThanOrEqual(hi + slack);
        }
      }
    }
    expect(generateIdentity('x', 'cyclops').cyclops).toBe(1);
    expect(generateIdentity('x', 'orc').tusks).toBeGreaterThan(0.5);
    expect(generateIdentity('x', 'lizard').scales).toBeGreaterThan(0.5);
  });

  it('the cyclops switch is always exactly 0 or 1', () => {
    for (let n = 0; n < 80; n++) expect([0, 1]).toContain(generateIdentity(`c-${n}`, CHAOS_ID).cyclops);
  });

  it('humans vary: over many seeds each slider covers a good part of its range', () => {
    const samples = Array.from({ length: 200 }, (_, n) => generateIdentity(`spread-${n}`, 'human'));
    for (const id of ['noseSize', 'jawWidth', 'eyeSize', 'fat', 'skinTone']) {
      const def = PARAM_BY_ID.get(id)!;
      const values = samples.map((s) => s[id]);
      expect(Math.max(...values) - Math.min(...values), id).toBeGreaterThan(0.6 * (def.max - def.min));
    }
  });

  it('adding seeds picks every humanoid kind eventually', () => {
    const seen = new Set(Array.from({ length: 200 }, (_, n) => pickHumanoidKind(`pick-${n}`)));
    expect(seen.size).toBe(HUMANOID_KINDS.length);
    expect(pickHumanoidKind('same')).toBe(pickHumanoidKind('same'));
  });

  it('every generated face builds a finite head with teeth behind the lips', () => {
    for (const kind of ['human', ...HUMANOID_KINDS.map((k) => k.id)]) {
      for (let n = 0; n < 4; n++) {
        const head = computeHead(24, resolveIdentity(generateIdentity(`build-${n}`, kind)));
        for (const v of head.positions) expect(Number.isFinite(v), kind).toBe(true);
        const layout = layoutMouth(head.mouthInfo, head.identity.teeth);
        for (const tooth of [...layout.upper.teeth, ...layout.lower.teeth]) {
          for (const c of tooth.position) expect(Number.isFinite(c), kind).toBe(true);
        }
      }
    }
  });
});

describe('locks', () => {
  it('locked groups keep their values; unlocked ones change', () => {
    const current = generateIdentity('before', 'human');
    const next = generateIdentity('after', 'goblin');
    const locked = new Set(['nose', 'skin']);
    const out = applyLocks(IDENTITY_PARAMS, current, next, locked);
    for (const def of IDENTITY_PARAMS) {
      expect(out[def.id], def.id).toBe(locked.has(def.group) ? current[def.id] : next[def.id]);
    }
  });

  it('locking everything changes nothing', () => {
    const current = generateIdentity('before', 'human');
    const all = new Set<string>(GROUPS.map((g) => g.id));
    expect(applyLocks(IDENTITY_PARAMS, current, generateIdentity('after', CHAOS_ID), all)).toEqual(current);
    expect(mutateIdentity(current, 'm', all)).toEqual(current);
  });
});

describe('mutate', () => {
  it('nudges a little, reproducibly, and stays in range', () => {
    const current = generateIdentity('base', 'human');
    const a = mutateIdentity(current, 'm1', new Set());
    expect(a).toEqual(mutateIdentity(current, 'm1', new Set()));
    expect(a).not.toEqual(current);
    inRange(a);
    for (const def of IDENTITY_PARAMS) {
      expect(Math.abs(a[def.id] - current[def.id]), def.id).toBeLessThan(0.45 * (def.max - def.min));
    }
  });

  it('never grows creature parts or flips switches', () => {
    const current = generateIdentity('base', 'human');
    for (let n = 0; n < 30; n++) {
      const m = mutateIdentity(current, `m-${n}`, new Set());
      for (const id of ['horns', 'tusks', 'crest', 'scales', 'cyclops']) expect(m[id], id).toBe(0);
    }
  });

  it('respects locks', () => {
    const current = generateIdentity('base', 'human');
    const m = mutateIdentity(current, 'm', new Set(['eyes']));
    for (const def of IDENTITY_PARAMS) if (def.group === 'eyes') expect(m[def.id]).toBe(current[def.id]);
  });
});

describe('randomExpression', () => {
  it('is reproducible and always valid', () => {
    expect(randomExpression('e1')).toEqual(randomExpression('e1'));
    const bases = new Set(BASE_EMOTIONS.map((e) => e.id));
    const nuanced = new Set(NUANCED_EMOTIONS.map((e) => e.id));
    const seen = new Set<string>();
    for (let n = 0; n < 150; n++) {
      const r = randomExpression(`e-${n}`);
      expect(bases.has(r.base)).toBe(true);
      expect(nuanced.has(r.nuanced)).toBe(true);
      expect(r.blend).toBeGreaterThanOrEqual(0);
      expect(r.blend).toBeLessThanOrEqual(1);
      expect(r.intensity).toBeGreaterThan(0.5);
      expect(r.intensity).toBeLessThanOrEqual(1.5);
      expect(Object.keys(r.pose).sort()).toEqual(POSE_PARAMS.map((p) => p.id).sort());
      for (const def of POSE_PARAMS) {
        expect(r.pose[def.id], def.id).toBeGreaterThanOrEqual(def.min);
        expect(r.pose[def.id], def.id).toBeLessThanOrEqual(def.max);
      }
      seen.add(`${r.base}/${r.nuanced}`);
    }
    expect(seen.size).toBeGreaterThan(60);
  });
});

describe('URL state', () => {
  const blank = (): AppState => ({
    seed: '',
    kind: '',
    identity: defaultValues(IDENTITY_PARAMS),
    pose: defaultValues(POSE_PARAMS),
    emotion: { ...DEFAULT_EMOTION },
  });
  const roundTrip = (state: AppState) => decodeState(new URLSearchParams(encodeState(state).toString()));
  const expectSame = (a: AppState, b: AppState) => {
    expect(a.seed).toBe(b.seed);
    expect(a.kind).toBe(b.kind);
    for (const def of IDENTITY_PARAMS) expect(a.identity[def.id], def.id).toBeCloseTo(b.identity[def.id], 3);
    for (const def of POSE_PARAMS) expect(a.pose[def.id], def.id).toBeCloseTo(b.pose[def.id], 3);
    expect(a.emotion.base).toBe(b.emotion.base);
    expect(a.emotion.nuanced).toBe(b.emotion.nuanced);
    expect(a.emotion.intensity).toBeCloseTo(b.emotion.intensity, 3);
    expect(a.emotion.blend).toBeCloseTo(b.emotion.blend, 3);
    expect(a.emotion.speed).toBeCloseTo(b.emotion.speed, 2);
    expect(a.emotion.alive).toBe(b.emotion.alive);
  };

  it('the default state is an empty query', () => {
    expect(encodeState(blank()).toString()).toBe('');
    expectSame(decodeState(new URLSearchParams('')), blank());
  });

  it('a generated face is just seed + kind', () => {
    const state = { ...blank(), seed: 'k3x9', kind: 'goblin', identity: generateIdentity('k3x9', 'goblin') };
    expect(encodeState(state).toString()).toBe('seed=k3x9&kind=goblin');
    expectSame(roundTrip(state), state);
  });

  it('round-trips a generated face with edits, offsets and an emotion', () => {
    const state: AppState = {
      seed: 'Seed_42-x',
      kind: 'orc',
      identity: { ...generateIdentity('Seed_42-x', 'orc'), noseSize: -0.731, cyclops: 1, skinHue: -47 },
      pose: { ...defaultValues(POSE_PARAMS), exaggeration: 2.5, AU12L: -0.4, AU4R: 0.85, gazeX: 0.333, tongueOut: 1 },
      emotion: { base: 'anger', nuanced: 'snarling-rage', intensity: 1.25, blend: 0.4, speed: 9.5, alive: true },
    };
    const query = encodeState(state);
    expect(query.get('params')).toContain('noseSize:-0.731');
    expect(query.get('params')).toContain('cyclops:1');
    expectSame(roundTrip(state), state);
  });

  it('round-trips every kind for many seeds, including mutated faces', () => {
    for (const kind of ['human', ...HUMANOID_KINDS.map((k) => k.id)]) {
      for (let n = 0; n < 12; n++) {
        const seed = `rt${n}`;
        const expression = randomExpression(seed);
        const state: AppState = {
          seed,
          kind,
          identity: mutateIdentity(generateIdentity(seed, kind), `m${n}`, new Set()),
          pose: expression.pose,
          emotion: { ...DEFAULT_EMOTION, base: expression.base, nuanced: expression.nuanced, blend: expression.blend, intensity: expression.intensity },
        };
        expectSame(roundTrip(state), state);
        // Encoding what was decoded gives the same link: sharing a shared face is stable.
        expect(encodeState(roundTrip(state)).toString()).toBe(encodeState(state).toString());
      }
    }
  });

  it('round-trips hand-made faces with no seed', () => {
    const state = { ...blank(), identity: { ...defaultValues(IDENTITY_PARAMS), fat: 1, horns: 0.6, irisHue: 300 } };
    const query = encodeState(state);
    expect(query.has('seed')).toBe(false);
    expectSame(roundTrip(state), state);
  });

  it('ignores a seed without a valid kind, and a kind without a seed', () => {
    expect(decodeState(new URLSearchParams('seed=abc&kind=dragon')).seed).toBe('');
    expectSame(decodeState(new URLSearchParams('seed=abc&kind=dragon')), blank());
    expectSame(decodeState(new URLSearchParams('kind=goblin')), blank());
  });

  it('survives hostile and malformed input', () => {
    const junk = [
      'params=noseSize:999,eyeSize:-999,bogus:1,:5,noseWidth,fat:abc,jawWidth:,AU12L:NaN,horns:Infinity',
      'params=,,,:::',
      'emo=<script>~%00~nine~-5&speed=fast&alive=yes',
      'seed=' + 'x'.repeat(5000) + '&kind=human',
      'seed=../../etc&kind=human&params=' + 'noseSize:1,'.repeat(3000),
    ];
    for (const text of junk) {
      const state = decodeState(new URLSearchParams(text));
      for (const def of IDENTITY_PARAMS) {
        expect(Number.isFinite(state.identity[def.id]), def.id).toBe(true);
        expect(state.identity[def.id]).toBeGreaterThanOrEqual(def.min);
        expect(state.identity[def.id]).toBeLessThanOrEqual(def.max);
      }
      for (const def of POSE_PARAMS) expect(Number.isFinite(state.pose[def.id])).toBe(true);
      expect(BASE_EMOTIONS.some((e) => e.id === state.emotion.base)).toBe(true);
      expect(state.seed.length).toBeLessThanOrEqual(40);
      expect(/^[A-Za-z0-9_-]*$/.test(state.seed)).toBe(true);
    }
    const first = decodeState(new URLSearchParams(junk[0]));
    expect(first.identity.noseSize).toBe(1);
    expect(first.identity.eyeSize).toBe(-1);
    expect(first.identity.fat).toBe(0);
    expect(first.identity.jawWidth).toBe(0);
    expect(first.identity.horns).toBe(0);
    expect(first.pose.AU12L).toBe(0);
  });

  it('cleans seeds', () => {
    expect(cleanSeed('ab c!@#d_-9')).toBe('abcd_-9');
    expect(cleanSeed(42)).toBe('');
    expect(isFaceKind('human')).toBe(true);
    expect(isFaceKind('')).toBe(false);
  });
});
