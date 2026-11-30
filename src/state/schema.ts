/**
 * The parameter schema. Every slider in the app is declared here as data; the UI, clamping,
 * randomizer, presets and URL encoding are all generated from this list.
 *
 * Identity parameters are normalised: bipolar ones run -1..1 with 0 = the default face, and
 * +/-1 is already deep into caricature. Unipolar ones run 0..1.
 */

import { AU_CHANNELS, AU_GROUPS } from '../expression/aus';

export type GroupId =
  | 'nose'
  | 'eyes'
  | 'brow'
  | 'mouth'
  | 'jaw'
  | 'cheeks'
  | 'ears'
  | 'forehead'
  | 'skin'
  | 'global'
  | 'creature';

export interface ParamDef {
  id: string;
  /** Identity parameters use a GroupId; pose parameters use a PoseGroupId. */
  group: string;
  label: string;
  min: number;
  max: number;
  default: number;
  step: number;
}

export const GROUPS: ReadonlyArray<{ id: GroupId; label: string }> = [
  { id: 'nose', label: 'Nose' },
  { id: 'eyes', label: 'Eyes' },
  { id: 'brow', label: 'Brow' },
  { id: 'mouth', label: 'Mouth' },
  { id: 'jaw', label: 'Jaw & Chin' },
  { id: 'cheeks', label: 'Cheeks' },
  { id: 'ears', label: 'Ears' },
  { id: 'forehead', label: 'Forehead' },
  { id: 'skin', label: 'Skin' },
  { id: 'global', label: 'Global' },
  { id: 'creature', label: 'Creature parts' },
];

const bi = (id: string, group: GroupId, label: string): ParamDef => ({
  id,
  group,
  label,
  min: -1,
  max: 1,
  default: 0,
  step: 0.01,
});

const uni = (id: string, group: GroupId, label: string, def = 0): ParamDef => ({
  id,
  group,
  label,
  min: 0,
  max: 1,
  default: def,
  step: 0.01,
});

export const IDENTITY_PARAMS: readonly ParamDef[] = [
  bi('noseSize', 'nose', 'Size'),
  bi('noseWidth', 'nose', 'Width'),
  bi('noseLength', 'nose', 'Length'),
  bi('noseProjection', 'nose', 'Projection'),
  bi('nosePosY', 'nose', 'Height on face'),
  bi('noseBridge', 'nose', 'Bridge'),
  bi('noseTip', 'nose', 'Tip bulb'),
  bi('nostrilFlare', 'nose', 'Nostril flare'),
  bi('noseHook', 'nose', 'Hook / upturn'),

  bi('eyeSize', 'eyes', 'Size'),
  bi('eyeSpacing', 'eyes', 'Spacing'),
  bi('eyeHeight', 'eyes', 'Height on face'),
  bi('eyeTilt', 'eyes', 'Tilt'),
  bi('eyeBulge', 'eyes', 'Bulge'),
  bi('eyeSocket', 'eyes', 'Socket depth'),
  uni('lidHeaviness', 'eyes', 'Lid heaviness', 0.2),
  bi('irisSize', 'eyes', 'Iris size'),
  bi('pupilSize', 'eyes', 'Pupil size'),
  { id: 'irisHue', group: 'eyes', label: 'Iris hue', min: 0, max: 360, default: 95, step: 1 },
  uni('pupilSlit', 'eyes', 'Slit pupils'),
  { id: 'cyclops', group: 'eyes', label: 'Cyclops', min: 0, max: 1, default: 0, step: 1 },

  bi('browHeight', 'brow', 'Ridge height'),
  bi('browThickness', 'brow', 'Thickness'),
  bi('browSlope', 'brow', 'Slope'),
  uni('eyebrows', 'brow', 'Eyebrow hair', 0.5),

  bi('mouthWidth', 'mouth', 'Width'),
  bi('mouthPosY', 'mouth', 'Height on face'),
  bi('mouthProjection', 'mouth', 'Projection'),
  bi('lipUpper', 'mouth', 'Upper lip fullness'),
  bi('lipLower', 'mouth', 'Lower lip fullness'),
  bi('philtrum', 'mouth', 'Philtrum'),
  bi('teethSize', 'mouth', 'Teeth size'),
  uni('teethCrooked', 'mouth', 'Crooked teeth'),
  uni('teethStain', 'mouth', 'Teeth staining', 0.15),
  uni('teethSharp', 'mouth', 'Sharp teeth'),

  bi('jawWidth', 'jaw', 'Jaw width'),
  bi('jawLength', 'jaw', 'Jaw length'),
  bi('chinJut', 'jaw', 'Chin jut'),
  bi('chinWidth', 'jaw', 'Chin width'),
  bi('chinSize', 'jaw', 'Chin size'),

  bi('cheekbones', 'cheeks', 'Cheekbones'),
  bi('cheekboneHeight', 'cheeks', 'Cheekbone height'),
  bi('cheekFullness', 'cheeks', 'Cheek fullness'),

  bi('earSize', 'ears', 'Size'),
  bi('earAngle', 'ears', 'Angle'),
  bi('earHeight', 'ears', 'Height on head'),
  uni('earPointiness', 'ears', 'Pointiness'),

  bi('foreheadHeight', 'forehead', 'Height'),
  bi('foreheadWidth', 'forehead', 'Width'),
  bi('foreheadBulge', 'forehead', 'Bulge'),
  bi('foreheadSlope', 'forehead', 'Slope'),

  uni('skinTone', 'skin', 'Tone', 0.25),
  { id: 'skinHue', group: 'skin', label: 'Hue shift', min: -180, max: 180, default: 0, step: 1 },
  uni('skinBlush', 'skin', 'Ruddiness', 0.4),
  uni('skinAge', 'skin', 'Age / sag'),
  uni('skinGrey', 'skin', 'Greyness'),

  bi('headScale', 'global', 'Head scale'),
  bi('headWidth', 'global', 'Head width'),
  bi('headDepth', 'global', 'Head depth'),
  bi('neckThickness', 'global', 'Neck thickness'),
  bi('fat', 'global', 'Thin / fat'),
  uni('muscle', 'global', 'Muscle definition'),

  // Humanoid-only parts: all zero on a human.
  uni('horns', 'creature', 'Horns'),
  uni('hornCurl', 'creature', 'Horn curl', 0.4),
  uni('tusks', 'creature', 'Tusks'),
  uni('crest', 'creature', 'Head crest'),
  uni('scales', 'creature', 'Scales'),
];

