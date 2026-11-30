import * as THREE from 'three';
import { HeadCamera } from './camera/controls';
import { VIEWS, isViewName, type ViewName } from './camera/views';
import { Head } from './face/head';
import { createLighting, isLightingId } from './render/lighting';
import { AutoQuality, autoStartLevel, isQualityId, levelById, type QualityLevel } from './render/quality';
import { createRenderer } from './render/renderer';
import { createPlainSkinMaterial, createSkinMaterial } from './render/skinMaterial';
import { AliveLayer, type AliveFrame } from './expression/alive';
import { DRIVABLE_IDS, composeValues, emotionTarget } from './expression/blend';
import { evaluateExpression } from './expression/evaluate';
import { ExpressionAnimator } from './expression/transition';
import { applyLocks, generateIdentity, isFaceKind, mutateIdentity, pickHumanoidKind, randomExpression } from './random/randomize';
import { randomSeedString } from './random/rng';
import { DEFAULT_EMOTION, sanitizeEmotion, type EmotionState } from './state/emotionState';
import { MAX_IMPORT_BYTES, browserStorage, cleanPresetName, createPresetStore, exportText, importText } from './state/presets';
import { cleanSeed, decodeState, encodeState, type AppState } from './state/urlState';
import { downloadText, fileStem, pickTextFile, savePng } from './ui/io';
import { IDENTITY_PARAMS, POSE_PARAMS } from './state/schema';
import { ParamStore } from './state/store';
import { installTestApi } from './testApi';
import { createHideUi } from './ui/hideUi';
import { createMobileSheet, type SheetState } from './ui/mobileSheet';
import { createControlPanel, type PresetsUi, type RandomizerUi, type RenderUi } from './ui/pane';

const query = new URLSearchParams(location.search);
/** Snapshot mode: deterministic, no idle animation, instant camera moves. */
const snapMode = query.has('snap');
const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
const narrowScreen = window.matchMedia('(max-width: 700px)');

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const panelElement = document.getElementById('panel') as HTMLElement;
const sheetElement = document.getElementById('sheet') as HTMLElement;
const renderer = createRenderer(canvas, 2);
const scene = new THREE.Scene();
const lights = createLighting(scene, renderer);

const store = new ParamStore(IDENTITY_PARAMS);
const poseStore = new ParamStore(POSE_PARAMS);

// A shared link (?seed=...&kind=...&params=...) restores the whole face before the first frame.
const initial = decodeState(query);
store.setMany(initial.identity);
poseStore.setMany(initial.pose);
/** Randomizer state: what the current face was generated from, the UI choices, and the locks. */
const randomizer: RandomizerUi = {
  seed: initial.seed,
  kind: initial.kind,
  humanoid: 'any',
  locks: {},
};
const skinMaterial = createSkinMaterial();
const head = new Head(skinMaterial, createPlainSkinMaterial());

/** Lighting / render settings, bound to the Lighting & Render panel. */
const renderUi: RenderUi = {
  lighting: initial.lighting ?? 'studio',
  quality: 'auto',
  shadows: true,
  subsurface: 0.6,
  fps: 0,
  active: '',
};
/** `?q=N` pins the mesh resolution (used by the snapshot script for repeatable images). */
const segmentsOverride = Number(query.get('q')) || 0;
// Phones get a 33 ms budget (30 fps); desktops 19 ms (comfortably 60 fps with headroom).
const autoQuality = new AutoQuality(autoStartLevel(coarsePointer), { budgetMs: coarsePointer ? 33 : 19 });
let level: QualityLevel = renderUi.quality === 'auto' ? autoQuality.level : levelById(renderUi.quality);
let segments = segmentsOverride || level.segments;
head.build(segments, store.values);
scene.add(head.group);

const view = new HeadCamera(canvas);
// A face restored from a share link must be framed exactly as it was when it was made.
view.setFrame(head.data.bounds);

let needsRender = true;
let identityDirty = false;
// Start dirty so the first frame evaluates the expression and sets the wrinkle uniforms.
let poseDirty = true;
let lastTime = performance.now();
let frameCount = 0;
let renderedLastFrame = false;
let lastRenderTime = 0;
let fpsFrames = 0;
let fpsTime = 0;

store.onChange(() => {
  identityDirty = true;
  scheduleUrlUpdate();
});
poseStore.onChange(() => {
  poseDirty = true;
  scheduleUrlUpdate();
});

const emotion: EmotionState = { ...initial.emotion };
const animator = new ExpressionAnimator(DRIVABLE_IDS);
// A shared link opens already in its expression; there is nothing to animate from.
animator.setTarget(emotionTarget(emotion));
animator.snap();

