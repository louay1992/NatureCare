// Reanimated's web `entering` leaves its animation on the view's inline style once it has run. A CSS animation plays
// again when its element is moved in the page, and Reanimated's own web exit moves a leaving screen's children into a
// copy of it; it takes off only its generated keyframes (REA-ENTERING-…), not the named ones (FadeIn, FadeInUp…). So on
// Back a card that had faded in (the wallet's balance card) vanished for a frame and faded in again under the exit (QA,
// 8 December 2026). Once an inline animation has ended, this takes it off the element; its last frame is the element's
// own style, so nothing moves. Class-based animations (react-native-web's StyleSheet, the kit's ScreenTransition) and
// exit copies are left alone. Web only: the phones have no document (and no react-native import here, so the node tests
// read it).

type Ended = { animationName: string; target: EventTarget | null };
type Styled = { style?: { animationName?: string }; isDummy?: boolean };

/** Whether an ended animation is a finished inline one to take off (pure, for tests/apple-shell.test.ts). */
export function endedInline(event: Ended): boolean {
  const target = event.target as Styled | null;
  const name = target?.style?.animationName;
  return !!name && !target?.isDummy && name.split(",").map((part) => part.trim()).includes(event.animationName);
}

export function installEnteringCleanup() {
  if (typeof document === "undefined" || typeof document.addEventListener !== "function") return;
  const flag = "__ncEnteringCleanup";
  const host = document as unknown as Record<string, boolean>;
  if (host[flag]) return;
  host[flag] = true;
  document.addEventListener("animationend", (event) => {
    if (!endedInline(event)) return;
    const style = (event.target as HTMLElement).style;
    style.animationName = "";
    style.animationDuration = "";
    style.animationDelay = "";
    style.animationTimingFunction = "";
    style.animationFillMode = "";
  }, true);
}
