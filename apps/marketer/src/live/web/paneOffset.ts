// A pane can disappear and come back without a zero-height ResizeObserver
// delivery. WebKit then reports its own offset (e.g. 432 instead of 800)
// before the first layout. Freeze the last real scroll at the visibility
// change. Wait for both visibility and a usable viewport, in either order.
export function createPaneOffset(schedule: (run: () => void) => void = (run) => { requestAnimationFrame(run); }) {
  let kept = 0;
  let visible = true;
  let measured = true;
  let pending = false;
  let scheduled = false;
  let visit = 0;

  function pause() {
    visit++;
    measured = false;
    pending = kept > 0;
    scheduled = false;
  }

  function restore(scrollTo: (offset: number) => void) {
    if (!visible || !measured || !pending || scheduled) return;
    scheduled = true;
    const current = visit;
    schedule(() => {
      if (current !== visit) return;
      scheduled = false;
      pending = false;
      scrollTo(kept);
    });
  }

  return {
    scrolled(offset: number) {
      if (visible && measured && !pending && Number.isFinite(offset)) kept = Math.max(0, offset);
    },
    visibility(shown: boolean, scrollTo: (offset: number) => void, readHeight?: () => number) {
      if (visible === shown) return;
      // Quick add and a parked gallery leave the viewport intact. The
      // browser keeps scrolling it, including the last throttled event.
      // Replaying an older offset when the sheet closes would jump back.
      if (!shown && readHeight && readHeight() > 0) return;
      visible = shown;
      if (!shown) { pause(); return; }
      // Read the actual viewport once on returning in case the resize
      // was coalesced and no other layout notification follows.
      if (!measured && readHeight) measured = readHeight() > 0;
      restore(scrollTo);
    },
    laidOut(height: number, scrollTo: (offset: number) => void) {
      if (!(height > 0)) { pause(); return; }
      measured = true;
      restore(scrollTo);
    },
    get offset() { return kept; },
  };
}
