import { describe, expect, it } from 'vitest';
import { generateIdentity, randomExpression } from '../src/random/randomize';
import { DEFAULT_EMOTION } from '../src/state/emotionState';
import {
  FILE_APP,
  MAX_IMPORT_BYTES,
  cleanPresetName,
  createPresetStore,
  exportText,
  importText,
  parseState,
  serializeState,
  type StorageLike,
} from '../src/state/presets';
import { IDENTITY_PARAMS, POSE_PARAMS, defaultValues } from '../src/state/schema';
import type { AppState } from '../src/state/urlState';
import { fileStem } from '../src/ui/io';

const sample = (seed = 'p1', kind = 'goblin'): AppState => {
  const expression = randomExpression(seed);
  return {
    seed,
    kind,
    identity: { ...generateIdentity(seed, kind), noseSize: 0.42 },
    pose: expression.pose,
    emotion: { ...DEFAULT_EMOTION, base: expression.base, nuanced: expression.nuanced, blend: expression.blend, intensity: expression.intensity, alive: true },
    lighting: 'rim',
  };
};

const memoryStorage = (): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};

describe('face files', () => {
  it('export then import gives back exactly the same state', () => {
    for (const kind of ['human', 'goblin', 'lizard', 'chaos']) {
      const state = sample(`file-${kind}`, kind);
      const result = importText(exportText(state));
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.state).toEqual(state);
    }
  });

  it('writes every slider, so files are complete and readable', () => {
    const file = serializeState(sample());
    expect(file.app).toBe(FILE_APP);
    expect(Object.keys(file.identity).sort()).toEqual(IDENTITY_PARAMS.map((p) => p.id).sort());
    expect(Object.keys(file.pose).sort()).toEqual(POSE_PARAMS.map((p) => p.id).sort());
  });

  it('rejects things that are not face files, with a reason, and never throws', () => {
    for (const text of ['', 'not json', '[]', 'null', '42', '{"app":"other"}', '{"identity":{}}', '{']) {
      const result = importText(text);
      expect(result.ok, text).toBe(false);
      if (!result.ok) expect(result.reason.length).toBeGreaterThan(5);
    }
    expect(importText('x'.repeat(MAX_IMPORT_BYTES + 1)).ok).toBe(false);
  });

  it('sanitises a hostile file: clamps, drops unknown keys, fixes bad enums', () => {
    const state = parseState({
      app: FILE_APP,
      version: 999,
      seed: '../../<b>',
      kind: 'dragon',
      identity: { noseSize: 50, eyeSize: 'big', bogus: 1, __proto__: { polluted: true } },
      pose: { exaggeration: -4, AU12L: 9, jawOpen: null },
      emotion: { base: 'rage!!', nuanced: 7, intensity: 99, blend: 'x', speed: -1, alive: 'yes' },
      lighting: 'disco',
    })!;
    expect(state.seed).toBe('');
    expect(state.kind).toBe('');
    expect(state.identity.noseSize).toBe(1);
    expect(state.identity.eyeSize).toBe(0);
    expect('bogus' in state.identity).toBe(false);
    expect(state.pose.exaggeration).toBe(0);
    expect(state.pose.AU12L).toBe(1);
    expect(state.pose.jawOpen).toBe(0);
    expect(state.emotion).toEqual({ ...DEFAULT_EMOTION, intensity: 1.5, speed: 0.5 });
    expect(state.lighting).toBe('studio');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('fills in everything missing from a minimal file', () => {
    const state = parseState({ app: FILE_APP })!;
    expect(state.identity).toEqual(defaultValues(IDENTITY_PARAMS));
    expect(state.pose).toEqual(defaultValues(POSE_PARAMS));
    expect(state.emotion).toEqual(DEFAULT_EMOTION);
  });

  it('keeps a seed only together with a valid kind', () => {
    expect(parseState({ app: FILE_APP, seed: 'abc', kind: 'orc' })!.seed).toBe('abc');
    expect(parseState({ app: FILE_APP, seed: 'abc', kind: '' })!.seed).toBe('');
    expect(parseState({ app: FILE_APP, seed: '', kind: 'orc' })!.kind).toBe('');
  });
});

describe('preset store', () => {
  it('saves, lists alphabetically, loads and removes', () => {
    const storage = memoryStorage();
    const presets = createPresetStore(() => storage);
    expect(presets.names()).toEqual([]);
    expect(presets.save('  zed  ', sample('z'))).toBe(true);
    expect(presets.save('Alpha', sample('a'))).toBe(true);
    expect(presets.names()).toEqual(['Alpha', 'zed']);
    expect(presets.load('zed')).toEqual(sample('z'));
    expect(presets.load('missing')).toBeNull();
    expect(presets.remove('zed')).toBe(true);
    expect(presets.remove('zed')).toBe(false);
    expect(presets.names()).toEqual(['Alpha']);
    expect(presets.available).toBe(true);
  });

  it('overwrites a preset saved under the same name', () => {
    const presets = createPresetStore(memoryStorage);
    const storage = memoryStorage();
    const shared = createPresetStore(() => storage);
    shared.save('face', sample('one'));
    shared.save('face', sample('two'));
    expect(shared.names()).toEqual(['face']);
    expect(shared.load('face')!.seed).toBe('two');
    // A store whose storage is recreated on every call holds nothing between calls.
    presets.save('face', sample('one'));
    expect(presets.names()).toEqual([]);
  });

  it('persists across store instances sharing the same storage', () => {
    const storage = memoryStorage();
    createPresetStore(() => storage).save('kept', sample('k'));
    expect(createPresetStore(() => storage).load('kept')).toEqual(sample('k'));
  });

  it('refuses empty names and cleans the rest', () => {
    const presets = createPresetStore(memoryStorage);
    expect(presets.save('', sample())).toBe(false);
    expect(presets.save('   ', sample())).toBe(false);
    expect(cleanPresetName('  a   b\n c ')).toBe('a b c');
    expect(cleanPresetName('x'.repeat(500)).length).toBe(60);
    expect(cleanPresetName(12)).toBe('');
  });

  it('handles odd names as ordinary keys', () => {
    const storage = memoryStorage();
    const presets = createPresetStore(() => storage);
    for (const name of ['__proto__', 'constructor', 'toString', '<img onerror=x>', 'ünïcödé 🙂']) {
      expect(presets.save(name, sample()), name).toBe(true);
      expect(presets.load(name), name).toEqual(sample());
    }
    expect(presets.names().length).toBe(5);
    expect(({} as Record<string, unknown>).seed).toBeUndefined();
  });

  it('never throws when storage is missing, throws, or is full', () => {
    const none = createPresetStore(() => undefined);
    expect(none.names()).toEqual([]);
    expect(none.save('a', sample())).toBe(false);
    expect(none.load('a')).toBeNull();
    expect(none.remove('a')).toBe(false);
    expect(none.available).toBe(false);

    const broken = createPresetStore(() => ({
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    }));
    expect(broken.names()).toEqual([]);
    expect(broken.save('a', sample())).toBe(false);
    expect(broken.load('a')).toBeNull();
    expect(broken.available).toBe(false);

    const thrower = createPresetStore(() => {
      throw new Error('storage access denied');
    });
    expect(thrower.names()).toEqual([]);
    expect(thrower.save('a', sample())).toBe(false);
  });

  it('survives corrupted stored data', () => {
    for (const raw of ['not json', '[]', '"text"', '42', '{"good":{"app":"face-simulator"},"bad":17,"worse":null}']) {
      const storage = memoryStorage();
      storage.data.set('face-simulator.presets.v1', raw);
      const presets = createPresetStore(() => storage);
      expect(() => presets.names()).not.toThrow();
      expect(presets.load('bad')).toBeNull();
      expect(presets.load('worse')).toBeNull();
      // Saving still works and does not destroy readable neighbours.
      expect(presets.save('new', sample())).toBe(true);
      expect(presets.load('new')).toEqual(sample());
    }
    const storage = memoryStorage();
    storage.data.set('face-simulator.presets.v1', '{"good":{"app":"face-simulator"},"bad":17}');
    expect(createPresetStore(() => storage).load('good')!.identity).toEqual(defaultValues(IDENTITY_PARAMS));
  });
});

describe('file names', () => {
  it('are filesystem-friendly and skip empty parts', () => {
    const date = new Date('2026-11-30T12:00:00Z');
    expect(fileStem('goblin', 'k3x9', date)).toBe('face-goblin-k3x9-2026-11-30');
    expect(fileStem('', '', date)).toBe('face-2026-11-30');
  });
});
