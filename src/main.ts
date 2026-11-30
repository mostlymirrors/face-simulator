import * as THREE from 'three';
import { HeadCamera } from './camera/controls';
import { VIEWS, isViewName, type ViewName } from './camera/views';
import { Head } from './face/head';
import { createLighting } from './render/lighting';
import { BACKGROUND, createRenderer } from './render/renderer';
import { createSkinMaterial } from './render/skinMaterial';
import { installTestApi } from './testApi';

const query = new URLSearchParams(location.search);
/** Snapshot mode: deterministic, no idle animation, instant camera moves. */
const snapMode = query.has('snap');
const coarsePointer = window.matchMedia('(pointer: coarse)').matches;

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const renderer = createRenderer(canvas, coarsePointer ? 1.75 : 2);
const scene = new THREE.Scene();
scene.background = new THREE.Color(BACKGROUND);
createLighting(scene, renderer);

const head = new Head(createSkinMaterial());
const segments = Number(query.get('q')) || (coarsePointer ? 48 : 72);
head.build(segments);
scene.add(head.group);

const view = new HeadCamera(canvas);

function resize(): void {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  view.resize(width, height);
  needsRender = true;
}

let needsRender = true;
let lastTime = performance.now();
let frameCount = 0;

function frame(now: number): void {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  if (view.update(dt)) needsRender = true;
  if (needsRender) {
    renderer.render(scene, view.camera);
    needsRender = false;
    frameCount++;
  }
  requestAnimationFrame(frame);
}

window.addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);

// ---- temporary Phase 1 view bar (Tweakpane Camera folder replaces it in Phase 2) ----
const bar = document.getElementById('viewbar')!;
for (const [name, preset] of Object.entries(VIEWS)) {
  const button = document.createElement('button');
  button.textContent = preset.label;
  button.addEventListener('click', () => view.setView(name as ViewName));
  bar.append(button);
}
const resetButton = document.createElement('button');
resetButton.textContent = 'Reset';
resetButton.addEventListener('click', () => view.reset());
bar.append(resetButton);

window.addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') view.reset();
  const index = Number(e.key) - 1;
  const names = Object.keys(VIEWS) as ViewName[];
  if (index >= 0 && index < names.length) view.setView(names[index]);
});

installTestApi({
  setView: (name) => {
    if (!isViewName(name)) return false;
    view.setView(name, snapMode);
    needsRender = true;
    return true;
  },
  renderNow: () => {
    view.update(1);
    renderer.render(scene, view.camera);
  },
  info: () => ({
    segments,
    triangles: head.triangleCount,
    vertices: head.data.base.vertexCount,
    frames: frameCount,
  }),
});