/** The current state as a query string (without the development-only parameters). */
function shareQuery(): string {
  return encodeState({
    seed: randomizer.seed,
    kind: randomizer.kind,
    identity: store.values,
    pose: poseStore.values,
    emotion,
    lighting: renderUi.lighting,
  })
    .toString()
    // These separators are legal in a query string; leaving them readable keeps links short.
    .replace(/%3A/g, ':')
    .replace(/%2C/g, ',')
    .replace(/%7E/g, '~');
}

let urlTimer = 0;
/** Keep the address bar in step with the face, so the URL can be copied at any moment. */
function scheduleUrlUpdate(): void {
  window.clearTimeout(urlTimer);
  urlTimer = window.setTimeout(writeUrl, 250);
}

function writeUrl(): void {
  window.clearTimeout(urlTimer);
  const next = new URLSearchParams(shareQuery());
  // Development switches are not part of the shared state but must survive the rewrite.
  for (const key of ['snap', 'q']) if (query.has(key)) next.set(key, query.get(key) ?? '');
  const text = next.toString();
  history.replaceState(null, '', text ? `?${text}` : location.pathname);
}
const alive = new AliveLayer('alive');
let aliveFrame: AliveFrame | null = null;

/** Re-aim the animator after an emotion setting changed. Snapshot mode skips the animation. */
function emotionChanged(): void {
  animator.setTarget(emotionTarget(emotion));
  if (snapMode) animator.snap();
  if (!emotion.alive && aliveFrame) {
    aliveFrame = null;
    head.group.rotation.set(0, 0, 0);
    head.group.position.y = 0;
  }
  poseDirty = true;
  scheduleUrlUpdate();
}

const lockedGroups = (): Set<string> => new Set(Object.keys(randomizer.locks).filter((g) => randomizer.locks[g]));

/**
 * The seed the app itself last put in the Seed box. Refreshing the panel after a programmatic
 * change makes the box report an edit; only a seed that differs from this one was typed.
 */
let appliedSeed = initial.seed;

/** Generate a face for a seed and kind, leaving locked groups as they are. */
function generateFace(seed: string, kind: string): void {
  appliedSeed = seed;
  randomizer.seed = seed;
  randomizer.kind = kind;
  store.setMany(applyLocks(IDENTITY_PARAMS, store.values, generateIdentity(seed, kind), lockedGroups()));
  scheduleUrlUpdate();
  panel.pane.refresh();
}

function randomFace(family: 'human' | 'humanoid', seed = randomSeedString()): void {
  const kind = family === 'human' ? 'human' : randomizer.humanoid === 'any' ? pickHumanoidKind(seed) : randomizer.humanoid;
  generateFace(seed, kind);
}

function applyRandomExpression(seed = randomSeedString()): void {
  if (randomizer.locks.expression) return;
  const roll = randomExpression(seed);
  Object.assign(emotion, sanitizeEmotion({ ...emotion, base: roll.base, nuanced: roll.nuanced, blend: roll.blend, intensity: roll.intensity }));
  poseStore.setMany(roll.pose);
  emotionChanged();
  panel.pane.refresh();
}

function mutateFace(): void {
  store.setMany(mutateIdentity(store.values, randomSeedString(), lockedGroups()));
  panel.pane.refresh();
}

/** The seed box was edited: rebuild the face that seed stands for. */
function seedEdited(): void {
  const seed = cleanSeed(randomizer.seed);
  // Not typed by the user: the app set this seed itself (random button, preset, import).
  if (seed === appliedSeed) return;
  if (seed === '') {
    appliedSeed = '';
    randomizer.seed = '';
    scheduleUrlUpdate();
    return;
  }
  generateFace(seed, isFaceKind(randomizer.kind) ? randomizer.kind : 'human');
}

async function copyShareLink(): Promise<boolean> {
  writeUrl();
  try {
    await navigator.clipboard.writeText(location.href);
    return true;
  } catch {
    // Clipboard access can be refused; the link is still in the address bar.
    return false;
  }
}

// ---- presets, files, screenshots --------------------------------------------------------

const presetStore = createPresetStore(browserStorage);
const presetsUi: PresetsUi = { name: '', selected: '', status: presetStore.names().length ? '' : 'No presets yet' };

/** Everything that defines the picture, as one value. */
function currentState(): AppState {
  return {
    seed: randomizer.seed,
    kind: randomizer.kind,
    identity: store.snapshot(),
    pose: poseStore.snapshot(),
    emotion: { ...emotion },
    lighting: renderUi.lighting,
  };
}

