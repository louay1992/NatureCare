// The on-screen keyboard in the browser (the marketer web on iPhone and Android), as pure rules and one small source.
//
// react-native-web has no keyboard: Keyboard.addListener never fires, Keyboard.isVisible() is always false and
// KeyboardAvoidingView is a plain View. Browsers do tell, in two ways:
// - iPhone (Safari tab and home-screen app): the layout never shrinks. The visual viewport does, by the keyboard's height
//   (innerHeight - visualViewport.height), and Safari may pan it down (offsetTop) to show the field: the keyboard then
//   covers innerHeight - (visualViewport.offsetTop + visualViewport.height) of the bottom of the layout, nothing at all
//   when the pan is the keyboard's whole height (a field low on the page).
// - Android Chrome (tab and installed app): with interactive-widget=resizes-content in the viewport meta (the build
//   writes it), the layout itself shrinks, like Android's adjustResize: innerHeight drops and every full-height layout,
//   fixed sheets included, already ends above the keyboard. Nothing is covered; the keyboard is only seen as the drop.
// A change only counts as the keyboard while a text field has the focus and when it is large (the browser's own bars
// move by less than KEYBOARD_MIN), and never while the page is pinch-zoomed. A layout that shrinks counts only on a
// touch screen: on a computer it is the window made shorter (a resize, a docked DevTools panel), not a keyboard.
//
// Pure: no React and no React Native, so tests/web-keyboard.test.ts drives it with a fake browser.

/** One reading of the browser. */
export type KeyboardSample = {
  /** innerWidth and innerHeight: the layout viewport. */
  width: number; height: number;
  /** visualViewport.height and .offsetTop (the layout viewport's own values when there is no visualViewport). */
  viewportHeight: number; viewportTop: number;
  /** visualViewport.scale: above 1 the page is pinch-zoomed and the viewport is smaller for that reason. */
  scale: number;
  /** A text field has the focus. */
  editing: boolean;
  /** A touch screen (the on-screen keyboard can exist). False on a computer: a layout that shrinks is never the keyboard
   *  there. Unknown counts as touch. */
  touch?: boolean;
};

export type WebKeyboardState = {
  open: boolean;
  /** How much of the bottom of the layout the keyboard covers (iPhone): a full-height frame adds this much room below. */
  inset: number;
  /** The keyboard's whole height, covering or not (Android's resized layout covers nothing). */
  height: number;
  /** Where the keyboard starts, in the layout's coordinates (getBoundingClientRect). */
  top: number;
};

/** Smaller changes are the browser's own bars (Safari's and Chrome's address bars move by about 56 px). */
export const KEYBOARD_MIN = 120;

export const closedKeyboard = (height: number): WebKeyboardState => ({ open: false, inset: 0, height: 0, top: height });

/** The keyboard as one sample shows it. `baseline`: the layout's height without the keyboard (see createWebKeyboard). */
export function readKeyboard(sample: KeyboardSample, baseline: number): WebKeyboardState {
  const { height, viewportHeight, viewportTop, scale, editing, touch = true } = sample;
  if (!editing || !(viewportHeight > 0) || scale > 1.05) return closedKeyboard(height);
  const visual = Math.max(0, Math.round(height - viewportHeight));
  const covered = Math.min(visual, Math.max(0, Math.round(height - (viewportHeight + Math.max(0, viewportTop)))));
  const shrunk = touch ? Math.max(0, Math.round(baseline - height)) : 0;
  if (visual + shrunk < KEYBOARD_MIN) return closedKeyboard(height);
  return { open: true, inset: covered, height: visual + shrunk, top: height - covered };
}

export const sameKeyboard = (a: WebKeyboardState, b: WebKeyboardState) =>
  a.open === b.open && a.inset === b.inset && a.height === b.height && a.top === b.top;

