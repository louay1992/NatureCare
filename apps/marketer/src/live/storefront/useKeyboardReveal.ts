import { useCallback, useEffect, useRef, type ComponentRef } from "react";
import { Keyboard, Platform, TextInput, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView, type View } from "react-native";
import type { FieldRef } from "../../design/KeyboardFocus";
import { space } from "../../design/tokens";
import { windowFrame } from "./controls";
import { nextScroll, revealWithActionBy } from "./keyboardRoom";
import { useKeyboardRoom } from "./useKeyboardRoom";

/** The input being typed in. React Native has currentlyFocusedInput; react-native-web only currentlyFocusedField. */
function focusedInput(): unknown {
  const state = TextInput.State as typeof TextInput.State & { currentlyFocusedField?: () => unknown };
  return state.currentlyFocusedInput?.() ?? state.currentlyFocusedField?.() ?? null;
}

type Measured = { top: number; height: number };

/**
 * A form page that keeps the field being typed in, and the step's primary action under it, above the keyboard
 * (checkout). Before this, checkout had no keyboard handling at all: edge-to-edge Android (SDK 58) no longer shortens
 * the window for the keyboard and iOS never did, so the list kept running under it, «التالي» at the foot of the step
 * could not be scrolled above it, and the kit Field's reveal-on-focus went nowhere (no KeyboardFocus provider). The
 * Android journey had to close the keyboard before every tap on «التالي».
 *
 * The page wires four things: `frame` on its outer view, padded at the foot by `inset` (useKeyboardRoom: the list then
 * ends on the keyboard's top, not under it); `scroll` and `onScroll` on the list; `reveal` as the KeyboardFocus value
 * around the fields; and `action` on a view around the step's primary button, when the step has one. The list is then
 * scrolled by the smallest distance that shows the whole field (label, box, error line) and, when both fit, the action
 * under it (revealWithActionBy), so a tap on «التالي» works with the keyboard still open (keyboardShouldPersistTaps).
 *
 * The same timing as the product page's reveal (Product.tsx), which this generalises with the action: a focus and the
 * keyboard's opening ask within milliseconds of each other and the later deadline wins, so the list is measured once
 * the keyboard's room has been laid out; on Android the field's focus comes before keyboardDidShow, so it is placed
 * again once the room exists. With reduced motion the list jumps instead of gliding.
 */
export function useKeyboardReveal(reduced: boolean) {
  const frame = useRef<ComponentRef<typeof View>>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const action = useRef<ComponentRef<typeof View>>(null);
  // The list's offset as last scrolled, so a reveal scrolls by a difference rather than to a guessed place.
  const offset = useRef(0);
  const field = useRef<FieldRef | undefined>(undefined);
  // The page field that asked last, kept when the keyboard closes (field is cleared then): the one field the fallback
  // below may still place without a new focus event.
  const last = useRef<FieldRef | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const due = useRef(0);
  const still = useRef(reduced);
  useEffect(() => { still.current = reduced; }, [reduced]);

  const reveal = useCallback((target?: FieldRef, delay = 160) => {
    if (target) { field.current = target; last.current = target; }
    const at = Math.max(Date.now() + delay, timer.current ? due.current : 0);
    due.current = at;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      const list = scroll.current;
      if (!list) return;
      const place = (node: unknown) => windowFrame(list, (_lx, viewTop, _lw, viewHeight) => windowFrame(node, (_x, top, _w, height) => {
        const go = (button?: Measured) => {
          const by = revealWithActionBy({ viewTop, viewHeight, field: { top, height }, action: button, margin: space.md });
          if (Math.abs(by) > 1) list.scrollTo({ y: nextScroll(offset.current, by), animated: !still.current });
        };
        // The step's primary action, when this step wrapped one (the stages without fields have none).
        const button = action.current;
        if (button) windowFrame(button, (_ax, actionTop, _aw, actionHeight) => go({ top: actionTop, height: actionHeight }));
        else go();
      }));
      const asked = field.current?.current;
      if (asked) { place(asked); return; }
      // No field asked: an input still focused after Back closed the keyboard, then tapped again, opens it with no new
      // focus event. That input is placed again only when it sits inside the page field that asked last, so a keyboard
      // opened by a sheet over the page never scrolls the page behind it.
      // The containment test is the field's own view, not the list's: on Fabric (RN 0.88) measureLayout against the
      // list's content view SUCCEEDS for an input in a sheet. Checkout renders its sheets inside the list (the place
      // picker's search Modal, «زبون سابق»'s Sheet), so their inputs are shadow-tree descendants of it, and the
      // ancestor walk stops at the ModalHostView (a RootNodeKind node) and still returns metrics, relative to the
      // Modal. On iOS keyboardWillShow is global, so the place picker's search box reached this fallback and the page
      // behind the sheet scrolled by the distance between that box and «مراجعة السعر…». A kit Field's view holds only
      // its label, its box and its error line, so measureLayout against it fails for every input but its own, the
      // sheet's included (no shared ancestor chain: EmptyLayoutMetrics), and placing the whole field matches what its
      // focus would have asked for.
      if (Platform.OS === "web" || !Keyboard.isVisible()) return;
      const held = last.current;
      const box = held?.current;
      const input = focusedInput() as { measureLayout?: (to: unknown, ok: () => void, fail: () => void) => void } | null;
      if (held && box && input?.measureLayout) input.measureLayout(box, () => { if (held.current) place(held.current); }, () => {});
    }, Math.max(0, at - Date.now()));
  }, []);

  const room = useCallback((delay: number, open: boolean) => {
    if (open) { reveal(undefined, delay); return; }
    // Closed: no scroll (the list grows and clamps its own offset). The field asks again on its next focus.
    clearTimeout(timer.current);
    timer.current = undefined;
    field.current = undefined;
  }, [reveal]);
  const { inset } = useKeyboardRoom(frame, room);
  useEffect(() => () => clearTimeout(timer.current), []);

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => { offset.current = event.nativeEvent.contentOffset.y; }, []);
  return { frame, scroll, action, inset, reveal, onScroll };
}
