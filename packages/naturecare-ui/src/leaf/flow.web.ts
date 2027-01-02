// Nothing on a page jumps. Something comes, goes, or takes another height: what stays starts from where the eye saw it and glides to its new place, what
// is new comes up in its own, and what left fades where it stood. It watches the page itself, after React has drawn and before the eye sees it, so every
// page has it without a word of its own; a part that moves what is in it by itself says so (`own`). The browser moves them, off the app's own thread.
import { settled } from "./spring";

type Node = object | null;
/** Where a part stands in the part that holds it (`x`, `y`) and on the page (`ax`, `ay`), without any motion it is on. */
type Spot = { up: HTMLElement; x: number; y: number; w: number; h: number; room: number; ax: number; ay: number; own: boolean; glides: boolean };
type Spots = Map<HTMLElement, Spot>;

const GLIDE = 420, GOES = 130, COMES = 190, WAITS = 90, LEAST = 1.5, MANY = 12, SELF = 60, STILL = 140;
export const SPRING = typeof CSS !== "undefined" && CSS.supports?.("transition-timing-function", "linear(0, 1)")
  ? `linear(${Array.from({ length: 25 }, (_, i) => settled(i / 24).toFixed(4)).join(", ")})` : "cubic-bezier(0.25, 0.9, 0.3, 1)";

export const flows = true;
export const own: object = { dataSet: { own: "" } };
export const footOf: object = { dataSet: { foot: "" } };
export const moving: object = { dataSet: { moving: "" } }, line: object = { dataSet: { line: "" } };
/** The paper that glides to its new edge: what becomes longer over it on the way moves it once more, over that. */
export const gliding: object = { dataSet: { moving: "glide" } };
export const folds: object = { dataSet: { folds: "" } };

