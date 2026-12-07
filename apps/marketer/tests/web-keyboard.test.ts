import assert from "node:assert/strict";
import { test } from "node:test";
import { KEYBOARD_MIN, createWebKeyboard, installKeyboardBridge, isEditable, readKeyboard, revealOffset, type KeyboardWindow }
  from "../../../packages/naturecare-ui/src/keyboard.ts";

const phone = { width: 390, height: 844, viewportHeight: 844, viewportTop: 0, scale: 1, editing: true };

test("iPhone: the layout keeps its height and the visual viewport shrinks, so the keyboard covers the difference", () => {
  const state = readKeyboard({ ...phone, viewportHeight: 508 }, 844);
  assert.deepEqual(state, { open: true, inset: 336, height: 336, top: 508 });
  // Safari panned the page up by 120 px: the keyboard starts at the visual viewport's foot, in layout coordinates, and
  // covers 216 px of the layout; it is still 336 px tall.
  assert.deepEqual(readKeyboard({ ...phone, viewportHeight: 508, viewportTop: 120 }, 844), { open: true, inset: 216, height: 336, top: 628 });
  // A field low on the page: Safari pans by the keyboard's whole height, so the keyboard covers nothing of the layout. It
  // is open all the same (a frame that makes room undoes the pan, and then it covers its height).
  assert.deepEqual(readKeyboard({ ...phone, viewportHeight: 508, viewportTop: 336 }, 844), { open: true, inset: 0, height: 336, top: 844 });
});

test("Android with resizes-content: the layout itself shrinks, so the keyboard covers nothing but is still open", () => {
  assert.deepEqual(readKeyboard({ ...phone, height: 520, viewportHeight: 520 }, 844), { open: true, inset: 0, height: 324, top: 520 });
});

test("the browser's own bars, a focus without a keyboard (a hardware keyboard) and pinch zoom are not the keyboard", () => {
  assert.equal(readKeyboard({ ...phone, viewportHeight: 844 - 56 }, 844).open, false);
  assert.equal(readKeyboard({ ...phone, viewportHeight: 844 - KEYBOARD_MIN + 1 }, 844).open, false);
  assert.equal(readKeyboard({ ...phone, viewportHeight: 508, editing: false }, 844).open, false);
  assert.equal(readKeyboard({ ...phone, viewportHeight: 422, scale: 2 }, 844).open, false);
  assert.deepEqual(readKeyboard({ ...phone, editing: false }, 844), { open: false, inset: 0, height: 0, top: 844 });
});

test("only text fields raise the keyboard", () => {
  assert.equal(isEditable({ tagName: "INPUT", type: "text" }), true);
  assert.equal(isEditable({ tagName: "input", type: "tel" }), true);
  assert.equal(isEditable({ tagName: "TEXTAREA" }), true);
  assert.equal(isEditable({ tagName: "DIV", isContentEditable: true }), true);
  for (const type of ["checkbox", "radio", "range", "submit", "button", "file"]) assert.equal(isEditable({ tagName: "INPUT", type }), false, type);
  assert.equal(isEditable({ tagName: "INPUT", type: "text", readOnly: true }), false);
  assert.equal(isEditable({ tagName: "DIV" }), false);
  assert.equal(isEditable(null), false);
});

test("reveal: the field and the action under it when both fit above the keyboard, else the field alone", () => {
  const view = { viewTop: 0, viewBottom: 500, margin: 12 };
  // The field is visible but its button is under the keyboard: scroll the button into view.
  assert.equal(revealOffset({ ...view, top: 300, bottom: 360, actionBottom: 560 }), 72);
  // Field and button too tall together: only the field is brought in (here it is already in view).
  assert.equal(revealOffset({ ...view, top: 100, bottom: 160, actionBottom: 700 }), 0);
  // The field itself is under the keyboard.
  assert.equal(revealOffset({ ...view, top: 600, bottom: 660 }), 172);
  // Never so far that the field's top leaves the view.
  assert.equal(revealOffset({ ...view, top: 40, bottom: 520 }), 28);
  // Above the view: back down to it.
  assert.equal(revealOffset({ ...view, top: -80, bottom: -20 }), -92);
  assert.equal(revealOffset({ ...view, top: 200, bottom: 260 }), 0);
});

test("a whole field too tall for the room above the keyboard gives up its label first, never its error line", () => {
  // A sheet's list 168 px tall over a short window (the redeem form with the larger text): the field's label at 131, its
  // box from 163 and its error line to 295, under the footer at 287. Label, box and line do not fit in 144 px; the box
  // and its line do, so they come in and the label goes up under the title.
  const view = { viewTop: 119, viewBottom: 287, margin: 12 };
  assert.equal(revealOffset({ ...view, top: 131, inputTop: 163, bottom: 295 }), 20);
  // When the whole field fits, its label stays in view as before.
  assert.equal(revealOffset({ ...view, top: 150, inputTop: 182, bottom: 280 }), 5);
  // Even the box and its line too tall: the box's top (where the text starts) stays in view.
  assert.equal(revealOffset({ ...view, top: 100, inputTop: 140, bottom: 400 }), 9);
});

