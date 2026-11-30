/**
 * Control panel. Folders and sliders are generated from the parameter schema, so adding
 * a parameter to the schema is all it takes for it to appear here.
 */
import { Pane, type FolderApi } from 'tweakpane';
import { VIEWS, type ViewName } from '../camera/views';
import { BASE_EMOTIONS } from '../expression/emotions.base';
import { NUANCED_EMOTIONS } from '../expression/emotions.nuanced';
import { EMOTION_LIMITS, blendAfterBaseChange, type EmotionState } from '../state/emotionState';
import { GROUPS, POSE_GROUPS } from '../state/schema';
import type { ParamStore } from '../state/store';

export interface PaneActions {
  setView(name: ViewName): void;
  /** Called after any emotion setting changes. */
  emotionChanged(): void;
}

export interface ControlPanel {
  pane: Pane;
  /** Folders by name, so later phases can add their own sections. */
  folders: { identity: FolderApi; expression: FolderApi; camera: FolderApi };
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

  const camera = pane.addFolder({ title: 'Camera', expanded: false });
  for (const [name, preset] of Object.entries(VIEWS)) {
    camera.addButton({ title: preset.label }).on('click', () => actions.setView(name as ViewName));
  }
  camera.addButton({ title: 'Reset view' }).on('click', () => actions.setView('front'));

  return { pane, folders: { identity, expression, camera } };
}
