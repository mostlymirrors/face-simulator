import { type ParamDef, type ParamValues } from './schema';

/** Force a value into a parameter's range. Non-numbers and NaN fall back to the default. */
export function clampParam(def: ParamDef, value: unknown): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return def.default;
  return Math.min(def.max, Math.max(def.min, value));
}

/**
 * Build a complete, valid value set from untrusted input (URL, imported JSON, old presets):
 * unknown keys are dropped, missing keys get defaults, everything is clamped.
 */
export function sanitizeValues(defs: readonly ParamDef[], input: unknown): ParamValues {
  const source = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const out: ParamValues = {};
  for (const def of defs) {
    out[def.id] = Object.prototype.hasOwnProperty.call(source, def.id) ? clampParam(def, source[def.id]) : def.default;
  }
  return out;
}

/**
 * Clamp, then round to the parameter's slider step. Generated values are snapped like this
 * so that they are exactly what the slider will show: the panel rounds to the step anyway,
 * and a face must not change (or its share link grow) just because the panel displayed it.
 */
export function snapParam(def: ParamDef, value: unknown): number {
  const clamped = clampParam(def, value);
  const steps = Math.round((clamped - def.min) / def.step);
  // toFixed removes binary noise such as 0.30000000000000004.
  return clampParam(def, Number((def.min + steps * def.step).toFixed(6)));
}

/** Position of a value within its range, 0..1. */
export function normalize(def: ParamDef, value: number): number {
  return def.max === def.min ? 0 : (clampParam(def, value) - def.min) / (def.max - def.min);
}

/** Inverse of normalize: 0..1 back to a value in range. */
export function denormalize(def: ParamDef, t: number): number {
  return def.min + (def.max - def.min) * Math.min(1, Math.max(0, t));
}
