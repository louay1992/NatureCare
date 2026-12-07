// A full-screen page's room for the keyboard, as pure rules (useKeyboardRoom, the product page and checkout's
// useKeyboardReveal hold the views).
//
// With edge-to-edge (SDK 58) Android no longer resizes the window for the keyboard, whatever app.json's
// softwareKeyboardLayoutMode says, and iOS never did: the page keeps its full height and the keyboard is drawn over its
// foot, where the product page keeps «أضيفي إلى السلة». So the page makes room itself, the way the pickup composer
// settled on (ComposerFrame): the keyboard's top is compared with the page's frame, the frame is padded by the overlap,
// and the list inside it, now shorter, is scrolled just enough to keep the field being typed in above the action bar.

/** How far the keyboard reaches into a frame (window dp); 0 once it is closed, so no band is ever left behind. One rule
 *  for the composer and the pages, so it is shared rather than copied (its own tests stay with the composer's). */
export { keyboardOverlap } from "../screens/wallet/composerKeyboard.ts";

/**
 * How far to scroll a list so the whole field [top, top + height], plus a margin, sits inside the visible list
 * [viewTop, viewTop + viewHeight], all in window dp. Positive scrolls the content up. When the field is taller than the
 * view its foot wins, so the error line under the box shows (the same rule as the sheet's, controls.tsx).
 */
export function revealScrollBy({ viewTop, viewHeight, top, height, margin }: {
  viewTop: number; viewHeight: number; top: number; height: number; margin: number;
}): number {
  const below = top + height + margin - (viewTop + viewHeight);
  const above = viewTop + margin - top;
  return below > 0 ? below : above > 0 ? -above : 0;
}

/** The list's next offset: whole points, never above its top (the native list clamps the other end itself). */
export function nextScroll(offset: number, by: number): number {
  return Math.max(0, Math.round(offset + by));
}

/**
 * Checkout's reveal: the field being typed in and, under it, the step's primary action («التالي», «مراجعة السعر…»), so
 * she can move on with the keyboard still open instead of closing it to find the button (the list keeps taps while it is
 * open). Both are kept in view when their span, with a margin at each end, fits the visible list; otherwise the field
 * alone, by revealScrollBy's rule: a multiline address on a small phone or at a large font size matters more than the
 * button, which is one short scroll away. An action above the field (none on checkout today) is ignored. Window dp,
 * positive scrolls the content up.
 */
export function revealWithActionBy({ viewTop, viewHeight, field, action, margin }: {
  viewTop: number; viewHeight: number; field: { top: number; height: number }; action?: { top: number; height: number }; margin: number;
}): number {
  const actionFoot = action ? action.top + action.height : Number.NaN;
  if (action && action.top >= field.top && actionFoot - field.top + 2 * margin <= viewHeight) {
    return revealScrollBy({ viewTop, viewHeight, top: field.top, height: actionFoot - field.top, margin });
  }
  return revealScrollBy({ viewTop, viewHeight, top: field.top, height: field.height, margin });
}
