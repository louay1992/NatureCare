// A finger that stays on the page belongs to the app, as on the phone. A browser has a long press of its own: Chrome on Android tells it as a
// `contextmenu` half a second in, and react-native-web then takes the press away from any button that has no long press itself, so a button that
// is held three seconds never came to its end and the flower did nothing. Safari shows its own menu over a picture and selects the words around
// it. And Chrome sends no click after a long touch, so what is pressed slowly would not open. Loaded once, before the app (index.ts).

/** Longer than this, a browser may take a touch for its own long press and send no click after it. */
const LONG = 400;
/** How long after the finger has left the browser's own click may still come. */
const CLICK = 90;
/** As far as a finger that stands still trembles (held.ts in the kit). */
const SLIP = 10;

// A mouse may still copy what it reads; a finger selects only what the app offers to copy (`selectable`) and what is being typed. The page is told
// by the hand that touches it: some Android browsers do not say that their pointer is a finger (`any-pointer`), and a laptop may have both.
const style = document.createElement("style");
style.id = "naturecare-touch";
// A finger that draws a page in from the edge takes the app one page back: the browser may not go back by the same touch, or it would be two.
style.textContent = "*{-webkit-tap-highlight-color:transparent}html,body{overscroll-behavior-x:none}"
  + "[data-hand=finger] body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}[data-hand=finger] img{-webkit-touch-callout:none;-webkit-user-drag:none}"
  + "input,textarea{-webkit-user-select:text;user-select:text;-webkit-touch-callout:default}";
document.head.appendChild(style);
const hand = (kind: string) => { const { dataset } = document.documentElement; if (dataset.hand !== kind) dataset.hand = kind; };
if (navigator.maxTouchPoints > 0) hand("finger");
window.addEventListener("pointerdown", (event) => hand(event.pointerType === "mouse" ? "mouse" : "finger"), { capture: true, passive: true });

/** A page that scrolled less than this ago is still gliding: a finger that comes down on it stops it, and presses nothing. */
const GLIDE = 120;

const elementOf = (target: EventTarget | null) => (target instanceof Element ? target : null);
/** Where the browser's own long press is wanted: a field, and words he may copy. */
const keeps = (at: Element) => !!at.closest("input,textarea,a[href]") || getComputedStyle(at).userSelect === "text";

let finger: { at: Element; x: number; y: number; since: number } | null = null, touched = 0, pressed = 0, glided = 0, late: ReturnType<typeof setTimeout> | undefined;
const lost = () => { finger = null; };

window.addEventListener("touchstart", (event) => {
  hand("finger");
  touched = Date.now();
  clearTimeout(late);
  pressed = 0;
  const at = elementOf(event.target), one = event.touches[0];
  finger = at && one && event.touches.length === 1 && Date.now() - glided > GLIDE ? { at, x: one.clientX, y: one.clientY, since: event.timeStamp } : null;
}, { capture: true, passive: true });
window.addEventListener("touchmove", (event) => {
  const one = event.touches[0];
  if (finger && one && Math.hypot(one.clientX - finger.x, one.clientY - finger.y) > SLIP) lost();
}, { capture: true, passive: true });
window.addEventListener("scroll", () => { glided = Date.now(); clearTimeout(late); lost(); }, { capture: true, passive: true });
window.addEventListener("touchcancel", lost, { capture: true, passive: true });
// The last to hear it, so that a line that has answered the finger itself (`Lit`) has already said so.
window.addEventListener("touchend", (event) => {
  const was = finger;
  touched = Date.now();
  lost();
  if (!was || event.defaultPrevented || event.timeStamp - was.since < LONG || keeps(was.at)) return;
  late = setTimeout(() => {
    pressed = Date.now();
    if (was.at.isConnected) was.at.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, view: window, clientX: was.x, clientY: was.y }));
  }, CLICK);
}, { passive: true });
// One press opens once: the browser's own click takes the place of ours, and is let go when it comes after it.
window.addEventListener("click", (event) => {
  if (!event.isTrusted) return;
  clearTimeout(late);
  const mouse = (event as PointerEvent).pointerType === "mouse" || event.detail === 0;
  if (!mouse && pressed && Date.now() - pressed < 700) { event.preventDefault(); event.stopImmediatePropagation(); }
  pressed = 0;
}, true);

// Before react-native-web hears it. The right button of a mouse and a menu asked for from the keyboard stay the browser's.
window.addEventListener("contextmenu", (event) => {
  const at = elementOf(event.target), kind = (event as PointerEvent).pointerType;
  if (!at || (kind ? kind !== "touch" : !finger && Date.now() - touched > 1000) || keeps(at)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
