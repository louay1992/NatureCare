// A screen pinned by Reanimated's web entrance, released so it follows the window again. Pure, so node's tests read it
// (tests/apple-shop.test.ts); the hook that applies it to the shell's screens is layerPin.ts.
//
// Reanimated on the web ends an entrance made of custom Keyframes (the shell's «توسّع» and lean-in entrances) by pinning
// the element where and how large it was then: position absolute with px top, left, width and height. A screen entered
// with the window full height kept that height when Android Chrome's keyboard shrank the window (resizes-content), so
// its form ran under the keyboard; one entered with the keyboard up kept the short height after it closed, with a blank
// band under it. The shell's screens are laid out by flex (flex: 1) and never need that pin.

export type LayerStyle = { position: string; top: string; left: string; width: string; height: string; margin: string };
/** Reanimated's own marks: the copy that plays an exit (`isDummy`), an element kept only for its exit. */
export type LayerFlags = { isDummy?: boolean; removedAfterAnimation?: boolean };

/** Clears the pin from a screen's inline style; answers whether there was one. An entrance still moving (absolute
 *  without a size: keyframes that move the origin) and anything playing an exit are left alone. */
export function releasePinnedLayer(style: LayerStyle, flags: LayerFlags): boolean {
  if (flags.isDummy || flags.removedAfterAnimation) return false;
  if (style.position !== "absolute" || !style.height.endsWith("px") || !style.width.endsWith("px")) return false;
  style.position = "";
  style.top = "";
  style.left = "";
  style.width = "";
  style.height = "";
  style.margin = "";
  return true;
}
