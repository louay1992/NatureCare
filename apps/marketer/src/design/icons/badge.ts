// The count badge shared by the bag and the bell in the animated family: the same size, type and motion, so the two
// read as one family. The text is always the real count (never an animated in-between number), capped at «99+».

/** "" for nothing to show, "1"…"99", then "99+". Fractions and nonsense never reach the badge. */
export function badgeText(count: number): string {
  if (!Number.isFinite(count) || count < 1) return "";
  const whole = Math.floor(count);
  return whole > 99 ? "99+" : String(whole);
}

/** The badge's width for its text: a circle for one digit, a pill that never clips «99+». Height is 20. */
export function badgeWidth(text: string): number {
  if (text.length <= 1) return 20;
  if (text.length === 2) return 24;
  return 30;
}
