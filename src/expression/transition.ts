/**
 * Smooth transitions between expression targets: every value eases towards its target
 * exponentially, so changing the target mid-move never jumps. Pure (no clock of its own).
 */
import type { ParamValues } from '../state/schema';

const SETTLED = 1e-3;

export class ExpressionAnimator {
  readonly current: ParamValues = {};
  private target: ParamValues = {};

  constructor(ids: readonly string[]) {
    for (const id of ids) {
      this.current[id] = 0;
      this.target[id] = 0;
    }
  }

  setTarget(target: ParamValues): void {
    for (const id of Object.keys(this.current)) this.target[id] = target[id] ?? 0;
  }

  /** Jump straight to the target. */
  snap(): void {
    for (const id of Object.keys(this.current)) this.current[id] = this.target[id];
  }

  get moving(): boolean {
    for (const id of Object.keys(this.current)) {
      if (Math.abs(this.target[id] - this.current[id]) > 0) return true;
    }
    return false;
  }

  /**
   * Advance by `dt` seconds. `speed` is the easing rate in 1/s: after 1/speed seconds
   * about 63% of the remaining distance has been covered. Returns true while moving.
   */
  step(dt: number, speed: number): boolean {
    const k = speed <= 0 ? 0 : 1 - Math.exp(-speed * Math.max(0, dt));
    let moving = false;
    for (const id of Object.keys(this.current)) {
      const gap = this.target[id] - this.current[id];
      if (gap === 0) continue;
      if (Math.abs(gap) < SETTLED) this.current[id] = this.target[id];
      else {
        this.current[id] += gap * k;
        moving = true;
      }
    }
    return moving;
  }
}
