/**
 * Control panel. Folders and sliders are generated from the parameter schema, so adding
 * a parameter to the schema is all it takes for it to appear here.
 */
import { Pane, type FolderApi } from 'tweakpane';
import { VIEWS, type ViewName } from '../camera/views';
import { BASE_EMOTIONS } from '../expression/emotions.base';
import { NUANCED_EMOTIONS } from '../expression/emotions.nuanced';
import { HUMANOID_KINDS } from '../random/archetypes';
import { LIGHTING_PRESETS } from '../render/lighting';
import { QUALITY_OPTIONS } from '../render/quality';
import { EMOTION_LIMITS, blendAfterBaseChange, type EmotionState } from '../state/emotionState';
import { GROUPS, POSE_GROUPS } from '../state/schema';
import type { ParamStore } from '../state/store';

/** State the Randomizer panel is bound to. */
export interface RandomizerUi {
  /** Seed of the current generated face ('' if it was not generated). */
  seed: string;
  /** What the seed was used to generate: 'human', an archetype id, 'chaos', or ''. */
  kind: string;
  /** Archetype for "Random humanoid": 'any' or a specific id. */
  humanoid: string;
  /** Locked groups by id (identity group ids, plus 'expression'). */
  locks: Record<string, boolean>;
}

/** State the Lighting & Render panel is bound to. */
export interface RenderUi {
  lighting: string;
  /** 'auto' or a quality level id. */
  quality: string;
  shadows: boolean;
  /** 0..1 fake subsurface warmth. */
  subsurface: number;
  /** Read-only: measured frames per second while the face is animating. */
  fps: number;
  /** Read-only: the quality level actually in use (matters when quality is 'auto'). */
  active: string;
}

export interface PaneActions {
  presetNames(): string[];
  savePreset(): void;
  loadPreset(): void;
  deletePreset(): void;
  exportJson(): void;
  importJson(): void;
  screenshot(): void;
  renderSettingsChanged(): void;
  randomHuman(): void;
  randomHumanoid(): void;
  randomExpression(): void;
  mutate(): void;
  /** The seed box was edited by hand. */
  seedEdited(): void;
  /** Resolves true if the link reached the clipboard. */
  copyShareLink(): Promise<boolean>;
  setView(name: ViewName): void;
  /** Called after any emotion setting changes. */
  emotionChanged(): void;
}

export interface ControlPanel {
  pane: Pane;
  /** Folders by name, so later phases can add their own sections. */
  folders: { identity: FolderApi; expression: FolderApi; camera: FolderApi };
  /** Rebuild the saved-presets dropdown after the list changed. */
  refreshPresets(): void;
}

/** State the Presets & Export panel is bound to. */
export interface PresetsUi {
  /** Name typed for the next save. */
  name: string;
  /** Preset chosen in the dropdown. */
  selected: string;
  /** Read-only: the result of the last action ("Saved", "Storage unavailable", ...). */
  status: string;
}

/** "AU12L" <-> "AU12R", "blinkL" <-> "blinkR"; null for anything without a twin. */
export function mirrorId(id: string): string | null {
  const match = /^(.*)([LR])$/.exec(id);
  if (!match) return null;
  return match[1] + (match[2] === 'L' ? 'R' : 'L');
}

/**
 * Binds a store's parameters into folders. Sliders write straight into store.values;
 * touch() clamps and notifies. Changes that come from anywhere else (reset, presets,
 * randomizer) refresh the sliders instead.
 */
class StoreBinder {
  private fromUi = false;
  private refreshing = false;
  /** When set, moving one side of a left/right pair moves the other with it. */
  mirror: (() => boolean) | null = null;

  constructor(
    private pane: Pane,
    private store: ParamStore,
  ) {
    store.onChange(() => {
      if (this.fromUi || this.refreshing) return;
      this.refresh();
    });
  }

  private refresh(): void {
    this.refreshing = true;
    this.pane.refresh();
    this.refreshing = false;
  }

