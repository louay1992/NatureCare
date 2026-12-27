// Widths include clear space for each label and its optional notification dot. Keep all sections
// visible when the row can borrow space from shorter labels, even if an equal fifth is too small.
export function rewardSectionLayout(viewport: number, labels: readonly { full: number; compact: number }[], touch: number) {
  const available = Math.floor(viewport);
  const full = labels.map((item) => Math.max(touch, item.full));
  const compact = labels.map((item) => Math.max(touch, item.compact));
  const sum = (values: number[]) => values.reduce((total, width) => total + width, 0);
  const wrap = sum(full) > available;
  const minimum = wrap ? compact : full;
  const spare = available - sum(minimum);
  if (spare < 0) {
    // At large sizes let labels breathe in the horizontal rail; no word needs breaking.
    return { rail: true, wrap, widths: minimum.map((width) => width + 8) };
  }
  const segment = available / minimum.length;
  const equal = minimum.every((width) => width <= segment);
  const widths = minimum.map((width) => equal ? segment : width + spare / minimum.length);
  return { rail: false, wrap, widths };
}
