/**
 * Skin. Phase 1 baseline: physical material with sheen and vertex-colour pigment.
 * Phase 4 adds dynamic wrinkle normals; Phase 7 adds the fake-subsurface shader injection.
 */
import * as THREE from 'three';

export function createSkinMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.52,
    metalness: 0,
    sheen: 0.6,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color(0xc0503a),
    clearcoat: 0.12,
    clearcoatRoughness: 0.45,
  });
}
