// Pull to refresh in the browser, as pure rules (RefreshControl.web.tsx draws it). The list follows the finger with a
// growing resistance, like the phones' pull: free at first, never past PULL_MAX. Letting go past PULL_TRIGGER refreshes;
// the list then rests at PULL_REST under the spinning mark until the refresh ends.

export const PULL_TRIGGER = 64;
export const PULL_MAX = 120;
export const PULL_REST = 56;
/** The finger has to travel this far down, mostly vertically, before the pull starts (a tap or a sideways swipe never does). */
export const PULL_SLOP = 8;
/** A refresh that ends sooner still shows its spinner this long, so it reads as done rather than flickering. */
export const PULL_MIN_SPIN = 500;

/** How far the list moves for a finger that has travelled `finger` px down since the pull started. */
export function pullDistance(finger: number): number {
  if (!(finger > 0)) return 0;
  return PULL_MAX * (1 - 1 / (finger / PULL_MAX + 1));
}

/** 0 → 1 as the pull reaches the point where letting go refreshes. */
export function pullProgress(distance: number): number {
  return Math.max(0, Math.min(1, distance / PULL_TRIGGER));
}

/** Whether a finger's move from where it touched starts a pull (down, mostly vertical, past the slop). */
export function startsPull(dx: number, dy: number): "pull" | "wait" | "never" {
  if (dy < -4 || Math.abs(dx) > 10 && Math.abs(dx) > dy) return "never";
  return dy > PULL_SLOP && dy > Math.abs(dx) * 1.2 ? "pull" : "wait";
}

/** Whether an element with this CSS touch-action keeps a vertical drag for itself (a drag surface: the wallet's gold
 *  cord, a slide to confirm, a zoomed photo), so a pull to refresh must not start from a touch on it. A swipe surface
 *  (pan-y) leaves vertical drags to the page, and so to the pull. */
export function ownsVerticalDrag(touchAction: string): boolean {
  const value = touchAction.trim().toLowerCase();
  if (!value || value === "auto" || value === "manipulation") return false;
  return !/(^|\s)pan-(y|down)(\s|$)/.test(value);
}
