/**
 * `window.__face`: the small automation surface used by `npm run snap` (scripts/snap.mjs).
 *
 * Every action returns `true` when it was applied and `false` when the feature does not
 * exist yet, so the snapshot script can label those shots as placeholders instead of
 * silently producing identical images.
 */
export interface TestHooks {
  setView(name: string): boolean;
  renderNow(): void;
  info(): Record<string, unknown>;
  setParams?(params: Record<string, number>): boolean;
  setEmotion?(base: string, intensity: number, exaggeration: number, nuanced?: string, blend?: number): boolean;
  randomize?(kind: string, seed: string): boolean;
  randomExpression?(seed: string): boolean;
  shareQuery?(): string;
  setRender?(settings: RenderSettingsInput): boolean;
  hideUi?(hidden: boolean): boolean;
  sheet?(state: string): boolean;
  bench?(): Record<string, number>;
  savePreset?(name: string): boolean;
  loadPreset?(name: string): boolean;
  deletePreset?(name: string): boolean;
  exportJson?(): string;
  importJson?(text: string): boolean;
  screenshotDataUrl?(): string;
  reset?(): boolean;
  focus?(part: string, yaw: number, pitch: number): boolean;
  alive?(seconds: number, untilBlink: boolean): boolean;
}

export interface RenderSettingsInput {
  lighting?: string;
  quality?: string;
  shadows?: boolean;
  subsurface?: number;
}

export interface FaceTestApi {
  ready: true;
  setView(name: string): boolean;
  setParams(params: Record<string, number>): boolean;
  setEmotion(base: string, intensity: number, exaggeration: number, nuanced?: string, blend?: number): boolean;
  /** kind: 'human', 'humanoid' (archetype chosen by the seed), or a specific archetype id. */
  randomize(kind: string, seed: string): boolean;
  randomExpression(seed: string): boolean;
  /** The shareable query string for the current face. */
  shareQuery(): string;
  setRender(settings: RenderSettingsInput): boolean;
  hideUi(hidden: boolean): boolean;
  /** Mobile sheet: 'peek' | 'half' | 'tall'. */
  sheet(state: string): boolean;
  /** CPU cost of one expression update and one identity rebuild, in ms. */
  bench(): Record<string, number>;
  savePreset(name: string): boolean;
  loadPreset(name: string): boolean;
  deletePreset(name: string): boolean;
  /** The JSON document Export would write. */
  exportJson(): string;
  importJson(text: string): boolean;
  /** The canvas as a PNG data URL, exactly as the screenshot button captures it. */
  screenshotDataUrl(): string;
  reset(): boolean;
  /** Close-up of 'eyes' or 'mouth' from the given angles (radians). */
  focus(part: string, yaw?: number, pitch?: number): boolean;
  /**
   * Alive mode is frozen during snapshots; this advances it deterministically by a number
   * of seconds (optionally on to the next fully closed blink) and holds that frame.
   */
  alive(seconds: number, untilBlink?: boolean): boolean;
  /** Resolves after the current state has definitely been drawn. */
  settle(): Promise<void>;
  info(): Record<string, unknown>;
}

declare global {
  interface Window {
    __face?: FaceTestApi;
  }
}

export function installTestApi(hooks: TestHooks): void {
  window.__face = {
    ready: true,
    setView: (name) => hooks.setView(name),
    setParams: (params) => hooks.setParams?.(params) ?? false,
    setEmotion: (base, intensity, exaggeration, nuanced, blend) =>
      hooks.setEmotion?.(base, intensity, exaggeration, nuanced, blend) ?? false,
    randomize: (kind, seed) => hooks.randomize?.(kind, seed) ?? false,
    randomExpression: (seed) => hooks.randomExpression?.(seed) ?? false,
    shareQuery: () => hooks.shareQuery?.() ?? '',
    setRender: (settings) => hooks.setRender?.(settings) ?? false,
    hideUi: (hidden) => hooks.hideUi?.(hidden) ?? false,
    sheet: (state) => hooks.sheet?.(state) ?? false,
    bench: () => hooks.bench?.() ?? {},
    savePreset: (name) => hooks.savePreset?.(name) ?? false,
    loadPreset: (name) => hooks.loadPreset?.(name) ?? false,
    deletePreset: (name) => hooks.deletePreset?.(name) ?? false,
    exportJson: () => hooks.exportJson?.() ?? '',
    importJson: (text) => hooks.importJson?.(text) ?? false,
    screenshotDataUrl: () => hooks.screenshotDataUrl?.() ?? '',
    reset: () => hooks.reset?.() ?? false,
    focus: (part, yaw = 0, pitch = 0) => hooks.focus?.(part, yaw, pitch) ?? false,
    alive: (seconds, untilBlink = false) => hooks.alive?.(seconds, untilBlink) ?? false,
    settle: () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          hooks.renderNow();
          requestAnimationFrame(() => resolve());
        });
      }),
    info: () => hooks.info(),
  };
}
