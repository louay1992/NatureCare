// Hold-to-scan (owner's decision, 7 December 2026): the camera reads a barcode only while the captain holds the scan
// button, at most one code per press, and the product is checked when the finger lifts. A pack that merely passes
// through the frame, or the one beside it, is never read by itself.

export interface TriggerState {
  /** The scan button is held down. */
  holding: boolean;
  /** The code caught during this press, waiting for the release. */
  code: string | null;
}

export const idleTrigger: TriggerState = { holding: false, code: null };

/** A new press starts clean: the last code is forgotten, so the same pack can be scanned twice on purpose. */
export function pressTrigger(_: TriggerState): TriggerState {
  return { holding: true, code: null };
}

/** The camera is reading only while the button is held and nothing has been caught in this press yet. */
export function triggerReading(state: TriggerState): boolean {
  return state.holding && state.code === null;
}

/** A code from the camera counts only while reading; whatever it sees afterwards in the same press is ignored. */
export function readTrigger(state: TriggerState, raw: string): TriggerState {
  const code = raw.trim();
  if (!code || !triggerReading(state)) return state;
  return { ...state, code };
}

/** Lifting the finger ends the press and hands over the code to check, if one was caught. */
export function releaseTrigger(state: TriggerState): { state: TriggerState; code: string | null } {
  return { state: idleTrigger, code: state.holding ? state.code : null };
}

// Nearest to the middle (owner's decision, 7 December 2026): in a crowded shelf, only a code whose middle sits inside
// the bright scan window counts, and among the codes caught in one short moment the one nearest the middle wins. The
// camera on Android hands over one code per frame, so the moment gathers the codes of a few frames.

/** A code's box in the viewfinder, in the same units as the viewfinder's size. */
export interface Box { x: number; y: number; width: number; height: number }
export interface Size { width: number; height: number }

/** The bright window inside the viewfinder, as fractions of its size (the dim edges are outside it). */
export const scanWindow = { left: 0.09, right: 0.91, top: 0.22, bottom: 0.78 } as const;

/** Where a code sits: inside the window or not, and how far its middle is from the viewfinder's middle (0 at the
 *  middle, 1 at the window's edge). Null when the camera gave no usable box or the viewfinder is not measured yet. */
export function placeInFrame(box: Box | undefined, view: Size): { inside: boolean; distance: number } | null {
  if (!box || !(box.width > 0) || !(box.height > 0) || !(view.width > 0) || !(view.height > 0)) return null;
  const cx = (box.x + box.width / 2) / view.width, cy = (box.y + box.height / 2) / view.height;
  const inside = cx >= scanWindow.left && cx <= scanWindow.right && cy >= scanWindow.top && cy <= scanWindow.bottom;
  const dx = (cx - 0.5) / (0.5 - scanWindow.left), dy = (cy - 0.5) / (0.5 - scanWindow.top);
  return { inside, distance: Math.round(Math.hypot(dx, dy) * 1000) / 1000 };
}

/** The code to keep from one moment of reads: the placed code nearest the middle; a code the camera could not place
 *  only when no placed code is inside; never a code outside the window. */
export function pickNearest(reads: { code: string; box?: Box }[], view: Size): string | null {
  let best: { code: string; distance: number } | null = null, unplaced: string | null = null;
  for (const read of reads) {
    const place = placeInFrame(read.box, view);
    if (!place) { unplaced ??= read.code; continue; }
    if (place.inside && (!best || place.distance < best.distance)) best = { code: read.code, distance: place.distance };
  }
  return best?.code ?? unplaced;
}