/** Elements that raise the on-screen keyboard. */
const NO_KEYBOARD = /^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/i;
type FocusLike = { tagName?: string; type?: string; isContentEditable?: boolean; readOnly?: boolean; disabled?: boolean } | null | undefined;
export function isEditable(element: FocusLike): boolean {
  if (!element?.tagName) return false;
  if (element.isContentEditable) return true;
  const tag = element.tagName.toUpperCase();
  if (tag === "TEXTAREA") return !element.readOnly && !element.disabled;
  if (tag !== "INPUT") return false;
  return !NO_KEYBOARD.test(element.type ?? "text") && !element.readOnly && !element.disabled;
}

/**
 * How far to scroll a list (positive: down) so that the focused field, and the action that follows it when both fit
 * (a form's «إنشاء الحساب» under «كود الفريق»), sit inside the part of the list above the keyboard.
 * `inputTop`: where the field's own box starts below its label. When label, box and error line together are taller than
 * the room (a multiline field over a short window), the label gives way first: the box and its error line stay in view.
 * All values in the same coordinates (getBoundingClientRect).
 */
export function revealOffset({ top: wholeTop, inputTop, bottom, actionBottom, viewTop, viewBottom, margin }: {
  top: number; inputTop?: number | null; bottom: number; actionBottom?: number | null; viewTop: number; viewBottom: number; margin: number;
}): number {
  const room = viewBottom - viewTop - 2 * margin;
  if (room <= 0) return 0;
  const top = inputTop != null && inputTop > wholeTop && bottom - wholeTop > room ? inputTop : wholeTop;
  const end = actionBottom != null && actionBottom > bottom && actionBottom - top <= room ? actionBottom : bottom;
  const lowest = viewBottom - margin, highest = viewTop + margin;
  if (end > lowest) return Math.round(Math.max(0, Math.min(end - lowest, top - highest)));
  if (top < highest) return Math.round(top - highest);
  return 0;
}

type Listener = (event: never) => void;
type ViewportLike = { height: number; offsetTop: number; scale?: number; addEventListener: (type: string, listener: Listener) => void; removeEventListener: (type: string, listener: Listener) => void };
export type KeyboardWindow = {
  innerWidth: number; innerHeight: number; scrollY?: number;
  visualViewport?: ViewportLike | null;
  document: { activeElement: unknown; addEventListener: (type: string, listener: Listener, capture?: boolean) => void; removeEventListener: (type: string, listener: Listener, capture?: boolean) => void };
  addEventListener: (type: string, listener: Listener) => void;
  removeEventListener: (type: string, listener: Listener) => void;
  requestAnimationFrame: (run: () => void) => number;
  scrollTo?: (x: number, y: number) => void;
  matchMedia?: (query: string) => { matches: boolean };
  navigator?: { maxTouchPoints?: number };
};
/** Whether a frame that has made room above the keyboard holds this element (the focused field). */
export type RoomHolder = (element: unknown) => boolean;
export type WebKeyboard = ReturnType<typeof createWebKeyboard>;

/**
 * Follows the keyboard in a browser window. The baseline is the tallest layout seen at the current width (a turn of the
 * phone starts a new one), so a focus moving from field to field, which can leave nothing focused for a moment while
 * the keyboard stays up, never takes the keyboard's own height for the page's.
 *
 * On iPhone, Safari pans the page up to show the field as the keyboard rises. Once a frame that holds the focused field
 * has made room above the keyboard and keeps the field in view itself (KeyboardRoom with room, a sheet, the pickup
 * composer: holdRoom), the pan only hides the top of the screen (a sheet's title), so it is put back (scrollTo 0). On any
 * other screen the pan is what shows the field, and it stays.
 */
