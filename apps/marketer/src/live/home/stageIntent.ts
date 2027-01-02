// Distances are fractions of a card, velocity in px/ms.
export function stageIntent(dx: number, current: number, velocity: number, width: number) {
  "worklet";
  const predicted = current + (velocity * 100) / Math.max(1, width);
  return Math.abs(dx) > 0.034 &&
    Math.sign(dx) === Math.sign(predicted) &&
    (Math.abs(predicted) > 0.28 || (Math.abs(velocity) > 0.51 && Math.sign(velocity) === Math.sign(dx)))
    ? Math.sign(dx)
    : 0;
}
