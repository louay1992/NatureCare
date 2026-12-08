// The geometry of preparing a photo before it is uploaded from the web build (no React, no DOM: tested in Node).
// On the phone the image picker crops and re-encodes; the browser hands over the original file (often 2–6 MB, PNG,
// WebP), so the web build crops and re-encodes it itself (media/webImage.ts) to what the server accepts.
import { DECELERATION, project, rubberClamp } from "../../../../../packages/naturecare-ui/src/physics.ts";

export type Size = { width: number; height: number };
export type Pan = { x: number; y: number };
export type Crop = { sx: number; sy: number; size: number };

/** The zoom levels of the crop frame (− and + move one step). */
export const ZOOM_STEPS = [1, 1.25, 1.5, 2, 2.5, 3] as const;
/** A pinch or a trackpad zooms freely between the smallest and the largest step. */
export const ZOOM_MIN = ZOOM_STEPS[0];
export const ZOOM_MAX = ZOOM_STEPS[ZOOM_STEPS.length - 1];
/** How far past ×1 or ×3 a pinch may pull before it springs back (zoom units: never half a step beyond). */
const ZOOM_GIVE = 0.5;
/** Larger than this is refused before decoding (a phone could run out of memory on it). */
export const MAX_SOURCE_BYTES = 40 * 1024 * 1024;

/** The size that fits within `maxSide` on its longest side, never enlarged. */
export function fitWithin(width: number, height: number, maxSide: number): Size {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Frame pixels per photo pixel: the short side fills the frame at ×1. */
const scaleOf = (photo: Size, frame: number, zoom: number) => (frame / Math.min(photo.width, photo.height)) * zoom;

/** The drag offset (frame pixels, from centred) kept so that the photo always covers the frame. */
export function clampPan(photo: Size, frame: number, zoom: number, pan: Pan): Pan {
  const s = scaleOf(photo, frame, zoom);
  const slackX = Math.max(0, (photo.width * s - frame) / 2), slackY = Math.max(0, (photo.height * s - frame) / 2);
  const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v)) || 0;
  return { x: clamp(pan.x, slackX), y: clamp(pan.y, slackY) };
}

/** Where the photo shows while the finger drags it: 1:1 inside the frame's slack, and past an edge Apple's rubber band
 *  (it goes on a little, less the further she pulls), so the edge is felt instead of hit. */
export function dragPan(photo: Size, frame: number, zoom: number, raw: Pan): Pan {
  const edge = clampPan(photo, frame, zoom, { x: Infinity, y: Infinity });
  return { x: rubberClamp(raw.x, -edge.x, edge.x, frame), y: rubberClamp(raw.y, -edge.y, edge.y, frame) };
}

/** The inverse of rubberClamp: the value that shows `shown` (a value caught while it springs back from past a bound). */
function unrubberClamp(shown: number, min: number, max: number, dimension: number, constant = 0.55): number {
  const back = (over: number) => {
    const size = Math.min(Math.abs(over), dimension * 0.999);
    return Math.sign(over) * (dimension / constant) * (1 / (1 - size / dimension) - 1);
  };
  if (shown > max) return max + back(shown - max);
  if (shown < min) return min + back(shown - min);
  return shown;
}

/** No jump on grab: the drag origin that shows the photo exactly where it is now, even caught past an edge while a
 *  release still springs it back (dragPan of it gives `shown` again). */
export function grabPan(photo: Size, frame: number, zoom: number, shown: Pan): Pan {
  const edge = clampPan(photo, frame, zoom, { x: Infinity, y: Infinity });
  return { x: unrubberClamp(shown.x, -edge.x, edge.x, frame), y: unrubberClamp(shown.y, -edge.y, edge.y, frame) };
}

/** No jump on a pinch: the zoom a pinch starts from to show `shown` (a zoom springing back from past ×3 or below ×1). */
export function grabZoom(shown: number): number {
  return unrubberClamp(shown, ZOOM_MIN, ZOOM_MAX, ZOOM_GIVE);
}

