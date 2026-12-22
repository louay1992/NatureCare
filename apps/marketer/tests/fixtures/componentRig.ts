// Runs one kit component in node, with the few pieces of React and React Native it uses: state, refs and effects with
// their clean-up, an Animated.Value that remembers what reached it, and a native animation driven by hand (it ends only
// when the test says so, or never, as on the phone that lost it). It is the component's own source, transpiled.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
export type Element = { type: unknown; props: Record<string, unknown> & { style?: unknown; children?: unknown } };
export type Run = { toValue: number; duration: number; delay: number; stopped: boolean; end: (finished: boolean) => void };

class Value {
  value: number;
  constructor(value: number) { this.value = value; }
  setValue(value: number) { this.value = value; }
  stopAnimation() {}
  interpolate({ inputRange, outputRange }: { inputRange: number[]; outputRange: number[] }) {
    const own = this as Value;
    return { get value() { return outputRange[0] + (outputRange[1] - outputRange[0]) * (own.value - inputRange[0]) / (inputRange[1] - inputRange[0]); } };
  }
}
/** What a style says once its values are read (later entries win, as React Native flattens it). */
export function flatten(style: unknown): Record<string, unknown> {
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flatten));
  if (!style || typeof style !== "object") return {};
  return Object.fromEntries(Object.entries(style).map(([key, entry]) => [key, read(entry)]));
}
const read = (entry: unknown): unknown => Array.isArray(entry) ? entry.map((step) => Object.fromEntries(Object.entries(step as object).map(([k, v]) => [k, read(v)])))
  : entry && typeof entry === "object" && "value" in entry ? (entry as { value: unknown }).value : entry;

export function rig(options: { platform?: "android" | "web"; reduced?: boolean } = {}) {
  const runs: Run[] = [];
  const setting = { reduced: !!options.reduced };
  let slots: unknown[] = [], at = 0, dirty = false, pending: (() => void)[] = [], live = false;
  const same = (a?: unknown[], b?: unknown[]) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const React = {
    createElement: (type: unknown, props: object | null, ...children: unknown[]) => ({ type, props: { ...props, ...(children.length ? { children: children.length > 1 ? children : children[0] } : {}) } }),
    useState(initial: unknown) {
      const i = at++;
      if (!(i in slots)) slots[i] = typeof initial === "function" ? (initial as () => unknown)() : initial;
      return [slots[i], (next: unknown) => { if (live && !Object.is(slots[i], next)) { slots[i] = next; dirty = true; } }];
    },
    useRef(initial: unknown) { const i = at++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; },
    useEffect(run: () => void | (() => void), deps?: unknown[]) {
      const i = at++, old = slots[i] as { deps?: unknown[]; undo?: () => void } | undefined;
      if (old && same(old.deps, deps)) return;
      pending.push(() => { old?.undo?.(); slots[i] = { deps, undo: run() || undefined, effect: true }; });
    },
  };
  const Animated = {
    View: "Animated.View", Value,
    timing: (value: Value, config: { toValue: number; duration: number; delay?: number }) => {
      let done: ((r: { finished: boolean }) => void) | undefined;
      const run: Run = { toValue: config.toValue, duration: config.duration, delay: config.delay ?? 0, stopped: false,
        end: (finished) => { if (finished) value.value = config.toValue; done?.({ finished }); } };
      return { start: (cb?: typeof done) => { done = cb; runs.push(run); }, stop: () => { if (!run.stopped) { run.stopped = true; done?.({ finished: false }); } } };
    },
  };
  const platform = options.platform ?? "android";
  const native = {
    Animated, Platform: { OS: platform, select: (o: Record<string, unknown>) => o[platform] ?? o.default },
    StyleSheet: { create: <T,>(s: T) => s }, Easing: { bezier: () => (x: number) => x, inOut: (f: unknown) => f, sin: 0 },
  };
  const kit = path.resolve(import.meta.dirname, "../../../../packages/naturecare-ui/src");
  const loaded = new Map<string, Record<string, unknown>>();
  const load = (name: string): Record<string, unknown> => {
    if (loaded.has(name)) return loaded.get(name)!;
    const file = [name + ".ts", name + ".tsx"].map((f) => path.join(kit, f)).find((f) => { try { readFileSync(f); return true; } catch { return false; } })!;
    const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: false }, fileName: file }).outputText;
    const exports: Record<string, unknown> = {};
    loaded.set(name, exports);
    const need = (id: string) => id === "react" ? { ...React, default: React, __esModule: true } : id === "react-native" ? native
      : id === "./theme" ? { useReduceMotion: () => setting.reduced } : load(id.replace("./", ""));
    vm.runInThisContext(`(function(exports, require, setTimeout, clearTimeout){${code}\n})`)(exports, need, (f: () => void, ms: number) => setTimeout(f, ms), (t: NodeJS.Timeout) => clearTimeout(t));
    return exports;
  };
  const Component = (name: string) => load(name)[name] as (props: object) => Element;
  return {
    runs,
    /** Mounts the component; `tree()` renders what changed and answers what is on screen now. */
    mount(name: string, props: object) {
      slots = []; pending = []; live = true;
      const render = () => { let out: Element; do { dirty = false; at = 0; out = Component(name)(props); const effects = pending; pending = []; effects.forEach((e) => e()); } while (dirty); return out; };
      let tree = render();
      return {
        tree: () => { if (dirty) tree = render(); return tree; },
        style: () => { if (dirty) tree = render(); return flatten(tree.props.style); },
        reduceMotion: (on: boolean) => { setting.reduced = on; tree = render(); },
        update: (next: object) => { props = next; tree = render(); },
        leave: () => { live = false; for (const s of slots as { effect?: boolean; undo?: () => void }[]) if (s?.effect) s.undo?.(); },
      };
    },
  };
}
