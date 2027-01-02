// Travel of the bottom marker including its short settle past the selected icon.
export function markerProgress(t: number) {
  "worklet";
  return 1 - (1 - t) ** 3 * (1 + 0.87 * t) * (1 - 1.6 * t);
}