/** Replace the whole face with a loaded state (preset or imported file). */
function applyState(state: AppState, instant = snapMode): void {
  appliedSeed = state.seed;
  randomizer.seed = state.seed;
  randomizer.kind = state.kind;
  store.setMany(state.identity);
  poseStore.setMany(state.pose);
  Object.assign(emotion, state.emotion);
  renderUi.lighting = state.lighting ?? 'studio';
  renderSettingsChanged();
  emotionChanged();
  if (instant) animator.snap();
  panel.pane.refresh();
}

function savePreset(): boolean {
  const name = cleanPresetName(presetsUi.name);
  if (name === '') {
    presetsUi.status = 'Type a preset name first';
    return false;
  }
  const saved = presetStore.save(name, currentState());
  presetsUi.status = saved ? `Saved "${name}"` : 'Could not save: browser storage is unavailable or full';
  if (saved) {
    presetsUi.selected = name;
    panel.refreshPresets();
  }
  return saved;
}

function loadPreset(): boolean {
  const state = presetsUi.selected ? presetStore.load(presetsUi.selected) : null;
  if (!state) {
    presetsUi.status = presetsUi.selected ? 'That preset could not be read' : 'No preset selected';
    return false;
  }
  applyState(state);
  presetsUi.status = `Loaded "${presetsUi.selected}"`;
  return true;
}

function deletePreset(): boolean {
  const name = presetsUi.selected;
  const removed = name !== '' && presetStore.remove(name);
  presetsUi.status = removed ? `Deleted "${name}"` : 'Nothing to delete';
  if (removed) panel.refreshPresets();
  return removed;
}

function importJsonText(text: string): boolean {
  const result = importText(text);
  if (!result.ok) {
    presetsUi.status = result.reason;
    return false;
  }
  applyState(result.state);
  presetsUi.status = 'Imported';
  return true;
}

async function importJsonFile(): Promise<void> {
  const picked = await pickTextFile(MAX_IMPORT_BYTES);
  if (picked === null) return;
  if ('error' in picked) presetsUi.status = picked.error;
  else importJsonText(picked.text);
}

/** Draw the current state right now (the canvas must be fresh when it is captured). */
function renderNow(): void {
  rebuildIfNeeded();
  updateInset();
  view.update(1);
  renderer.render(scene, view.camera);
}

/**
 * Emotion preset (animated) + manual slider offsets + idle layer -> the head and skin shader.
 */
function applyExpression(): void {
  const expression = evaluateExpression(composeValues(animator.current, poseStore.values, aliveFrame?.values));
  head.applyExpression(expression);
  const { age, muscle, extras } = head.data.identity;
  skinMaterial.setWrinkles({ regions: expression.wrinkles, age, muscle, scales: extras.scales });
  needsRender = true;
}

function rebuildIfNeeded(): void {
  if (poseDirty) {
    poseDirty = false;
    applyExpression();
  }
  if (!identityDirty) return;
  identityDirty = false;
  head.build(segments, store.values);
  applyExpression();
  view.setFrame(head.data.bounds);
  needsRender = true;
}

function resize(): void {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  view.resize(width, height);
  updateInset();
  needsRender = true;
}

/** On narrow screens the sheet sits at the bottom; frame the face in the space above it. */
function updateInset(): void {
  const covered = narrowScreen.matches && !hideUi.hidden ? sheetElement.offsetHeight / window.innerHeight : 0;
  view.setBottomInset(Math.min(0.74, covered));
  needsRender = true;
}

/** Apply a quality level: mesh resolution, pixel density, shadows. */
function applyQuality(next: QualityLevel): void {
  level = next;
  renderUi.active = `${next.label} (${segmentsOverride || next.segments})`;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, next.pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  lights.setShadows(next.shadows && renderUi.shadows);
  const wanted = segmentsOverride || next.segments;
  if (wanted !== segments) {
    segments = wanted;
    identityDirty = true;
  }
  autoQuality.reset();
  needsRender = true;
}

/** The Lighting & Render panel changed. */
function renderSettingsChanged(): void {
  lights.apply(renderUi.lighting);
  skinMaterial.setSubsurface(renderUi.subsurface);
  applyQuality(renderUi.quality === 'auto' ? autoQuality.level : levelById(renderUi.quality));
  scheduleUrlUpdate();
}

