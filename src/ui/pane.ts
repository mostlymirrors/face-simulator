/**
 * Control panel. Folders and sliders are generated from the parameter schema, so adding
 * a parameter to the schema is all it takes for it to appear here.
 */
import { Pane, type FolderApi } from 'tweakpane';
import { VIEWS, type ViewName } from '../camera/views';
import { GROUPS, POSE_GROUPS } from '../state/schema';
import type { ParamStore } from '../state/store';

export interface PaneActions {
  setView(name: ViewName): void;
}

export interface ControlPanel {
  pane: Pane;
  /** Folders by name, so later phases can add their own sections. */
  folders: { identity: FolderApi; expression: FolderApi; camera: FolderApi };
}

/**
 * One sub-folder per group, one slider per parameter, a reset button per group.
 * Sliders write straight into store.values; touch() clamps and notifies. Changes that come
 * from anywhere else (reset, presets, randomizer) refresh the sliders instead.
 */
function addParamFolders(
  pane: Pane,
  parent: FolderApi,
  store: ParamStore,
  groups: ReadonlyArray<{ id: string; label: string }>,
): void {
  let fromUi = false;
  let refreshing = false;
  store.onChange(() => {
    if (fromUi || refreshing) return;
    refreshing = true;
    pane.refresh();
    refreshing = false;
  });

  for (const group of groups) {
    const folder = parent.addFolder({ title: group.label, expanded: false });
    for (const def of store.defs) {
      if (def.group !== group.id) continue;
      folder
        .addBinding(store.values, def.id, { label: def.label, min: def.min, max: def.max, step: def.step })
        .on('change', () => {
          if (refreshing) return;
          fromUi = true;
          store.touch(def.id);
          fromUi = false;
        });
    }
    folder.addButton({ title: `Reset ${group.label.toLowerCase()}` }).on('click', () => store.reset(group.id));
  }
}

export function createControlPanel(
  container: HTMLElement,
  store: ParamStore,
  poseStore: ParamStore,
  actions: PaneActions,
): ControlPanel {
  const pane = new Pane({ container, title: 'Face Simulator' });

  const identity = pane.addFolder({ title: 'Identity', expanded: true });
  addParamFolders(pane, identity, store, GROUPS);
  identity.addButton({ title: 'Reset all identity' }).on('click', () => store.reset());

  const expression = pane.addFolder({ title: 'Expression', expanded: true });
  addParamFolders(pane, expression, poseStore, POSE_GROUPS);
  expression.addButton({ title: 'Reset expression' }).on('click', () => poseStore.reset());

  const camera = pane.addFolder({ title: 'Camera', expanded: false });
  for (const [name, preset] of Object.entries(VIEWS)) {
    camera.addButton({ title: preset.label }).on('click', () => actions.setView(name as ViewName));
  }
  camera.addButton({ title: 'Reset view' }).on('click', () => actions.setView('front'));

  return { pane, folders: { identity, expression, camera } };
}
