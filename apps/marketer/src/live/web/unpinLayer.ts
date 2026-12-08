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
