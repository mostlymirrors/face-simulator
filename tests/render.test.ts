import { describe, expect, it } from 'vitest';
import { LIGHTING_PRESETS } from '../src/render/lighting';
import { LIGHTING_IDS, isLightingId } from '../src/render/lightingIds';
import { AutoQuality, QUALITY_LEVELS, QUALITY_OPTIONS, autoStartLevel, isQualityId, levelById } from '../src/render/quality';
import { DEFAULT_EMOTION } from '../src/state/emotionState';
import { IDENTITY_PARAMS, POSE_PARAMS, defaultValues } from '../src/state/schema';
import { decodeState, encodeState } from '../src/state/urlState';
import { isDoubleTap } from '../src/ui/hideUi';
import { SHEET_HEIGHTS, nearestSheetState } from '../src/ui/mobileSheet';

describe('lighting presets', () => {
  it('include the requested looks and match the id list used by share links', () => {
    expect(LIGHTING_PRESETS.map((p) => p.id)).toEqual([...LIGHTING_IDS]);
    for (const id of ['studio', 'horror', 'rim']) expect(isLightingId(id)).toBe(true);
    expect(isLightingId('disco')).toBe(false);
    expect(isLightingId(null)).toBe(false);
  });

  it('the horror preset really lights from below; the rim preset from behind', () => {
    const horror = LIGHTING_PRESETS.find((p) => p.id === 'horror')!;
    const rim = LIGHTING_PRESETS.find((p) => p.id === 'rim')!;
    expect(horror.key.position[1]).toBeLessThan(-1);
    expect(rim.rim.position[2]).toBeLessThan(0);
    expect(rim.rim.intensity).toBeGreaterThan(rim.key.intensity * 5);
  });

  it('survive a share link, and unknown values fall back to studio', () => {
    const state = {
      seed: '',
      kind: '',
      identity: defaultValues(IDENTITY_PARAMS),
      pose: defaultValues(POSE_PARAMS),
      emotion: { ...DEFAULT_EMOTION },
      lighting: 'horror',
    };
    expect(encodeState(state).toString()).toBe('light=horror');
    expect(decodeState(encodeState(state)).lighting).toBe('horror');
    expect(encodeState({ ...state, lighting: 'studio' }).toString()).toBe('');
    expect(decodeState(new URLSearchParams('light=<script>')).lighting).toBe('studio');
    expect(decodeState(new URLSearchParams('')).lighting).toBe('studio');
  });
});

describe('quality levels', () => {
  it('get strictly more expensive, and every segment count is a valid even mesh size', () => {
    for (let i = 0; i < QUALITY_LEVELS.length; i++) {
      const level = QUALITY_LEVELS[i];
      expect(level.segments % 2).toBe(0);
      expect(level.segments).toBeGreaterThanOrEqual(24);
      if (i > 0) {
        expect(level.segments).toBeGreaterThan(QUALITY_LEVELS[i - 1].segments);
        expect(level.pixelRatio).toBeGreaterThanOrEqual(QUALITY_LEVELS[i - 1].pixelRatio);
      }
    }
    expect(QUALITY_OPTIONS[0].id).toBe('auto');
    expect(isQualityId('auto')).toBe(true);
    expect(isQualityId('ludicrous')).toBe(false);
    expect(levelById('nope').id).toBe('high');
  });

  it('phones start lower than desktops, with shadows off', () => {
    const phone = autoStartLevel(true);
    const desktop = autoStartLevel(false);
    expect(phone.segments).toBeLessThan(desktop.segments);
    expect(phone.shadows).toBe(false);
    expect(phone.pixelRatio).toBeLessThanOrEqual(2);
  });
});

