/**
 * Orbit camera with unrestricted yaw AND pitch (it can go over the top and underneath
 * without hitting a pole lock), wheel / pinch zoom, and panning.
 *
 * Desktop: left-drag rotate, right-drag or shift-drag pan, wheel zoom.
 * Touch:   one finger rotate, two-finger pinch zoom + drag pan.
 *
 * Orientation is built from quaternions rather than lookAt(), so there is no
 * degenerate direction.
 */
import * as THREE from 'three';
import { VIEWS, type ViewName } from './views';

const FOV = 28;
/** What the home view has to fit: the head and neck, with the ears. */
const DEFAULT_FRAME = { centerY: -0.38, halfHeight: 1.55, halfWidth: 1.08 };
const FRAME_MARGIN = 1.08;
const MIN_DISTANCE = 0.3;
const MAX_DISTANCE = 24;
const TAU = Math.PI * 2;

interface Pose {
  yaw: number;
  pitch: number;
  distance: number;
  target: THREE.Vector3;
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

export class HeadCamera {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 100);
  private pose: Pose;
  private goal: Pose;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch: { distance: number; midX: number; midY: number } | null = null;
  private qYaw = new THREE.Quaternion();
  private qPitch = new THREE.Quaternion();
  /** Set by gestures; cleared when a preset is applied. Used to keep the home framing on resize. */
  private userMoved = false;
  private frameBox = { ...DEFAULT_FRAME };
  /** Vertical screen fraction to leave free at the bottom (mobile drawer). */
  bottomInset = 0;

  constructor(private element: HTMLElement) {
    const home = this.homePose();
    this.pose = { ...home, target: home.target.clone() };
    this.goal = { ...home, target: home.target.clone() };
    this.bind();
    this.apply();
  }

  private get aspect(): number {
    return this.camera.aspect;
  }

  private homeDistance(): number {
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const usable = Math.max(0.3, 1 - this.bottomInset);
    const byHeight = this.frameBox.halfHeight / (t * usable);
    const byWidth = this.frameBox.halfWidth / (t * this.aspect);
    return Math.min(MAX_DISTANCE, Math.max(byHeight, byWidth) * FRAME_MARGIN);
  }

  private homePose(): Pose {
    return { yaw: 0, pitch: 0, distance: this.homeDistance(), target: new THREE.Vector3(0, this.frameBox.centerY, 0) };
  }

  /**
   * Tell the camera how big the head currently is. This never moves the camera by itself
   * (sliders should not make the view jump); the next preset view / reset frames to it.
   */
  setFrame(bounds: { minY: number; maxY: number; halfWidth: number }): void {
    this.frameBox = {
      centerY: (bounds.minY + bounds.maxY) / 2,
      // A little headroom: in 3/4 and profile views perspective pushes the near edge of the
      // neck lower on screen than a straight-on measurement suggests.
      halfHeight: (bounds.maxY - bounds.minY) / 2 + 0.14,
      // Profile and 3/4 views need about as much room as the front view.
      halfWidth: Math.max(bounds.halfWidth, 1.0),
    };
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (!this.userMoved) {
      this.goal.distance = this.pose.distance = this.homeDistance();
    }
    this.apply();
  }

  /** Fraction of the screen height covered by a bottom panel; the face is framed above it. */
  setBottomInset(inset: number): void {
    // Exact comparison on purpose: with a tolerance, the framing after a sheet animation
    // depended on where the animation's last intermediate step happened to land.
    if (inset === this.bottomInset) return;
    this.bottomInset = inset;
    if (!this.userMoved) this.goal.distance = this.pose.distance = this.homeDistance();
    this.apply();
  }

  /** Go to a preset view. Resets zoom and pan to the home framing. */
  setView(name: ViewName, instant = false): void {
    const view = VIEWS[name];
    const home = this.homePose();
    // Take the short way round from wherever the camera currently is.
    this.goal.yaw = nearestAngle(view.yaw, this.pose.yaw);
    this.goal.pitch = nearestAngle(view.pitch, this.pose.pitch);
    this.goal.distance = home.distance;
    this.goal.target.copy(home.target);
    this.userMoved = false;
    if (instant) this.snapToGoal();
  }

