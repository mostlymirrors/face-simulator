/** The assembled head: skin mesh plus the separate parts that ride on it. */
import * as THREE from 'three';
import { createEars } from './ears';
import { createEyes } from './eyes';
import { computeHead, type HeadData } from './headGeometry';

export class Head {
  readonly group = new THREE.Group();
  readonly skin: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  data!: HeadData;
  private parts = new THREE.Group();

  constructor(private skinMaterial: THREE.Material) {
    this.skin = new THREE.Mesh(new THREE.BufferGeometry(), skinMaterial);
    this.skin.castShadow = true;
    this.skin.receiveShadow = true;
    this.group.add(this.skin, this.parts);
  }

  /** (Re)build everything at the given mesh resolution (segments per cube edge). */
  build(segments: number): void {
    this.data = computeHead(segments);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.data.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.data.colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(this.data.base.index, 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    this.skin.geometry.dispose();
    this.skin.geometry = geometry;

    for (const child of [...this.parts.children]) {
      this.parts.remove(child);
      child.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose();
      });
    }
    this.parts.add(createEyes(this.data.landmarks), createEars(this.data.landmarks, this.skinMaterial));
  }

  get triangleCount(): number {
    return this.data.base.index.length / 3;
  }
}
