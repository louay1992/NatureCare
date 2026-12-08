// The download button's rules (owner's brief, 7 December 2026): its progress, its words, and the shapes it draws as it
// goes arrow → flat line → wave → check. The shape functions are worklets, so the button redraws its one path on the UI
// thread every frame; they are plain functions everywhere else (the tests call them directly).

export type DownloadPhase = "idle" | "downloading" | "ready" | "done" | "failed";

/** The share of the file received, or null while its size is unknown (the ring then turns without a number). */
export function progressRatio(written: number, total: number): number | null {
  if (!Number.isFinite(written) || !Number.isFinite(total) || total <= 0) return null;
  return Math.max(0, Math.min(1, written / total));
}

/** Whole percent, held at 99% until the file is really saved: «100%» would promise something that has not happened. */
export function percentLabel(ratio: number): string {
  return `${Math.max(0, Math.min(99, Math.floor(ratio * 100)))}%`;
}

/** What the button does now, for a screen reader (and its tooltip on the web). `what` is «الصورة» or «الفيديو». */
export function downloadLabel(phase: DownloadPhase, ratio: number | null, what: string): string {
  switch (phase) {
    case "downloading": return ratio == null ? `جاري تحميل ${what}` : `جاري تحميل ${what}، ${percentLabel(ratio)}`;
    case "ready": return `اضغطي لحفظ ${what}`;
    case "done": return `تم حفظ ${what} على الجهاز`;
    case "failed": return `تعذّر تحميل ${what}. اضغطي لإعادة المحاولة`;
    default: return `تحميل ${what} على الجهاز`;
  }
}

// All shapes live in a square of side `size`, centred, with the flat line across the middle from 25% to 75%.
const r = (n: number) => {
  "worklet";
  return Math.round(n * 100) / 100;
};
const mix = (a: number, b: number, t: number) => {
  "worklet";
  return a + (b - a) * t;
};

/** The down arrow (a stem and its head) at `collapse` 0, lying down into the flat line at 1: the stem turns to the
 *  horizontal while the head closes onto it. */
export function arrowPath(collapse: number, size: number): string {
  "worklet";
  const c = size / 2, half = size * 0.25, stem = size * 0.27, head = size * 0.17;
  const t = Math.max(0, Math.min(1, collapse));
  // Stem: (c, c−stem) → (c, c+stem) becomes (c−half, c) → (c+half, c).
  const x1 = mix(c, c - half, t), y1 = mix(c - stem, c, t), x2 = mix(c, c + half, t), y2 = mix(c + stem, c, t);
  // Head: the two wings and the tip settle on the line around its middle.
  const tipY = mix(c + stem, c, t);
  const wingY = mix(c + stem - head, c, t);
  const wing = mix(head, half * 0.5, t);
  return `M${r(x1)} ${r(y1)} L${r(x2)} ${r(y2)} M${r(c - wing)} ${r(wingY)} L${r(c)} ${r(tipY)} L${r(c + wing)} ${r(wingY)}`;
}

/** The flat line as a wave of `amplitude` (0–1 of its height budget) moving with `phase` (radians). */
export function wavePath(amplitude: number, phase: number, size: number): string {
  "worklet";
  const c = size / 2, half = size * 0.25, height = size * 0.13 * Math.max(0, Math.min(1, amplitude));
  const steps = 16;
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    // The ends stay pinned to the line, so the wave reads as a vibrating string rather than a sliding curve.
    const y = c + Math.sin(u * Math.PI * 2 * 1.5 + phase) * height * Math.sin(u * Math.PI);
    d += `${i ? " L" : "M"}${r(c - half + u * half * 2)} ${r(y)}`;
  }
  return d;
}

/** The flat line at `grow` 0 bending into a check at 1: its first third dips into the tick's corner, its end rises. */
export function checkPath(grow: number, size: number): string {
  "worklet";
  const c = size / 2, half = size * 0.25;
  const t = Math.max(0, Math.min(1, grow));
  const ax = mix(c - half, c - size * 0.2, t), ay = mix(c, c + size * 0.01, t);
  const bx = mix(c - half / 3, c - size * 0.05, t), by = mix(c, c + size * 0.15, t);
  const ex = mix(c + half, c + size * 0.22, t), ey = mix(c, c - size * 0.15, t);
  return `M${r(ax)} ${r(ay)} L${r(bx)} ${r(by)} L${r(ex)} ${r(ey)}`;
}
