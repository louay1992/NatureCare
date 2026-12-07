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

/** Where a page's list stands and what it holds, all in window dp: the visible list [viewTop, viewTop + viewHeight] and
 *  its content view, whose top moves up as the list scrolls (so the offset is viewTop - contentTop). */
export type ListFrame = { viewTop: number; viewHeight: number; contentTop: number; contentHeight: number };

/** The list's furthest offset: its content's foot on the visible list's foot (0 when everything fits). */
function maxScroll({ viewHeight, contentHeight }: ListFrame): number {
  return Math.max(0, Math.floor(contentHeight - viewHeight));
}

/**
 * The offset that keeps the whole field [top, top + height] (window dp) in view by revealScrollBy's rule, or null when
 * the list may stay where it is. The current offset is read from the same measurement as the field (viewTop -
 * contentTop), never from the list's last scroll event: Android drops every scroll event within the throttle of the one
 * before and sends no trailing one (RN 0.88, ReactScrollViewHelper.emitScrollEvent), so after a drag that stops without
 * a fling, or after this reveal's own animated scroll, a remembered offset lags behind the list and the reveal went
 * short (the field's hint or error line under the action bar). Measured together, the field's window top and the
 * content's share any error, so the target depends only on where the field sits inside the content. Never past either
 * end of the list. Checkout passes its step's primary action as well (useKeyboardReveal).
 */
export function revealTarget(list: ListFrame & { top: number; height: number; margin: number; action?: { top: number; height: number } }): number | null {
  const offset = list.viewTop - list.contentTop;
  // With checkout's primary action, the field and the button under it when both fit (revealWithActionBy); without one
  // this is revealScrollBy's rule for the field alone.
  const by = revealWithActionBy({ viewTop: list.viewTop, viewHeight: list.viewHeight, field: { top: list.top, height: list.height }, action: list.action, margin: list.margin });
  if (Math.abs(by) <= 1) return null;
  const target = Math.min(maxScroll(list), nextScroll(offset, by));
  return Math.abs(target - offset) > 1 ? target : null;
}

/**
 * Where the list must go once it has grown (the keyboard closed and the page's padding went back to 0), or null when it
 * is fine where it is. Android clamps its own offset when the list's layout changes (ReactScrollView.onLayout scrolls to
 * where it stands, which clamps); iOS does not: UIScrollView keeps a contentOffset past the new end when its bounds grow,
 * so a list left at its foot with the keyboard up showed an empty band, up to the keyboard's height, between its last
 * content and the action bar until she touched it. Only ever pulls the list back to its new end, never anywhere else.
 */
export function restingScroll(list: ListFrame): number | null {
  const offset = list.viewTop - list.contentTop;
  const end = maxScroll(list);
  return offset > end + 1 ? end : null;
}

export type Room = { inset: number; open: boolean };

/**
 * The keyboard room to commit, or null when it is the one already shown. On iOS the change rides on a LayoutAnimation
 * configured just before it, so a repeated keyboardWillShow with the same frame (back from the background with the
 * keyboard up, another field taking the focus while it is shown) or a keyboardWillHide while already closed must neither
 * configure one nor set state: React skips an unchanged update, nothing is committed, and the pending animation played
 * on the next unrelated commit anywhere in the app (a keystroke updating the profit rows, which then moved on the
 * keyboard's curve).
 */
export function roomChange(current: Room, next: Room): Room | null {
  return current.open === next.open && current.inset === next.inset ? null : next;
}
