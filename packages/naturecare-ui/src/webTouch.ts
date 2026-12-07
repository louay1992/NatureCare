// Touch in the browser, as styles a drag surface adds on the web (nothing on the phones, whose gesture system owns the
// touch already). react-native-web passes these through as CSS.
//
// - dragSurface: the finger belongs to the view in every direction (a pinch, a double tap, a pull, a slide's thumb):
//   the browser neither scrolls nor zooms the page under it, and a long press selects nothing.
// - swipeSurface: a sideways swipe belongs to the view, an upward or downward one still scrolls the page (carousels,
//   the bottom bar's swipe).
// - snapRail / snapItem: a horizontal rail lands each card on its edge, as snapToInterval does on the phones
//   (react-native-web ignores snapToInterval). `edge` is the logical edge of the rail's scroll direction the first card
//   sits at: "end" for a rail laid out left-to-right and reversed (RtlRail), "start" for a right-to-left one.
import { Platform, type ViewStyle } from "react-native";

const web = Platform.OS === "web";
const css = (style: Record<string, string | number>) => (web ? (style as unknown as ViewStyle) : null);

export const dragSurface = css({ touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" });
export const swipeSurface = css({ touchAction: "pan-y", userSelect: "none", WebkitUserSelect: "none" });
/** A scroll view whose overscroll stays inside it (the page never rubber-bands or reloads behind a drag at its edge). */
export const containScroll = css({ overscrollBehavior: "contain" });

export function snapRail(padding = 0) {
  return css({ scrollSnapType: "x mandatory", scrollPaddingInline: padding });
}
export function snapItem(edge: "start" | "end") {
  return css({ scrollSnapAlign: edge, scrollSnapStop: "always" });
}

/** At least 16 px for a text field's font on the web, so Safari on iPhone does not zoom the page into it on focus (and
 *  leave it zoomed). The phones keep the design's size. */
export function inputFontSize(size: number) {
  return web ? Math.max(16, size) : size;
}

/** A responder view that answers a finger on its release and then hides, moves or unmounts (the Plus badge flying away,
 *  a sheet's backdrop closing it): after a touch the browser still fires the compatibility mousedown, mouseup and click
 *  at the same point, which then land on whatever is under it now and press that too. Called from the responder's
 *  release with its event, this cancels them on the web (a cancelled touchend fires no mouse events and no click).
 *  A mouse release, and the phones, are left alone. */
export function endTouchHere(e: { nativeEvent?: object; preventDefault?: () => void } | undefined) {
  if (!web || !e) return;
  // react-native-web's responder event carries the DOM event's type on its nativeEvent.
  if ((e.nativeEvent as { type?: string } | undefined)?.type === "touchend") e.preventDefault?.();
}
