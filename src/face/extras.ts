/**
 * Humanoid-only parts as procedural geometry: horns, a head crest, and (via tuskGeometry,
 * used by the mouth rig) tusks. Everything is built from one tapered-tube helper.
 */
import * as THREE from 'three';
import { surfaceAlong, type SkullShape, type Vec3 } from './headShape';
import type { ExtrasShape } from './identity';

/**
 * A tube along `path` whose radius follows `radii`, closed with a point at the far end.
 * Vertex colours fade from `baseColor` at the root to `tipColor`.
 */
export function taperedTube(
  path: THREE.Vector3[],
  radii: number[],
  baseColor: THREE.Color,
  tipColor: THREE.Color,
  sides = 10,
): THREE.BufferGeometry {
  const rings = path.length;
  const positions: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const reference = new THREE.Vector3(0, 0, 1);
  const color = new THREE.Color();

  for (let r = 0; r < rings; r++) {
    tangent
      .subVectors(path[Math.min(rings - 1, r + 1)], path[Math.max(0, r - 1)])
      .normalize();
    // Any vector not parallel to the tangent gives a stable frame for these gentle curves.
    if (Math.abs(tangent.dot(reference)) > 0.95) reference.set(1, 0, 0);
    normal.crossVectors(tangent, reference).normalize();
    binormal.crossVectors(tangent, normal).normalize();
    color.copy(baseColor).lerp(tipColor, r / (rings - 1));
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const x = Math.cos(a) * radii[r];
      const y = Math.sin(a) * radii[r];
      positions.push(
        path[r].x + normal.x * x + binormal.x * y,
        path[r].y + normal.y * x + binormal.y * y,
        path[r].z + normal.z * x + binormal.z * y,
      );
      colors.push(color.r, color.g, color.b);
    }
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < sides; s++) {
      const a = r * sides + s;
      const b = r * sides + ((s + 1) % sides);
      const c = a + sides;
      const d = b + sides;
      index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const HORN_BASE = new THREE.Color(0x4a3a2c);
const HORN_TIP = new THREE.Color(0xd9cdb4);
const TUSK_BASE = new THREE.Color(0xb9a57a);
const TUSK_TIP = new THREE.Color(0xf2ead6);

/** A horn growing from `root` along `out`, curling backwards as `curl` rises. */
function hornGeometry(root: THREE.Vector3, out: THREE.Vector3, size: number, curl: number, side: number): THREE.BufferGeometry {
  const steps = 14;
  const length = 0.25 + 0.55 * size;
  const baseRadius = 0.05 + 0.07 * size;
  const path: THREE.Vector3[] = [];
  const radii: number[] = [];
  const direction = out.clone().normalize();
  // Curl about a sideways axis (sweeps the tip back), with a slight outward twist.
  const axis = new THREE.Vector3(1, 0, 0.25 * side).normalize();
  const point = root.clone();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    path.push(point.clone());
    radii.push(baseRadius * Math.pow(1 - t, 0.8) + 0.002);
    direction.applyAxisAngle(axis, (-curl * 2.6) / steps);
    point.addScaledVector(direction, length / steps);
  }
  return taperedTube(path, radii, HORN_BASE, HORN_TIP, 12);
}

/** A tusk rising from the lower jaw, out past the upper lip. Coordinates are head space. */
export function tuskGeometry(root: Vec3, tip: Vec3, size: number): THREE.BufferGeometry {
  const steps = 10;
  const a = new THREE.Vector3(...root);
  const c = new THREE.Vector3(...tip);
  // Bow forwards and outwards on the way up.
  const b = a.clone().lerp(c, 0.5);
  b.z += 0.07 + 0.05 * size;
  b.x += Math.sign(root[0]) * 0.03;
  const curve = new THREE.QuadraticBezierCurve3(a, b, c);
  const path: THREE.Vector3[] = [];
  const radii: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    path.push(curve.getPoint(t));
    radii.push((0.024 + 0.022 * size) * Math.pow(1 - t, 0.7) + 0.002);
  }
  return taperedTube(path, radii, TUSK_BASE, TUSK_TIP, 10);
}

export const extrasMaterial = (): THREE.MeshPhysicalMaterial =>
  new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.42,
    clearcoat: 0.35,
    clearcoatRoughness: 0.4,
    side: THREE.DoubleSide,
  });

/** Horns and crest, fixed to the skull. Returns an empty group when neither is present. */
export function createSkullExtras(shape: ExtrasShape, skull: SkullShape, material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  group.name = 'extras';
  const add = (geometry: THREE.BufferGeometry) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  if (shape.horns > 0.02) {
    for (const side of [1, -1]) {
      const dir: Vec3 = [0.5 * side, 0.74, 0.32];
      const surface = surfaceAlong(dir, skull);
      const out = new THREE.Vector3(dir[0] * 0.9, dir[1], dir[2] * 0.6).normalize();
      // Start a little under the skin so the base is never left floating.
      const root = new THREE.Vector3(...surface).addScaledVector(out, -0.06);
      add(hornGeometry(root, out, shape.horns, shape.hornCurl, side));
    }
  }

  if (shape.crest > 0.02) {
    // A row of spines over the top of the skull, tallest in the middle of the run.
    const count = 8;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const angle = -0.45 + t * 2.3; // from the forehead, over the crown, down the back
      const dir: Vec3 = [0, Math.cos(angle), -Math.sin(angle)];
      const surface = new THREE.Vector3(...surfaceAlong(dir, skull));
      const out = new THREE.Vector3(...dir).normalize();
      const height = shape.crest * (0.1 + 0.2 * Math.sin(t * Math.PI));
      const lean = new THREE.Vector3(0, -Math.sin(angle), -Math.cos(angle)).multiplyScalar(0.35);
      const tip = surface.clone().addScaledVector(out, height).addScaledVector(lean, height);
      const root = surface.clone().addScaledVector(out, -0.04);
      const mid = root.clone().lerp(tip, 0.5);
      add(taperedTube([root, mid, tip], [0.035 + 0.03 * shape.crest, 0.022 + 0.015 * shape.crest, 0.002], HORN_BASE, HORN_TIP, 8));
    }
  }
  return group;
}