  /** One slider per parameter of the given group. */
  addParams(parent: FolderApi, groupId: string): void {
    for (const def of this.store.defs) {
      if (def.group !== groupId) continue;
      parent
        .addBinding(this.store.values, def.id, { label: def.label, min: def.min, max: def.max, step: def.step })
        .on('change', () => {
          if (this.refreshing) return;
          this.fromUi = true;
          this.store.touch(def.id);
          const twin = this.mirror?.() ? mirrorId(def.id) : null;
          const mirrored = twin !== null && this.store.has(twin) && this.store.set(twin, this.store.get(def.id));
          this.fromUi = false;
          if (mirrored) this.refresh();
        });
    }
  }

  /** One collapsed sub-folder per group, each with its own reset button. */
  addGroups(parent: FolderApi, groups: ReadonlyArray<{ id: string; label: string }>): void {
    for (const group of groups) {
      const folder = parent.addFolder({ title: group.label, expanded: false });
      this.addParams(folder, group.id);
      folder.addButton({ title: `Reset ${group.label.toLowerCase()}` }).on('click', () => this.store.reset(group.id));
    }
  }
}

export function createControlPanel(
  container: HTMLElement,
  store: ParamStore,
  poseStore: ParamStore,
  emotion: EmotionState,
  randomizer: RandomizerUi,
  render: RenderUi,
  presets: PresetsUi,
  actions: PaneActions,
): ControlPanel {
  const pane = new Pane({ container, title: 'Face Simulator' });

  const identity = pane.addFolder({ title: 'Identity', expanded: false });
  new StoreBinder(pane, store).addGroups(identity, GROUPS);
  identity.addButton({ title: 'Reset all identity' }).on('click', () => store.reset());

  const expression = pane.addFolder({ title: 'Expression', expanded: true });

  // Emotion presets. The AU sliders further down are offsets on top of these.
  const emotionFolder = expression.addFolder({ title: 'Emotion', expanded: true });
  const asOptions = (list: ReadonlyArray<{ id: string; label: string }>) =>
    Object.fromEntries(list.map((e) => [e.label, e.id]));
  const changed = () => actions.emotionChanged();
  emotionFolder.addBinding(emotion, 'base', { label: 'Base emotion', options: asOptions(BASE_EMOTIONS) }).on('change', () => {
    const blend = blendAfterBaseChange(emotion);
    if (blend !== emotion.blend) {
      emotion.blend = blend;
      pane.refresh();
    }
    changed();
  });
  emotionFolder.addBinding(emotion, 'nuanced', { label: 'Nuanced', options: asOptions(NUANCED_EMOTIONS) }).on('change', changed);
  emotionFolder.addBinding(emotion, 'intensity', { label: 'Intensity', ...EMOTION_LIMITS.intensity, step: 0.01 }).on('change', changed);
  emotionFolder.addBinding(emotion, 'blend', { label: 'Base / nuanced', ...EMOTION_LIMITS.blend, step: 0.01 }).on('change', changed);
  emotionFolder.addBinding(emotion, 'speed', { label: 'Transition speed', ...EMOTION_LIMITS.speed, step: 0.1 }).on('change', changed);
  emotionFolder.addBinding(emotion, 'alive', { label: 'Alive (idle motion)' }).on('change', changed);

  const options = { mirror: true };
  const binder = new StoreBinder(pane, poseStore);
  binder.mirror = () => options.mirror;
  binder.addParams(expression, 'main');
  expression.addBinding(options, 'mirror', { label: 'Link left + right' });
  binder.addGroups(expression, POSE_GROUPS);
  expression.addButton({ title: 'Reset slider offsets' }).on('click', () => poseStore.reset());

  // Randomizer: every generated face is a seed + a kind, so it can be shared and repeated.
  const random = pane.addFolder({ title: 'Randomizer', expanded: true });
  random.addButton({ title: 'Random human' }).on('click', () => actions.randomHuman());
  random.addButton({ title: 'Random humanoid' }).on('click', () => actions.randomHumanoid());
  random.addBinding(randomizer, 'humanoid', {
    label: 'Humanoid type',
    options: { 'Any (surprise me)': 'any', ...Object.fromEntries(HUMANOID_KINDS.map((k) => [k.label, k.id])) },
  });
  random.addButton({ title: 'Random expression' }).on('click', () => actions.randomExpression());
  random.addButton({ title: 'Mutate (small nudge)' }).on('click', () => actions.mutate());
  random.addBinding(randomizer, 'seed', { label: 'Seed' }).on('change', (event) => {
    // Typing fires on every keystroke; only act once the edit is committed.
    if (event.last) actions.seedEdited();
  });
  const share = random.addButton({ title: 'Copy share link' });
  share.on('click', () => {
    void actions.copyShareLink().then((copied) => {
      share.title = copied ? 'Link copied' : 'Link is in the address bar';
      window.setTimeout(() => (share.title = 'Copy share link'), 1800);
    });
  });
  const locks = random.addFolder({ title: 'Locks (randomizing skips these)', expanded: false });
  for (const group of [...GROUPS, { id: 'expression', label: 'Expression' }]) {
    randomizer.locks[group.id] ??= false;
    locks.addBinding(randomizer.locks, group.id, { label: group.label });
  }

  const camera = pane.addFolder({ title: 'Camera', expanded: false });
  for (const [name, preset] of Object.entries(VIEWS)) {
    camera.addButton({ title: preset.label }).on('click', () => actions.setView(name as ViewName));
  }
  camera.addButton({ title: 'Reset view' }).on('click', () => actions.setView('front'));

  const look = pane.addFolder({ title: 'Lighting & Render', expanded: false });
  const renderChanged = () => actions.renderSettingsChanged();
  look
    .addBinding(render, 'lighting', { label: 'Lighting', options: Object.fromEntries(LIGHTING_PRESETS.map((p) => [p.label, p.id])) })
    .on('change', renderChanged);
  look.addBinding(render, 'subsurface', { label: 'Skin warmth', min: 0, max: 1, step: 0.01 }).on('change', renderChanged);
  look
    .addBinding(render, 'quality', { label: 'Quality', options: Object.fromEntries(QUALITY_OPTIONS.map((q) => [q.label, q.id])) })
    .on('change', renderChanged);
  look.addBinding(render, 'shadows', { label: 'Shadows' }).on('change', renderChanged);
  look.addBinding(render, 'active', { label: 'In use', readonly: true, interval: 500 });
  look.addBinding(render, 'fps', { label: 'Frames / sec', readonly: true, interval: 500, format: (v: number) => v.toFixed(0) });

  // Presets, files and screenshots.
  const files = pane.addFolder({ title: 'Presets & Export', expanded: false });
  files.addBinding(presets, 'name', { label: 'Preset name' });
  files.addButton({ title: 'Save preset' }).on('click', () => actions.savePreset());
  // The dropdown's options change as presets are saved and deleted, and Tweakpane fixes
  // a list's options at creation, so the binding is rebuilt in place each time.
  let savedList: { dispose(): void } | null = null;
  const refreshPresets = () => {
    savedList?.dispose();
    const names = actions.presetNames();
    if (!names.includes(presets.selected)) presets.selected = names[0] ?? '';
    const options = names.length ? Object.fromEntries(names.map((n) => [n, n])) : { '(none saved yet)': '' };
    savedList = files.addBinding(presets, 'selected', { label: 'Saved', options, index: 2 });
  };
  refreshPresets();
  files.addButton({ title: 'Load preset' }).on('click', () => actions.loadPreset());
  files.addButton({ title: 'Delete preset' }).on('click', () => actions.deletePreset());
  files.addButton({ title: 'Export JSON file' }).on('click', () => actions.exportJson());
  files.addButton({ title: 'Import JSON file' }).on('click', () => actions.importJson());
  files.addButton({ title: 'Save PNG screenshot' }).on('click', () => actions.screenshot());
  files.addBinding(presets, 'status', { label: 'Status', readonly: true, interval: 300 });

  return { pane, folders: { identity, expression, camera }, refreshPresets };
}