describe('automatic quality', () => {
  const feed = (auto: AutoQuality, ms: number, frames: number) => {
    const changes: string[] = [];
    for (let i = 0; i < frames; i++) {
      const next = auto.sample(ms);
      if (next) changes.push(next.id);
    }
    return changes;
  };

  it('holds its level while frames are inside the budget', () => {
    const auto = new AutoQuality(levelById('high'), { budgetMs: 19 });
    expect(feed(auto, 16.7, 600)).toEqual([]);
    expect(auto.level.id).toBe('high');
  });

  it('steps down one level per window while over budget, and stops at the lowest', () => {
    const auto = new AutoQuality(levelById('high'), { budgetMs: 19, window: 30 });
    expect(feed(auto, 40, 29)).toEqual([]);
    expect(feed(auto, 40, 1)).toEqual(['medium']);
    expect(feed(auto, 40, 30)).toEqual(['low']);
    expect(feed(auto, 40, 300)).toEqual([]);
    expect(auto.level.id).toBe('low');
  });

  it('never steps back up', () => {
    const auto = new AutoQuality(levelById('high'), { budgetMs: 19, window: 30 });
    feed(auto, 40, 30);
    expect(feed(auto, 5, 3000)).toEqual([]);
    expect(auto.level.id).toBe('medium');
  });

  it('judges the average, so a few slow frames do not trigger a drop', () => {
    const auto = new AutoQuality(levelById('high'), { budgetMs: 19, window: 30 });
    const changes: string[] = [];
    for (let i = 0; i < 300; i++) {
      const next = auto.sample(i % 15 === 0 ? 45 : 15);
      if (next) changes.push(next.id);
    }
    expect(changes).toEqual([]);
  });

  it('ignores stalls and bad numbers, and reset discards a partial window', () => {
    const auto = new AutoQuality(levelById('high'), { budgetMs: 19, window: 10 });
    for (const bad of [0, -5, NaN, Infinity, 1000, 251]) expect(auto.sample(bad)).toBeNull();
    expect(auto.averageMs).toBe(0);
    feed(auto, 40, 9);
    auto.reset();
    expect(feed(auto, 40, 9)).toEqual([]);
    expect(feed(auto, 40, 1)).toEqual(['medium']);
  });
});

describe('mobile sheet', () => {
  it('settles on the nearest resting height', () => {
    const vh = 915;
    expect(nearestSheetState(20, vh)).toBe('peek');
    expect(nearestSheetState(120, vh)).toBe('peek');
    expect(nearestSheetState(SHEET_HEIGHTS.half * vh + 30, vh)).toBe('half');
    expect(nearestSheetState(SHEET_HEIGHTS.half * vh - 60, vh)).toBe('half');
    expect(nearestSheetState(700, vh)).toBe('tall');
    expect(nearestSheetState(5000, vh)).toBe('tall');
  });

  it('always leaves room for the face', () => {
    for (const fraction of Object.values(SHEET_HEIGHTS)) expect(fraction).toBeLessThanOrEqual(0.74);
  });
});

describe('double tap', () => {
  const tap = (time: number, x = 100, y = 100) => ({ time, x, y });

  it('needs two taps close together in time and place', () => {
    expect(isDoubleTap(null, tap(0))).toBe(false);
    expect(isDoubleTap(tap(0), tap(200))).toBe(true);
    expect(isDoubleTap(tap(0), tap(500))).toBe(false);
    expect(isDoubleTap(tap(0), tap(200, 180, 100))).toBe(false);
    expect(isDoubleTap(tap(0), tap(200, 110, 112))).toBe(true);
  });
});

describe('fast normals', () => {
  it('matches the analytic normals of a sphere and tolerates degenerate triangles', async () => {
    const { computeNormals } = await import('../src/face/normals');
    const { buildBaseMesh } = await import('../src/face/baseMesh');
    const mesh = buildBaseMesh(16, { row: 5, colMin: 5, colMax: 11 }, 0);
    const normals = new Float32Array(mesh.dirs.length);
    computeNormals(mesh.dirs, mesh.index, normals);
    let worst = 1;
    for (let i = 0; i < mesh.vertexCount; i++) {
      // On a unit sphere the normal is the position. Skip the slit edge, which is open.
      if (mesh.seam[i] !== 0) continue;
      const dot = normals[i * 3] * mesh.dirs[i * 3] + normals[i * 3 + 1] * mesh.dirs[i * 3 + 1] + normals[i * 3 + 2] * mesh.dirs[i * 3 + 2];
      worst = Math.min(worst, dot);
      expect(Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2])).toBeCloseTo(1, 5);
    }
    expect(worst).toBeGreaterThan(0.99);

    const flat = new Float32Array(9);
    computeNormals(new Float32Array(9), new Uint32Array([0, 1, 2]), flat);
    for (const v of flat) expect(Number.isFinite(v)).toBe(true);
  });
});
