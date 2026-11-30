/**
 * Saving faces: a JSON document format (used for export / import and for presets) and a
 * preset store on top of localStorage.
 *
 * Everything read back is treated as untrusted, exactly like a URL: unknown keys are
 * dropped, values clamped, and a broken or unavailable localStorage never throws.
 */
import { isLightingId } from '../render/lightingIds';
import { isFaceKind } from '../random/randomize';
import { sanitizeValues } from './clamp';
import { sanitizeEmotion } from './emotionState';
import { IDENTITY_PARAMS, POSE_PARAMS } from './schema';
import { cleanSeed, type AppState } from './urlState';

export const FILE_APP = 'face-simulator';
export const FILE_VERSION = 1;
/** Imported files larger than this are rejected before parsing. */
export const MAX_IMPORT_BYTES = 256 * 1024;
const STORAGE_KEY = 'face-simulator.presets.v1';
const MAX_NAME_LENGTH = 60;
const MAX_PRESETS = 200;

/** The exported document. Complete (every slider written out) so files stay readable. */
export interface FaceFile {
  app: typeof FILE_APP;
  version: number;
  seed: string;
  kind: string;
  identity: Record<string, number>;
  pose: Record<string, number>;
  emotion: AppState['emotion'];
  lighting: string;
}

export function serializeState(state: AppState): FaceFile {
  return {
    app: FILE_APP,
    version: FILE_VERSION,
    seed: state.seed,
    kind: state.kind,
    identity: { ...state.identity },
    pose: { ...state.pose },
    emotion: { ...state.emotion },
    lighting: state.lighting ?? 'studio',
  };
}

/** Build a valid state from anything. Returns null only if it is not a face document at all. */
export function parseState(input: unknown): AppState | null {
  if (typeof input !== 'object' || input === null) return null;
  const src = input as Record<string, unknown>;
  if (src.app !== FILE_APP) return null;
  const seed = cleanSeed(src.seed);
  const kind = typeof src.kind === 'string' && seed !== '' && isFaceKind(src.kind) ? src.kind : '';
  return {
    seed: kind ? seed : '',
    kind,
    identity: sanitizeValues(IDENTITY_PARAMS, src.identity),
    pose: sanitizeValues(POSE_PARAMS, src.pose),
    emotion: sanitizeEmotion(src.emotion),
    lighting: isLightingId(src.lighting) ? src.lighting : 'studio',
  };
}

export type ImportResult = { ok: true; state: AppState } | { ok: false; reason: string };

/** Parse the text of an imported file. Never throws. */
export function importText(text: string): ImportResult {
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, reason: 'That file is too large to be a face.' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'That file is not valid JSON.' };
  }
  const state = parseState(parsed);
  return state ? { ok: true, state } : { ok: false, reason: 'That JSON was not exported from Face Simulator.' };
}

export const exportText = (state: AppState): string => JSON.stringify(serializeState(state), null, 2);

/** Trimmed, length-limited preset name; '' if nothing usable is left. */
export const cleanPresetName = (name: unknown): string =>
  typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH) : '';

/** The part of the Storage interface this module needs (lets tests pass a fake). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface PresetStore {
  /** Preset names, alphabetical. */
  names(): string[];
  /** Returns false if the name is empty or storage refused the write. */
  save(name: string, state: AppState): boolean;
  load(name: string): AppState | null;
  remove(name: string): boolean;
  /** False when storage could not be read or written (private mode, quota, disabled). */
  readonly available: boolean;
}

export function createPresetStore(getStorage: () => StorageLike | undefined): PresetStore {
  let available = true;

  /** All presets as stored. Any failure reads as "no presets". */
  const readAll = (): Record<string, unknown> => {
    try {
      const raw = getStorage()?.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed: unknown = JSON.parse(raw);
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
    } catch {
      available = false;
      return {};
    }
  };

  const writeAll = (all: Record<string, unknown>): boolean => {
    try {
      const storage = getStorage();
      if (!storage) {
        available = false;
        return false;
      }
      storage.setItem(STORAGE_KEY, JSON.stringify(all));
      available = true;
      return true;
    } catch {
      // Quota exceeded, storage disabled, private browsing...
      available = false;
      return false;
    }
  };

  return {
    get available() {
      return available;
    },
    names() {
      return Object.keys(readAll())
        .filter((name) => cleanPresetName(name) === name && name !== '')
        .sort((a, b) => a.localeCompare(b));
    },
    save(name, state) {
      const clean = cleanPresetName(name);
      if (clean === '') return false;
      const all = readAll();
      if (!(clean in all) && Object.keys(all).length >= MAX_PRESETS) return false;
      // Own-property assignment on a plain object parsed from JSON; names like "__proto__"
      // are stored as ordinary keys by defineProperty.
      Object.defineProperty(all, clean, { value: serializeState(state), enumerable: true, writable: true, configurable: true });
      return writeAll(all);
    },
    load(name) {
      const all = readAll();
      return Object.prototype.hasOwnProperty.call(all, name) ? parseState(all[name]) : null;
    },
    remove(name) {
      const all = readAll();
      if (!Object.prototype.hasOwnProperty.call(all, name)) return false;
      delete all[name];
      return writeAll(all);
    },
  };
}

/** The browser's localStorage, or undefined where even touching it throws. */
export function browserStorage(): StorageLike | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
