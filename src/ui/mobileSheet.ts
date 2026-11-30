/**
 * The controls drawer on narrow screens: a bottom sheet with a drag handle and three
 * resting heights. On wide screens the same element is a fixed side panel and none of
 * this is active.
 */

export type SheetState = 'peek' | 'half' | 'tall';

/** Resting heights as fractions of the viewport height; 'peek' shows only the handle. */
export const SHEET_HEIGHTS: Record<SheetState, number> = { peek: 0, half: 0.44, tall: 0.72 };
const HANDLE_PX = 36;

/** The resting state nearest to a dragged height (in px). Pure. */
export function nearestSheetState(heightPx: number, viewportPx: number): SheetState {
  let best: SheetState = 'half';
  let bestDistance = Infinity;
  for (const state of Object.keys(SHEET_HEIGHTS) as SheetState[]) {
    const target = Math.max(HANDLE_PX, SHEET_HEIGHTS[state] * viewportPx);
    const distance = Math.abs(target - heightPx);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = state;
    }
  }
  return best;
}

export interface MobileSheet {
  setState(state: SheetState): void;
  readonly state: SheetState;
}

export function createMobileSheet(sheet: HTMLElement, handle: HTMLElement, onChange: () => void): MobileSheet {
  let state: SheetState = 'half';
  let drag: { startY: number; startHeight: number; moved: boolean } | null = null;

  const apply = (heightPx: number | null) => {
    if (heightPx === null) sheet.style.removeProperty('--sheet-height');
    else sheet.style.setProperty('--sheet-height', `${Math.round(heightPx)}px`);
    onChange();
  };
  const rest = () => apply(Math.max(HANDLE_PX, SHEET_HEIGHTS[state] * window.innerHeight));

  const api: MobileSheet = {
    get state() {
      return state;
    },
    setState(next) {
      state = next;
      sheet.dataset.state = next;
      rest();
    },
  };

  handle.addEventListener('pointerdown', (e) => {
    handle.setPointerCapture(e.pointerId);
    drag = { startY: e.clientY, startHeight: sheet.offsetHeight, moved: false };
    sheet.classList.add('dragging');
  });
  handle.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dy = drag.startY - e.clientY;
    if (Math.abs(dy) > 6) drag.moved = true;
    if (drag.moved) apply(Math.min(window.innerHeight * 0.86, Math.max(HANDLE_PX, drag.startHeight + dy)));
  });
  const release = () => {
    if (!drag) return;
    sheet.classList.remove('dragging');
    // A tap toggles between tucked away and half open; a drag settles on the nearest stop.
    if (!drag.moved) api.setState(state === 'peek' ? 'half' : 'peek');
    else api.setState(nearestSheetState(sheet.offsetHeight, window.innerHeight));
    drag = null;
  };
  handle.addEventListener('pointerup', release);
  handle.addEventListener('pointercancel', release);
  window.addEventListener('resize', rest);

  api.setState('half');
  return api;
}
