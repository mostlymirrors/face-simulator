/** Skin palette from tone / hue / ruddiness sliders. Pure colour math, linear RGB out. */
import type { Vec3 } from './headShape';

/** Tone ramp, pale to deep (sRGB 0..1). The default tone of 0.25 lands on the second stop. */
const TONES: Vec3[] = [
  [0.96, 0.85, 0.78],
  [0.85, 0.64, 0.53],
  [0.72, 0.5, 0.37],
  [0.53, 0.35, 0.24],
  [0.33, 0.21, 0.15],
];

const LIP_PIGMENT: Vec3 = [0.62, 0.2, 0.22];
const BLUSH_PIGMENT: Vec3 = [0.86, 0.3, 0.26];
const MOUTH_INSIDE: Vec3 = [0.35, 0.12, 0.14];

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Rotate hue by `degrees`, preserving lightness and saturation (HSL). */
export function rotateHue(rgb: Vec3, degrees: number): Vec3 {
  if (degrees === 0) return [...rgb];
  const [r, g, b] = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 1e-9) return [r, g, b];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h = (((h * 60 + degrees) % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const sector = Math.floor(h / 60) % 6;
  const table: Vec3[] = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ];
  const [r1, g1, b1] = table[sector];
  return [r1 + m, g1 + m, b1 + m];
}

export interface SkinPalette {
  base: Vec3;
  lip: Vec3;
  blush: Vec3;
  inside: Vec3;
  ear: Vec3;
  /** Eyelids: skin with a little extra warmth. */
  lid: Vec3;
}

export function skinPalette(tone: number, hueDegrees: number, ruddiness: number, greyness = 0): SkinPalette {
  const t = Math.min(1, Math.max(0, tone)) * (TONES.length - 1);
  const i = Math.min(TONES.length - 2, Math.floor(t));
  const base = mix(TONES[i], TONES[i + 1], t - i);
  const lip = mix(base, LIP_PIGMENT, 0.6);
  const blush = mix(base, BLUSH_PIGMENT, 0.25 + 0.5 * ruddiness);
  const ear = mix(base, blush, 0.5);
  const finish = (c: Vec3): Vec3 => {
    const rotated = rotateHue(c, hueDegrees);
    // Greyness drains the colour towards its own brightness.
    const lum = 0.3 * rotated[0] + 0.59 * rotated[1] + 0.11 * rotated[2];
    const g = Math.min(1, Math.max(0, greyness));
    return [
      srgbToLinear(rotated[0] + (lum - rotated[0]) * g),
      srgbToLinear(rotated[1] + (lum - rotated[1]) * g),
      srgbToLinear(rotated[2] + (lum - rotated[2]) * g),
    ];
  };
  return {
    base: finish(base),
    lip: finish(lip),
    blush: finish(blush),
    ear: finish(ear),
    lid: finish(mix(base, blush, 0.3)),
    // The inside of the mouth stays flesh-red whatever the skin colour.
    inside: [srgbToLinear(MOUTH_INSIDE[0]), srgbToLinear(MOUTH_INSIDE[1]), srgbToLinear(MOUTH_INSIDE[2])],
  };
}
