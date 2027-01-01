// Runs real screens' pieces in node: the installed React and React DOM over a page of a few lines, the source of the kit
// and the apps transpiled as it stands, and react-native-web's own Animated (values, interpolations, timings, springs).
// Time passes only when the test asks for it, and an entrance can be lost: started, never drawn, never reported, as on the
// phone that kept a message invisible. What is on screen is read back with the opacity of everything around it.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";

// The app whose tests are running lends its own React, as it does to the kit's source.
const require = createRequire(path.join(process.cwd(), "package.json"));
const ts = require("typescript") as typeof import("typescript");
export const root = path.resolve(import.meta.dirname, "../../..");
type Props = Record<string, unknown> & { style?: unknown; children?: unknown };

// Loaded before the page exists, as on a server: only its Animated is used, never its views.
const rnw = "react-native-web/dist/cjs/vendor/react-native/Animated/";
const pick = (id: string) => { const all = require(rnw + id) as { default?: unknown }; return all.default ?? all; };
const engine = pick("AnimatedImplementation") as Record<string, unknown>;
const Easing = pick("Easing");
// The engine runs everything itself; it only remembers which animations a phone would hand to its native side, so that
// those alone can be lost (one driven from JavaScript draws and reports there, whatever the native side does).
(require(rnw + "NativeAnimatedHelper") as { shouldUseNativeDriver: unknown }).shouldUseNativeDriver = (config: { useNativeDriver?: boolean }) => !!config.useNativeDriver;
let losing = false;
for (const name of ["Timing", "Spring", "Decay"]) {
  const kind = (pick(`animations/${name}Animation`) as { prototype: { onUpdate: () => void } }).prototype, draw = kind.onUpdate;
  Object.defineProperty(kind, "_useNativeDriver", { get: () => false, set(this: { handedOver: boolean }, native: boolean) { this.handedOver = native; } });
  kind.onUpdate = function (this: { handedOver?: boolean }) { if (!(losing && this.handedOver)) draw.call(this); };
}

// ---- A page: what React DOM asks of one, and nothing else.
class Item {
  nodeType: number; nodeName: string; parentNode: Item | null = null; childNodes: Item[] = []; nodeValue = ""; rn: { kind: string; props: Props } | null = null;
  ownerDocument: unknown = page; namespaceURI = "http://www.w3.org/1999/xhtml"; style = { setProperty() {} }; attributes: unknown[] = [];
  constructor(type: number, name: string) { this.nodeType = type; this.nodeName = name; }
  get tagName() { return this.nodeName; }
  get firstChild(): Item | null { return this.childNodes[0] ?? null; }
  get lastChild(): Item | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): Item | null { const all = this.parentNode?.childNodes; return all?.[all.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue : this.childNodes.map((c) => c.textContent).join(""); }
  set textContent(text: string) { this.childNodes = []; if (text) this.appendChild(Object.assign(new Item(3, "#text"), { nodeValue: text })); }
  insertBefore(child: Item, before: Item | null) {
    child.parentNode?.removeChild(child);
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, child);
    child.parentNode = this;
    return child;
  }
  appendChild(child: Item) { return this.insertBefore(child, null); }
  removeChild(child: Item) { this.childNodes.splice(this.childNodes.indexOf(child), 1); child.parentNode = null; return child; }
  contains(other: Item | null): boolean { return !!other && (other === this || this.contains(other.parentNode)); }
  setAttribute() {} removeAttribute() {} addEventListener() {} removeEventListener() {} getRootNode() { return this; }
}
const page: Record<string, unknown> = { nodeType: 9, nodeName: "#document", createElement: (n: string) => new Item(1, n.toUpperCase()), createElementNS: (_: string, n: string) => new Item(1, n),
  createTextNode: (text: string) => Object.assign(new Item(3, "#text"), { nodeValue: text }), createComment: () => new Item(8, "#comment"), addEventListener() {}, removeEventListener() {}, activeElement: null };
const view = { document: page, addEventListener() {}, removeEventListener() {}, HTMLIFrameElement: class {}, getSelection: () => null, event: undefined };
page.defaultView = view;
page.documentElement = new Item(1, "HTML");
page.body = new Item(1, "BODY");
Object.assign(globalThis, { window: view, document: page, IS_REACT_ACT_ENVIRONMENT: true });

