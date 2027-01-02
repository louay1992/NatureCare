// The motions of the app in the browser, carried by the browser itself. react-native-web moves a part by drawing it again in the app at every
// frame, so whatever the app does meanwhile (a page that is being drawn, lines that come into a list) makes the motion stand still and then
// jump. Here every step of a motion is worked out when it begins and handed to the browser, which carries it beside the app: the app may be
// busy, the motion goes on. The value of the app follows the browser's clock, so a finger that takes a moving part finds it where the eye sees
// it. Only for what moves a part without moving anything else: its place, its size and turn, its sight (domain/drawn.ts). The rest goes on as
// it was, and so does everything under a version of react-native-web that is made differently.
// @ts-expect-error -- react-native-web carries no types of its own parts.
import AnimatedProps from "react-native-web/dist/vendor/react-native/Animated/nodes/AnimatedProps";
import { Animated, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { alone, restAfter, steps, transformOf } from "../domain/drawn";

/** What react-native-web keeps of a part that moves, of the value that moves it, and of a motion that runs. */
type Node = { __getChildren?: () => Node[]; _listeners?: object };
type Part = Node & { _props: Record<string, unknown>; _animatedView?: unknown; ncAlone?: boolean; ncRoots?: Set<unknown>; update: () => void };
type Styled = { _style: Record<string, unknown>; __getValue: () => StyleProp<ViewStyle> };
type Value = Node & { _value: number; _animation: Motion | null; animate: (motion: Motion, done: unknown) => void };
type Motion = {
  onUpdate: () => void; stop: () => void; _onUpdate: (value: number) => void; __onEnd: ((result: unknown) => void) | null; __active: boolean; _toValue: number;
  _startTime: number; _duration: number; _lastTime: number; _frameTime: number; _lastPosition: number; _lastVelocity: number; _restSpeedThreshold: number; _restDisplacementThreshold: number;
  ncValue?: Value; ncRun?: Run | null;
};
type Kind = "timing" | "spring";

const styleOf = (part: Part) => part._props.style as Styled | undefined;
const isNode = (value: unknown) => typeof (value as { __getValue?: unknown } | null)?.__getValue === "function";
/** Nothing but the place, the size and the sight of this part moves. */
const light = (part: Part) => part.ncAlone ??= Object.entries(part._props).every(([key, value]) => key === "style" || !isNode(value)) && alone(Object.keys(styleOf(part)?._style ?? {}));
const look = (part: Part) => {
  const flat = StyleSheet.flatten(styleOf(part)?.__getValue()) as { opacity?: number; transform?: unknown } | undefined;
  return { opacity: flat?.opacity === undefined ? "" : String(flat.opacity), transform: transformOf(flat?.transform) };
};
/** What was written on an element here: a later drawing that says the same as the last one would leave it there. */
const written = new WeakSet<HTMLElement>();
function write(part: Part) {
  const view = part._animatedView;
  if (!(view instanceof HTMLElement)) return;
  written.add(view);
  const { opacity, transform } = look(part);
  if (view.style.opacity !== opacity) view.style.opacity = opacity;
  view.style.transform = transform;
}
const isPart = (node: Node): node is Part => typeof (node as Part).update === "function" && "_props" in node;
function partsOf(node: Node, found = new Set<Part>()) {
  if (isPart(node)) found.add(node);
  else for (const child of node.__getChildren?.() ?? []) partsOf(child, found);
  return found;
}
/** The values that a part follows, near or far. Known once: what a part is made of does not change, another is made in its place. */
function rootsOf(part: Part) {
  if (part.ncRoots) return part.ncRoots;
  const found = part.ncRoots = new Set<unknown>();
  const walk = (one: unknown, deep: number) => {
    if (typeof one !== "object" || one === null || deep > 7) return;
    if ("_startingValue" in one) { found.add(one); return; }
    for (const [key, within] of Object.entries(one)) if (key !== "_children" && key !== "_listeners" && key !== "_inputStyle" && typeof within === "object") walk(within, deep + 1);
  };
  for (const value of Object.values(part._props)) if (isNode(value)) walk(value, 0);
  return found;
}
const heard = (node: Node): boolean => Object.keys(node._listeners ?? {}).length > 0 || (!isPart(node) && !!node.__getChildren?.().some(heard));

const runs = new Set<Run>();
/** One motion the browser carries: each of its parts with the steps it takes. */
class Run {
  carried = new Map<Part, Animation>();
  private t0 = 0;
  /** Whether all it moves is carried and nobody listens; asked again once a part came or went. */
  quiet: boolean | undefined;
  constructor(public value: Value, private times: number[], private values: number[], private at: (ms: number) => void) {}
  /** Takes a part aloft from where the motion is now. */
  take(part: Part) {
    const view = part._animatedView;
    if (!(view instanceof HTMLElement) || !light(part) || typeof view.animate !== "function") return false;
    for (const other of runs) if (other !== this && rootsOf(part).has(other.value)) { other.drop(part); return false; }
    const was = this.value._value, looks = this.values.map((value) => { this.value._value = value; return look(part); });
    this.value._value = was;
    const keys = (["opacity", "transform"] as const).filter((key) => looks.some((one) => one[key] !== looks[0][key]));
    if (!keys.length) { write(part); return false; }
    const now = this.time(), length = this.times[this.times.length - 1];
    const one = view.animate(looks.map((step, n) => ({ offset: this.times[n] / length, ...Object.fromEntries(keys.map((key) => [key, step[key] || (key === "opacity" ? "1" : "none")])) })), { duration: length, easing: "linear", fill: "both" });
    if (this.carried.size || now) one.currentTime = now;
    this.carried.set(part, one);
    this.quiet = undefined;
    this.together();
    one.ready.then(() => this.together(), () => {});
    return true;
  }
  /** The parts of one motion keep one clock: the browser lets each begin once it is drawn, and one that came later would stay behind. */
  private together() {
    const all = [...this.carried.values()], from = all.find((one) => one.startTime !== null)?.startTime;
    this.one = from !== undefined;
    if (from !== undefined) for (const one of all) if (one.startTime !== from) one.startTime = from;
  }
  private one = false;
  /** How long it has been on its way, by the clock of the browser that carries it. */
  time() {
    if (!this.one) this.together();
    for (const one of this.carried.values()) { const t = one.currentTime; if (typeof t === "number") { this.t0 = performance.now() - t; return t; } }
    return this.t0 ? performance.now() - this.t0 : 0;
  }
  /** The browser brought it to its end: a spring that is asked there stands still. */
  over(ms: number) { return ms >= this.times[this.times.length - 1] - 1; }
  drop(part: Part) {
    const one = this.carried.get(part);
    if (!one) return;
    this.time();
    this.carried.delete(part);
    this.quiet = undefined;
    write(part);
    one.cancel();
  }
  /** The value of the app stands where the eye sees the parts. */
  settle() { this.at(this.time()); }
  land() {
    runs.delete(this);
    for (const [part, one] of this.carried) { write(part); one.cancel(); }
    this.carried.clear();
  }
}

/** The run whose own frame it is: what it carries needs nothing of the app. */
let ticking: Run | null = null;

function carry(kind: Kind, proto: Motion, late: (motion: Motion) => void) {
  const { onUpdate: frame, stop } = proto;
  /** The value at a moment of the motion, and where it stands then, asked of the motion itself without moving it. */
  const ask = (motion: Motion, ms: number) => {
    const shadow = Object.create(motion) as Motion;
    let value = motion._toValue;
    shadow.__active = false; shadow.__onEnd = null; shadow._onUpdate = (now) => { value = now; };
    if (kind === "timing") shadow._startTime = Date.now() - ms; else { shadow._frameTime = ms / 1000; shadow._lastTime = Date.now(); }
    frame.call(shadow);
    return { value, shadow };
  };
  const begin = (motion: Motion): Run | null => {
    const value = motion.ncValue;
    if (!value || value._animation !== motion) return null;
    const parts = partsOf(value);
    if (!parts.size) return null;
    const length = kind === "timing" ? motion._duration : restAfter((ms) => { const { shadow } = ask(motion, ms); return Math.abs(shadow._lastVelocity) <= motion._restSpeedThreshold && Math.abs(motion._toValue - shadow._lastPosition) <= motion._restDisplacementThreshold; });
    if (!(length > 32)) return null;
    const times = steps(length), values = times.map((ms) => ask(motion, ms).value);
    if (kind === "spring") values[values.length - 1] = motion._toValue;
    const run = new Run(value, times, values, (ms) => {
      const { value: now, shadow } = ask(motion, ms);
      value._value = now;
      if (kind === "spring") { motion._lastPosition = shadow._lastPosition; motion._lastVelocity = shadow._lastVelocity; motion._lastTime = Date.now(); motion._frameTime = ms / 1000; }
    });
    let any = false;
    for (const part of parts) any = run.take(part) || any;
    if (!any) return null;
    runs.add(run);
    const end = motion.__onEnd;
    motion.__onEnd = (result) => { run.land(); end?.(result); };
    return run;
  };
  proto.onUpdate = function () {
    // A spring looks at itself once as it begins, before its frame: nothing of it is seen yet.
    if (this.ncRun === undefined) this.ncRun = begin(this);
    const run = this.ncRun;
    if (!run || !runs.has(run)) { late(this); frame.call(this); return; }
    const ms = run.time();
    if (kind === "timing") this._startTime = Date.now() - ms; else { this._frameTime = (run.over(ms) ? ms + 400 : ms) / 1000; this._lastTime = Date.now(); }
    const own = this._onUpdate;
    // While all it moves is carried and nobody listens, the app has nothing to do but to know where it stands.
    if (run.quiet ??= !heard(run.value) && partsOf(run.value).size === run.carried.size) this._onUpdate = (now) => { run.value._value = now; };
    ticking = run;
    try { frame.call(this); } finally { ticking = null; this._onUpdate = own; }
  };
  proto.stop = function () {
    if (this.ncRun && runs.has(this.ncRun)) this.ncRun.settle();
    stop.call(this);
  };
}

/** react-native-web draws a moving part again through React at every frame. What only moves, grows or fades takes its new place directly. */
function direct(kind: Part & { setNativeView: (view: unknown) => void; __attach: () => void; __detach: () => void }) {
  const { update, setNativeView, __attach: attach, __detach: detach } = kind;
  kind.update = function () {
    if (ticking?.carried.has(this)) return;
    for (const run of runs) run.drop(this);
    if (!(this._animatedView instanceof HTMLElement) || !light(this)) update.call(this); else write(this);
  };
  kind.setNativeView = function (view) {
    setNativeView.call(this, view);
    if (view instanceof HTMLElement && written.has(view)) write(this);
  };
  // Drawn again on its way: the new one is carried on from there, and the old one let go.
  kind.__attach = function () {
    attach.call(this);
    for (const run of runs) if (rootsOf(this).has(run.value)) { run.quiet = undefined; run.take(this); }
  };
  kind.__detach = function () {
    for (const run of runs) { const one = run.carried.get(this); if (one) { run.time(); run.carried.delete(this); run.quiet = undefined; one.cancel(); } }
    detach.call(this);
  };
}

/** `late`: what becomes of a frame that came late, for the motions that stay in the app. */
export function aloft(timing: object, spring: object, late: Record<Kind, (motion: never) => void>) {
  const value = Animated.Value.prototype as unknown as Value, part = AnimatedProps?.prototype as Parameters<typeof direct>[0] | undefined, animate = value.animate;
  if (!part || [part.update, part.setNativeView, part.__attach, part.__detach, animate].some((one) => typeof one !== "function")) return false;
  direct(part);
  value.animate = function (motion, done) { motion.ncValue = this; animate.call(this, motion, done); };
  carry("timing", timing as Motion, late.timing as (motion: Motion) => void);
  carry("spring", spring as Motion, late.spring as (motion: Motion) => void);
  return true;
}
