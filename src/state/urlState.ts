/**
 * Shareable state in the URL:  ?seed=k3x9&kind=goblin&params=noseSize:0.5,AU12L:0.3&emo=...
 *
 * `seed` + `kind` regenerate the face; `params` holds only what differs from that generated
 * face (identity sliders) or from zero (expression sliders), so links stay short. Everything
 * read from a URL is treated as untrusted and sanitised. Pure functions.
 */
import { generateIdentity, isFaceKind } from '../random/randomize';
import { isLightingId } from '../render/lightingIds';
import { clampParam } from './clamp';
import { DEFAULT_EMOTION, sanitizeEmotion, type EmotionState } from './emotionState';
import { IDENTITY_PARAMS, POSE_PARAMS, defaultValues, type ParamDef, type ParamValues } from './schema';

export interface AppState {
  /** Seed of the generated face ('' when the face was not generated). */
  seed: string;
  /** 'human', an archetype id, 'chaos', or '' for the default head. */
  kind: string;
  identity: ParamValues;
  pose: ParamValues;
  emotion: EmotionState;
  /** Lighting preset id; optional so older callers and links still work. */
  lighting?: string;
}

const ALL_PARAMS: readonly ParamDef[] = [...IDENTITY_PARAMS, ...POSE_PARAMS];
const BY_ID = new Map(ALL_PARAMS.map((p) => [p.id, p]));
const MAX_SEED_LENGTH = 40;

export const cleanSeed = (seed: unknown): string =>
  typeof seed === 'string' ? seed.replace(/[^A-Za-z0-9_-]/g, '').slice(0, MAX_SEED_LENGTH) : '';

/** The identity a seed + kind stands for, or the default face when there is none. */
export function baselineIdentity(seed: string, kind: string): ParamValues {
  return seed && isFaceKind(kind) ? generateIdentity(seed, kind) : defaultValues(IDENTITY_PARAMS);
}

/** Shortest decimal that still lands on the slider step. */
function formatValue(def: ParamDef, value: number): string {
  const decimals = def.step >= 1 ? 0 : 3;
  return String(Number(value.toFixed(decimals)));
}

export function encodeState(state: AppState): URLSearchParams {
  const query = new URLSearchParams();
  const seed = cleanSeed(state.seed);
  const generated = seed !== '' && isFaceKind(state.kind);
  if (generated) {
    query.set('seed', seed);
    query.set('kind', state.kind);
  }

  const baseline = { ...baselineIdentity(generated ? seed : '', state.kind), ...defaultValues(POSE_PARAMS) };
  const parts: string[] = [];
  for (const def of ALL_PARAMS) {
    const value = state.identity[def.id] ?? state.pose[def.id] ?? def.default;
    // Anything not exactly the generated value is written out, even a tiny nudge; values
    // are stored to 3 decimals, far finer than any slider step.
    // (The comparison allows for binary rounding noise, nothing more.)
    if (Math.abs(value - baseline[def.id]) > 1e-6) parts.push(`${def.id}:${formatValue(def, value)}`);
  }
  if (parts.length) query.set('params', parts.join(','));

  const e = state.emotion;
  const d = DEFAULT_EMOTION;
  if (e.base !== d.base || e.nuanced !== d.nuanced || e.intensity !== d.intensity || e.blend !== d.blend) {
    query.set('emo', [e.base, e.nuanced, Number(e.intensity.toFixed(3)), Number(e.blend.toFixed(3))].join('~'));
  }
  if (e.speed !== d.speed) query.set('speed', String(Number(e.speed.toFixed(2))));
  if (e.alive) query.set('alive', '1');
  if (state.lighting && state.lighting !== 'studio' && isLightingId(state.lighting)) query.set('light', state.lighting);
  return query;
}

export function decodeState(query: URLSearchParams): AppState {
  const seed = cleanSeed(query.get('seed'));
  const kindRaw = query.get('kind') ?? '';
  const generated = seed !== '' && isFaceKind(kindRaw);
  const kind = generated ? kindRaw : '';

  const identity = baselineIdentity(generated ? seed : '', kind);
  const pose = defaultValues(POSE_PARAMS);
  for (const part of (query.get('params') ?? '').split(',')) {
    const colon = part.indexOf(':');
    if (colon < 1) continue;
    const def = BY_ID.get(part.slice(0, colon));
    const value = Number(part.slice(colon + 1));
    if (!def || part.slice(colon + 1).trim() === '' || !Number.isFinite(value)) continue;
    const target = def.id in identity ? identity : pose;
    target[def.id] = clampParam(def, value);
  }

  const [base, nuanced, intensity, blend] = (query.get('emo') ?? '').split('~');
  const numberOr = (text: string | null | undefined, fallback: number) =>
    text !== null && text !== undefined && text !== '' && Number.isFinite(Number(text)) ? Number(text) : fallback;
  const emotion = sanitizeEmotion({
    base,
    nuanced,
    intensity: numberOr(intensity, DEFAULT_EMOTION.intensity),
    blend: numberOr(blend, DEFAULT_EMOTION.blend),
    speed: numberOr(query.get('speed'), DEFAULT_EMOTION.speed),
    alive: query.get('alive') === '1',
  });

  const light = query.get('light');
  return { seed: generated ? seed : '', kind, identity, pose, emotion, lighting: isLightingId(light) ? light : 'studio' };
}
