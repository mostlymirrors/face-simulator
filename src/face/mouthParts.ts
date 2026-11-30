/**
 * Mouth interior meshes: teeth, gums, palate (static, on the skull) and lower teeth, gums,
 * mouth floor and tongue (riding the jaw). Positions come from mouthLayout.ts.
 *
 * The palate dome and floor bowl together form the "mouth bag": a dark shell behind the
 * lips, so that looking into an open mouth never shows the inside of the head.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MouthInfo } from './headGeometry';
import { smoothstep, type Vec3 } from './headShape';
import { extrasMaterial, tuskGeometry } from './extras';
import type { TeethShape } from './identity';
import { SKIN_MARGIN, clearanceAt, layoutMouth, type ArchLayout, type MouthLayout } from './mouthLayout';
import type { RigPose } from './pose';

/** A unit tooth (1 x 1 x 1): a rounded box that tapers to the root and thins to the bite edge. */
function toothGeometry(pointy: number, upper: boolean): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(1, 12, 10);
  const pos = geometry.attributes.position;
  const boxy = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 0.55) * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = boxy(pos.getX(i));
    const y = boxy(pos.getY(i));
    const z = boxy(pos.getZ(i));
    // t: 0 at the root, 1 at the biting edge.
    const t = upper ? 0.5 - y : 0.5 + y;
    const sx = 1 - 0.12 * (1 - t) - 0.7 * pointy * t * t;
    const sz = (1 - 0.25 * (1 - t)) * (1 - (0.35 + 0.5 * pointy) * t * t);
    pos.setXYZ(i, x * sx, y, z * sz);
  }
  return geometry;
}

function archTeeth(arch: ArchLayout, upper: boolean): THREE.BufferGeometry {
  const variants = new Map<number, THREE.BufferGeometry>();
  const pieces: THREE.BufferGeometry[] = [];
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  for (const tooth of arch.teeth) {
    const key = Math.round(tooth.pointy * 20);
    let unit = variants.get(key);
    if (!unit) {
      unit = toothGeometry(tooth.pointy, upper);
      variants.set(key, unit);
    }
    euler.set(tooth.pitch, tooth.yaw, tooth.roll, 'YXZ');
    quaternion.setFromEuler(euler);
    matrix.compose(
      new THREE.Vector3(...tooth.position),
      quaternion,
      new THREE.Vector3(tooth.width, tooth.height, tooth.depth),
    );
    pieces.push(unit.clone().applyMatrix4(matrix));
  }
  const merged = mergeGeometries(pieces)!;
  for (const g of pieces) g.dispose();
  for (const g of variants.values()) g.dispose();
  merged.computeVertexNormals();
  return merged;
}

function gumGeometry(arch: ArchLayout, upper: boolean): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(arch.gumLine.map((p) => new THREE.Vector3(...p)));
  const geometry = new THREE.TubeGeometry(curve, 64, 0.03, 8, false);
  const pos = geometry.attributes.position;
  // Stretch vertically into a band and slide it over the roots.
  const offset = upper ? 0.026 : -0.026;
  for (let i = 0; i < pos.count; i++) pos.setY(i, arch.rootY + (pos.getY(i) - arch.rootY) * 1.7 + offset);
  geometry.computeVertexNormals();
  return geometry;
}

