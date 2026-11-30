/**
 * Humanoid archetypes as plain data. All are original designs described purely as ranges
 * over the identity sliders: add an entry and it appears in the randomizer.
 *
 * A humanoid starts as a random human; then every parameter listed in `ranges` is drawn
 * uniformly from its [min, max] (a single number pins it). Anything not listed keeps its
 * human variation.
 */
export interface Archetype {
  id: string;
  label: string;
  ranges: Readonly<Record<string, number | readonly [number, number]>>;
}

export const ARCHETYPES: readonly Archetype[] = [
  {
    id: 'goblin',
    label: 'Goblin',
    ranges: {
      skinHue: [70, 110], skinTone: [0.2, 0.45], skinBlush: [0, 0.3],
      earPointiness: [0.8, 1], earSize: [0.5, 1], earAngle: [0.3, 1],
      noseSize: [0.4, 1], noseHook: [0.3, 1], noseLength: [0.2, 0.8],
      headScale: [-0.2, 0.3], jawWidth: [-0.9, -0.3], chinJut: [0, 0.6], neckThickness: [-0.8, -0.3], fat: [-0.8, -0.1],
      eyeSize: [0.2, 0.7], irisHue: [40, 62], pupilSlit: [0, 0.6],
      mouthWidth: [0.3, 0.9], teethCrooked: [0.6, 1], teethSharp: [0.4, 0.9], teethStain: [0.4, 1],
      browThickness: [0.2, 0.8], eyebrows: [0, 0.2],
    },
  },
  {
    id: 'ogre',
    label: 'Ogre / troll',
    ranges: {
      skinHue: [35, 85], skinTone: [0.4, 0.7], skinGrey: [0.2, 0.6],
      fat: [0.4, 1], muscle: [0.3, 0.8], headScale: [0.2, 0.7], neckThickness: [0.5, 1],
      jawWidth: [0.5, 1], jawLength: [0.3, 0.9], chinJut: [0.3, 0.9],
      browThickness: [0.6, 1], foreheadSlope: [0.5, 1], foreheadHeight: [-0.8, -0.2],
      eyeSize: [-0.9, -0.4], eyeSocket: [0.3, 0.9],
      noseSize: [0.3, 0.9], noseWidth: [0.5, 1],
      mouthWidth: [0.4, 1], lipLower: [0.3, 1], teethSize: [0.3, 1], teethCrooked: [0.5, 1], tusks: [0, 0.5],
      earSize: [-0.3, 0.4], eyebrows: [0.6, 1],
    },
  },
  {
    id: 'elfin',
    label: 'Elfin',
    ranges: {
      skinTone: [0, 0.3], skinAge: 0, skinBlush: [0.1, 0.4],
      earPointiness: [0.9, 1], earSize: [0.3, 0.8], earAngle: [-0.2, 0.4],
      eyeSize: [0.3, 0.8], eyeTilt: [0.5, 1], irisHue: [100, 290], irisSize: [0.2, 0.7],
      cheekbones: [0.3, 0.9], jawWidth: [-0.8, -0.3], chinSize: [-0.5, 0], fat: [-0.7, -0.2], neckThickness: [-0.7, -0.3],
      noseSize: [-0.7, -0.2], noseWidth: [-0.8, -0.2], browHeight: [0.2, 0.6], browThickness: [-0.8, -0.2],
      teethCrooked: 0, teethStain: 0, eyebrows: [0.2, 0.5],
    },
  },
  {
    id: 'grey',
    label: 'Alien grey',
    ranges: {
      skinTone: [0.05, 0.25], skinGrey: [0.8, 1], skinBlush: [0, 0.1], skinAge: 0, skinHue: [-20, 60],
      headScale: [0.5, 1], foreheadHeight: [0.5, 1], foreheadWidth: [0.5, 1], foreheadBulge: [0.3, 0.8],
      jawWidth: [-1, -0.7], jawLength: [-0.6, -0.1], chinSize: [-1, -0.6], neckThickness: [-1, -0.7], fat: [-0.6, -0.2],
      eyeSize: [0.8, 1], eyeTilt: [0.6, 1], eyeSpacing: [0.3, 0.7], irisSize: [0.9, 1], pupilSize: [0.9, 1], lidHeaviness: [0, 0.1],
      noseSize: [-1, -0.85], noseProjection: [-1, -0.8], nostrilFlare: [-1, -0.5],
      mouthWidth: [-0.9, -0.5], lipUpper: [-1, -0.7], lipLower: [-1, -0.7], teethSize: [-1, -0.5],
      earSize: [-1, -0.9], eyebrows: 0, browThickness: [-1, -0.5], muscle: 0,
    },
  },
  {
    id: 'lizard',
    label: 'Lizard-folk',
    ranges: {
      scales: [0.7, 1], crest: [0.3, 1], skinHue: [60, 150], skinTone: [0.3, 0.6], skinBlush: 0, skinAge: 0,
      noseSize: [-1, -0.6], noseProjection: [-0.6, 0], mouthProjection: [0.6, 1], mouthWidth: [0.7, 1],
      lipUpper: [-1, -0.6], lipLower: [-1, -0.6], teethSharp: [0.8, 1], teethSize: [0, 0.6],
      earSize: [-1, -0.9], eyebrows: 0,
      pupilSlit: [0.8, 1], irisHue: [35, 62], irisSize: [0.5, 1], eyeSpacing: [0.3, 0.8], eyeSize: [0, 0.5],
      jawLength: [0.2, 0.7], chinSize: [-0.8, -0.3], foreheadSlope: [0.4, 1], browThickness: [0.3, 0.9],
    },
  },
  {
    id: 'orc',
    label: 'Tusked orc',
    ranges: {
      tusks: [0.6, 1], skinHue: [60, 100], skinTone: [0.35, 0.6], skinGrey: [0, 0.4],
      jawWidth: [0.5, 1], chinJut: [0.5, 1], chinSize: [0.3, 0.9], muscle: [0.6, 1], neckThickness: [0.5, 1],
      browThickness: [0.6, 1], foreheadSlope: [0.3, 0.8], eyebrows: [0.5, 1],
      noseSize: [-0.3, 0.3], noseWidth: [0.4, 1], noseHook: [-0.9, -0.4],
      earPointiness: [0.5, 0.9], earSize: [0, 0.5],
      mouthWidth: [0.3, 0.8], lipLower: [0.2, 0.8], teethSize: [0.2, 0.8],
      eyeSize: [-0.6, -0.1], eyeSocket: [0.3, 0.8], irisHue: [0, 30],
    },
  },
  {
    id: 'cyclops',
    label: 'Cyclops',
    ranges: {
      cyclops: 1, eyeSize: [0.2, 0.7], eyeHeight: [0, 0.5], browThickness: [0.3, 0.9], eyebrows: [0.5, 1],
      jawWidth: [0.2, 0.8], fat: [-0.2, 0.6], headScale: [0, 0.5], noseSize: [-0.3, 0.5], noseBridge: [-1, -0.4],
      skinTone: [0.2, 0.6], horns: [0, 0.4],
    },
  },
  {
    id: 'fiend',
    label: 'Horned fiend',
    ranges: {
      horns: [0.6, 1], hornCurl: [0.1, 0.9], skinHue: [-30, -12], skinTone: [0.3, 0.5], skinBlush: [0.8, 1],
      earPointiness: [0.6, 1], earSize: [0.1, 0.6], browSlope: [0.5, 1], browThickness: [0.3, 0.9],
      cheekbones: [0.4, 1], chinJut: [0.3, 0.9], chinSize: [0, 0.6], chinWidth: [-1, -0.4],
      teethSharp: [0.6, 1], irisHue: [45, 60], pupilSlit: [0.3, 1], eyeTilt: [0.3, 0.9], fat: [-0.8, -0.2], eyebrows: [0.5, 1],
    },
  },
];

/** "chaos" is not a recipe: every slider is drawn across its whole range. */
export const CHAOS_ID = 'chaos';

export const HUMANOID_KINDS: ReadonlyArray<{ id: string; label: string }> = [
  ...ARCHETYPES.map((a) => ({ id: a.id, label: a.label })),
  { id: CHAOS_ID, label: 'Chaos' },
];