// ---- Frames: drawn only by `frames()`.
let waiting = new Map<number, (at: number) => void>(), frame = 0;
Object.assign(globalThis, { requestAnimationFrame: (run: (at: number) => void) => { waiting.set(++frame, run); return frame; }, cancelAnimationFrame: (id: number) => { waiting.delete(id); } });

const React = require("react") as typeof import("react");
const { createRoot } = require("react-dom/client") as { createRoot: (at: unknown) => { render(node: unknown): void; unmount(): void } };
const { createPortal } = require("react-dom") as { createPortal: (node: unknown, at: unknown) => unknown };

/** A native piece: it draws its children and remembers its latest props. */
function host(kind: string) {
  const Host = (props: Props & { ref?: unknown }) => {
    const { ref, children, ...rest } = props;
    const at = React.useRef<Item | null>(null);
    React.useLayoutEffect(() => { if (at.current) at.current.rn = { kind, props: rest }; });
    React.useImperativeHandle(ref as never, () => ({ measureInWindow: (done: (...r: number[]) => void) => done(20, 200, 300, 48), measure: (done: (...r: number[]) => void) => done(0, 0, 300, 48, 20, 200), focus() {}, blur() {}, scrollTo() {}, setNativeProps() {} }));
    const inside = typeof children === "function" ? (children as (s: object) => unknown)({ pressed: false }) : children;
    return React.createElement("div", { ref: at as never }, inside as never);
  };
  Host.displayName = kind;
  return Host;
}
const hosts = new Map<string, unknown>();
const hostOf = (kind: string) => { if (!hosts.has(kind)) hosts.set(kind, host(kind)); return hosts.get(kind); };

/** What a style says now: animated values are read as they are at this moment. */
export function flatten(style: unknown): Record<string, unknown> {
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flatten));
  if (!style || typeof style !== "object") return {};
  return Object.fromEntries(Object.entries(style).map(([key, value]) => [key, now(value)]));
}
const now = (value: unknown): unknown => value && typeof (value as { __getValue?: unknown }).__getValue === "function" ? (value as { __getValue(): unknown }).__getValue()
  : Array.isArray(value) ? value.map((step) => step && typeof step === "object" ? Object.fromEntries(Object.entries(step).map(([k, v]) => [k, now(v)])) : step)
  : value && typeof value === "object" && "value" in value ? (value as { value: unknown }).value : value;

/** `place`: how far everything around it is moved, turned or scaled ("" when it rests where it belongs). */
export type Shown = { text: string; opacity: number; kind: string; place: string };

