/**
 * "Alive" mode: an idle layer of blinks, breathing, eye saccades, micro-expressions and
 * slow head drift, added on top of whatever expression is showing.
 *
 * Driven by a seeded RNG and explicit time steps, so it is deterministic and testable.
 */
import { createRng, type Rng } from '../random/rng';
import type { ParamValues } from '../state/schema';

export interface AliveFrame {
  /** Added to the expression values. */
  values: ParamValues;
  /** Small whole-head motion, radians and head units. */
  head: { pitch: number; yaw: number; roll: number; lift: number };
}

/** AUs that can flicker as a micro-expression (both sides, or one). */
const MICRO_AUS = ['AU1', 'AU2', 'AU4', 'AU6', 'AU7', 'AU10', 'AU12', 'AU14', 'AU15', 'AU17'];
const SIDED = new Set(['AU1', 'AU2', 'AU4', 'AU6', 'AU7', 'AU10', 'AU12', 'AU14', 'AU15']);

const BLINK = { close: 0.07, hold: 0.04, open: 0.13 };
const BLINK_TOTAL = BLINK.close + BLINK.hold + BLINK.open;

/** Lid closure 0..1 at time t into a blink. */
export function blinkCurve(t: number): number {
  if (t < 0 || t >= BLINK_TOTAL) return 0;
  if (t < BLINK.close) return t / BLINK.close;
  if (t < BLINK.close + BLINK.hold) return 1;
  return 1 - (t - BLINK.close - BLINK.hold) / BLINK.open;
}

export class AliveLayer {
  private rng: Rng;
  private time = 0;
  private blinkAt: number;
  private blinkStart = -1;
  private doubleBlink = false;
  private saccadeAt: number;
  private gazeGoal = { x: 0, y: 0 };
  private gaze = { x: 0, y: 0 };
  private microAt: number;
  private micro: { ids: string[]; start: number; length: number; amount: number } | null = null;

  constructor(seed: string | number = 'alive') {
    this.rng = createRng(seed);
    this.blinkAt = this.rng.range(1, 3);
    this.saccadeAt = this.rng.range(0.4, 1.5);
    this.microAt = this.rng.range(2, 5);
  }

  step(dt: number): AliveFrame {
    const rng = this.rng;
    this.time += Math.max(0, dt);
    const t = this.time;
    const values: ParamValues = {};

    // Blinks: every 2-6 seconds, sometimes two in quick succession.
    if (this.blinkStart < 0 && t >= this.blinkAt) {
      this.blinkStart = t;
      this.doubleBlink = rng.chance(0.15);
    }
    if (this.blinkStart >= 0) {
      const into = t - this.blinkStart;
      if (into >= BLINK_TOTAL) {
        this.blinkStart = -1;
        this.blinkAt = this.doubleBlink ? t + 0.12 : t + rng.range(2, 6);
        this.doubleBlink = false;
      } else {
        const closed = blinkCurve(into);
        values.blinkL = closed;
        values.blinkR = closed;
      }
    }

    // Saccades: the eyes hop to a new point, hold, and usually come home again.
    if (t >= this.saccadeAt) {
      const home = rng.chance(0.45);
      this.gazeGoal = home ? { x: 0, y: 0 } : { x: rng.range(-0.3, 0.3), y: rng.range(-0.16, 0.2) };
      this.saccadeAt = t + rng.range(0.5, 2.6);
    }
    // Eye movements are fast but not instantaneous.
    const k = 1 - Math.exp(-dt * 38);
    this.gaze.x += (this.gazeGoal.x - this.gaze.x) * k;
    this.gaze.y += (this.gazeGoal.y - this.gaze.y) * k;
    values.gazeX = this.gaze.x;
    values.gazeY = this.gaze.y;

    // Micro-expressions: a brief, faint twitch of one Action Unit.
    if (!this.micro && t >= this.microAt) {
      const au = rng.pick(MICRO_AUS);
      const ids = !SIDED.has(au) ? [au] : rng.chance(0.5) ? [`${au}L`, `${au}R`] : [rng.chance(0.5) ? `${au}L` : `${au}R`];
      this.micro = { ids, start: t, length: rng.range(0.5, 1.4), amount: rng.range(0.1, 0.28) };
    }
    if (this.micro) {
      const phase = (t - this.micro.start) / this.micro.length;
      if (phase >= 1) {
        this.micro = null;
        this.microAt = t + rng.range(2.5, 7);
      } else {
        const envelope = Math.sin(phase * Math.PI) ** 2;
        for (const id of this.micro.ids) values[id] = this.micro.amount * envelope;
      }
    }

    // Breathing (a 4-second cycle) and slow drift of the whole head.
    const breath = Math.sin((t * Math.PI * 2) / 4.2);
    values.AU25 = (values.AU25 ?? 0) + 0.03 * (breath + 1);
    return {
      values,
      head: {
        pitch: 0.008 * breath + 0.016 * Math.sin(t * 0.37 + 1.3),
        yaw: 0.03 * Math.sin(t * 0.23) + 0.012 * Math.sin(t * 0.71 + 0.5),
        roll: 0.012 * Math.sin(t * 0.31 + 2.1),
        lift: 0.007 * breath,
      },
    };
  }
}
