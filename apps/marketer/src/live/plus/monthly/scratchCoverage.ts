export const SCRATCH_THRESHOLD = 60;
export const SCRATCH_COLUMNS = 48;
export const SCRATCH_ROWS = 28;
export const SCRATCH_RADIUS = 22;

/** Mark the sampled surface swept by the same round brush that cuts the mask. Repeated strokes add no area. */
export function markScratch(
  cells: number[], width: number, height: number,
  fromX: number, fromY: number, toX: number, toY: number,
) {
  "worklet";
  const columnWidth = width / SCRATCH_COLUMNS;
  const rowHeight = height / SCRATCH_ROWS;
  const left = Math.max(0, Math.floor((Math.min(fromX, toX) - SCRATCH_RADIUS) / columnWidth));
  const right = Math.min(SCRATCH_COLUMNS - 1, Math.floor((Math.max(fromX, toX) + SCRATCH_RADIUS) / columnWidth));
  const top = Math.max(0, Math.floor((Math.min(fromY, toY) - SCRATCH_RADIUS) / rowHeight));
  const bottom = Math.min(SCRATCH_ROWS - 1, Math.floor((Math.max(fromY, toY) + SCRATCH_RADIUS) / rowHeight));
  const dx = toX - fromX;
  const dy = toY - fromY;
  const lengthSquared = dx * dx + dy * dy;
  let added = 0;
  for (let row = top; row <= bottom; row++) {
    for (let column = left; column <= right; column++) {
      const index = row * SCRATCH_COLUMNS + column;
      if (cells[index]) continue;
      const x = (column + 0.5) * columnWidth - fromX;
      const y = (row + 0.5) * rowHeight - fromY;
      const along = lengthSquared ? Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared)) : 0;
      const u = x - along * dx;
      const v = y - along * dy;
      if (u * u + v * v <= SCRATCH_RADIUS * SCRATCH_RADIUS) {
        cells[index] = 1;
        added++;
      }
    }
  }
  return added;
}