export type ParamValues = Record<string, number>;

export const PARAM_BY_ID: ReadonlyMap<string, ParamDef> = new Map(IDENTITY_PARAMS.map((p) => [p.id, p]));

export function defaultValues(defs: readonly ParamDef[] = IDENTITY_PARAMS): ParamValues {
  const values: ParamValues = {};
  for (const def of defs) values[def.id] = def.default;
  return values;
}

// ---- pose / rig channels ------------------------------------------------------------
// Low-level controls of the rig. Phase 4 adds the FACS Action Units alongside these.

export type PoseGroupId = 'main' | 'auUpper' | 'auMid' | 'auLips' | 'jawPose' | 'gaze' | 'lids';

/** Sub-folders of the Expression panel. 'main' parameters sit directly in the panel. */
export const POSE_GROUPS: ReadonlyArray<{ id: PoseGroupId; label: string }> = [
  ...AU_GROUPS,
  { id: 'jawPose', label: 'Jaw & Tongue' },
  { id: 'gaze', label: 'Gaze' },
  { id: 'lids', label: 'Blink & Squint' },
];

const pose = (id: string, group: PoseGroupId, label: string, bipolar: boolean): ParamDef => ({
  id,
  group,
  label,
  min: bipolar ? -1 : 0,
  max: 1,
  default: 0,
  step: 0.01,
});

export const POSE_PARAMS: readonly ParamDef[] = [
  // 1 = 100%. Multiplies every Action Unit and the jaw; past 1 is caricature.
  { id: 'exaggeration', group: 'main', label: 'Exaggeration', min: 0, max: 3.5, default: 1, step: 0.01 },
  // AU sliders are offsets on top of the emotion preset, so they can also subtract.
  ...AU_CHANNELS.map((c): ParamDef => ({ id: c.id, group: c.def.group, label: c.label, min: -1, max: 1, default: 0, step: 0.01 })),
  pose('jawOpen', 'jawPose', 'Jaw open', false),
  pose('jawShift', 'jawPose', 'Jaw shift L / R', true),
  pose('jawThrust', 'jawPose', 'Jaw thrust', true),
  pose('tongueOut', 'jawPose', 'Tongue out', false),
  pose('gazeX', 'gaze', 'Look R / L', true),
  pose('gazeY', 'gaze', 'Look down / up', true),
  pose('blinkL', 'lids', 'Blink left', false),
  pose('blinkR', 'lids', 'Blink right', false),
  pose('squintL', 'lids', 'Squint left', false),
  pose('squintR', 'lids', 'Squint right', false),
];