const isOwn = (el: HTMLElement) => el.dataset.own !== undefined;
/** A button or a switch is one thing; a card that opens a page is not. */
const isOne = (el: HTMLElement, high: number) => high < 72 && /^(button|radio|tab|switch|checkbox|link)$/.test(el.getAttribute("role") ?? "");
const isGhost = (node: Node) => node instanceof HTMLElement && node.dataset.left !== undefined;
/** How far a part on its way still is from its place. */
function onWay(el: HTMLElement): [number, number] {
  if (!el.getAnimations().length) return [0, 0];
  const [x, y] = getComputedStyle(el).translate.split(" ");
  return [parseFloat(x) || 0, parseFloat(y ?? "0") || 0];
}
const glides = new WeakMap<HTMLElement, Animation>();
function glide(el: HTMLElement, x: number, y: number) {
  glides.get(el)?.cancel();
  glides.set(el, el.animate([{ translate: `${x}px ${y}px` }, { translate: "0px 0px" }], { duration: GLIDE, easing: SPRING }));
}
/** Out of every hand's and reader's way, and of the tests' too. */
function quiet(el: HTMLElement) {
  for (const one of [el, ...el.querySelectorAll<HTMLElement>("[data-testid], [id]")]) { one.removeAttribute("data-testid"); one.removeAttribute("id"); }
  el.inert = true;
  el.setAttribute("aria-hidden", "true");
  el.dataset.left = "";
}
/** A part as it stands now, to be laid over its place once it has changed. */
export function picture(el: HTMLElement): { node: HTMLElement; show: (host: HTMLElement) => void } {
  const node = el.cloneNode(true) as HTMLElement, rolled: [HTMLElement, number, number][] = [], box = { left: `${el.offsetLeft}px`, top: `${el.offsetTop}px`, width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px` };
  const going = new Set(el.getAnimations({ subtree: true }).map((one) => (one.effect as KeyframeEffect | null)?.target));
  const walk = (from: Element, to: Element) => {
    // What is on its way stands in the picture where the eye has it: a copy takes what is written on a part, not what the browser carries.
    if (going.has(from)) { const now = getComputedStyle(from), one = (to as HTMLElement).style; one.opacity = now.opacity; one.transform = now.transform; if (from !== el) one.translate = now.translate; }
    if (from.scrollTop || from.scrollLeft) rolled.push([to as HTMLElement, from.scrollTop, from.scrollLeft]);
    for (let a = from.firstElementChild, b = to.firstElementChild; a && b; a = a.nextElementSibling, b = b.nextElementSibling) walk(a, b);
  };
  walk(el, node);
  quiet(node);
  Object.assign(node.style, { position: "absolute", margin: "0", flex: "none", pointerEvents: "none", ...box });
  return { node, show: (host) => { host.append(node); for (const [one, top, left] of rolled) { one.scrollTop = top; one.scrollLeft = left; } } };
}
/** From which side of its room a part is held: words of this language are, by the right one. */
const aside = (was: Spot, now: Spot) => {
  const left = now.x - was.x, right = left + now.w - was.w - (now.room - was.room);
  return Math.abs(left) < Math.abs(right) ? left : right;
};
const seen = (top: number, high: number) => top < innerHeight && top + high > 0;

class Flow {
  /** Nothing until the page has been drawn: its first frame is not made to wait. */
  private was: Spots | null = null;
  private soon = window.setTimeout(() => this.again(), 50);
  private sized = 0;
  private high = 0;
  private room = 0;
  /** When he last scrolled, and whether an area was folding when the page was last seen. */
  private rolled = -1e9;
  private folding = false;
  private changes = new MutationObserver((records) => { if (records.some((one) => [...one.addedNodes, ...one.removedNodes].some((node) => node instanceof HTMLElement && !isGhost(node)))) this.turn(); });
  private sizes = new ResizeObserver(() => this.resized());
  constructor(private root: HTMLElement) {
    this.changes.observe(root, { childList: true, subtree: true });
    this.sizes.observe(root);
    root.addEventListener("scroll", this.roll, { capture: true, passive: true });
  }
  stop() { window.clearTimeout(this.soon); this.changes.disconnect(); this.sizes.disconnect(); this.root.removeEventListener("scroll", this.roll, { capture: true }); }
  private roll = () => { this.rolled = performance.now(); window.clearTimeout(this.soon); this.soon = window.setTimeout(() => this.again(), STILL); };
  /** Again, when nothing has moved: a finger comes down, and what it does is compared with this. */
  again() { if (!this.root.isConnected) return; window.clearTimeout(this.soon); this.was = this.look(); this.high = this.root.offsetHeight; this.room = innerWidth * 1e4 + innerHeight; }
  private look(): Spots {
    this.folding = false;
    const spots: Spots = new Map(), walk = (up: HTMLElement, ax: number, ay: number) => {
      const room = up.clientWidth;
      for (let el = up.firstElementChild; el; el = el.nextElementSibling) {
        if (!(el instanceof HTMLElement) || isGhost(el)) continue;
        // Words inside a line of words go with it.
        const inside = el.offsetParent === up, x = inside ? el.offsetLeft : 0, y = inside ? el.offsetTop : 0, mine = isOwn(el), h = el.offsetHeight;
        if (!inside && el.offsetParent !== up.offsetParent) continue;
        if (el.dataset.folds !== undefined) this.folding = true;
        spots.set(el, { up, x, y, w: el.offsetWidth, h, room, ax: ax + x, ay: ay + y, own: mine, glides: el.dataset.moving === "glide" });
        if (!mine && !isOne(el, h)) walk(el, ax + x - el.scrollLeft, ay + y - el.scrollTop);
      }
    };
    walk(this.root, 0, 0);
    return spots;
  }
  /** It has another height, and nothing came or went: a part of it unfolds by itself when this happens frame after frame. */
  private resized() {
    const high = this.root.offsetHeight, by = Math.abs(high - this.high), at = performance.now(), alone = at - this.sized > SELF;
    this.sized = at;
    if (by < 1 || !this.was) return;
    if (alone && by >= MANY) this.turn(); else this.again();
  }
  private turn() {
    const { was, root } = this;
    if (!was) return;
    const folded = this.folding, now = this.look(), top = root.getBoundingClientRect().top, room = innerWidth * 1e4 + innerHeight, turned = room !== this.room, lines = !!root.querySelector("[data-testid=lines-left]");
    this.room = room;
    this.was = now;
    this.high = root.offsetHeight;
    if (!root.isConnected || document.hidden || turned || folded || this.folding || performance.now() - this.rolled < STILL) return;
    const fresh: HTMLElement[] = [], gone: HTMLElement[] = [], moved: [HTMLElement, number, number][] = [], grown: [HTMLElement, number][] = [];
    for (const [el, spot] of now) {
      const before = was.get(el);
      if (el.dataset.moving !== undefined && !(spot.glides && before?.glides)) continue;
      if (!before) { const up = was.get(spot.up); if (spot.h && (spot.up === root || (up && !up.own))) fresh.push(el); continue; }
      if (before.up !== spot.up || !spot.h || !before.h) continue;
      const dy = before.y - spot.y, dx = -aside(before, spot);
      if (Math.abs(dy) > LEAST || Math.abs(dx) > LEAST) moved.push([el, Math.abs(dx) > LEAST ? dx : 0, Math.abs(dy) > LEAST ? dy : 0]);
      // The gliding paper is white to the foot of the screen already: unfolding it would cut that away.
      if (spot.h - before.h >= MANY && !spot.own && !spot.glides) grown.push([el, spot.h - before.h]);
    }
    for (const [el, spot] of was) if (!now.has(el) && !el.isConnected && spot.h && el.dataset.moving === undefined && !(lines && el.dataset.line !== undefined) && (spot.up === root || (now.has(spot.up) && !was.get(spot.up)?.own))) gone.push(el);
    // Something changed over what he reads: the browser holds his line where it is.
    const first = Math.min(...fresh.map((el) => now.get(el)!.ay), ...gone.map((el) => was.get(el)!.ay), ...grown.map(([el, by]) => now.get(el)!.ay + now.get(el)!.h - by));
    if (first + top < -MANY && first !== Infinity) return;
    const by = new Map<HTMLElement, [number, number]>();
    for (const [el, dx, dy] of moved) {
      const spot = now.get(el)!, at = spot.ay + top;
      if (!seen(at, spot.h) && !seen(at + dy, spot.h)) continue;
      // A heading that sticks stands where he scrolled it to; in another list it is a new one.
      const held = getComputedStyle(el).position;
      // What lies over the others has a motion of its own: the light under a name, a mark at a corner.
      if (held === "absolute") continue;
      if (held === "sticky") { if (Math.abs(dy) > spot.h && seen(at, spot.h)) el.animate([{ opacity: 0, offset: 0 }], { duration: COMES, delay: WAITS, easing: "ease-out", fill: "backwards" }); continue; }
      const [x, y] = onWay(el);
      glide(el, dx + x, dy + y);
      by.set(el, [dx, dy]);
    }
    for (const [el, by] of grown) {
      const look = getComputedStyle(el);
      if (/^(transparent|rgba\(.*, 0\))$/.test(look.backgroundColor) || now.get(el)!.ay + top + now.get(el)!.h > innerHeight + by || now.get(el)!.ay + top + now.get(el)!.h < 0) continue;
      const side = look.boxShadow === "none" ? 0 : -40, cut = (low: number) => `inset(${side}px ${side}px ${low}px ${side}px round ${look.borderRadius})`;
      el.animate([{ clipPath: cut(by) }, { clipPath: cut(0) }], { duration: GLIDE, easing: SPRING });
    }
    const makeRoom = moved.length > 0 || gone.length > 0;
    for (const el of fresh) if (seen(now.get(el)!.ay + top, now.get(el)!.h)) el.animate([{ opacity: 0, offset: 0 }], { duration: COMES, delay: makeRoom ? WAITS : 0, easing: "ease-out", fill: "backwards" });
    for (const el of gone) {
      const spot = was.get(el)!;
      if (!seen(spot.ay + top, spot.h)) continue;
      // What held it may stand elsewhere by now, or be on its way there: it is left where the eye saw it.
      let { ax: left, ay: high } = spot;
      const up = now.get(spot.up);
      if (up) { left -= up.ax - spot.up.scrollLeft; high -= up.ay - spot.up.scrollTop; }
      for (let over: HTMLElement | undefined = spot.up; over; over = now.get(over)?.up) { const [x, y] = by.get(over) ?? [0, 0]; left -= x; high -= y; }
      this.leave(el, spot, left, high);
    }
  }
  /** What React has let go of, once more where it stood, out of every hand's and reader's way. */
  private leave(el: HTMLElement, { up, w, h }: Spot, x: number, y: number) {
    quiet(el);
    Object.assign(el.style, { position: "absolute", left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, margin: "0", flex: "none", pointerEvents: "none" });
    up.append(el);
    const over = () => el.remove();
    el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: GOES, easing: "ease-out", fill: "forwards" }).finished.then(over, over);
  }
}

/** A window stands on the foot of the screen: when it gets taller or shorter its upper edge glides, and the buttons at its foot stay. */
class Window {
  private high: number;
  private sized = 0;
  private sizes = new ResizeObserver(() => this.resized());
  constructor(private root: HTMLElement) { this.high = root.offsetHeight; this.sizes.observe(root); }
  stop() { this.sizes.disconnect(); }
  again() {}
  private resized() {
    const { root } = this, high = root.offsetHeight, by = high - this.high, at = performance.now(), alone = at - this.sized > SELF;
    this.high = high;
    this.sized = at;
    if (Math.abs(by) < 2 || !alone || document.hidden || !root.isConnected) return;
    const from = by + onWay(root)[1], foot = root.querySelector<HTMLElement>("[data-foot]");
    glide(root, 0, from);
    if (foot) glide(foot, 0, -from);
  }
}

const all = new Set<Flow | Window>();
if (typeof document !== "undefined") document.addEventListener("pointerdown", () => all.forEach((one) => one.again()), { capture: true, passive: true });

export function flow(node: Node, sheet = false): (() => void) | undefined {
  if (!(node instanceof HTMLElement) || typeof node.animate !== "function" || typeof ResizeObserver === "undefined") return;
  const one = sheet ? new Window(node) : new Flow(node);
  all.add(one);
  return () => { all.delete(one); one.stop(); };
}
