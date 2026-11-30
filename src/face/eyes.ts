/**
 * Eyeballs. Phase 1: simple textured spheres so the head reads as a face.
 * Phase 3 replaces the texture with an iris shader and adds gaze, lids and a cornea.
 */
import * as THREE from 'three';
import type { HeadLandmarks } from './headGeometry';
import type { EyeShape } from './identity';

let eyeTexture: THREE.CanvasTexture | null = null;

/** A vertical strip texture: the top of the canvas is the pole of the eye (the pupil). */
function getEyeTexture(): THREE.CanvasTexture {
  if (eyeTexture) return eyeTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
  // Stops are fractions of the angle from the pupil (0) to the back of the eye (1).
  g.addColorStop(0, '#050505');
  g.addColorStop(0.062, '#050505');
  g.addColorStop(0.07, '#3b2a14');
  g.addColorStop(0.11, '#7a8f4a');
  g.addColorStop(0.15, '#4d6a3a');
  g.addColorStop(0.165, '#1d2a1c');
  g.addColorStop(0.18, '#f1ece4');
  g.addColorStop(0.4, '#efe6dc');
  g.addColorStop(0.6, '#e2b9ac');
  g.addColorStop(1, '#c98a80');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  eyeTexture = new THREE.CanvasTexture(canvas);
  eyeTexture.colorSpace = THREE.SRGBColorSpace;
  return eyeTexture;
}

export function createEyes(landmarks: HeadLandmarks, shape: EyeShape): THREE.Group {
  const group = new THREE.Group();
  group.name = 'eyes';
  // Rotate so the sphere's +Y pole (texture top) looks out along +Z.
  const geometry = new THREE.SphereGeometry(shape.radius, 40, 28).rotateX(Math.PI / 2);
  const material = new THREE.MeshPhysicalMaterial({
    map: getEyeTexture(),
    roughness: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  });
  for (const center of [landmarks.eyeL, landmarks.eyeR]) {
    const eye = new THREE.Mesh(geometry, material);
    eye.position.set(center[0], center[1], center[2]);
    eye.castShadow = false;
    eye.receiveShadow = true;
    group.add(eye);
  }
  return group;
}
