/** A label fits its tab's cell (the smallest phones, a zoomed browser page): it shrinks to 10 before it is ever cut, and
 * below that only the selected tab keeps its label (the others keep their icon and their spoken name). */
export function navLabelFit(size: number, cell: number): { size: number; inactive: boolean } {
  if (!(cell > 0)) return { size, inactive: true };
  const fitted = Math.min(size, Math.floor(cell / 4.6));
  return fitted >= 10 ? { size: fitted, inactive: true } : { size: Math.min(size, 11), inactive: false };
}
