// Pure geometry for RtlRail: where a chosen child sits, and how far the rail scrolls to keep it clear of the edge fades.
// The rail scrolls left to right with its children reversed, so the first child sits at the right-hand end.

/** A child's frame in the rail's content: `x` from the content's left edge (onLayout), or `end`, its distance from the
 * right-hand start, which stays valid when the content grows or a later child changes width. */
export type RailFrame = { x: number; width: number } | { end: number; width: number };

export type RailView = { offset: number; viewport: number; content: number };

/** Frames of children laid from the right-hand start with no gap, from their widths in order. */
export function railEnds(widths: readonly number[]): { end: number; width: number }[] {
  let end = 0;
  return widths.map((width) => {
    const frame = { end, width };
    end += width;
    return frame;
  });
}

/** The scroll offset that keeps `frame` at least `inset` px from both edges, or null when it already is (or when
 * nothing is measured, or nothing overflows). */
export function revealScroll(frame: RailFrame, view: RailView, inset: number): number | null {
  const { offset, viewport, content } = view;
  if (!viewport || !content || content <= viewport) return null;
  const x = "x" in frame ? frame.x : content - frame.end - frame.width;
  let next = offset;
  if (x < offset + inset) next = x - inset;
  else if (x + frame.width > offset + viewport - inset) next = x + frame.width - viewport + inset;
  next = Math.max(0, Math.min(content - viewport, next));
  return Math.abs(next - offset) > 1 ? next : null;
}
