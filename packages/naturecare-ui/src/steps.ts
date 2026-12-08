// When the step indicator folds (Stepper.tsx; reference 2.50 «Steps», owner's brief of 7 December 2026). Each step needs
// about 76 points for its circle and a two-line Arabic name; larger text needs that much more. Below it, the track
// becomes «الخطوة ٢ من ٤» with the current step's name and a segmented bar. Until the row is measured, the full track.

export const STEP_MIN_WIDTH = 76;

export function stepCompact(width: number, count: number, textScale = 1): boolean {
  if (!(width > 0) || count < 1) return false;
  return width / count < STEP_MIN_WIDTH * Math.max(1, textScale);
}

/** Arabic-Indic digits by hand: Hermes and Node without full ICU print Latin ones for toLocaleString("ar"). */
export const arabicDigits = (n: number) => String(n).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);

export function stepCaption(current: number, count: number): string {
  return `الخطوة ${arabicDigits(current + 1)} من ${arabicDigits(count)}`;
}
