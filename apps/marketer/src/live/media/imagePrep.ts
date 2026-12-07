// The geometry of preparing a photo before it is uploaded from the web build (no React, no DOM: tested in Node).
// On the phone the image picker crops and re-encodes; the browser hands over the original file (often 2–6 MB, PNG,
// WebP), so the web build crops and re-encodes it itself (media/webImage.ts) to what the server accepts.

export type Size = { width: number; height: number };
export type Pan = { x: number; y: number };
export type Crop = { sx: number; sy: number; size: number };

/** The zoom levels of the crop frame (− and + move one step). */
export const ZOOM_STEPS = [1, 1.25, 1.5, 2, 2.5, 3] as const;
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
