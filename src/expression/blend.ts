/**
 * Emotion math: expanding recipe shorthand, mixing base + nuanced recipes, and layering
 * the result with manual slider offsets and the idle "alive" layer. All pure.
 */
import { POSE_PARAMS, type ParamValues } from '../state/schema';
import { BASE_EMOTIONS, type EmotionRecipe } from './emotions.base';
import { NUANCED_EMOTIONS } from './emotions.nuanced';

const POSE_IDS: ReadonlySet<string> = new Set(POSE_PARAMS.map((p) => p.id));

/** Parameters that are settings rather than poses: never touched by emotions or blending. */
const SETTINGS: ReadonlySet<string> = new Set(['exaggeration']);

/** Ids an emotion may drive (everything in the pose schema except settings). */
export const DRIVABLE_IDS: readonly string[] = POSE_PARAMS.map((p) => p.id).filter((id) => !SETTINGS.has(id));

/**
 * Resolve one recipe key to parameter ids: "AU12" -> ["AU12L", "AU12R"], "blink" ->
 * ["blinkL", "blinkR"], and ids that already exist map to themselves. Unknown keys -> [].
 */
export function expandKey(key: string): string[] {
  if (SETTINGS.has(key)) return [];
  if (POSE_IDS.has(key)) return [key];
  const pair = [`${key}L`, `${key}R`];
  return pair.every((id) => POSE_IDS.has(id)) ? pair : [];
}

/** A recipe as a full value set: every drivable id present, 0 where the recipe is silent. */
export function expandRecipe(recipe: Readonly<Record<string, number>>): ParamValues {
  const out: ParamValues = {};
  for (const id of DRIVABLE_IDS) out[id] = 0;
  for (const [key, value] of Object.entries(recipe)) {
    for (const id of expandKey(key)) out[id] = value;
  }
  return out;
}

export function findRecipe(list: readonly EmotionRecipe[], id: string): EmotionRecipe {
  return list.find((r) => r.id === id) ?? list[0];
}

export interface EmotionSelection {
  base: string;
  nuanced: string;
  /** 0 = pure base, 1 = pure nuanced. Ignored when no nuanced state is selected. */
  blend: number;
  /** Multiplies the whole result. 1 = as written. */
  intensity: number;
}

/** The target pose for an emotion selection. */
export function emotionTarget(selection: EmotionSelection): ParamValues {
  const base = expandRecipe(findRecipe(BASE_EMOTIONS, selection.base).values);
  const nuancedRecipe = findRecipe(NUANCED_EMOTIONS, selection.nuanced);
  const hasNuanced = nuancedRecipe.id !== 'none';
  const nuanced = expandRecipe(nuancedRecipe.values);
  const t = hasNuanced ? Math.min(1, Math.max(0, selection.blend)) : 0;
  const intensity = Math.max(0, selection.intensity);
  const out: ParamValues = {};
  for (const id of DRIVABLE_IDS) out[id] = (base[id] + (nuanced[id] - base[id]) * t) * intensity;
  return out;
}

/**
 * Final values for the evaluator: animated emotion + manual slider offsets (+ idle layer).
 * Settings such as exaggeration come from the manual sliders only.
 */
export function composeValues(emotion: ParamValues, manual: ParamValues, alive?: ParamValues): ParamValues {
  const out: ParamValues = {};
  for (const id of DRIVABLE_IDS) out[id] = (emotion[id] ?? 0) + (manual[id] ?? 0) + (alive?.[id] ?? 0);
  for (const id of SETTINGS) if (id in manual) out[id] = manual[id];
  return out;
}
