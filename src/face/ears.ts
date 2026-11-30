/**
 * Ears: separate parametric meshes hinged at their front edge.
 * Phase 1 is a simple cupped disc; Phase 2 adds size / angle / pointiness.
 */
import * as THREE from 'three';
import type { HeadLandmarks } from './headGeometry';

const EAR_SHAPE = { thickness: 0.04, height: 0.24, depth: 0.14, angle: 0.62, tilt: -0.18 };

function earGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(1, 28, 20);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    // Egg outline: wider at the top, narrowing to the lobe.
    const widen = 1 + 0.18 * y;
    // Hollow the outward (+X) face into a bowl with a raised rim.
    if (x > 0) {
      const bowl = Math.exp(-((y - 0.1) * (y - 0.1)) / 0.3 - (z * z) / 0.22);
      x -= 1.5 * bowl * x;
    }
    y += 0.08 * z;
    pos.setXYZ(i, x * EAR_SHAPE.thickness, y * EAR_SHAPE.height, z * EAR_SHAPE.depth * widen);
  }
  // Hinge at the front edge so rotating swings the back of the ear outwards.
  geometry.translate(0, 0, -EAR_SHAPE.depth * 0.8);
  geometry.computeVertexNormals();
  return geometry;
}

export function createEars(landmarks: HeadLandmarks, material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ears';
  const geometry = earGeometry();
  // Vertex colours are required by the shared skin material.
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const tint = new THREE.Color(0xd49680);
  for (let i = 0; i < count; i++) colors.set([tint.r, tint.g, tint.b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  for (const side of [1, -1]) {
    const anchor = side === 1 ? landmarks.earL : landmarks.earR;
    const ear = new THREE.Mesh(geometry, material);
    ear.rotation.set(EAR_SHAPE.tilt, -EAR_SHAPE.angle, 0, 'YXZ');
    ear.castShadow = true;
    ear.receiveShadow = true;
    // The right ear is the left ear mirrored through a parent with negative X scale.
    const holder = new THREE.Group();
    holder.position.set(Math.abs(anchor[0]) - 0.02, anchor[1], anchor[2] + 0.06);
    holder.add(ear);
    const mirror = new THREE.Group();
    mirror.scale.x = side;
    mirror.add(holder);
    group.add(mirror);
  }
  return group;
}
