export function rewardProgress(available: number, target: number, visible: boolean) {
  if (!visible || !Number.isFinite(available) || !Number.isFinite(target) || target <= 0) return null;
  const earned = Math.max(0, Math.min(target, available)),
    ratio = earned / target;
  return { earned, ratio, percent: Math.round(100 * ratio), label: available + " من " + target + " نقطة" };
}
// Only item counts use this. Align by units when the number of places changes.
export function quantityColumns(before: number, after: number) {
  const old = String(before),
    value = String(after);
  return [...value].map((digit, i) => {
    const place = value.length - 1 - i,
      prev = old[old.length - 1 - place];
    return { digit, prev, place, changed: prev !== digit };
  });
}