export function createWebKeyboard(win: KeyboardWindow) {
  let width = win.innerWidth;
  let baseline = win.innerHeight;
  let state = closedKeyboard(win.innerHeight);
  let scheduled = false;
  const listeners = new Set<(state: WebKeyboardState) => void>();
  const rooms = new Set<RoomHolder>();
  // Read once: a phone stays a touch screen. Unknown (no matchMedia) counts as touch.
  const touch = !win.matchMedia ? true : !!win.matchMedia("(pointer: coarse)")?.matches || (win.navigator?.maxTouchPoints ?? 0) > 0;

  const sample = (): KeyboardSample => {
    const vv = win.visualViewport;
    return { width: win.innerWidth, height: win.innerHeight, viewportHeight: vv ? vv.height : win.innerHeight,
      viewportTop: vv ? vv.offsetTop : 0, scale: vv?.scale ?? 1, editing: isEditable(win.document.activeElement as FocusLike), touch };
  };
  const held = (element: unknown) => { for (const room of rooms) if (room(element)) return true; return false; };
  function update() {
    scheduled = false;
    const now = sample();
    // A computer: the window's height is the page's, whatever has the focus.
    if (now.width !== width || !touch) { width = now.width; baseline = now.height; }
    if (now.height > baseline) baseline = now.height;
    const next = readKeyboard(now, baseline);
    // The pan back once the room is made (the next frame, after the app has laid itself out above the keyboard), and
    // only when the frame that made it holds the focused field.
    if (next.open && ((win.scrollY ?? 0) > 0 || now.viewportTop > 0) && win.scrollTo && held(win.document.activeElement))
      win.requestAnimationFrame(() => { if (held(win.document.activeElement)) win.scrollTo?.(0, 0); });
    if (sameKeyboard(next, state)) return;
    state = next;
    for (const listener of [...listeners]) listener(state);
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    win.requestAnimationFrame(update);
  }
  const vv = win.visualViewport;
  vv?.addEventListener("resize", schedule as Listener);
  vv?.addEventListener("scroll", schedule as Listener);
  win.addEventListener("resize", schedule as Listener);
  win.document.addEventListener("focusin", schedule as Listener, true);
  win.document.addEventListener("focusout", schedule as Listener, true);

  return {
    current: () => state,
    subscribe(listener: (state: WebKeyboardState) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** Reads the browser now (tests, and a screen that must know before the next frame). */
    update,
    /** A frame has made room above the keyboard for the elements `holds` answers for (and keeps them in view itself),
     *  until the returned release. Read again at once: Safari's pan can go now. */
    holdRoom(holds: RoomHolder) {
      rooms.add(holds);
      schedule();
      return () => { rooms.delete(holds); };
    },
    dispose() {
      vv?.removeEventListener("resize", schedule as Listener);
      vv?.removeEventListener("scroll", schedule as Listener);
      win.removeEventListener("resize", schedule as Listener);
      win.document.removeEventListener("focusin", schedule as Listener, true);
      win.document.removeEventListener("focusout", schedule as Listener, true);
      listeners.clear();
      rooms.clear();
    },
  };
}

export type KeyboardMetrics = { screenX: number; screenY: number; width: number; height: number };
export type KeyboardEventLike = { endCoordinates: KeyboardMetrics; startCoordinates: KeyboardMetrics; duration: number; easing: "keyboard"; isEventFromThisApp: boolean };
type KeyboardModule = {
  addListener: unknown; isVisible?: unknown; metrics?: unknown; dismiss?: () => void; removeAllListeners?: unknown; removeListener?: unknown;
};
const SHOW = ["keyboardWillShow", "keyboardDidShow"] as const;
const HIDE = ["keyboardWillHide", "keyboardDidHide"] as const;
const FRAME = ["keyboardWillChangeFrame", "keyboardDidChangeFrame"] as const;

/**
 * Makes React Native's Keyboard work in the browser: keyboardWillShow/DidShow, keyboardWillHide/DidHide and the frame
 * changes fire from the source above, isVisible() and metrics() answer, and dismiss() also blurs a plain field. The
 * screens' own keyboard code (the sheets' «إخفاء لوحة المفاتيح» and reveal, the pickup composer's compact mode, the ads
 * wizard, the orders search panel) then runs on the web as it does on the phones. `endCoordinates.height` is the part
 * of the layout the keyboard covers (0 on Android, whose layout already shrank), `screenY` where it starts.
 * Called once, on the web only.
 */
export function installKeyboardBridge(keyboard: KeyboardModule, source: WebKeyboard, view: { innerWidth: number; document?: { activeElement: unknown } }) {
  if ((keyboard as { __naturecareWeb?: boolean }).__naturecareWeb) return;
  (keyboard as { __naturecareWeb?: boolean }).__naturecareWeb = true;
  const listeners = new Map<string, Set<(event: KeyboardEventLike) => void>>();
  const metricsOf = (state: WebKeyboardState): KeyboardMetrics => ({ screenX: 0, screenY: state.top, width: view.innerWidth, height: state.inset });
  keyboard.addListener = (event: string, listener: (event: KeyboardEventLike) => void) => {
    const set = listeners.get(event) ?? new Set();
    listeners.set(event, set);
    set.add(listener);
    return { remove: () => { set.delete(listener); } };
  };
  keyboard.removeAllListeners = (event?: string) => { if (event) listeners.get(event)?.clear(); else listeners.clear(); };
  keyboard.removeListener = (event: string, listener: (event: KeyboardEventLike) => void) => { listeners.get(event)?.delete(listener); };
  keyboard.isVisible = () => source.current().open;
  keyboard.metrics = () => (source.current().open ? metricsOf(source.current()) : undefined);
  const dismiss = keyboard.dismiss?.bind(keyboard);
  keyboard.dismiss = () => {
    dismiss?.();
    const active = view.document?.activeElement as (FocusLike & { blur?: () => void }) | undefined;
    if (isEditable(active)) active?.blur?.();
  };
  let last = source.current();
  const emit = (names: readonly string[], event: KeyboardEventLike) => {
    for (const name of names) for (const listener of [...(listeners.get(name) ?? [])]) {
      try { listener(event); } catch (problem) { setTimeout(() => { throw problem; }); }
    }
  };
  source.subscribe((next) => {
    const event: KeyboardEventLike = { startCoordinates: metricsOf(last), endCoordinates: metricsOf(next), duration: 0, easing: "keyboard", isEventFromThisApp: true };
    const was = last;
    last = next;
    if (next.open && !was.open) { emit(FRAME, event); emit(SHOW, event); }
    else if (!next.open && was.open) { emit(FRAME, event); emit(HIDE, event); }
    // A new height while open (the suggestions bar, another keyboard): the phones send Show again, and so does this.
    else if (next.open) { emit(FRAME, event); emit(SHOW, event); }
  });
}

const SCROLL_REPORT_MS = 250;
type BlurState = { blurTextInput: (node: never) => void };
type GestureDocument = { addEventListener: (type: string, listener: () => void, options?: { capture?: boolean; passive?: boolean }) => void };

/**
 * react-native-web's ScrollView with keyboardDismissMode="on-drag" blurs the focused field on every scroll event, so
 * the app's own scroll that brings a field into view (and the browser's) would put the keyboard straight away. Only a
 * scroll that a finger or a held mouse button drives may do that, as on the phones; any other dismissal still blurs.
 * Touch events, not pointer events: Safari cancels the pointer as soon as it starts panning, while the touch lasts.
 * The ScrollView reports some scrolls from a timer after the scroll event (its scroll end), hence the short window.
 */
export function guardScrollDismiss(state: BlurState, doc: GestureDocument, win: { event?: { type: string } }, now: () => number = Date.now) {
  let held = 0;
  let scrolled = -Infinity;
  const press = () => { held += 1; };
  const lift = () => { held = Math.max(0, held - 1); };
  const options = { capture: true, passive: true };
  doc.addEventListener("touchstart", press, options);
  doc.addEventListener("touchend", lift, options);
  doc.addEventListener("touchcancel", lift, options);
  doc.addEventListener("mousedown", press, options);
  doc.addEventListener("mouseup", lift, options);
  doc.addEventListener("scroll", () => { scrolled = now(); }, options);
  const blur = state.blurTextInput;
  state.blurTextInput = ((node: never) => {
    if (!held && (win.event?.type === "scroll" || now() - scrolled < SCROLL_REPORT_MS)) return;
    blur.call(state, node);
  }) as BlurState["blurTextInput"];
}
