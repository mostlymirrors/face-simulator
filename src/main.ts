import * as THREE from 'three';
import { HeadCamera } from './camera/controls';
import { VIEWS, isViewName, type ViewName } from './camera/views';
import { Head } from './face/head';
import { createLighting } from './render/lighting';
import { BACKGROUND, createRenderer } from './render/renderer';
import { createPlainSkinMaterial, createSkinMaterial } from './render/skinMaterial';
import { AliveLayer, type AliveFrame } from './expression/alive';
import { DRIVABLE_IDS, composeValues, emotionTarget } from './expression/blend';
import { evaluateExpression } from './expression/evaluate';
import { ExpressionAnimator } from './expression/transition';
import { applyLocks, generateIdentity, isFaceKind, mutateIdentity, pickHumanoidKind, randomExpression } from './random/randomize';
import { randomSeedString } from './random/rng';
import { DEFAULT_EMOTION, sanitizeEmotion, type EmotionState } from './state/emotionState';
import { cleanSeed, decodeState, encodeState } from './state/urlState';
import { IDENTITY_PARAMS, POSE_PARAMS } from './state/schema';
import { ParamStore } from './state/store';
import { installTestApi } from './testApi';
import { createControlPanel, type RandomizerUi } from './ui/pane';

const query = new URLSearchParams(location.search);
/** Snapshot mode: deterministic, no idle animation, instant camera moves. */
const snapMode = query.has('snap');
const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
const narrowScreen = window.matchMedia('(max-width: 700px)');

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const panelElement = document.getElementById('panel') as HTMLElement;
const renderer = createRenderer(canvas, coarsePointer ? 1.75 : 2);
const scene = new THREE.Scene();
scene.background = new THREE.Color(BACKGROUND);
createLighting(scene, renderer);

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
const segments = Number(query.get('q')) || (coarsePointer ? 48 : 72);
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

/** Generate a face for a seed and kind, leaving locked groups as they are. */
function generateFace(seed: string, kind: string): void {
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
  if (seed === '') {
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

/** On narrow screens the panel sits at the bottom; frame the face in the space above it. */
function updateInset(): void {
  const inset = narrowScreen.matches ? Math.min(0.55, panelElement.offsetHeight / window.innerHeight) : 0;
  view.setBottomInset(inset);
  needsRender = true;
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
  }
  requestAnimationFrame(frame);
}

const panel = createControlPanel(panelElement, store, poseStore, emotion, randomizer, {
  emotionChanged,
  setView: (name) => view.setView(name),
  randomHuman: () => randomFace('human'),
  randomHumanoid: () => randomFace('humanoid'),
  randomExpression: () => applyRandomExpression(),
  mutate: mutateFace,
  seedEdited,
  copyShareLink,
});
new ResizeObserver(updateInset).observe(panelElement);
window.addEventListener('resize', resize);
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
  reset: () => {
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
  renderNow: () => {
    rebuildIfNeeded();
    updateInset();
    view.update(1);
    renderer.render(scene, view.camera);
  },
  info: () => ({
    segments,
    triangles: head.triangleCount,
    vertices: head.data.base.vertexCount,
    frames: frameCount,
    params: store.defs.length,
  }),
});
