// The keyboard and the screen reader inside a window: focus goes in when it opens, Tab stays in it, Escape closes it and
// focus returns to what opened it. The «تراجع» of a message over the window stays in reach. Over one another (the area over the cart), only the top window answers.
import { useEffect, useRef, type RefObject } from "react";
import { Platform } from "react-native";
import type { ViewNode } from "./identity";

const windows: object[] = [];
const STOPS = 'a[href],button,input,textarea,[role="button"],[tabindex="0"]';

export function useDialogFocus(open: boolean, close: () => void, panel: RefObject<ViewNode | null>) {
  const latest = useRef(close);
  useEffect(() => { latest.current = close; });
  useEffect(() => {
    if (!open || Platform.OS !== "web") return;
    const me = {}, node = panel.current as unknown as HTMLElement | null, opener = document.activeElement as HTMLElement | null;
    windows.push(me);
    // A field of the window that already took the keyboard keeps it.
    if (!node?.contains(opener)) node?.focus?.({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (windows[windows.length - 1] !== me) return;
      if (e.key === "Escape") { e.stopImmediatePropagation(); latest.current(); return; }
      if (e.key !== "Tab" || !node) return;
      const undo = [...document.querySelectorAll<HTMLElement>('[data-testid="toast-action"]')];
      const stops = [...node.querySelectorAll<HTMLElement>(STOPS), ...undo].filter((el) => el.offsetParent && el.getAttribute("aria-disabled") !== "true");
      const first = stops[0], last = stops[stops.length - 1], at = document.activeElement;
      if (!first) return;
      if (at === undo[0] || (undo[0] && !e.shiftKey && at === stops[stops.length - undo.length - 1])) {
        // «تراجع» stands over the window: it is the last stop, after the window's own.
        e.preventDefault();
        (at !== undo[0] ? undo[0] : e.shiftKey ? stops[Math.max(0, stops.length - undo.length - 1)] : first).focus();
        return;
      }
      if (!node.contains(at)) { e.preventDefault(); first.focus(); return; }
      if (e.shiftKey ? at === first || at === node : at === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      windows.splice(windows.indexOf(me), 1);
      opener?.focus?.({ preventScroll: true });
    };
  }, [open, panel]);
}
