// The toasts' pure rules, kept apart from React Native so the apps' node tests can read them.
//
// Where the stack sits: the host passes the status bar's height (`topInset`) because the kit has no safe-area
// dependency of its own. With Android edge-to-edge (SDK 58) and in an installed PWA the status bar is drawn over the
// app, so a stack placed at a bare 8dp lands under the clock and the battery. The gap is added to the inset, never
// used instead of it, and a missing or nonsense inset falls back to the gap alone rather than to a negative top.
export const TOAST_GAP = 8;
export const toastTop = (inset: number) => (Number.isFinite(inset) && inset > 0 ? inset : 0) + TOAST_GAP;

// Which layer draws the stack. The provider draws it in the root window, but a React Native Modal is its own window on
// Android and a fixed portal above #root on the web, so a toast fired while a sheet or a full-screen viewer is open
// would be drawn behind it and stay unseen until it closed. Each open Modal mounts a `ToastLayer`, which registers
// here; the most recently mounted one is on top and draws the stack, and with none open the root draws it again.
export type ToastHost = number | "root";
export const addLayer = (layers: readonly number[], id: number): number[] => (layers.includes(id) ? [...layers] : [...layers, id]);
export const removeLayer = (layers: readonly number[], id: number): number[] => layers.filter((layer) => layer !== id);
export const activeLayer = (layers: readonly number[]): ToastHost => (layers.length ? layers[layers.length - 1] : "root");

// A card that moves between layers (a sheet opens or closes while it shows) is mounted again in its new host. Its
// clock is read from when it was first shown, so it neither replays its drop-in nor starts its time over: it carries
// on from where it was. Whether it plays its entrance is decided by whether any host has drawn it yet (`drawn`), not
// by its age: a toast fired during a heavy render can reach the screen a few hundred milliseconds late and still
// deserves its drop-in. `total` is null for a sticky toast (a problem with an action), which waits to be dismissed.
export function toastClock({ shownAt, total, now, drawn }: { shownAt: number; total: number | null; now: number; drawn: boolean }) {
  const age = Math.max(0, now - shownAt);
  return { entered: drawn, remaining: total == null ? null : Math.max(0, total - age) };
}
