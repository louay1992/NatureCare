import { Platform } from "react-native";

/**
 * A drag with the mouse that ends over something pressable (the carousel's card, the gallery's picture, the sheet's ✕)
 * would press it: the browser fires a click after the mouseup on the element the drag started on, and react-native-web
 * presses on that click even though the drag had taken the responder. Called from the responder's release after a drag,
 * this swallows that one click on the web. A finger that moved fires no click, and the phones have no clicks.
 */
export function swallowDragClick(event: { nativeEvent?: object } | undefined) {
  if (Platform.OS !== "web" || typeof window === "undefined" || !event) return;
  // react-native-web's responder event carries the DOM event's type on its nativeEvent.
  if ((event.nativeEvent as { type?: string } | undefined)?.type !== "mouseup") return;
  const stop = (click: Event) => { click.stopPropagation(); click.preventDefault(); };
  window.addEventListener("click", stop, { capture: true, once: true });
  // The click comes in the same task as the mouseup; a release over another element fires none, so the next real click
  // is never swallowed.
  setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0);
}
