/**
 * Quality levels and the automatic step-down logic. Pure: the app feeds it frame times
 * and applies whatever level it reports.
 */
export interface QualityLevel {
  id: string;
  label: string;
  /** Head mesh resolution (segments per cube edge). */
  segments: number;
  /** Upper bound on device pixel ratio. */
  pixelRatio: number;
  shadows: boolean;
}

/** Ordered cheapest first. */
export const QUALITY_LEVELS: readonly QualityLevel[] = [
  { id: 'low', label: 'Low', segments: 40, pixelRatio: 1, shadows: false },
  { id: 'medium', label: 'Medium', segments: 56, pixelRatio: 1.5, shadows: false },
  { id: 'high', label: 'High', segments: 72, pixelRatio: 2, shadows: true },
  { id: 'ultra', label: 'Ultra', segments: 96, pixelRatio: 2, shadows: true },
];

export const QUALITY_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'auto', label: 'Auto' },
  ...QUALITY_LEVELS.map((l) => ({ id: l.id, label: l.label })),
];

export const isQualityId = (id: unknown): id is string =>
  typeof id === 'string' && QUALITY_OPTIONS.some((o) => o.id === id);

export const levelById = (id: string): QualityLevel => QUALITY_LEVELS.find((l) => l.id === id) ?? QUALITY_LEVELS[2];

/** Where "Auto" starts: phones begin lower, because a slow first impression is the worst one. */
export const autoStartLevel = (touchDevice: boolean): QualityLevel => levelById(touchDevice ? 'medium' : 'high');

export interface AutoQualityOptions {
  /** Frame time we are trying to stay under, in milliseconds. */
  budgetMs: number;
  /** How many consecutive animated frames to average before judging. */
  window?: number;
}

/**
 * Watches frame times while the face is animating and steps quality down when the average
 * stays over budget. It never steps back up by itself: a level that was too slow once will
 * be too slow again, and flipping between levels is worse than either.
 */
export class AutoQuality {
  private samples: number[] = [];
  private index: number;
  private readonly window: number;

  constructor(
    start: QualityLevel,
    private options: AutoQualityOptions,
  ) {
    this.index = Math.max(0, QUALITY_LEVELS.findIndex((l) => l.id === start.id));
    this.window = options.window ?? 45;
  }

  get level(): QualityLevel {
    return QUALITY_LEVELS[this.index];
  }

  /** Average of the frames collected so far, or 0. */
  get averageMs(): number {
    return this.samples.length ? this.samples.reduce((a, b) => a + b, 0) / this.samples.length : 0;
  }

  /** Forget collected frames (call when animation stops, or after any quality change). */
  reset(): void {
    this.samples.length = 0;
  }

  /**
   * Record one frame of continuous animation. Returns the new level if quality should
   * drop now, otherwise null.
   */
  sample(frameMs: number): QualityLevel | null {
    // A stall (tab switch, GC pause, shader compile) is not evidence about steady speed.
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 250) return null;
    this.samples.push(frameMs);
    if (this.samples.length < this.window) return null;
    const average = this.averageMs;
    this.samples.length = 0;
    if (average > this.options.budgetMs && this.index > 0) {
      this.index--;
      return this.level;
    }
    return null;
  }
}
