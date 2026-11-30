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

/** Position of a value within its range, 0..1. */
export function normalize(def: ParamDef, value: number): number {
  return def.max === def.min ? 0 : (clampParam(def, value) - def.min) / (def.max - def.min);
}

/** Inverse of normalize: 0..1 back to a value in range. */
export function denormalize(def: ParamDef, t: number): number {
  return def.min + (def.max - def.min) * Math.min(1, Math.max(0, t));
}
