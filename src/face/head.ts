/** The assembled head: skin mesh plus the separate parts that ride on it. */
import * as THREE from 'three';
import type { ParamValues } from '../state/schema';
import { createEars } from './ears';
import { EyeRig } from './eyes';
import { computeHead, type HeadData } from './headGeometry';
import type { Vec3 } from './headShape';
import { resolveIdentity } from './identity';
import { applyJaw } from './jaw';
import { MouthRig } from './mouthParts';
import { NEUTRAL_POSE, type RigPose } from './pose';

export class Head {
  readonly group = new THREE.Group();
  readonly skin: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  /**
   * The same skin drawn inside-out in a flat dark colour. Looking into an open mouth, any
   * gap between the mouth parts shows this instead of the background.
   */
  private readonly interior: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  data!: HeadData;
  /** Eyes, ears, teeth etc. Scaled with the head about the neck pivot. */
  private parts = new THREE.Group();
  private ears = new THREE.Group();
  private eyeRig = new EyeRig();
  private mouthRig = new MouthRig();
  private builtSegments = 0;
  private pose: RigPose = NEUTRAL_POSE;
  private scaledHinge: Vec3 = [0, 0, 0];

  constructor(private skinMaterial: THREE.Material) {
    this.skin = new THREE.Mesh(new THREE.BufferGeometry(), skinMaterial);
    this.skin.castShadow = true;
    this.skin.receiveShadow = true;
    this.interior = new THREE.Mesh(
      this.skin.geometry,
      new THREE.MeshBasicMaterial({ color: 0x1d0709, side: THREE.BackSide }),
    );
    this.parts.add(this.eyeRig.group, this.mouthRig.group, this.ears);
    this.group.add(this.skin, this.interior, this.parts);
  }

  /** (Re)build for the given mesh resolution and identity parameter values. */
  build(segments: number, params?: ParamValues): void {
    this.data = computeHead(segments, resolveIdentity(params));
    const { identity, landmarks, scalePivot } = this.data;

    if (segments !== this.builtSegments) {
      // New resolution: new topology and buffers. Positions are rewritten by applyPose().
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.data.positions.length), 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(this.data.colors, 3));
      geometry.setIndex(new THREE.BufferAttribute(this.data.base.index, 1));
      this.skin.geometry.dispose();
      this.skin.geometry = geometry;
      this.interior.geometry = geometry;
      this.builtSegments = segments;
    } else {
      const color = this.skin.geometry.attributes.color as THREE.BufferAttribute;
      (color.array as Float32Array).set(this.data.colors);
      color.needsUpdate = true;
    }

    const s = identity.headScale;
    this.parts.scale.setScalar(s);
    this.parts.position.set(scalePivot[0] * (1 - s), scalePivot[1] * (1 - s), scalePivot[2] * (1 - s));
    // The skin is already scaled, so its hinge has to be scaled the same way.
    this.scaledHinge = [
      scalePivot[0] + (landmarks.jawHinge[0] - scalePivot[0]) * s,
      scalePivot[1] + (landmarks.jawHinge[1] - scalePivot[1]) * s,
      scalePivot[2] + (landmarks.jawHinge[2] - scalePivot[2]) * s,
    ];

    this.eyeRig.rebuild(landmarks.eyes, identity.eye, identity.skin.lid);
    this.mouthRig.rebuild(this.data.mouthInfo, landmarks.jawHinge, identity.teeth);

    for (const child of [...this.ears.children]) {
      this.ears.remove(child);
      child.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose();
      });
    }
    this.ears.add(createEars(landmarks, this.skinMaterial, identity.ear, identity.skin.ear));

    this.applyPose(this.pose);
  }

  /** Move the rig: jaw, tongue, gaze, lids. Cheap enough to call every frame. */
  applyPose(pose: RigPose): void {
    this.pose = pose;
    const s = this.data.identity.headScale;
    const position = this.skin.geometry.attributes.position as THREE.BufferAttribute;
    applyJaw(
      this.data.positions,
      this.data.jawWeight,
      this.scaledHinge,
      { angle: pose.jawAngle, shift: pose.jawShift * s, thrust: pose.jawThrust * s },
      position.array as Float32Array,
    );
    position.needsUpdate = true;
    this.skin.geometry.computeVertexNormals();
    this.skin.geometry.computeBoundingSphere();
    this.eyeRig.setPose(pose);
    this.mouthRig.setPose(pose);
  }

  get triangleCount(): number {
    return this.data.base.index.length / 3;
  }
}