function frame(now: number): void {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  if (animator.step(dt, emotion.speed)) poseDirty = true;
  if (emotion.alive && !snapMode) {
    aliveFrame = alive.step(dt);
    const { pitch, yaw, roll, lift } = aliveFrame.head;
    head.group.rotation.set(pitch, yaw, roll);
    head.group.position.y = lift;
    poseDirty = true;
  }
  rebuildIfNeeded();
  if (view.update(dt)) needsRender = true;
  if (needsRender) {
    renderer.render(scene, view.camera);
    needsRender = false;
    frameCount++;
    // Two rendered frames in a row means continuous animation: only then is the gap
    // between them a real measure of speed.
    if (renderedLastFrame && !snapMode) {
      const frameMs = now - lastRenderTime;
      fpsFrames++;
      fpsTime += frameMs;
      if (renderUi.quality === 'auto') {
        const lower = autoQuality.sample(frameMs);
        if (lower) applyQuality(lower);
      }
    }
    renderedLastFrame = true;
    lastRenderTime = now;
  } else {
    renderedLastFrame = false;
    autoQuality.reset();
  }
  if (fpsTime > 500) {
    renderUi.fps = Math.round((1000 * fpsFrames) / fpsTime);
    fpsFrames = 0;
    fpsTime = 0;
  }
  requestAnimationFrame(frame);
}

const hideUi = createHideUi(canvas, document.getElementById('ui-toggle') as HTMLElement, () => updateInset());
const sheet = createMobileSheet(sheetElement, document.getElementById('sheet-handle') as HTMLElement, () => updateInset());

const panel = createControlPanel(panelElement, store, poseStore, emotion, randomizer, renderUi, presetsUi, {
  presetNames: () => presetStore.names(),
  savePreset,
  loadPreset,
  deletePreset,
  exportJson: () => {
    downloadText(fileStem(randomizer.kind, randomizer.seed) + '.json', exportText(currentState()));
    presetsUi.status = 'Exported';
  },
  importJson: () => void importJsonFile(),
  screenshot: () => {
    void savePng(canvas, renderNow, fileStem(randomizer.kind, randomizer.seed) + '.png').then((saved) => {
      presetsUi.status = saved ? 'Screenshot saved' : 'Screenshot failed';
    });
  },
  renderSettingsChanged,
  emotionChanged,
  setView: (name) => view.setView(name),
  randomHuman: () => randomFace('human'),
  randomHumanoid: () => randomFace('humanoid'),
  randomExpression: () => applyRandomExpression(),
  mutate: mutateFace,
  seedEdited,
  copyShareLink,
});
new ResizeObserver(updateInset).observe(sheetElement);
window.addEventListener('resize', resize);
renderSettingsChanged();
resize();
requestAnimationFrame(frame);

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  if (e.key === 'r' || e.key === 'R') view.reset();
  const index = Number(e.key) - 1;
  const names = Object.keys(VIEWS) as ViewName[];
  if (index >= 0 && index < names.length) view.setView(names[index]);
});

