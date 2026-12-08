// Reanimated's web layout animations pin an element that has both a Keyframe entrance (the shell's lean and expand) and
// an exit: when the entrance's cleanup runs it writes position:absolute with the top, left, width and height it had then
// (react-native-reanimated layoutReanimation/web componentUtils setElementAnimation → setElementPosition, kept for the
// exit). The screen then kept that size when the window changed (a phone turned, a window resized): cut off at the side
// or short at the bottom. Each layer is unpinned as soon as the pin lands; its exit still starts from the snapshot
// Reanimated saved, and its animation and its own style are left as they are.
type Pinnable = { style: Record<string, string> };
type ObserverClass = new (callback: () => void) => { observe(target: never, options: { attributes: boolean; attributeFilter: string[] }): void; disconnect(): void };

const PIN = ["position", "top", "left", "width", "height", "margin"] as const;

export function unpinLayer(element: Pinnable, Observer: ObserverClass = MutationObserver as unknown as ObserverClass): () => void {
  const unpin = () => {
    if (element.style.position !== "absolute") return;
    for (const key of PIN) element.style[key] = "";
  };
  unpin();
  const observer = new Observer(unpin);
  observer.observe(element as never, { attributes: true, attributeFilter: ["style"] });
  return () => observer.disconnect();
}

/** A ref callback for a layer with a custom entrance (a Keyframe, or a preset given withInitialValues): Reanimated's web
 *  cleanup pins every such entrance with position:absolute and its size when it ends, taking it out of the flow (the
 *  Plus card under its own section, 8 December 2026). Returns React 19's ref cleanup; nothing for a missing node. */
export function unpinRef(node: unknown, Observer?: ObserverClass) {
  if (!node || typeof (node as { style?: unknown }).style !== "object") return undefined;
  return Observer ? unpinLayer(node as Pinnable, Observer) : unpinLayer(node as Pinnable);
}
/** The ref to give such a layer: the web only (there is no document on the phones, where nothing is pinned). */
export const webUnpin = typeof document === "undefined" ? undefined : (node: unknown) => unpinRef(node);