/** Each source once: every phone runs it afresh. */
type Run = (exports: object, module: object, need: (id: string) => unknown, dev: boolean) => void;
const ready = new Map<string, Run>();
function compiled(file: string, name: string) {
  if (!ready.has(file)) {
    const code = ts.transpileModule(readFileSync(file, "utf8"), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    ready.set(file, vm.runInThisContext(`(function(exports, module, require, __DEV__){${code}\n})`, { filename: name }) as Run);
  }
  return ready.get(file)!;
}

/** One phone: its modules are loaded for it alone. `stands` stand in for a module: one of the apps' by its
 *  path from the root, a library by its name. */
export function phone({ platform = "android", reduced = false, stands = {} }: { platform?: "android" | "ios"; reduced?: boolean; stands?: Record<string, unknown> } = {}) {
  let body = new Item(1, "SCREEN"), over = new Item(1, "OVER"), at: { render(node: unknown): void; unmount(): void } | null = null;
  // A Modal is a window of its own: nothing around it in the page dims it.
  const Modal = ({ visible = true, children, onShow }: Props & { visible?: boolean; onShow?: () => void }) => {
    React.useEffect(() => { if (visible) onShow?.(); }, [visible]);
    return visible ? createPortal(children, over) as never : null;
  };
  const list = ({ data = [], renderItem, ListHeaderComponent, ListEmptyComponent, ListFooterComponent, keyExtractor, ...rest }: Props & { data?: unknown[]; renderItem?: (o: object) => unknown; keyExtractor?: (item: unknown, i: number) => string }) => {
    const part = (p: unknown) => typeof p === "function" ? React.createElement(p as never) : p;
    return React.createElement(hostOf("FlatList") as never, rest as never, part(ListHeaderComponent) as never, ...(data ?? []).map((item, index) =>
      React.createElement(React.Fragment, { key: keyExtractor?.(item, index) ?? index }, renderItem?.({ item, index, separators: {} }) as never)), (data?.length ? null : part(ListEmptyComponent)) as never, part(ListFooterComponent) as never);
  };
  const none = { remove() {} }, keys = new Map<(event: unknown) => void, string>();
  const native: Record<string, unknown> = {
    Platform: { OS: platform, Version: 35, select: (o: Record<string, unknown>) => o[platform] ?? o.native ?? o.default }, Easing, Modal, FlatList: list, SectionList: list,
    Animated: new Proxy({ ...engine, createAnimatedComponent: (C: unknown) => C }, { get: (all, key: string) => key in all ? all[key as keyof typeof all] : key === "FlatList" ? list : /^[A-Z]/.test(key) ? hostOf(key) : undefined }),
    StyleSheet: { create: <T,>(s: T) => s, flatten, hairlineWidth: 1, absoluteFill: {}, absoluteFillObject: {}, compose: (a: unknown, b: unknown) => [a, b] },
    Dimensions: { get: () => ({ width: 360, height: 760, scale: 2, fontScale: 1 }), addEventListener: () => none }, useWindowDimensions: () => ({ width: 360, height: 760, scale: 2, fontScale: 1 }), PixelRatio: { get: () => 2, getFontScale: () => 1, roundToNearestPixel: (n: number) => n },
    AccessibilityInfo: { isReduceMotionEnabled: async () => reduced, isScreenReaderEnabled: async () => false, addEventListener: () => none, announceForAccessibility() {}, setAccessibilityFocus() {}, sendAccessibilityEvent() {} },
    AppState: { currentState: "active", addEventListener: () => none }, BackHandler: { addEventListener: () => none }, Keyboard: { addListener: (name: string, heard: (event: unknown) => void) => { keys.set(heard, name); return { remove() { keys.delete(heard); } }; }, dismiss() {}, isVisible: () => false, metrics: () => undefined },
    LayoutAnimation: { configureNext() {}, create: () => ({}), Types: {}, Properties: {}, Presets: {} }, Vibration: { vibrate() {} }, Linking: { openURL: async () => {}, addEventListener: () => none }, Alert: { alert() {} }, Share: { share: async () => ({}) },
    PanResponder: { create: () => ({ panHandlers: {} }) }, InteractionManager: { runAfterInteractions: (f?: () => void) => { f?.(); return { cancel() {} }; } }, useColorScheme: () => "light", Appearance: { getColorScheme: () => "light", addChangeListener: () => none }, I18nManager: { isRTL: false },
    useAnimatedValue: (n: number) => React.useState(() => new (engine.Value as new (n: number) => unknown)(n))[0], findNodeHandle: () => 1, NativeModules: {}, UIManager: {}, processColor: (c: unknown) => c,
  };
  // A library that is not under test: its components draw their children, its hooks and builders answer something quiet.
  const quiet: unknown = new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => 0 : key === "then" ? undefined : key === "prototype" ? {} : quiet, apply: () => quiet });
  const stand = (id: string) => new Proxy({} as Record<string, unknown>, { has: () => true, get: (own, key: string) => {
    if (key in own) return own[key];
    if (key === "__esModule") return true;
    if (id === "react-native-reanimated") {
      if (key === "default") return { View: hostOf("Reanimated.View"), Text: hostOf("Reanimated.Text"), ScrollView: hostOf("ScrollView"), Image: hostOf("Image"), createAnimatedComponent: (C: unknown) => C };
      if (/^use(SharedValue|DerivedValue)$/.test(key)) return (first: unknown) => { const [box] = React.useState(() => ({ value: typeof first === "function" ? (first as () => unknown)() : first, get() { return this.value; }, set(next: unknown) { this.value = next; } })); return box; };
      if (key === "useAnimatedStyle" || key === "useAnimatedProps") return (run: () => object) => { try { return run(); } catch { return {}; } };
      // The value is at its end at once; what waits for that end is told after the animation's own time, by a frame of the
      // native side, so a lost one never tells it.
      if (/^with/.test(key)) return (to: unknown, config?: { duration?: number }, ...rest: unknown[]) => { const told = [config, ...rest].find((one) => typeof one === "function") as ((finished: boolean) => void) | undefined;
        if (told) { const due = Date.now() + (config?.duration ?? 400), step = () => { if (losing) return; if (Date.now() < due) requestAnimationFrame(step); else told(true); }; requestAnimationFrame(step); }
        return key === "withDelay" || key === "withRepeat" ? undefined : to; };
      if (key === "useReducedMotion") return () => reduced;
      // Read again at every frame of the native side, as there: a lost frame reads nothing.
      if (key === "useAnimatedReaction") return (read: () => unknown, act: (now: unknown, before: unknown) => void) => { const latest = React.useRef({ read, act }); latest.current = { read, act };
        React.useEffect(() => { let before: unknown = null, here = true; const step = () => { if (!here) return; if (!losing) { const now = latest.current.read(); if (now !== before) { const was = before; before = now; latest.current.act(now, was); } } requestAnimationFrame(step); }; requestAnimationFrame(step); return () => { here = false; }; }, []); };
      if (key === "interpolate") return (_: number, __: number[], out: number[]) => out.at(-1);
      if (/^use/.test(key)) return () => undefined;
      return quiet;
    }
    if (id === "react-native-worklets" && /^schedule|^runOn/.test(key)) return (run: (...sent: unknown[]) => void, ...sent: unknown[]) => run(...sent);
    if (/^use/.test(key)) return () => key === "useSafeAreaInsets" ? { top: 24, bottom: 0, left: 0, right: 0 } : quiet;
    return own[key] = /^[A-Z]/.test(key) || key === "default" ? id.startsWith("expo-haptics") ? quiet : hostOf(key === "default" ? id : key) : quiet;
  } });

  const loaded = new Map<string, Record<string, unknown>>();
  const isFile = (p: string) => { try { return statSync(p).isFile(); } catch { return false; } };
  const find = (from: string, id: string) => {
    // The captain app takes the kit with the parts of the leaf design, as its metro.config.js has it.
    const base = id === "@naturecare/ui" ? path.join(root, "packages/naturecare-ui/src", from.includes(`${path.sep}apps${path.sep}captain${path.sep}`) ? "captain.ts" : "index.ts") : id.startsWith("@naturecare/ui/") ? path.join(root, "packages/naturecare-ui", id.slice("@naturecare/ui/".length)) : id.startsWith(".") ? path.resolve(path.dirname(from), id) : null;
    return base && ["", ".android.ts", ".android.tsx", ".native.ts", ".native.tsx", ".ts", ".tsx", "/index.ts", "/index.tsx", ".js", ".json"].map((end) => base + end).find(isFile);
  };
  const load = (file: string): Record<string, unknown> => {
    const name = path.relative(root, file);
    if (name in stands) return stands[name] as Record<string, unknown>;
    if (loaded.has(file)) return loaded.get(file)!;
    if (!/\.(tsx?|js|json)$/.test(file)) return { __esModule: true, default: 1 };
    const module = { exports: {} as Record<string, unknown> };
    loaded.set(file, module.exports);
    if (file.endsWith(".json")) return Object.assign(module.exports, JSON.parse(readFileSync(file, "utf8")));
    const need = (id: string): unknown => {
      if (id === "react" || id.startsWith("react/")) return require(id);
      if (id === "react-native") return natives;
      if (id in stands) return stands[id];
      const inside = find(file, id);
      if (inside) return load(inside);
      if (!externals.has(id)) externals.set(id, stand(id));
      return externals.get(id);
    };
    compiled(file, name)(module.exports, module, need, false);
    return module.exports;
  };
  const externals = new Map<string, unknown>();
  const natives = new Proxy(native, { has: () => true, get: (all, key: string) => key in all ? all[key] : key === "__esModule" ? false : /^[A-Z]/.test(key) ? hostOf(key) : undefined });

  const still = (step: unknown) => Object.entries((step ?? {}) as Record<string, unknown>).every(([key, by]) => by === (key.startsWith("scale") ? 1 : 0) || by === "0deg");
  const walk = (item: Item, opacity: number, place: string, out: Shown[]) => {
    if (item.nodeType === 3) { if (item.nodeValue.trim()) out.push({ text: item.nodeValue, opacity, kind: "text", place }); return; }
    const style = flatten(typeof item.rn?.props.style === "function" ? (item.rn.props.style as (s: object) => unknown)({ pressed: false }) : item.rn?.props.style);
    if (style.display === "none") return;
    const own = opacity * (typeof style.opacity === "number" ? style.opacity : 1);
    const moved = Array.isArray(style.transform) ? style.transform.filter((step) => !still(step)) : [];
    const here = place + (moved.length ? JSON.stringify(moved, (_, by: unknown) => typeof by === "number" ? Math.round(by * 1000) / 1000 : by) : "");
    const { onPress, testID, accessibilityLabel } = item.rn?.props ?? {};
    if (onPress || testID || accessibilityLabel) out.push({ text: String(testID ?? accessibilityLabel ?? item.textContent), opacity: own, kind: onPress ? "press" : "view", place: here });
    item.childNodes.forEach((child) => walk(child, own, here, out));
  };
  const act = <T,>(run: () => T) => { let out!: T; (React as unknown as { act(f: () => void): void }).act(() => { out = run(); }); return out; };
  const find1 = (test: (item: Item) => boolean, from: Item): Item | null => test(from) ? from : from.childNodes.reduce<Item | null>((found, c) => found ?? find1(test, c), null);
  return {
    React, act, native: natives as Record<string, unknown>,
    /** A module of the repository, by its path from the root (without the extension it is searched as Metro does). */
    use: <T = Record<string, never>>(name: string) => load(find(path.join(root, "x"), "./" + name)!) as T,
    /** The whole kit, the parts only the captain app takes included. */
    kit: () => load(path.join(root, "packages/naturecare-ui/src/captain.ts")),
    show(node: unknown) { waiting = new Map(); body = new Item(1, "SCREEN"); over = new Item(1, "OVER"); at = createRoot(body); act(() => at!.render(node)); },
    render(node: unknown) { act(() => at!.render(node)); },
    leave() { act(() => at!.unmount()); },
    /** Everything read or pressed on screen, with the opacity it is seen at. */
    seen: () => { const out: Shown[] = []; walk(body, 1, "", out); walk(over, 1, "", out); return out; },
    /** The style of a piece, by its testID, as the phone gets it. */
    style: (testID: string) => flatten(find1((i) => i.rn?.props.testID === testID, body)?.rn?.props.style),
    /** What the phone is given for every piece of a kind: "Image". */
    props(kind: string) { const all: Record<string, unknown>[] = []; const gather = (i: Item) => { if (i.rn?.kind === kind) all.push(i.rn.props); i.childNodes.forEach(gather); }; gather(body); gather(over); return all; },
    /** Lets `ms` pass, frame by frame. `lost`: what was handed to the native side is never drawn and never reports. */
    pass(ms: number, tick: (step: number) => void, lost = false) {
      for (let at = 0; at < ms; at += 40) act(() => { tick(40); losing = lost; try { const due = [...waiting.values()]; waiting.clear(); due.forEach((run) => run(Date.now())); } finally { losing = false; } });
    },
    /** Calls `event` on every piece that listens for it. */
    fire(event: string, ...sent: unknown[]) { const all: Item[] = []; const gather = (i: Item) => { if (i.rn?.props[event]) all.push(i); i.childNodes.forEach(gather); }; gather(body); gather(over);
      // An event that the native side follows still tells those who listen for it.
      type Heard = (...sent: unknown[]) => void;
      act(() => all.forEach((i) => { const heard = i.rn!.props[event] as Heard | { __getHandler(): Heard }; (typeof heard === "function" ? heard : heard.__getHandler())(...sent); })); },
    /** The phone's keyboard came, at this height of the screen, or left. */
    keyboard(top: number | null) { act(() => keys.forEach((name, heard) => { if (name === (top === null ? "keyboardDidHide" : "keyboardDidShow")) heard(top === null ? null : { duration: 0, easing: "keyboard", endCoordinates: { screenX: 0, screenY: top, width: 360, height: 760 - top } }); })); },
    /** Tells every piece that asks for its size that it has one. */
    layout(height: number) { this.fire("onLayout", { nativeEvent: { layout: { x: 0, y: 0, width: 300, height } } }); },
    press(text: string) { const hit = find1((i) => !!i.rn?.props.onPress && (i.textContent.includes(text) || i.rn.props.testID === text || i.rn.props.accessibilityLabel === text), body) ?? find1((i) => !!i.rn?.props.onPress && (i.textContent.includes(text) || i.rn.props.testID === text || i.rn.props.accessibilityLabel === text), over);
      if (!hit) throw new Error("nothing to press: " + text); act(() => (hit.rn!.props.onPress as (e: object) => void)({ nativeEvent: {} })); },
  };
}
export const sources = (at: string): string[] => /\.tsx?$/.test(at) ? [at] : readdirSync(path.join(root, at), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? sources(`${at}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${at}/${e.name}`] : []);
