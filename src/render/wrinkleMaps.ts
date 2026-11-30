/**
 * Procedural wrinkle height maps. Eight patterns are drawn in face coordinates and packed
 * into two RGBA textures (one pattern per channel). The skin shader blends them by
 * per-region, per-side weights that the expression system drives every frame.
 *
 * Channel order must match WRINKLE_CHANNELS.
 */
import * as THREE from 'three';
import type { WrinkleRegion } from '../expression/aus';
import { UV_WINDOW } from '../face/headGeometry';
import { createRng, type Rng } from '../random/rng';

/** Texture A = first four, texture B = last four. 'age' is the always-on fine wrinkle layer. */
export const WRINKLE_CHANNELS: ReadonlyArray<WrinkleRegion | 'age'> = [
  'forehead',
  'glabella',
  'crowsFeet',
  'nasolabial',
  'noseScrunch',
  'chin',
  'underEye',
  'age',
];

const SIZE = 1024;

type Pt = [number, number];

class Sheet {
  readonly canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;

  constructor() {
    this.canvas.width = SIZE;
    this.canvas.height = SIZE;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, SIZE, SIZE);
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
  }

  /** Face coordinates to pixels (canvas y runs downwards). */
  private px(p: Pt): Pt {
    return [
      ((p[0] + UV_WINDOW.x) / (2 * UV_WINDOW.x)) * SIZE,
      (1 - (p[1] - UV_WINDOW.yMin) / (UV_WINDOW.yMax - UV_WINDOW.yMin)) * SIZE,
    ];
  }

  /** A soft-edged groove: several strokes of shrinking width build a rounded profile. */
  groove(points: Pt[], width: number, depth = 1): void {
    const ctx = this.ctx;
    for (const [scale, alpha] of [
      [2.6, 0.18],
      [1.7, 0.3],
      [1, 0.45],
      [0.45, 0.6],
    ]) {
      ctx.strokeStyle = `rgba(255,255,255,${alpha * depth})`;
      ctx.lineWidth = width * scale;
      ctx.beginPath();
      points.forEach((p, i) => {
        const [x, y] = this.px(p);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
  }

  /** The same groove on both sides of the face. */
  mirrored(points: Pt[], width: number, depth = 1): void {
    this.groove(points, width, depth);
    this.groove(points.map(([x, y]) => [-x, y] as Pt), width, depth);
  }

  dimple(p: Pt, radius: number, depth: number): void {
    const [x, y] = this.px(p);
    const g = this.ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, `rgba(255,255,255,${depth})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    this.ctx.fillStyle = g;
    this.ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  /** Height values, one byte per pixel (red channel). */
  heights(): Uint8ClampedArray {
    return this.ctx.getImageData(0, 0, SIZE, SIZE).data;
  }
}

/** A wobbly line from a to b. */
function wavy(rng: Rng, a: Pt, b: Pt, wobble: number, steps = 14): Pt[] {
  const out: Pt[] = [];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const phase = rng.range(0, 6);
  const freq = rng.range(1.5, 3.5);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const off = wobble * Math.sin(phase + t * freq * Math.PI) * Math.sin(t * Math.PI);
    out.push([a[0] + dx * t - (dy / len) * off, a[1] + dy * t + (dx / len) * off]);
  }
  return out;
}

function drawPatterns(): Record<(typeof WRINKLE_CHANNELS)[number], Sheet> {
  const rng = createRng('wrinkles-v1');
  const sheet = () => new Sheet();
  const s = {
    forehead: sheet(),
    glabella: sheet(),
    crowsFeet: sheet(),
    nasolabial: sheet(),
    noseScrunch: sheet(),
    chin: sheet(),
    underEye: sheet(),
    age: sheet(),
  };

  // Forehead: long horizontal furrows that sag slightly in the middle.
  for (const [y, half, depth] of [
    [0.27, 0.42, 0.9],
    [0.36, 0.47, 1],
    [0.45, 0.48, 1],
    [0.54, 0.45, 0.9],
    [0.63, 0.38, 0.7],
  ]) {
    const pts: Pt[] = [];
    const phase = rng.range(0, 6);
    for (let i = 0; i <= 32; i++) {
      const x = -half + (2 * half * i) / 32;
      pts.push([x, y - 0.018 * Math.cos((x / half) * 1.5) + 0.006 * Math.sin(phase + x * 23)]);
    }
    s.forehead.groove(pts, 7, depth);
  }

  // Glabella: vertical frown lines between the brows, plus a crease across the nose root.
  s.glabella.mirrored(wavy(rng, [0.045, 0.02], [0.07, 0.27], 0.008), 8, 1);
  s.glabella.mirrored(wavy(rng, [0.11, 0.08], [0.13, 0.22], 0.006), 5, 0.6);
  s.glabella.groove(wavy(rng, [-0.07, 0.02], [0.07, 0.02], 0.004), 6, 0.8);

  // Crow's feet: a fan from the outer corner of each eye.
  for (let k = 0; k < 6; k++) {
    const angle = -0.75 + k * 0.3;
    const from: Pt = [0.43 + 0.01 * Math.cos(angle), -0.06 + 0.035 * Math.sin(angle)];
    const reach = 0.13 + rng.range(0, 0.05);
    const to: Pt = [from[0] + reach * Math.cos(angle), from[1] + reach * Math.sin(angle)];
    s.crowsFeet.mirrored(wavy(rng, from, to, 0.006, 8), 4.5, 0.9);
  }

  // Nasolabial fold: from beside the nostril, round the mouth corner and down.
  const fold: Pt[] = [
    [0.15, -0.37],
    [0.19, -0.45],
    [0.245, -0.54],
    [0.305, -0.63],
    [0.345, -0.72],
    [0.36, -0.8],
  ];
  s.nasolabial.mirrored(fold, 11, 1);
  s.nasolabial.mirrored(fold.map(([x, y]) => [x + 0.045, y - 0.03] as Pt).slice(2), 5, 0.45);

  // Nose scrunch: "bunny lines" across the bridge and diagonals on its sides.
  for (const y of [-0.06, -0.11, -0.16]) {
    s.noseScrunch.groove(wavy(rng, [-0.06, y], [0.06, y], 0.005, 8), 5, 0.9);
  }
  for (const y of [-0.12, -0.18, -0.24]) {
    s.noseScrunch.mirrored(wavy(rng, [0.06, y], [0.15, y + 0.05], 0.004, 6), 4.5, 0.8);
  }

  // Chin: the pebbled "golf ball" texture of a bunched mentalis.
  for (let k = 0; k < 70; k++) {
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * 0.17;
    s.chin.dimple([r * Math.cos(a), -0.99 + r * 0.6 * Math.sin(a)], rng.range(9, 17), rng.range(0.35, 0.8));
  }
  s.chin.groove(wavy(rng, [-0.16, -0.85], [0.16, -0.85], 0.008), 8, 0.8);

  // Under the eyes: bags and the creases of a tightened lower lid.
  for (const [dy, half, depth] of [
    [-0.2, 0.13, 1],
    [-0.245, 0.15, 0.7],
    [-0.285, 0.13, 0.45],
  ]) {
    const pts: Pt[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = -1 + (2 * i) / 16;
      pts.push([0.3 + half * t, dy + 0.03 * t * t]);
    }
    s.underEye.mirrored(pts, 5, depth);
  }

  // Age: fine lines everywhere a face creases, always present at high skin age.
  for (let k = 0; k < 14; k++) {
    // Vertical lip lines.
    const x = -0.24 + (0.48 * k) / 13 + rng.range(-0.008, 0.008);
    s.age.groove([[x, -0.57 + rng.range(-0.01, 0.01)], [x * 1.04, -0.5]], 3, 0.7);
    s.age.groove([[x, -0.75], [x * 1.04, -0.81 + rng.range(-0.01, 0.01)]], 3, 0.6);
  }
  for (let k = 0; k < 110; k++) {
    // Short, loosely horizontal cross-hatching over cheeks, temples and jowls.
    const x = rng.range(0.12, 0.58);
    const y = rng.range(-0.9, 0.2);
    const angle = rng.range(-0.6, 0.6) + (y < -0.5 ? 0.9 : 0);
    const len = rng.range(0.03, 0.09);
    s.age.mirrored(wavy(rng, [x, y], [x + len * Math.cos(angle), y - len * Math.sin(angle)], 0.004, 5), 2.6, rng.range(0.15, 0.4));
  }
  s.age.mirrored(fold, 7, 0.6);
  s.age.mirrored([[0.3, -0.7], [0.32, -0.8], [0.31, -0.92]], 6, 0.7);

  return s;
}

function pack(sheets: Sheet[]): THREE.DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4);
  sheets.forEach((sheet, channel) => {
    const src = sheet.heights();
    // Canvas rows run top-down; texture rows run bottom-up.
    for (let y = 0; y < SIZE; y++) {
      const from = (SIZE - 1 - y) * SIZE * 4;
      const to = y * SIZE * 4;
      for (let x = 0; x < SIZE; x++) data[to + x * 4 + channel] = src[from + x * 4];
    }
  });
  const texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export interface WrinkleTextures {
  a: THREE.DataTexture;
  b: THREE.DataTexture;
}

export function createWrinkleTextures(): WrinkleTextures {
  const s = drawPatterns();
  const ordered = WRINKLE_CHANNELS.map((name) => s[name]);
  return { a: pack(ordered.slice(0, 4)), b: pack(ordered.slice(4, 8)) };
}
