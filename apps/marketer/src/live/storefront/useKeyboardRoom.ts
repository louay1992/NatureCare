import { useEffect, useRef, useState, type ComponentRef, type RefObject } from "react";
import { Keyboard, LayoutAnimation, Platform, type KeyboardEvent, type View } from "react-native";
import { SIMULATED_KEYBOARD_EVENT } from "../screens/wallet/composerKeyboard";
import { keyboardOverlap } from "./keyboardRoom";

/** How long a screen's entrance (Shell's screenTransition, 190ms) may still move the frame: a frame measured mid-zoom or
 *  mid-rise would give the wrong overlap, so a keyboard already open on arrival is measured once the screen has landed. */
const ARRIVAL_MS = 220;

/**
 * Room for the keyboard on a full-screen page (see keyboardRoom.ts for why the page must make it itself). `frame` is the
 * page's outer view: the caller pads it by `inset` at its foot, so its children (the list, then the action bar) end on
 * the keyboard. The padding sits inside the frame and never changes its outer box, so measuring it again on a second
 * show (a taller keyboard, a suggestion bar) still gives the true overlap. The overlap is taken against the frame's
 * bottom, which the app's root SafeAreaView already keeps above the navigation bar, so no inset of its own is added
 * (the same note as ComposerFrame's).
 *
 * `onRoom(delay, open)` runs once the keyboard has opened or closed, with how long the page's layout still needs to
 * settle (iOS animates it with the keyboard): the caller brings the focused field into view after that delay.
 *
 * Modal sheets do not use this: Sheet's KeyboardAvoidingView sits in an edge-to-edge Modal and measures from a stable
 * full-screen frame, so it never froze the way a KeyboardAvoidingView on a page did (ComposerFrame).
 */
export function useKeyboardRoom(frame: RefObject<ComponentRef<typeof View> | null>, onRoom?: (delay: number, open: boolean) => void) {
  const [room, setRoom] = useState({ inset: 0, open: false });
  // The latest callback, so the listeners are added once and never miss an event while being swapped.
  const notify = useRef(onRoom);
  useEffect(() => { notify.current = onRoom; }, [onRoom]);

  useEffect(() => {
    const ios = Platform.OS === "ios";
    let alive = true;
    // Several shows can overlap (a height change while the first measure is in flight): only the latest one lands.
    let turn = 0;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (run: () => void, delay: number) => {
      const timer = setTimeout(() => { timers.delete(timer); if (alive) run(); }, delay);
      timers.add(timer);
    };
    // iOS: the action bar rides up and down with the keyboard, on the keyboard's own curve and duration. Android only
    // reports the keyboard once it is up (keyboardDidShow), so the padding lands then, as in the composer.
    const animate = (duration?: number) => {
      if (ios && duration) LayoutAnimation.configureNext({ duration, update: { duration, type: LayoutAnimation.Types.keyboard } });
    };
    const shown = (keyboardTop: number, duration?: number, settle = ios ? (duration ?? 250) + 30 : 60) => {
      const mine = ++turn;
      const node = frame.current;
      if (!node) { setRoom({ inset: 0, open: true }); notify.current?.(settle, true); return; }
      node.measureInWindow((_x, y, _w, h) => {
        if (!alive || mine !== turn) return;
        const inset = keyboardOverlap(y, h, keyboardTop);
        animate(duration);
        setRoom((current) => (current.open && current.inset === inset ? current : { inset, open: true }));
        notify.current?.(settle, true);
      });
    };
    // Back to no padding at once, so the page never keeps an empty band where the keyboard was.
    const hidden = (duration?: number) => {
      turn++;
      animate(duration);
      setRoom((current) => (!current.open && current.inset === 0 ? current : { inset: 0, open: false }));
      notify.current?.(ios ? (duration ?? 250) + 30 : 60, false);
    };

    // Web test hook (the browser has no soft keyboard): the same event the composer's journey dispatches.
    if (Platform.OS === "web") {
      if (typeof window === "undefined") return;
      const simulate = (event: Event) => {
        const height = Number((event as CustomEvent<{ height?: number }>).detail?.height ?? 0);
        if (height > 0) shown(window.innerHeight - height, undefined, 60); else hidden();
      };
      window.addEventListener(SIMULATED_KEYBOARD_EVENT, simulate);
      return () => { alive = false; window.removeEventListener(SIMULATED_KEYBOARD_EVENT, simulate); };
    }

    const onShow = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (event: KeyboardEvent) => shown(event.endCoordinates.screenY, event.duration));
    const onHide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", (event: KeyboardEvent) => hidden(event?.duration));
    // A page opened while the keyboard is still up (a related product tapped with the field focused: the list keeps taps
    // with the keyboard open) gets no show event of its own, so it starts from the keyboard as it stands.
    if (Keyboard.isVisible()) {
      later(() => {
        const metrics = Keyboard.metrics();
        if (metrics && Keyboard.isVisible()) shown(metrics.screenY, undefined, 60);
      }, ARRIVAL_MS);
    }
    return () => {
      alive = false;
      onShow.remove(); onHide.remove();
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, [frame]);

  return room;
}
