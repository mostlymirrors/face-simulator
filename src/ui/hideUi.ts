/**
 * Hide every control for a clean full-screen face: H on a keyboard, a double tap on the
 * face on touch screens, or the small corner button (which stays, dimmed, so there is
 * always a way back).
 */

const DOUBLE_TAP_MS = 320;
const TAP_SLOP_PX = 24;
const TAP_PRESS_MS = 260;

export interface TapSample {
  time: number;
  x: number;
  y: number;
}

/** True if `tap` completes a double tap with `previous`. Pure. */
export function isDoubleTap(previous: TapSample | null, tap: TapSample): boolean {
  return (
    previous !== null &&
    tap.time - previous.time <= DOUBLE_TAP_MS &&
    Math.hypot(tap.x - previous.x, tap.y - previous.y) <= TAP_SLOP_PX
  );
}

export interface HideUi {
  readonly hidden: boolean;
  set(hidden: boolean): void;
  toggle(): void;
}

export function createHideUi(canvas: HTMLElement, button: HTMLElement, onChange: (hidden: boolean) => void): HideUi {
  let hidden = false;
  const api: HideUi = {
    get hidden() {
      return hidden;
    },
    set(next) {
      if (next === hidden) return;
      hidden = next;
      document.body.classList.toggle('ui-hidden', hidden);
      button.textContent = hidden ? 'Show UI' : 'Hide UI';
      button.setAttribute('aria-pressed', String(hidden));
      onChange(hidden);
    },
    toggle() {
      api.set(!hidden);
    },
  };

  button.addEventListener('click', () => api.toggle());

  window.addEventListener('keydown', (e) => {
    const target = e.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return;
    if ((e.key === 'h' || e.key === 'H') && !e.ctrlKey && !e.metaKey && !e.altKey) api.toggle();
  });

  // Double tap on the face. A tap is a short press that barely moves, so rotating or
  // pinching the camera never counts.
  let down: TapSample | null = null;
  let lastTap: TapSample | null = null;
  let touches = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    touches++;
    down = touches === 1 ? { time: e.timeStamp, x: e.clientX, y: e.clientY } : null;
    if (touches > 1) lastTap = null;
  });
  const up = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    touches = Math.max(0, touches - 1);
    if (!down) return;
    const quick = e.timeStamp - down.time <= TAP_PRESS_MS;
    const still = Math.hypot(e.clientX - down.x, e.clientY - down.y) <= TAP_SLOP_PX;
    down = null;
    if (!quick || !still) {
      lastTap = null;
      return;
    }
    const tap = { time: e.timeStamp, x: e.clientX, y: e.clientY };
    if (isDoubleTap(lastTap, tap)) {
      lastTap = null;
      api.toggle();
    } else lastTap = tap;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', () => {
    touches = Math.max(0, touches - 1);
    down = null;
    lastTap = null;
  });

  return api;
}
