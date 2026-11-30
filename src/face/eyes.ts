/**
 * Eyes: eyeballs with a procedural iris / pupil, plus separate upper and lower eyelids.
 *
 * Each lid is a hemispherical shell slightly larger than the eyeball, hinged on the
 * horizontal axis through the eye's centre. Rotating the two hemispheres towards each
 * other closes the eye along a natural almond shape that meets at the corners.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng } from '../random/rng';
import type { Vec3 } from './headShape';
import type { EyeShape } from './identity';
import type { RigPose } from './pose';

/** Lid edge elevations in radians (0 = straight ahead, positive = up). */
export const LID = {
  upperOpen: 0.5,
  heavyDrop: 0.5,
  lowerOpen: -0.56,
  /** Where the lids meet when the eye is shut. */
  closed: -0.3,
  wideExtra: 0.6,
  /** How much the lids follow the eyeball when it looks up or down. */
  followUpper: 0.3,
  followLower: 0.18,
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Elevation of the upper lid edge. `lid`: -1 wide, 0 neutral, 1 closed. Pure. */
export function upperLidAngle(lid: number, heaviness: number, gazePitch: number): number {
  const rest = LID.upperOpen - LID.heavyDrop * clamp01(heaviness) + LID.followUpper * gazePitch;
  if (lid >= 0) return rest + (LID.closed - rest) * Math.min(1, lid);
  // Past -1 the lid keeps retracting (exaggerated terror): up to twice the normal widening.
  return rest + LID.wideExtra * Math.min(2, -lid);
}

/** Elevation of the lower lid edge. `lid`: 0 neutral, 1 raised to the closed line. Pure. */
export function lowerLidAngle(lid: number, gazePitch: number): number {
  const rest = LID.lowerOpen + LID.followLower * gazePitch;
  // Negative values drop the lower lid away (bulging eyes).
  if (lid < 0) return rest - 0.35 * Math.min(1, -lid);
  return rest + (LID.closed - rest) * clamp01(lid);
}

const textureCache = new Map<string, THREE.CanvasTexture>();

/**
 * Eyeball texture in polar layout: the top row is the centre of the pupil, moving down
 * the canvas moves outward across iris and sclera to the back of the eye.
 */
function eyeTexture(shape: EyeShape): THREE.CanvasTexture {
  const key = `${shape.irisAngle.toFixed(3)}|${shape.pupilAngle.toFixed(3)}|${Math.round(shape.irisHue)}|${shape.pupilSlit.toFixed(2)}`;
  const cached = textureCache.get(key);
  if (cached) return cached;
  // Keep the cache small while a slider is being dragged.
  if (textureCache.size > 6) {
    for (const [k, t] of textureCache) {
      t.dispose();
      textureCache.delete(k);
      break;
    }
  }

  const W = 256;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const iris = (shape.irisAngle / Math.PI) * H;
  const pupil = (shape.pupilAngle / Math.PI) * H;
  const hue = shape.irisHue;

  // Sclera, pinker towards the back.
  const sclera = ctx.createLinearGradient(0, iris, 0, H);
  sclera.addColorStop(0, '#f3eee6');
  sclera.addColorStop(0.3, '#efe4d8');
  sclera.addColorStop(0.6, '#e0b3a6');
  sclera.addColorStop(1, '#c58378');
  ctx.fillStyle = sclera;
  ctx.fillRect(0, 0, W, H);

  // A few faint veins creeping in from the back.
  const rng = createRng(`veins-${key}`);
  ctx.strokeStyle = 'rgba(190, 70, 60, 0.35)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 16; i++) {
    let x = rng.range(0, W);
    let y = H * rng.range(0.45, 0.7);
    ctx.beginPath();
    ctx.moveTo(x, y);
    const reach = iris * rng.range(1.5, 2.6);
    while (y > reach) {
      x += rng.range(-5, 5);
      y -= rng.range(4, 10);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Iris: radial colour bands.
  const g = ctx.createLinearGradient(0, pupil, 0, iris);
  g.addColorStop(0, `hsl(${hue + 25}, 55%, 30%)`);
  g.addColorStop(0.35, `hsl(${hue}, 50%, 45%)`);
  g.addColorStop(0.8, `hsl(${hue - 10}, 45%, 33%)`);
  g.addColorStop(1, `hsl(${hue - 15}, 40%, 12%)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, iris);

  // Iris fibres: thin radial streaks, which are vertical lines in this layout.
  for (let x = 0; x < W; x++) {
    const light = rng.range(-1, 1);
    ctx.fillStyle = light > 0 ? `rgba(255, 245, 220, ${0.22 * light})` : `rgba(0, 0, 0, ${-0.28 * light})`;
    ctx.fillRect(x, pupil, 1, (iris - pupil) * rng.range(0.6, 0.95));
  }

  // Soft limbal edge and the pupil.
  const limbus = ctx.createLinearGradient(0, iris * 0.9, 0, iris * 1.08);
  limbus.addColorStop(0, 'rgba(10, 12, 10, 0)');
  limbus.addColorStop(0.6, 'rgba(10, 12, 10, 0.65)');
  limbus.addColorStop(1, 'rgba(10, 12, 10, 0)');
  ctx.fillStyle = limbus;
  ctx.fillRect(0, iris * 0.9, W, iris * 0.18);
  ctx.fillStyle = '#040404';
  if (shape.pupilSlit <= 0) ctx.fillRect(0, 0, W, pupil);
  else {
    // Slit pupil: in this polar layout each column is a direction around the eye, and the
    // columns at u = 0.25 and 0.75 point straight up and down.
    for (let x = 0; x < W; x++) {
      const vertical = Math.abs(Math.sin((x / W) * Math.PI * 2));
      const stretch = 0.16 + 2.1 * Math.pow(vertical, 2.2);
      const radius = pupil * (1 - shape.pupilSlit + shape.pupilSlit * stretch);
      ctx.fillRect(x, 0, 1, Math.min(iris * 0.94, radius));
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  textureCache.set(key, texture);
  return texture;
}

/** A lid: half a spherical shell plus a flat rim that gives the edge some thickness. */
function lidGeometry(outer: number, inner: number, upper: boolean): THREE.BufferGeometry {
  const shell = new THREE.SphereGeometry(outer, 36, 14, 0, Math.PI * 2, upper ? 0 : Math.PI / 2, Math.PI / 2);
  const rim = new THREE.RingGeometry(inner, outer, 36).rotateX(upper ? Math.PI / 2 : -Math.PI / 2);
  const merged = mergeGeometries([shell, rim])!;
  shell.dispose();
  rim.dispose();
  return merged;
}

interface EyeParts {
  holder: THREE.Group;
  restZ: number;
  ball: THREE.Mesh;
  upper: THREE.Mesh;
  lower: THREE.Mesh;
}

export class EyeRig {
  readonly group = new THREE.Group();
  private eyes: EyeParts[] = [];
  private shape: EyeShape | null = null;
  private ballMaterial = new THREE.MeshPhysicalMaterial({ roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03 });
  /**
   * The wet layer: a slightly bulged, clear cap over the iris that contributes only its
   * reflections (additive, black base), which is what makes an eye look moist.
   */
  private corneaMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x000000,
    roughness: 0.03,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private lidMaterial = new THREE.MeshPhysicalMaterial({
    roughness: 0.5,
    sheen: 0.6,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color(0xc0503a),
    side: THREE.DoubleSide,
  });

  constructor() {
    this.group.name = 'eyes';
  }

  /** Rebuild for a new identity. `centers` has one entry per eye, left first. */
  rebuild(centers: Vec3[], shape: EyeShape, lidColor: Vec3): void {
    for (const child of [...this.group.children]) {
      this.group.remove(child);
      child.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
    }
    this.eyes = [];
    this.shape = shape;
    this.ballMaterial.map = eyeTexture(shape);
    this.ballMaterial.needsUpdate = true;
    this.lidMaterial.color.setRGB(lidColor[0], lidColor[1], lidColor[2]);

    // Rotate so the sphere's +Y pole (texture top = pupil) looks out along +Z.
    const ballGeometry = new THREE.SphereGeometry(shape.radius, 48, 32).rotateX(Math.PI / 2);
    // Cornea: a cap a little wider than the iris, pushed forward into a shallow dome. It
    // stays under the lids (which sit at 1.075 x the eye radius).
    const capAngle = Math.min(1.3, shape.irisAngle * 1.25);
    const corneaGeometry = new THREE.SphereGeometry(shape.radius * 1.008, 32, 12, 0, Math.PI * 2, 0, capAngle).rotateX(Math.PI / 2);
    const corneaPos = corneaGeometry.attributes.position;
    for (let i = 0; i < corneaPos.count; i++) {
      const z = corneaPos.getZ(i) / shape.radius;
      const bulge = Math.max(0, (z - Math.cos(capAngle)) / (1 - Math.cos(capAngle)));
      corneaPos.setZ(i, corneaPos.getZ(i) + shape.radius * 0.045 * bulge * bulge);
    }
    corneaGeometry.computeVertexNormals();
    const upperGeometry = lidGeometry(shape.radius * 1.075, shape.radius * 1.0, true);
    const lowerGeometry = lidGeometry(shape.radius * 1.075, shape.radius * 1.0, false);

    centers.forEach((center, index) => {
      const holder = new THREE.Group();
      holder.position.set(center[0], center[1], center[2]);
      const ball = new THREE.Mesh(ballGeometry, this.ballMaterial);
      ball.rotation.order = 'YXZ';
      ball.receiveShadow = true;
      // The cornea is a child of the eyeball, so it follows the gaze.
      const cornea = new THREE.Mesh(corneaGeometry, this.corneaMaterial);
      cornea.renderOrder = 2;
      ball.add(cornea);

      // Tilt raises the outer corner, so it mirrors between the two eyes.
      const lids = new THREE.Group();
      const outward = centers.length === 1 ? 0 : index === 0 ? 1 : -1;
      lids.rotation.z = shape.tilt * outward;
      const upper = new THREE.Mesh(upperGeometry, this.lidMaterial);
      const lower = new THREE.Mesh(lowerGeometry, this.lidMaterial);
      for (const lid of [upper, lower]) {
        lid.castShadow = true;
        lid.receiveShadow = true;
      }
      lids.add(upper, lower);
      holder.add(ball, lids);
      this.group.add(holder);
      this.eyes.push({ holder, restZ: center[2], ball, upper, lower });
    });
  }

  setPose(pose: RigPose): void {
    if (!this.shape) return;
    this.eyes.forEach((eye, index) => {
      const side = Math.min(index, 1);
      eye.holder.position.z = eye.restZ + pose.eyePop;
      eye.ball.rotation.set(-pose.gazePitch, pose.gazeYaw, 0);
      // Mesh rotation about X is positive-downwards at the front, hence the minus signs.
      eye.upper.rotation.x = -upperLidAngle(pose.upperLid[side], this.shape!.lidHeaviness, pose.gazePitch);
      eye.lower.rotation.x = -lowerLidAngle(pose.lowerLid[side], pose.gazePitch);
    });
  }
}
