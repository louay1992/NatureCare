// The on-screen keyboard on the web, for React: the page's one keyboard source (keyboard.ts), a hook that reads it, the
// bridge that gives React Native's Keyboard real events in the browser, and the reveal that keeps the focused field and
// its action above the keyboard. On the phones every export is inert: the hook answers «closed», the rest does nothing.
import { useEffect, useState, type RefObject } from "react";
import { Keyboard, Platform, TextInput } from "react-native";
import { closedKeyboard, createWebKeyboard, guardScrollDismiss, installKeyboardBridge, isEditable, revealOffset, type KeyboardWindow, type WebKeyboard, type WebKeyboardState } from "./keyboard";

export type { WebKeyboardState } from "./keyboard";

let shared: WebKeyboard | null | undefined;
/** The page's keyboard, or null outside a browser (the phones, tests without a window). */
export function webKeyboard(): WebKeyboard | null {
  if (shared !== undefined) return shared;
  const win = Platform.OS === "web" && typeof window !== "undefined" && typeof document !== "undefined" ? window : undefined;
  shared = win ? createWebKeyboard(win as unknown as KeyboardWindow) : null;
  return shared;
}

const CLOSED = closedKeyboard(0);

/** The keyboard in the browser: open, how much of the layout it covers (`inset`, iPhone), its height and its top. */
export function useWebKeyboard(): WebKeyboardState {
  const [state, setState] = useState(() => webKeyboard()?.current() ?? CLOSED);
  useEffect(() => {
    const source = webKeyboard();
    if (!source) return;
    setState(source.current());
    return source.subscribe(setState);
  }, []);
  return state;
}

/**
 * While `active` (the frame makes room above the keyboard and keeps its focused field in view itself), tells the
 * page's keyboard that the frame holds the fields inside it: Safari's own pan, which would only hide the frame's top
 * (a sheet's title), is then put back. Any other screen keeps Safari's pan, which is what shows its field. Web only.
 */
export function useHoldKeyboardRoom(frame: RefObject<unknown>, active: boolean) {
  useEffect(() => {
    const element = frame.current as { contains?: (node: unknown) => boolean } | null;
    const source = webKeyboard();
    if (!active || !source || !element?.contains) return;
    return source.holdRoom((node) => !!node && element.contains!(node));
  }, [frame, active]);
}

/** How much of the bottom of the page the on-screen keyboard covers in the browser (0 on the phones, on Android's
 *  resized layout and while it is closed): the room a full-height frame adds at its foot. */
export function useWebKeyboardInset(): number {
  return useWebKeyboard().inset;
}

/** Touch is the main input (phones and tablets): the keyboard will come up with a focus. False on the phones' native
 *  builds (they never ask) and on a computer. */
export function coarsePointer(): boolean {
  return Platform.OS === "web" && typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
}

let installed = false;
/**
 * Gives React Native's Keyboard real events in the browser (keyboard.ts, installKeyboardBridge), and keeps a scroll
 * nobody drags from blurring the focused field (guardScrollDismiss). Web only; once.
 */
export function installWebKeyboard() {
  const source = webKeyboard();
  if (!source || typeof window === "undefined" || installed) return;
  installed = true;
  installKeyboardBridge(Keyboard as unknown as Parameters<typeof installKeyboardBridge>[0], source, window);
  const state = TextInput.State as unknown as Parameters<typeof guardScrollDismiss>[0] | undefined;
  if (state?.blurTextInput) guardScrollDismiss(state, document, window as unknown as { event?: { type: string } });
}

type Box = { top: number; bottom: number; height: number };
const LABEL_ROOM = 32;
const MARGIN = 12;

function scrollParent(from: Element, within: Element): HTMLElement | null {
  for (let node = from.parentElement; node && node !== within.parentElement; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) return node;
  }
  return null;
}

/** The action that follows the field: in a form, the furthest of its buttons below the field (the primary one comes
 *  last); elsewhere the first button below it. */
function actionAfter(input: Element, field: Box, within: Element, scroller: Element): Box | null {
  const form = input.closest("form");
  const scope = form && within.contains(form) ? form : within;
  const below: Box[] = [];
  for (const node of Array.from(scope.querySelectorAll('button, [role="button"], input[type="submit"]'))) {
    // Only what scrolls with the field: a footer or an action bar outside the list is in view already.
    if (!(input.compareDocumentPosition(node) & 4 /* FOLLOWING */) || input.contains(node) || !scroller.contains(node)) continue;
    const box = node.getBoundingClientRect();
    if (box.height > 0 && box.top >= field.bottom - 1) below.push(box);
  }
  if (!below.length) return null;
  return form && scope === form ? below[below.length - 1] : below[0];
}

/**
 * Brings the focused field into the part of its list above the keyboard, with the action that follows it when both fit
 * (the form's «إنشاء الحساب», «حفظ التغيير»). `field`: the whole field (label, box, error line) when the caller knows it;
 * otherwise the input with room for its label. Web only: a no-op when nothing editable inside `within` has the focus.
 * Answers whether it took the reveal on (a focused field inside `within`), so a caller can bring a whole section into
 * view itself when nothing is being typed (a filter sheet opened on its dates).
 */
export function revealFocusedField(within: Element | null | undefined, { smooth = true, field }: { smooth?: boolean; field?: Element | null } = {}): boolean {
  if (Platform.OS !== "web" || !within || typeof document === "undefined") return false;
  const input = document.activeElement;
  if (!input || !isEditable(input as HTMLInputElement) || !within.contains(input)) return false;
  const scroller = scrollParent(input, within);
  if (!scroller) return false;
  const view = scroller.getBoundingClientRect();
  const keyboard = webKeyboard()?.current();
  const viewBottom = Math.min(view.bottom, keyboard?.open ? keyboard.top : Infinity);
  const own = input.getBoundingClientRect();
  const whole = field?.contains(input) ? field.getBoundingClientRect() : null;
  const box: Box = whole ?? { top: own.top - LABEL_ROOM, bottom: own.bottom, height: own.height + LABEL_ROOM };
  const action = actionAfter(input, box, within, scroller);
  const by = revealOffset({ top: box.top, inputTop: own.top, bottom: box.bottom, actionBottom: action?.bottom, viewTop: view.top, viewBottom, margin: MARGIN });
  if (Math.abs(by) > 1) scroller.scrollBy({ top: by, behavior: smooth ? "smooth" : "auto" });
  return true;
}

/**
 * Focus a field inside the tap that asked for it: Safari on iPhone raises its keyboard only for a focus made during a
 * gesture. A field that has just mounted under an entering animation is still hidden for its first frame
 * (Reanimated hides it until the animation starts, in the next frame), and a hidden field cannot take the focus; those
 * ancestors show now instead, which paints nothing early because the animation's first frame comes before any paint.
 */
export function focusNow(field: unknown) {
  const node = field as HTMLElement | null;
  if (Platform.OS !== "web" || !node || typeof node.focus !== "function" || typeof getComputedStyle !== "function") return;
  for (let round = 0; round < 4 && getComputedStyle(node).visibility === "hidden"; round++) {
    let top: HTMLElement = node;
    while (top.parentElement && getComputedStyle(top.parentElement).visibility === "hidden") top = top.parentElement;
    top.style.visibility = "visible";
  }
  node.focus({ preventScroll: true });
}