  /** Close-up: look straight at a point from the given distance. */
  focusOn(point: { x: number; y: number; z: number }, distance: number, yaw = 0, pitch = 0, instant = false): void {
    this.goal.yaw = nearestAngle(yaw, this.pose.yaw);
    this.goal.pitch = nearestAngle(pitch, this.pose.pitch);
    this.goal.distance = THREE.MathUtils.clamp(distance, MIN_DISTANCE, MAX_DISTANCE);
    this.goal.target.set(point.x, point.y, point.z);
    this.userMoved = true;
    if (instant) this.snapToGoal();
  }

  reset(instant = false): void {
    this.setView('front', instant);
  }

  private snapToGoal(): void {
    this.pose.yaw = this.goal.yaw;
    this.pose.pitch = this.goal.pitch;
    this.pose.distance = this.goal.distance;
    this.pose.target.copy(this.goal.target);
    this.apply();
  }

  /** Advance smoothing. Returns true while the camera is still moving. */
  update(dt: number): boolean {
    const k = 1 - Math.exp(-dt * 14);
    const p = this.pose;
    const g = this.goal;
    const before = Math.abs(g.yaw - p.yaw) + Math.abs(g.pitch - p.pitch) + Math.abs(g.distance - p.distance) / p.distance + g.target.distanceTo(p.target);
    if (before < 1e-5) return false;
    p.yaw += (g.yaw - p.yaw) * k;
    p.pitch += (g.pitch - p.pitch) * k;
    p.distance += (g.distance - p.distance) * k;
    p.target.lerp(g.target, k);
    this.apply();
    return true;
  }

  private apply(): void {
    const { yaw, pitch, distance, target } = this.pose;
    this.qYaw.setFromAxisAngle(Y_AXIS, yaw);
    this.qPitch.setFromAxisAngle(X_AXIS, -pitch);
    this.camera.quaternion.copy(this.qYaw).multiply(this.qPitch);
    this.camera.position.set(0, 0, distance).applyQuaternion(this.camera.quaternion).add(target);
    // Shift the picture up when a bottom drawer covers part of the screen.
    if (this.bottomInset > 0) {
      const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
      const shift = -this.bottomInset * t * distance;
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
      this.camera.position.addScaledVector(up, shift);
    }
    this.camera.near = Math.max(0.01, distance * 0.05);
    this.camera.far = distance + 20;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  // ---- gestures -------------------------------------------------------------------

  private rotateBy(dx: number, dy: number): void {
    const speed = (Math.PI * 1.1) / Math.min(this.element.clientWidth, this.element.clientHeight);
    // When the camera is upside down, flip yaw so the head still follows the finger.
    const upright = Math.cos(this.goal.pitch) >= 0 ? 1 : -1;
    this.goal.yaw -= dx * speed * upright;
    this.goal.pitch += dy * speed;
    this.userMoved = true;
  }

  private panBy(dx: number, dy: number): void {
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const unitsPerPixel = (2 * t * this.goal.distance) / this.element.clientHeight;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.goal.target.addScaledVector(right, -dx * unitsPerPixel).addScaledVector(up, dy * unitsPerPixel);
    this.goal.target.clampLength(0, 3);
    this.userMoved = true;
  }

  private zoomBy(factor: number): void {
    this.goal.distance = THREE.MathUtils.clamp(this.goal.distance * factor, MIN_DISTANCE, MAX_DISTANCE);
    this.userMoved = true;
  }

  private bind(): void {
    const el = this.element;

    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.pinch = null;
    });

    el.addEventListener('pointermove', (e) => {
      const last = this.pointers.get(e.pointerId);
      if (!last) return;
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      last.x = e.clientX;
      last.y = e.clientY;

      if (this.pointers.size === 1) {
        const pan = e.pointerType === 'mouse' && (e.buttons === 2 || e.buttons === 4 || e.shiftKey);
        if (pan) this.panBy(dx, dy);
        else this.rotateBy(dx, dy);
      } else if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        if (this.pinch) {
          if (distance > 1) this.zoomBy(this.pinch.distance / distance);
          this.panBy(midX - this.pinch.midX, midY - this.pinch.midY);
        }
        this.pinch = { distance, midX, midY };
      }
    });

    const release = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      this.pinch = null;
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);

    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const delta = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
        this.zoomBy(Math.exp(delta * 0.0012));
      },
      { passive: false },
    );
  }
}

/** The angle equivalent to `angle` (mod 2*pi) that is closest to `reference`. */
export function nearestAngle(angle: number, reference: number): number {
  return angle + Math.round((reference - angle) / TAU) * TAU;
}
