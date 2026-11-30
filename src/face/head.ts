/** The assembled head: skin mesh plus the separate parts that ride on it. */
import * as THREE from 'three';
import type { ParamValues } from '../state/schema';
import { createEars } from './ears';
import { createSkullExtras, extrasMaterial } from './extras';
import { EyeRig } from './eyes';
import { computeHead, type HeadData } from './headGeometry';
import type { Vec3 } from './headShape';
import type { ExpressionState } from '../expression/evaluate';
import { applyAuDeltas, bakeAuChannel, type SparseDelta } from './auDeltas';
import { computeNormals } from './normals';
import { resolveIdentity } from './identity';
import { applyJaw } from './jaw';
import { MouthRig } from './mouthParts';
import { NEUTRAL_POSE } from './pose';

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
  private extras = new THREE.Group();
  private extrasMaterial = extrasMaterial();
  private eyeRig = new EyeRig();
  private mouthRig = new MouthRig();
  private builtSegments = 0;
  private expression: ExpressionState | null = null;
  /** Per AU channel; null until that channel is first used with the current identity. */
  private auDeltas: Array<SparseDelta | null> = [];
  /** Skin after Action Unit displacement, before the jaw rotates it. */
  private displaced = new Float32Array(0);
  private scaledHinge: Vec3 = [0, 0, 0];

  constructor(
    skinMaterial: THREE.Material,
    private partMaterial: THREE.Material,
  ) {
    this.skin = new THREE.Mesh(new THREE.BufferGeometry(), skinMaterial);
    // The head is always on screen; skipping the culling test saves a bounding-sphere
    // recompute on every animated frame.
    this.skin.frustumCulled = false;
    this.skin.castShadow = true;
    this.skin.receiveShadow = true;
    this.interior = new THREE.Mesh(
      this.skin.geometry,
      new THREE.MeshBasicMaterial({ color: 0x1d0709, side: THREE.BackSide }),
    );
    this.interior.frustumCulled = false;
    this.parts.add(this.eyeRig.group, this.mouthRig.group, this.ears, this.extras);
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
      geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.data.positions.length), 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(this.data.colors, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(this.data.uvs, 2));
      geometry.setAttribute('aFront', new THREE.BufferAttribute(this.data.frontMask, 1));
      this.displaced = new Float32Array(this.data.positions.length);
      geometry.setIndex(new THREE.BufferAttribute(this.data.base.index, 1));
      this.skin.geometry.dispose();
      this.skin.geometry = geometry;
      this.interior.geometry = geometry;
      this.builtSegments = segments;
    } else {
      const color = this.skin.geometry.attributes.color as THREE.BufferAttribute;
      (color.array as Float32Array).set(this.data.colors);
      color.needsUpdate = true;
      const uv = this.skin.geometry.attributes.uv as THREE.BufferAttribute;
      (uv.array as Float32Array).set(this.data.uvs);
      uv.needsUpdate = true;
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
    this.mouthRig.rebuild(this.data.mouthInfo, landmarks.jawHinge, identity.teeth, identity.extras.tusks);

    for (const holder of [this.ears, this.extras]) {
      for (const child of [...holder.children]) {
        holder.remove(child);
        child.traverse((object) => {
          if (object instanceof THREE.Mesh) object.geometry.dispose();
        });
      }
    }
    this.extras.add(createSkullExtras(identity.extras, identity.skull, this.extrasMaterial));
    this.ears.add(createEars(landmarks, this.partMaterial, identity.ear, identity.skin.ear));

    this.auDeltas = [];
    this.applyExpression(this.expression);
  }

  /**
   * Pose the head: Action Unit skin displacement, then the jaw, then lids / gaze / tongue.
   * Cheap enough to call every frame. Pass null for a neutral face.
   */
  applyExpression(expression: ExpressionState | null): void {
    this.expression = expression;
    const pose = expression?.pose ?? NEUTRAL_POSE;
    const s = this.data.identity.headScale;
    const position = this.skin.geometry.attributes.position as THREE.BufferAttribute;
    if (expression) {
      const { canon, jawWeight, scaleK, auAnchors } = this.data;
      for (let c = 0; c < expression.activations.length; c++) {
        if (expression.activations[c] !== 0 && !this.auDeltas[c]) {
          this.auDeltas[c] = bakeAuChannel(c, canon, jawWeight, scaleK, auAnchors);
        }
      }
      applyAuDeltas(this.data.positions, this.auDeltas, expression.activations, this.displaced);
    } else this.displaced.set(this.data.positions);
    applyJaw(
      this.displaced,
      this.data.jawWeight,
      this.scaledHinge,
      { angle: pose.jawAngle, shift: pose.jawShift * s, thrust: pose.jawThrust * s },
      position.array as Float32Array,
    );
    position.needsUpdate = true;
    const normal = this.skin.geometry.attributes.normal as THREE.BufferAttribute;
    computeNormals(position.array as Float32Array, this.data.base.index, normal.array as Float32Array);
    normal.needsUpdate = true;
    this.eyeRig.setPose(pose);
    this.mouthRig.setPose(pose);
  }

  get triangleCount(): number {
    return this.data.base.index.length / 3;
  }
}