class Target {
  listeners = new Map<string, Set<(event: never) => void>>();
  addEventListener(type: string, listener: (event: never) => void) { (this.listeners.get(type) ?? this.listeners.set(type, new Set()).get(type)!).add(listener); }
  removeEventListener(type: string, listener: (event: never) => void) { this.listeners.get(type)?.delete(listener); }
  fire(type: string) { for (const listener of this.listeners.get(type) ?? []) listener(undefined as never); }
}
function fakeWindow() {
  const frames: (() => void)[] = [];
  const viewport = Object.assign(new Target(), { height: 844, offsetTop: 0, scale: 1 });
  const document = Object.assign(new Target(), { activeElement: { tagName: "BODY" } as unknown });
  const scrolls: [number, number][] = [];
  const win = Object.assign(new Target(), {
    innerWidth: 390, innerHeight: 844, scrollY: 0, visualViewport: viewport, document,
    requestAnimationFrame: (run: () => void) => { frames.push(run); return frames.length; },
    scrollTo: (x: number, y: number) => { scrolls.push([x, y]); win.scrollY = y; viewport.offsetTop = 0; },
  });
  const flush = () => { while (frames.length) frames.shift()!(); };
  return { win, viewport, document, flush, scrolls };
}

test("the source follows focus and the viewport, coalesced to one reading a frame, and puts Safari's pan back", () => {
  const { win, viewport, document, flush, scrolls } = fakeWindow();
  const keyboard = createWebKeyboard(win as unknown as KeyboardWindow);
  // A frame that has made room above the keyboard holds the field (a sheet, a form in KeyboardRoom).
  const field = { tagName: "INPUT", type: "text" };
  const other = { tagName: "TEXTAREA" };
  keyboard.holdRoom((node) => node === field || node === other);
  const seen: boolean[] = [];
  keyboard.subscribe((state) => seen.push(state.open));
  document.activeElement = field;
  document.fire("focusin");
  flush();
  assert.deepEqual(seen, []);
  viewport.height = 508; viewport.offsetTop = 140; win.scrollY = 140;
  viewport.fire("resize"); viewport.fire("scroll");
  flush();
  assert.deepEqual(seen, [true]);
  assert.deepEqual(scrolls, [[0, 0]]);
  viewport.fire("scroll");
  flush();
  // The pan put back: the keyboard now covers the whole difference (a second reading, still open).
  assert.equal(keyboard.current().inset, 336);
  assert.deepEqual(seen, [true, true]);
  // Moving to the next field (nothing focused for a moment) keeps it open: one reading after both events.
  document.activeElement = { tagName: "BODY" };
  document.fire("focusout");
  document.activeElement = other;
  document.fire("focusin");
  flush();
  assert.deepEqual(seen, [true, true]);
  document.activeElement = { tagName: "BODY" };
  document.fire("focusout");
  viewport.height = 844; viewport.fire("resize");
  flush();
  assert.deepEqual(seen, [true, true, false]);
  keyboard.dispose();
});

test("Safari's own pan stays unless a frame that holds the focused field has made room for it (a plain screen keeps it)", () => {
  const { win, viewport, document, flush, scrolls } = fakeWindow();
  const keyboard = createWebKeyboard(win as unknown as KeyboardWindow);
  const field = { tagName: "INPUT", type: "text" };
  document.activeElement = field;
  viewport.height = 508; viewport.offsetTop = 98; win.scrollY = 0;
  viewport.fire("resize"); viewport.fire("scroll");
  flush();
  assert.equal(keyboard.current().open, true);
  // No frame holds this field (the checkout before it was wrapped): the pan is what keeps the field in view.
  assert.deepEqual(scrolls, []);
  assert.equal(viewport.offsetTop, 98);
  // A frame elsewhere on the page does not count either.
  const release = keyboard.holdRoom((node) => node === "another field");
  flush();
  assert.deepEqual(scrolls, []);
  release();
  // The frame that holds it makes room (KeyboardRoom with room, the composer): now the pan only hides the top, so it goes.
  const hold = keyboard.holdRoom((node) => node === field);
  flush();
  assert.deepEqual(scrolls, [[0, 0]]);
  hold();
  viewport.offsetTop = 98; viewport.fire("scroll");
  flush();
  assert.deepEqual(scrolls, [[0, 0]], "released: Safari's pan stays again");
  // A field low on the page: Safari pans by the keyboard's whole height (it covers nothing of the layout). A frame that
  // holds the field still undoes it, and then makes its room.
  keyboard.holdRoom((node) => node === field);
  viewport.offsetTop = 336; viewport.fire("scroll");
  flush();
  assert.deepEqual(scrolls, [[0, 0], [0, 0]]);
  viewport.fire("scroll");
  flush();
  assert.deepEqual(keyboard.current(), { open: true, inset: 336, height: 336, top: 508 });
  keyboard.dispose();
});

