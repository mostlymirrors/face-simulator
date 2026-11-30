/** The emotion-layer settings: which presets are selected and how they are played. */
import { BASE_EMOTIONS } from '../expression/emotions.base';
import { NUANCED_EMOTIONS } from '../expression/emotions.nuanced';

export interface EmotionState {
  base: string;
  nuanced: string;
  /** 0..1.5; 1 = the recipe as written. */
  intensity: number;
  /** 0 = pure base emotion, 1 = pure nuanced state. */
  blend: number;
  /** Transition easing rate, 1/s. */
  speed: number;
  /** Idle blinking, breathing, saccades and micro-expressions. */
  alive: boolean;
}

export const EMOTION_LIMITS = {
  intensity: { min: 0, max: 1.5 },
  blend: { min: 0, max: 1 },
  speed: { min: 0.5, max: 15 },
};

export const DEFAULT_EMOTION: Readonly<EmotionState> = {
  base: 'neutral',
  nuanced: 'none',
  intensity: 1,
  blend: 1,
  speed: 5,
  alive: false,
};

const num = (value: unknown, fallback: number, range: { min: number; max: number }): number =>
  typeof value === 'number' && !Number.isNaN(value) ? Math.min(range.max, Math.max(range.min, value)) : fallback;

/** Build a valid state from untrusted input (URL, imported JSON, old presets). */
export function sanitizeEmotion(input: unknown): EmotionState {
  const src = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  return {
    base: BASE_EMOTIONS.some((e) => e.id === src.base) ? (src.base as string) : DEFAULT_EMOTION.base,
    nuanced: NUANCED_EMOTIONS.some((e) => e.id === src.nuanced) ? (src.nuanced as string) : DEFAULT_EMOTION.nuanced,
    intensity: num(src.intensity, DEFAULT_EMOTION.intensity, EMOTION_LIMITS.intensity),
    blend: num(src.blend, DEFAULT_EMOTION.blend, EMOTION_LIMITS.blend),
    speed: num(src.speed, DEFAULT_EMOTION.speed, EMOTION_LIMITS.speed),
    alive: typeof src.alive === 'boolean' ? src.alive : DEFAULT_EMOTION.alive,
  };
}

/**
 * Picking a base emotion while a nuanced one is showing at full blend would change
 * nothing on screen; meet in the middle so the choice is visible.
 */
export function blendAfterBaseChange(state: EmotionState): number {
  return state.nuanced !== 'none' && state.blend >= 1 ? 0.5 : state.blend;
}
