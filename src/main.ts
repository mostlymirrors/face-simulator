import * as THREE from 'three';
import { HeadCamera } from './camera/controls';
import { VIEWS, isViewName, type ViewName } from './camera/views';
import { Head } from './face/head';
import { createLighting } from './render/lighting';
import { BACKGROUND, createRenderer } from './render/renderer';
import { createPlainSkinMaterial, createSkinMaterial } from './render/skinMaterial';
import { evaluateExpression } from './expression/evaluate';
import { IDENTITY_PARAMS, POSE_PARAMS } from './state/schema';
import { ParamStore } from './state/store';
import { installTestApi } from './testApi';
import { createControlPanel } from './ui/pane';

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
const skinMaterial = createSkinMaterial();
const head = new Head(skinMaterial, createPlainSkinMaterial());
const segments = Number(query.get('q')) || (coarsePointer ? 48 : 72);
head.build(segments, store.values);
scene.add(head.group);

const view = new HeadCamera(canvas);

let needsRender = true;
let identityDirty = false;
// Start dirty so the first frame evaluates the expression and sets the wrinkle uniforms.
let poseDirty = true;
let lastTime = performance.now();
let frameCount = 0;

store.onChange(() => {
  identityDirty = true;
});
poseStore.onChange(() => {
  poseDirty = true;
});

/** Evaluate the expression sliders and push the result to the head and the skin shader. */
function applyExpression(): void {
  const expression = evaluateExpression(poseStore.values);
  head.applyExpression(expression);
  const { age, muscle } = head.data.identity;
  skinMaterial.setWrinkles({ regions: expression.wrinkles, age, muscle });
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
  rebuildIfNeeded();
  if (view.update(dt)) needsRender = true;
  if (needsRender) {
    renderer.render(scene, view.camera);
    needsRender = false;
    frameCount++;
  }
  requestAnimationFrame(frame);
}

createControlPanel(panelElement, store, poseStore, { setView: (name) => view.setView(name) });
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
  reset: () => {
    store.reset();
    poseStore.reset();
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
