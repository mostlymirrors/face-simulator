/** The assembled head: skin mesh plus the separate parts that ride on it. */
import * as THREE from 'three';
import { createEars } from './ears';
import { createEyes } from './eyes';
import { computeHead, type HeadData } from './headGeometry';
import { resolveIdentity } from './identity';
import type { ParamValues } from '../state/schema';

export class Head {
  readonly group = new THREE.Group();
  readonly skin: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  data!: HeadData;
  /** Eyes, ears and (later) teeth etc. Scaled with the head about the neck pivot. */
  private parts = new THREE.Group();
  private builtSegments = 0;

  constructor(private skinMaterial: THREE.Material) {
    this.skin = new THREE.Mesh(new THREE.BufferGeometry(), skinMaterial);
    this.skin.castShadow = true;
    this.skin.receiveShadow = true;
    this.group.add(this.skin, this.parts);
  }

  /** (Re)build for the given mesh resolution and identity parameter values. */
  build(segments: number, params?: ParamValues): void {
    this.data = computeHead(segments, resolveIdentity(params));

    if (segments !== this.builtSegments) {
      // New resolution: new topology and buffers.
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(this.data.positions, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(this.data.colors, 3));
      geometry.setIndex(new THREE.BufferAttribute(this.data.base.index, 1));
      this.skin.geometry.dispose();
      this.skin.geometry = geometry;
      this.builtSegments = segments;
    } else {
      // Same topology: just refill the existing buffers.
      const geometry = this.skin.geometry;
      const position = geometry.attributes.position as THREE.BufferAttribute;
      const color = geometry.attributes.color as THREE.BufferAttribute;
      (position.array as Float32Array).set(this.data.positions);
      (color.array as Float32Array).set(this.data.colors);
      position.needsUpdate = true;
      color.needsUpdate = true;
    }
    this.skin.geometry.computeVertexNormals();
    this.skin.geometry.computeBoundingSphere();

    for (const child of [...this.parts.children]) {
      this.parts.remove(child);
      child.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose();
      });
    }
    const { identity, landmarks, scalePivot } = this.data;
    this.parts.add(
      createEyes(landmarks, identity.eye),
      createEars(landmarks, this.skinMaterial, identity.ear, identity.skin.ear),
    );
    const s = identity.headScale;
    this.parts.scale.setScalar(s);
    this.parts.position.set(scalePivot[0] * (1 - s), scalePivot[1] * (1 - s), scalePivot[2] * (1 - s));
  }

  get triangleCount(): number {
    return this.data.base.index.length / 3;
  }
}