installTestApi({
  setView: (name) => {
    if (!isViewName(name)) return false;
    rebuildIfNeeded();
    view.setView(name, snapMode);
    needsRender = true;
    return true;
  },
  setParams: (params) => {
    const values: Record<string, number> = {};
    // '*' sets every identity slider to a fraction of its range: 1 = all max, -1 = all min.
    if ('*' in params) {
      const t = params['*'];
      for (const def of store.defs) {
        values[def.id] = t >= 0 ? def.default + (def.max - def.default) * t : def.default + (def.default - def.min) * t;
      }
    }
    for (const [id, value] of Object.entries(params)) if (id !== '*') values[id] = value;
    // Ids are unique across identity and pose, so each store just takes what it knows.
    return store.setMany(values) + poseStore.setMany(values) === Object.keys(values).length;
  },
  setEmotion: (base, intensity, exaggeration, nuanced = 'none', blend = 1) => {
    const next = sanitizeEmotion({ ...emotion, base, nuanced, intensity, blend, alive: false });
    if (next.base !== base || next.nuanced !== nuanced) return false;
    Object.assign(emotion, next);
    poseStore.set('exaggeration', exaggeration);
    emotionChanged();
    animator.snap();
    // The emotion controls are bound to this object; show what was set programmatically.
    panel.pane.refresh();
    return true;
  },
  randomize: (kind, seed) => {
    if (kind === 'human' || kind === 'humanoid') randomFace(kind, seed);
    else if (isFaceKind(kind)) generateFace(seed, kind);
    else return false;
    return true;
  },
  randomExpression: (seed) => {
    applyRandomExpression(seed);
    animator.snap();
    return true;
  },
  shareQuery: () => shareQuery(),
  setRender: (settings) => {
    if (settings.lighting !== undefined) {
      if (!isLightingId(settings.lighting)) return false;
      renderUi.lighting = settings.lighting;
    }
    if (settings.quality !== undefined) {
      if (!isQualityId(settings.quality)) return false;
      renderUi.quality = settings.quality;
    }
    if (settings.shadows !== undefined) renderUi.shadows = settings.shadows;
    if (settings.subsurface !== undefined) renderUi.subsurface = settings.subsurface;
    renderSettingsChanged();
    panel.pane.refresh();
    return true;
  },
  hideUi: (hidden) => {
    hideUi.set(hidden);
    return true;
  },
  sheet: (state) => {
    if (!['peek', 'half', 'tall'].includes(state)) return false;
    sheet.setState(state as SheetState);
    return true;
  },
  bench: () => {
    // Time the two things that cost CPU: posing the face, and rebuilding it for a new identity.
    rebuildIfNeeded();
    const values = composeValues(emotionTarget({ base: 'happiness', nuanced: 'none', blend: 0, intensity: 1 }), poseStore.values);
    const poseRuns = 30;
    let start = performance.now();
    for (let i = 0; i < poseRuns; i++) head.applyExpression(evaluateExpression({ ...values, jawOpen: (i % 10) / 10 }));
    const poseMs = (performance.now() - start) / poseRuns;
    const buildRuns = 4;
    start = performance.now();
    for (let i = 0; i < buildRuns; i++) head.build(segments, store.values);
    const buildMs = (performance.now() - start) / buildRuns;
    poseDirty = true;
    return { segments, vertices: head.data.base.vertexCount, poseMs: Number(poseMs.toFixed(2)), buildMs: Number(buildMs.toFixed(1)) };
  },
  reset: () => {
    appliedSeed = '';
    hideUi.set(false);
    if (sheet.state !== 'half') sheet.setState('half');
    if (renderUi.lighting !== 'studio' || renderUi.quality !== 'auto' || !renderUi.shadows || renderUi.subsurface !== 0.6) {
      Object.assign(renderUi, { lighting: 'studio', quality: 'auto', shadows: true, subsurface: 0.6 });
      renderSettingsChanged();
    }
    randomizer.seed = '';
    randomizer.kind = '';
    store.reset();
    poseStore.reset();
    Object.assign(emotion, DEFAULT_EMOTION);
    emotionChanged();
    animator.snap();
    panel.pane.refresh();
    return true;
  },
  focus: (part, yaw, pitch) => {
    rebuildIfNeeded();
    const { landmarks, identity, scalePivot } = head.data;
    const s = identity.headScale;
    const local =
      part === 'eyes'
        ? [0, landmarks.eyes[0][1], landmarks.eyes[0][2]]
        : part === 'mouth'
          ? [0, landmarks.mouthCenter[1] - 0.12, landmarks.mouthCenter[2]]
          : part === 'face'
            ? [0, (landmarks.eyes[0][1] + landmarks.mouthCenter[1]) / 2 - 0.05, landmarks.mouthCenter[2]]
            : null;
    if (!local) return false;
    const point = { x: 0, y: scalePivot[1] + (local[1] - scalePivot[1]) * s, z: scalePivot[2] + (local[2] - scalePivot[2]) * s };
    // Close-up distances are tuned for a landscape screen; back off on narrow ones.
    const narrow = Math.max(1, 1.25 / view.camera.aspect);
    view.focusOn(point, (part === 'eyes' ? 2.1 : part === 'face' ? 4.6 : 2.4) * s * narrow, yaw, pitch, snapMode);
    needsRender = true;
    return true;
  },
  alive: (seconds, untilBlink) => {
    emotion.alive = true;
    const layer = new AliveLayer('snapshot');
    let frameNow = layer.step(0);
    for (let i = 0; i < seconds * 60; i++) frameNow = layer.step(1 / 60);
    for (let i = 0; untilBlink && i < 1200 && (frameNow.values.blinkL ?? 0) < 0.99; i++) frameNow = layer.step(1 / 60);
    aliveFrame = frameNow;
    head.group.rotation.set(frameNow.head.pitch, frameNow.head.yaw, frameNow.head.roll);
    head.group.position.y = frameNow.head.lift;
    poseDirty = true;
    return true;
  },
  renderNow,
  savePreset: (name) => {
    presetsUi.name = name;
    return savePreset();
  },
  loadPreset: (name) => {
    presetsUi.selected = name;
    return loadPreset();
  },
  deletePreset: (name) => {
    presetsUi.selected = name;
    return deletePreset();
  },
  exportJson: () => exportText(currentState()),
  importJson: (text) => importJsonText(text),
  screenshotDataUrl: () => {
    renderNow();
    return canvas.toDataURL('image/png');
  },
  info: () => ({
    segments,
    triangles: head.triangleCount,
    vertices: head.data.base.vertexCount,
    frames: frameCount,
    params: store.defs.length,
  }),
});