test("a computer: a shorter window while a field has the focus (a resize, a docked DevTools) is not a keyboard", () => {
  assert.equal(readKeyboard({ ...phone, height: 600, viewportHeight: 600, touch: false }, 800).open, false);
  // Covered by a visual viewport still counts (the iPhone's way; a computer's visual viewport matches its layout).
  assert.equal(readKeyboard({ ...phone, viewportHeight: 508, touch: false }, 844).open, true);
  const { win, document, flush } = fakeWindow();
  const desk = Object.assign(win, { innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false }), navigator: { maxTouchPoints: 0 } });
  desk.visualViewport.height = 800;
  const keyboard = createWebKeyboard(desk as unknown as KeyboardWindow);
  document.activeElement = { tagName: "INPUT", type: "search" };
  document.fire("focusin");
  desk.innerHeight = 600; desk.visualViewport.height = 600; desk.fire("resize");
  flush();
  assert.equal(keyboard.current().open, false);
  // Grown back and shrunk again: still nothing (the baseline follows the window on a computer).
  desk.innerHeight = 800; desk.visualViewport.height = 800; desk.fire("resize"); flush();
  desk.innerHeight = 640; desk.visualViewport.height = 640; desk.fire("resize"); flush();
  assert.equal(keyboard.current().open, false);
  keyboard.dispose();
  // A touch screen (a phone's Chrome) still reads the shrink as the keyboard.
  const touch = fakeWindow();
  const phoneWin = Object.assign(touch.win, { matchMedia: (query: string) => ({ matches: query === "(pointer: coarse)" }), navigator: { maxTouchPoints: 5 } });
  const onPhone = createWebKeyboard(phoneWin as unknown as KeyboardWindow);
  touch.document.activeElement = { tagName: "INPUT", type: "text" };
  phoneWin.innerHeight = 520; phoneWin.visualViewport.height = 520; phoneWin.fire("resize");
  touch.flush();
  assert.equal(onPhone.current().open, true);
  onPhone.dispose();
});

test("Android: a field focused, then the layout shrinks; turning the phone starts a new baseline", () => {
  const { win, document, flush } = fakeWindow();
  const keyboard = createWebKeyboard(win as unknown as KeyboardWindow);
  document.activeElement = { tagName: "INPUT", type: "tel" };
  win.innerHeight = 520; win.visualViewport.height = 520; win.fire("resize");
  flush();
  assert.deepEqual(keyboard.current(), { open: true, inset: 0, height: 324, top: 520 });
  document.activeElement = { tagName: "BODY" };
  win.innerWidth = 844; win.innerHeight = 390; win.visualViewport.height = 390; win.fire("resize");
  flush();
  assert.equal(keyboard.current().open, false);
  document.activeElement = { tagName: "INPUT", type: "text" };
  win.innerHeight = 200; win.visualViewport.height = 200; win.fire("resize");
  flush();
  assert.equal(keyboard.current().height, 190);
});

test("the bridge gives React Native's Keyboard its events, isVisible, metrics and a dismiss that blurs a plain field", () => {
  const { win, viewport, document, flush } = fakeWindow();
  const source = createWebKeyboard(win as unknown as KeyboardWindow);
  let dismissed = 0;
  const Keyboard: Record<string, unknown> & { addListener: unknown } = { addListener: () => ({ remove() {} }), isVisible: () => false, dismiss: () => { dismissed++; } };
  installKeyboardBridge(Keyboard, source, win);
  installKeyboardBridge(Keyboard, source, win); // once only
  const events: string[] = [];
  const add = Keyboard.addListener as (name: string, listener: (event: { endCoordinates: { screenY: number; height: number } }) => void) => { remove: () => void };
  for (const name of ["keyboardWillShow", "keyboardDidShow", "keyboardWillHide", "keyboardDidHide", "keyboardDidChangeFrame"])
    add(name, (event) => events.push(`${name}:${event.endCoordinates.screenY}/${event.endCoordinates.height}`));
  const gone = add("keyboardDidShow", () => events.push("removed listener"));
  gone.remove();
  let blurred = 0;
  document.activeElement = { tagName: "INPUT", type: "text", blur: () => { blurred++; } };
  viewport.height = 500; viewport.fire("resize");
  flush();
  assert.deepEqual(events, ["keyboardDidChangeFrame:500/344", "keyboardWillShow:500/344", "keyboardDidShow:500/344"]);
  assert.equal((Keyboard.isVisible as () => boolean)(), true);
  assert.deepEqual((Keyboard.metrics as () => unknown)(), { screenX: 0, screenY: 500, width: 390, height: 344 });
  events.length = 0;
  viewport.height = 460; viewport.fire("resize");
  flush();
  assert.deepEqual(events, ["keyboardDidChangeFrame:460/384", "keyboardWillShow:460/384", "keyboardDidShow:460/384"]);
  (Keyboard.dismiss as () => void)();
  assert.equal(dismissed, 1);
  assert.equal(blurred, 1);
  events.length = 0;
  document.activeElement = { tagName: "BODY" };
  viewport.height = 844; viewport.fire("resize");
  flush();
  assert.deepEqual(events, ["keyboardDidChangeFrame:844/0", "keyboardWillHide:844/0", "keyboardDidHide:844/0"]);
  assert.equal((Keyboard.metrics as () => unknown)(), undefined);
});
