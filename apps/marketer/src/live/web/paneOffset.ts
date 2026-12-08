// A tab's screen stays mounted while hidden (TabPane), but on the web the pane hides with display:none and the browser
// forgets a hidden scroller's offset: Back from an order or a product came back somewhere else in the list (QA on
// WebKit, 8 December 2026). The list reports its scroll and its layout here; a layout of zero height is the pane hiding,
// and the next real layout puts the last offset back on the following frame, without animating. Pure (the scheduler
// is passed in), so tests/pane-offset.test.ts reads it; the phones keep their native scroll and never call it.

export function createPaneOffset(schedule: (run: () => void) => void = (run) => { requestAnimationFrame(run); }) {
  let kept = 0;
  let hidden = false;
  let restoring = false;
  return {
    /** The list's offset as she scrolls. Ignored while hidden and until the kept offset is back. */
    scrolled(offset: number) {
      if (!hidden && !restoring && Number.isFinite(offset)) kept = Math.max(0, offset);
    },
    /** The list's height from its onLayout; `scrollTo` puts an offset back (scrollToOffset, animated false). */
    laidOut(height: number, scrollTo: (offset: number) => void) {
      if (!(height > 0)) { hidden = true; return; }
      if (!hidden) return;
      hidden = false;
      if (kept <= 0) return;
      const target = kept;
      restoring = true;
      schedule(() => { restoring = false; scrollTo(target); });
    },
    get offset() { return kept; },
  };
}
