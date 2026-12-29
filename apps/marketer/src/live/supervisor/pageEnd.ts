// A pane that is hidden or awaiting its first layout must never prefetch.
export function nearPageEnd({ viewport, content, offset }: { viewport: number; content: number; offset: number }) {
  return viewport > 0 && content > 0 && content - Math.max(0, offset) - viewport <= Math.min(240, viewport * 0.35);
}
