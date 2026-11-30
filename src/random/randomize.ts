/**
 * Seeded generation of faces and expressions. Pure functions: the same seed and kind
 * always produce the same values, on every device.
 */
import { BASE_EMOTIONS } from '../expression/emotions.base';
import { NUANCED_EMOTIONS } from '../expression/emotions.nuanced';
import { snapParam } from '../state/clamp';
import { IDENTITY_PARAMS, POSE_PARAMS, type ParamDef, type ParamValues } from '../state/schema';
import { ARCHETYPES, CHAOS_ID, HUMANOID_KINDS } from './archetypes';
import { createRng, type Rng } from './rng';

/** 'human', an archetype id, or 'chaos'. '' means "no generated face" (the default head). */
export type FaceKind = string;

export const isFaceKind = (kind: string): boolean => kind === 'human' || HUMANOID_KINDS.some((k) => k.id === kind);

const CREATURE_ONLY = new Set(['horns', 'tusks', 'crest', 'scales', 'pupilSlit', 'teethSharp', 'skinGrey', 'earPointiness', 'cyclops', 'skinHue']);

/** Believable human iris colours (hue in degrees). */
const HUMAN_IRIS = [28, 32, 38, 45, 95, 110, 200, 210, 215];

/** How humans vary on the 0..1 sliders that are not symmetric around a default. */
const HUMAN_UNIPOLAR: Record<string, (rng: Rng) => number> = {
  skinTone: (r) => r.range(0.05, 0.9),
  skinBlush: (r) => r.range(0.2, 0.7),
  skinAge: (r) => (r.chance(0.6) ? r.range(0, 0.3) : r.range(0.3, 1)),
  lidHeaviness: (r) => r.range(0, 0.55),
  teethCrooked: (r) => r.next() ** 2,
  teethStain: (r) => r.range(0, 0.5),
  eyebrows: (r) => r.range(0.2, 1),
  muscle: (r) => r.next() ** 2,
  hornCurl: (r) => r.range(0, 1),
  irisHue: (r) => r.pick(HUMAN_IRIS) + r.range(-6, 6),
};

function sampleHuman(def: ParamDef, rng: Rng): number {
  if (CREATURE_ONLY.has(def.id) && def.id !== 'skinHue') return def.default;
  if (def.id === 'skinHue') return 0;
  const special = HUMAN_UNIPOLAR[def.id];
  if (special) return special(rng);
  // Symmetric sliders: a bell curve around the default face. Most features stay moderate,
  // a few land far out, which is what makes a face look like someone in particular.
  const half = (def.max - def.min) / 2;
  return def.default + rng.gaussian() * 0.36 * half;
}

/** A complete, clamped set of identity values for a seed and kind. */
export function generateIdentity(seed: string | number, kind: FaceKind): ParamValues {
  const out: ParamValues = {};
  // Each parameter gets its own stream, so adding a slider later never reshuffles the rest.
  const root = createRng(`${seed}|${kind}`);
  const archetype = ARCHETYPES.find((a) => a.id === kind);

  for (const def of IDENTITY_PARAMS) {
    const rng = root.fork(def.id);
    let value: number;
    if (kind === CHAOS_ID) {
      // Creature parts appear on roughly half of chaos faces each; everything else is anywhere.
      const optional = ['horns', 'tusks', 'crest', 'scales', 'cyclops', 'pupilSlit', 'skinGrey'].includes(def.id);
      value = optional && rng.chance(0.5) ? def.default : rng.range(def.min, def.max);
    } else {
      value = sampleHuman(def, rng);
      const range = archetype?.ranges[def.id];
      if (range !== undefined) value = typeof range === 'number' ? range : rng.range(range[0], range[1]);
    }
    // Integer-stepped sliders (cyclops) are switches.
    if (def.step >= 1 && def.max - def.min === 1) value = value >= 0.5 ? 1 : 0;
    out[def.id] = snapParam(def, value);
  }
  return out;
}

/** Which archetype "Random Humanoid" picks for a seed when none is chosen. */
export function pickHumanoidKind(seed: string | number): FaceKind {
  return createRng(`${seed}|pick`).pick(HUMANOID_KINDS).id;
}

/** Keep `current` for every parameter whose group is locked; take `next` for the rest. */
export function applyLocks(
  defs: readonly ParamDef[],
  current: ParamValues,
  next: ParamValues,
  lockedGroups: ReadonlySet<string>,
): ParamValues {
  const out: ParamValues = {};
  for (const def of defs) out[def.id] = lockedGroups.has(def.group) ? current[def.id] : (next[def.id] ?? current[def.id]);
  return out;
}

/** A small random nudge to every unlocked identity slider. `amount` is a fraction of its range. */
export function mutateIdentity(
  current: ParamValues,
  seed: string | number,
  lockedGroups: ReadonlySet<string>,
  amount = 0.07,
): ParamValues {
  const root = createRng(`${seed}|mutate`);
  const out: ParamValues = {};
  for (const def of IDENTITY_PARAMS) {
    const rng = root.fork(def.id);
    const value = current[def.id] ?? def.default;
    // Switches and absent creature parts stay as they are: a nudge should not grow horns.
    const frozen = lockedGroups.has(def.group) || def.step >= 1 || (def.group === 'creature' && value === 0);
    out[def.id] = frozen ? value : snapParam(def, value + rng.gaussian() * amount * (def.max - def.min));
  }
  return out;
}

export interface RandomExpression {
  base: string;
  nuanced: string;
  blend: number;
  intensity: number;
  /** Values for the expression sliders: exaggeration plus a few AU offsets; the rest zero. */
  pose: ParamValues;
}

export function randomExpression(seed: string | number): RandomExpression {
  const rng = createRng(`${seed}|expression`);
  const bases = BASE_EMOTIONS.filter((e) => e.id !== 'neutral');
  const nuanced = NUANCED_EMOTIONS.filter((e) => e.id !== 'none');
  const useNuanced = rng.chance(0.75);
  const pose: ParamValues = {};
  for (const def of POSE_PARAMS) pose[def.id] = def.default;
  // Mostly believable, sometimes wildly overdone.
  pose.exaggeration = rng.chance(0.3) ? rng.range(1.6, 2.8) : rng.range(0.9, 1.5);
  // One or two asymmetric tweaks so no two rolls of the same preset look identical.
  const offsets = POSE_PARAMS.filter((d) => /^AU\d+[LR]$/.test(d.id));
  for (let i = 0; i < 2; i++) {
    if (rng.chance(0.6)) pose[rng.pick(offsets).id] = rng.range(0.2, 0.6);
  }
  pose.gazeX = rng.chance(0.4) ? rng.range(-0.6, 0.6) : 0;
  for (const def of POSE_PARAMS) pose[def.id] = snapParam(def, pose[def.id]);
  const round2 = (v: number) => Math.round(v * 100) / 100;
  return {
    base: rng.chance(0.85) ? rng.pick(bases).id : 'neutral',
    nuanced: useNuanced ? rng.pick(nuanced).id : 'none',
    blend: useNuanced ? round2(rng.range(0.4, 1)) : 1,
    intensity: round2(rng.range(0.8, 1.3)),
    pose,
  };
}
