// The one way a layer is kept in the flow on the web. Reanimated's web layout animations end every custom entrance (a
// Keyframe such as the shell's lean and expand, or a preset given withInitialValues) by pinning the element where and how
// large it was then: position:absolute with px top, left, width and height (react-native-reanimated
// layoutReanimation/web componentUtils setElementAnimation → setElementPosition, kept for the exit). A pinned layer
// leaves the flow and keeps that size:
// - the shell's screens kept their height when the window changed: a phone turned, a window resized, Android Chrome's
//   keyboard shortening the window (resizes-content) or giving the height back (the checkout's steps at 320 px; a form
//   under the keyboard, or a blank band under it once the keyboard closed);
// - «NatureCare Plus» opened from the home portal left its card and section tabs over the header while the section slid
//   up under them (owner's screenshots, 8 December 2026).
// Each such layer takes `webUnpin` as its ref: the pin is cleared as soon as it lands; the layer's exit still starts from
// the snapshot Reanimated saved, and its animation and its own style are left as they are. No react-native import here,
// so node's tests read it (tests/web-layer-pin.test.ts, tests/apple-shop.test.ts).

export type LayerStyle = { position: string; top: string; left: string; width: string; height: string; margin: string };
/** Reanimated's own marks: the copy that plays an exit (`isDummy`), an element kept only for its exit. */
export type LayerFlags = { isDummy?: boolean; removedAfterAnimation?: boolean };
type Pinnable = { style: Record<string, string> } & LayerFlags;
type ObserverClass = new (callback: () => void) => { observe(target: never, options: { attributes: boolean; attributeFilter: string[] }): void; disconnect(): void };

/** Clears the pin from a layer's inline style; answers whether there was one. An entrance still moving (absolute
 *  without a size: keyframes that move the origin), anything playing an exit and a layer laid out by flex are left
 *  alone. */
export function releasePinnedLayer(style: LayerStyle, flags: LayerFlags): boolean {
  if (flags.isDummy || flags.removedAfterAnimation) return false;
  if (style.position !== "absolute" || !style.height?.endsWith("px") || !style.width?.endsWith("px")) return false;
  style.position = "";
  style.top = "";
  style.left = "";
  style.width = "";
  style.height = "";
  style.margin = "";
  return true;
}

/** Releases the layer now and again whenever its own style attribute changes (only that attribute is watched). */
export function unpinLayer(element: Pinnable, Observer: ObserverClass = MutationObserver as unknown as ObserverClass): () => void {
  const unpin = () => { releasePinnedLayer(element.style as unknown as LayerStyle, element); };
  unpin();
  const observer = new Observer(unpin);
  observer.observe(element as never, { attributes: true, attributeFilter: ["style"] });
  return () => observer.disconnect();
}

/** A ref callback for a layer with a custom entrance. Returns React 19's ref cleanup; nothing for a missing node. */
export function unpinRef(node: unknown, Observer?: ObserverClass) {
  if (!node || typeof (node as { style?: unknown }).style !== "object") return undefined;
  return Observer ? unpinLayer(node as Pinnable, Observer) : unpinLayer(node as Pinnable);
}
/** The ref to give such a layer: the web only (there is no document on the phones, whose entrances never pin anything). */
export const webUnpin = typeof document === "undefined" ? undefined : (node: unknown) => unpinRef(node);
