/**
 * Bakes each Action Unit channel into a sparse list of per-vertex displacements for the
 * current identity. Per frame the skin is then just rest + sum(activation * delta), which
 * touches only the vertices each AU actually moves. Pure math.
 */
import { AU_CHANNELS, type AuField, type Landmark } from '../expression/aus';
import { frontSurface, type SkullShape, type Vec3 } from './headShape';

export interface AuAnchors {
  skull: SkullShape;
  /** Mouth corner x and lip-line y, in canonical space. */
  mouthHalfWidth: number;
  mouthY: number;
  /** Eye centre in canonical front coordinates (x is 0 for a cyclops). */
  eyeX: number;
  eyeY: number;
  browY: number;
  /** Vertical shift of the nose relative to the default face. */
  noseDy: number;
}

export interface SparseDelta {
  indices: Uint32Array;
  /** xyz per listed vertex, for activation = 1. */
  deltas: Float32Array;
}

function resolve(at: Landmark, a: AuAnchors, side: number): Vec3 {
  let x: number;
  let y: number;
  if ('mouth' in at) {
    x = at.mouth[0] * a.mouthHalfWidth;
    y = a.mouthY + at.mouth[1];
  } else if ('eye' in at) {
    x = a.eyeX + at.eye[0];
    y = a.eyeY + at.eye[1];
  } else if ('brow' in at) {
    x = at.brow[0];
    y = a.browY + at.brow[1];
  } else if ('nose' in at) {
    x = at.nose[0];
    y = at.nose[1] + a.noseDy;
  } else {
    x = at.face[0];
    y = at.face[1];
  }
  const p = frontSurface(x, y, a.skull);
  return [p[0] * side, p[1], p[2]];
}

/**
 * @param canon      canonical position per vertex (before identity deformers)
 * @param lowerness  per vertex 0..1: 0 on the upper lip side of the slit, 1 on the lower (jaw weight)
 * @param scale      per-vertex multiplier applied to every delta (head scale)
 */
export function buildAuDeltas(
  canon: Float32Array,
  lowerness: Float32Array,
  scale: Float32Array,
  anchors: AuAnchors,
): SparseDelta[] {
  return AU_CHANNELS.map((_, index) => bakeAuChannel(index, canon, lowerness, scale, anchors));
}

/**
 * Bake a single channel. The head bakes channels lazily, the first time each one is
 * actually used, so dragging an identity slider on a calm face costs nothing here.
 */
export function bakeAuChannel(
  channelIndex: number,
  canon: Float32Array,
  lowerness: Float32Array,
  scale: Float32Array,
  anchors: AuAnchors,
): SparseDelta {
  const n = lowerness.length;
  const acc = new Float32Array(n * 3);
  const touched = new Uint8Array(n);
  const channel = AU_CHANNELS[channelIndex];
  {
    let count = 0;

    const apply = (field: AuField, side: number) => {
      const c = resolve(field.at, anchors, side);
      const ix = 1 / (field.sigma[0] * field.sigma[0]);
      const iy = 1 / (field.sigma[1] * field.sigma[1]);
      const iz = 1 / (field.sigma[2] * field.sigma[2]);
      for (let i = 0; i < n; i++) {
        const ex = canon[i * 3] - c[0];
        const ey = canon[i * 3 + 1] - c[1];
        const ez = canon[i * 3 + 2] - c[2];
        const e = ex * ex * ix + ey * ey * iy + ez * ez * iz;
        if (e > 9) continue;
        let w = Math.exp(-e);
        if (field.layer === 'upper') w *= 1 - lowerness[i];
        else if (field.layer === 'lower') w *= lowerness[i];
        // Zero at the centre line, full strength a little way into the field's own side.
        if (field.ownSide) w *= Math.min(1, Math.max(0, (canon[i * 3] * side) / 0.05));
        if (w < 1e-4) continue;
        if (field.move) {
          acc[i * 3] += field.move[0] * side * w;
          acc[i * 3 + 1] += field.move[1] * w;
          acc[i * 3 + 2] += field.move[2] * w;
        }
        if (field.squeeze) {
          acc[i * 3] -= field.squeeze[0] * ex * w;
          acc[i * 3 + 1] -= field.squeeze[1] * ey * w;
        }
        if (!touched[i]) {
          touched[i] = 1;
          count++;
        }
      }
    };

    for (const field of channel.def.fields) {
      if (channel.side !== 0) apply(field, channel.side);
      else {
        apply(field, 1);
        if (field.mirror) apply(field, -1);
      }
    }

    const indices = new Uint32Array(count);
    const deltas = new Float32Array(count * 3);
    let k = 0;
    for (let i = 0; i < n; i++) {
      if (!touched[i]) continue;
      indices[k] = i;
      deltas[k * 3] = acc[i * 3] * scale[i];
      deltas[k * 3 + 1] = acc[i * 3 + 1] * scale[i];
      deltas[k * 3 + 2] = acc[i * 3 + 2] * scale[i];
      k++;
    }
    return { indices, deltas };
  }
}

/** out = rest + sum(activation[c] * delta[c]). */
export function applyAuDeltas(
  rest: Float32Array,
  channels: ReadonlyArray<SparseDelta | null>,
  activations: ArrayLike<number>,
  out: Float32Array,
): void {
  out.set(rest);
  for (let c = 0; c < channels.length; c++) {
    const a = activations[c];
    if (!a) continue;
    const channel = channels[c];
    if (!channel) continue;
    const { indices, deltas } = channel;
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k] * 3;
      out[i] += a * deltas[k * 3];
      out[i + 1] += a * deltas[k * 3 + 1];
      out[i + 2] += a * deltas[k * 3 + 2];
    }
  }
}