/** Half an ellipsoid shell (dome if `upper`, bowl otherwise), kept behind the skin. */
function bagGeometry(layout: MouthLayout, info: MouthInfo, upper: boolean): THREE.BufferGeometry {
  const A = layout.halfWidth + 0.05;
  // The floor rides the jaw at full rotation while the throat skin under it only follows
  // part of the way, so the bowl is kept short and shallow to stay inside the chin.
  const B = upper ? 0.3 : 0.17;
  const H = upper ? 0.26 : 0.07;
  const rimY = upper ? layout.upper.rootY - 0.02 : layout.lower.rootY + 0.02;
  const centerZ = layout.frontZ - 0.015 - B;
  const geometry = new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, upper ? 0 : Math.PI / 2, Math.PI / 2);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * A;
    const y = rimY + pos.getY(i) * H;
    const z = Math.min(centerZ + pos.getZ(i) * B, clearanceAt(info, x) - SKIN_MARGIN);
    pos.setXYZ(i, x, y, z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const TONGUE = { halfLength: 0.2, halfThickness: 0.04 };

export class MouthRig {
  /** Parts fixed to the skull. */
  readonly group = new THREE.Group();
  /** Parts that ride the jaw; its origin is on the hinge axis. */
  readonly jawGroup = new THREE.Group();
  private hinge: Vec3 = [0, 0, 0];
  private tongue: THREE.Mesh | null = null;
  private tongueRest = new Float32Array(0);
  private tongueFrame = { centerZ: 0, lipZ: 0 };
  private lastTongue = -1;

  private toothMaterial = new THREE.MeshPhysicalMaterial({ roughness: 0.22, clearcoat: 0.7, clearcoatRoughness: 0.2 });
  private gumMaterial = new THREE.MeshPhysicalMaterial({ color: 0xb4525c, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  private bagMaterial = new THREE.MeshStandardMaterial({ color: 0x4a1218, roughness: 0.6, side: THREE.DoubleSide });
  private tongueMaterial = new THREE.MeshPhysicalMaterial({ color: 0xc2535f, roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.3 });

  constructor() {
    this.group.name = 'mouth';
    this.group.add(this.jawGroup);
  }

  private tuskMaterial = extrasMaterial();

  /** Tusk size is 0..1; 0 means none. */
  rebuild(info: MouthInfo, hinge: Vec3, shape: TeethShape, tusks = 0): MouthLayout {
    for (const parent of [this.group, this.jawGroup]) {
      for (const child of [...parent.children]) {
        if (child === this.jawGroup) continue;
        parent.remove(child);
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      }
    }
    this.hinge = hinge;
    const layout = layoutMouth(info, shape);
    this.toothMaterial.color.set(0xf4efe2).lerp(new THREE.Color(0xb39445), shape.stain);

    const add = (parent: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, onJaw: boolean) => {
      // Jaw-group geometry is stored relative to the hinge so the group can rotate about it.
      if (onJaw) geometry.translate(-hinge[0], -hinge[1], -hinge[2]);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    add(this.group, archTeeth(layout.upper, true), this.toothMaterial, false);
    add(this.group, gumGeometry(layout.upper, true), this.gumMaterial, false);
    add(this.group, bagGeometry(layout, info, true), this.bagMaterial, false);
    add(this.jawGroup, archTeeth(layout.lower, false), this.toothMaterial, true);
    add(this.jawGroup, gumGeometry(layout.lower, false), this.gumMaterial, true);
    add(this.jawGroup, bagGeometry(layout, info, false), this.bagMaterial, true);

    // Tusks grow from the lower jaw beside the canines and curve up outside the upper lip.
    if (tusks > 0.02) {
      const line = layout.lower.gumLine;
      for (const side of [1, -1]) {
        // Rooted beside the lower canines so they come out between the lips, not the cheeks.
        const targetX = side * layout.halfWidth * 0.5;
        const root = line.reduce((best, p) => (Math.abs(p[0] - targetX) < Math.abs(best[0] - targetX) ? p : best));
        const tip: Vec3 = [
          side * (layout.halfWidth * 0.6 + 0.03),
          info.center[1] + 0.08 + 0.26 * tusks,
          info.center[2] + 0.07,
        ];
        add(this.jawGroup, tuskGeometry([root[0], root[1] - 0.02, root[2]], tip, tusks), this.tuskMaterial, true);
      }
    }

    // Tongue: a flattened ellipsoid lying behind the lower front teeth.
    const tongueGeometry = new THREE.SphereGeometry(1, 28, 18);
    const pos = tongueGeometry.attributes.position;
    const halfWidth = layout.halfWidth * 0.68;
    const centerY = layout.lower.biteY - 0.05;
    const centerZ = layout.frontZ - 0.085 - TONGUE.halfLength;
    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i);
      const ny = pos.getY(i);
      const nz = pos.getZ(i);
      // Narrower towards the tip, with a shallow groove down the middle of the top.
      const taper = 1 - 0.4 * smoothstep(0, 1, nz);
      const groove = ny > 0 ? 0.22 * Math.exp(-(nx * nx) / 0.05) * ny : 0;
      pos.setXYZ(
        i,
        nx * halfWidth * taper,
        centerY + (ny - groove) * TONGUE.halfThickness,
        centerZ + nz * TONGUE.halfLength,
      );
    }
    this.tongue = add(this.jawGroup, tongueGeometry, this.tongueMaterial, true);
    this.tongueRest = Float32Array.from(pos.array as Float32Array);
    this.tongueFrame = { centerZ: centerZ - hinge[2], lipZ: info.center[2] + 0.06 - hinge[2] };
    this.lastTongue = -1;
    return layout;
  }

  setPose(pose: RigPose): void {
    this.jawGroup.position.set(this.hinge[0] + pose.jawShift, this.hinge[1], this.hinge[2] + pose.jawThrust);
    this.jawGroup.rotation.x = pose.jawAngle;
    if (!this.tongue || pose.tongueOut === this.lastTongue) return;
    this.lastTongue = pose.tongueOut;

    const t = pose.tongueOut;
    const pos = this.tongue.geometry.attributes.position as THREE.BufferAttribute;
    const rest = this.tongueRest;
    const { centerZ, lipZ } = this.tongueFrame;
    for (let i = 0; i < pos.count; i++) {
      const x = rest[i * 3];
      let y = rest[i * 3 + 1];
      let z = rest[i * 3 + 2];
      // f: 0 at the root of the tongue, 1 at the tip. The tip travels furthest.
      const f = smoothstep(-0.6, 1, (z - centerZ) / TONGUE.halfLength);
      z += t * (0.1 + 0.3 * f);
      y += t * 0.09 * f;
      // Once past the lower lip the tongue hangs down.
      const over = Math.max(0, z - lipZ);
      y -= t * 3 * over * over;
      pos.setXYZ(i, x * (1 - 0.25 * t * f), y, z);
    }
    pos.needsUpdate = true;
    this.tongue.geometry.computeVertexNormals();
  }
}
