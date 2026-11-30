import { describe, expect, it } from 'vitest';
import { generateIdentity, mutateIdentity, randomExpression } from '../src/random/randomize';
import { snapParam } from '../src/state/clamp';
import { DEFAULT_EMOTION } from '../src/state/emotionState';
import { IDENTITY_PARAMS, PARAM_BY_ID, POSE_PARAMS, defaultValues } from '../src/state/schema';
import { encodeState } from '../src/state/urlState';

/** What a step-constrained slider writes back when it displays a value. */
const asShown = (min: number, step: number, value: number) => min + Math.round((value - min) / step) * step;

describe('generated values sit exactly on slider steps', () => {
  it('so the panel showing a face never changes it or lengthens its link', () => {
    for (const kind of ['human', 'orc', 'chaos']) {
      for (let n = 0; n < 20; n++) {
        const seed = `snap${n}`;
        const identity = generateIdentity(seed, kind);
        const shown: Record<string, number> = {};
        for (const def of IDENTITY_PARAMS) {
          expect(snapParam(def, identity[def.id]), def.id).toBe(identity[def.id]);
          shown[def.id] = asShown(def.min, def.step, identity[def.id]);
          expect(Math.abs(shown[def.id] - identity[def.id]), def.id).toBeLessThan(1e-9);
        }
        const query = encodeState({ seed, kind, identity: shown, pose: defaultValues(POSE_PARAMS), emotion: { ...DEFAULT_EMOTION } });
        expect(query.toString()).toBe(`seed=${seed}&kind=${kind}`);
      }
    }
  });

  it('mutations and random expressions are step-aligned too', () => {
    const mutated = mutateIdentity(generateIdentity('m', 'human'), 'nudge', new Set());
    for (const def of IDENTITY_PARAMS) expect(snapParam(def, mutated[def.id]), def.id).toBe(mutated[def.id]);
    for (let n = 0; n < 30; n++) {
      const roll = randomExpression(`e${n}`);
      for (const def of POSE_PARAMS) expect(snapParam(def, roll.pose[def.id]), def.id).toBe(roll.pose[def.id]);
      expect(Math.round(roll.intensity * 100) / 100).toBe(roll.intensity);
      expect(Math.round(roll.blend * 100) / 100).toBe(roll.blend);
    }
  });

  it('a hand edit still shows up in the link', () => {
    const identity = { ...generateIdentity('edit', 'goblin') };
    identity.noseSize = identity.noseSize > 0 ? identity.noseSize - 0.01 : identity.noseSize + 0.01;
    const query = encodeState({ seed: 'edit', kind: 'goblin', identity, pose: defaultValues(POSE_PARAMS), emotion: { ...DEFAULT_EMOTION } });
    expect(query.get('params')).toMatch(/^noseSize:-?[\d.]+$/);
  });

  it('snapParam clamps, rounds to the step and removes binary noise', () => {
    const def = PARAM_BY_ID.get('noseSize')!;
    expect(snapParam(def, 0.1 + 0.2)).toBe(0.3);
    expect(snapParam(def, 0.123456)).toBe(0.12);
    expect(snapParam(def, 7)).toBe(1);
    expect(snapParam(def, NaN)).toBe(0);
    expect(snapParam(PARAM_BY_ID.get('skinHue')!, 91.6)).toBe(92);
    expect(snapParam(PARAM_BY_ID.get('cyclops')!, 0.7)).toBe(1);
  });
});