/** Where a release lands: carried on along the throw (the project's momentum projection, 0.998, px per ms), then kept
 *  inside the frame. A release at rest stays where she let go; one past an edge returns to it. */
export function releasePan(photo: Size, frame: number, zoom: number, raw: Pan, velocity: Pan): Pan {
  return clampPan(photo, frame, zoom, { x: project(raw.x, velocity.x, DECELERATION.normal), y: project(raw.y, velocity.y, DECELERATION.normal) });
}

/** The speed a release carries: the last move's (px per ms) while the finger was still moving as it lifted. A finger
 *  that stopped, then lifted, throws nothing (the responder keeps its last move's speed however long she held still).
 *  Two events a fraction of a millisecond apart read as an impossible speed: it is held to a finger's top speed. */
const TOP_SPEED = 8;
export function releaseVelocity(velocity: Pan, msSinceMove: number): Pan {
  if (msSinceMove > 100) return { x: 0, y: 0 };
  const speed = Math.hypot(velocity.x, velocity.y);
  if (!Number.isFinite(speed)) return { x: 0, y: 0 };
  return speed > TOP_SPEED ? { x: (velocity.x / speed) * TOP_SPEED, y: (velocity.y / speed) * TOP_SPEED } : velocity;
}

/** The zoom two fingers ask for: the zoom at their start times how far they spread, 1:1 between ×1 and ×3 and resisting
 *  past either (a release springs back to the range). */
export function pinchScale(startZoom: number, startDistance: number, distance: number): number {
  return rubberClamp((startZoom * distance) / Math.max(1, startDistance), ZOOM_MIN, ZOOM_MAX, ZOOM_GIVE);
}

/** The drag offset that keeps the point of the photo that was between the fingers under them (frame pixels from the
 *  frame's centre): the photo point is (mid − pan) / zoom, and stays so at the new midpoint and zoom. */
export function pinchPan(start: { mid: Pan; pan: Pan; zoom: number }, mid: Pan, zoom: number): Pan {
  const ratio = zoom / start.zoom;
  return { x: mid.x - (start.mid.x - start.pan.x) * ratio, y: mid.y - (start.mid.y - start.pan.y) * ratio };
}

/** A trackpad pinch (the browser's ctrl + wheel): each event scales smoothly, kept between ×1 and ×3. */
export function wheelZoom(zoom: number, deltaY: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom * Math.exp(-deltaY / 100)));
}

/** «تكبير ×1.5»: a free zoom reads at two decimals at most. */
export function zoomLabel(zoom: number): string {
  return `تكبير ×${Math.round(zoom * 100) / 100}`;
}

/** The square of the photo (in its own pixels) seen through the frame. */
export function cropRect(photo: Size, frame: number, zoom: number, pan: Pan): Crop {
  const s = scaleOf(photo, frame, zoom);
  const p = clampPan(photo, frame, zoom, pan);
  const size = frame / s;
  return { sx: (photo.width - size) / 2 - p.x / s, sy: (photo.height - size) / 2 - p.y / s, size };
}

/** The next zoom step up (+1) or down (−1) from the current zoom. */
export function nextZoom(zoom: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_STEPS.find((z) => z > zoom + 1e-6) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
  return [...ZOOM_STEPS].reverse().find((z) => z < zoom - 1e-6) ?? ZOOM_STEPS[0];
}

/** Why a picked file cannot be prepared ("" when it can be tried). */
export function imageProblem(file: { type: string; size: number }): string {
  if (!file.type.startsWith("image/")) return "اختاري صورة (JPG أو PNG أو WebP).";
  if (file.size === 0) return "الملف فارغ. اختاري صورة أخرى.";
  if (file.size > MAX_SOURCE_BYTES) return "الصورة كبيرة جداً. اختاري صورة أصغر أو التقطي لقطة شاشة لها.";
  return "";
}
