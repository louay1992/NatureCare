import React, { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import { Dimensions, FlatList, type FlatListProps, Image, Platform, ScrollView, View, type ImageProps, type StyleProp, type ViewStyle } from "react-native";
import { buffer, makeWindow, waitInList } from "./imageWindowMeasure";

// One observer per JS runtime. A slot is unobserved on first entry or removal.
// Never share an image URL (in particular a signed one) through this registry.
const callbacks = new WeakMap<Element, () => void>();
let observer: IntersectionObserver | undefined;
function watch(target: Element, reveal: () => void) {
  observer ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) callbacks.get(entry.target)?.();
    }
  }, { rootMargin: `${buffer}px` });
  callbacks.set(target, reveal);
  observer.observe(target);
  return () => {
    callbacks.delete(target);
    observer?.unobserve(target);
  };
}

// Stable React Native builds may have no IntersectionObserver. Share a single
// scroll signal among the *mounted*, still waiting cells of a virtual list.
// No interval, no app-level event listener and no state change per scroll.
type Check = () => void;
const Scope = createContext<ReturnType<typeof makeWindow> | null>(null);
export function ImageWindow({ children }: { children: (scroll: Check) => React.ReactNode }) {
  const [scope] = useState(makeWindow);
  useLayoutEffect(() => {
    if (Platform.OS === "web" || typeof IntersectionObserver === "function") return;
    const resize = Dimensions.addEventListener("change", scope.scroll);
    return () => resize.remove();
  }, [scope]);
  return <Scope.Provider value={scope}>{children(scope.scroll)}</Scope.Provider>;
}

type Slot = { style: StyleProp<ViewStyle>; children: React.ReactNode };
function WaitingImage({ style, children }: Slot) {
  const scope = useContext(Scope);
  const slot = useRef<React.ComponentRef<typeof View>>(null);
  const layout = useRef<Check | undefined>(undefined);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const node = slot.current;
    if (ready || !node) return;
    let active = true;
    const reveal = () => { if (active) setReady(true); };
    if (typeof IntersectionObserver === "function") {
      const target = node as unknown as Element;
      // Do not wait for an observer tick on the first screen.
      if (Platform.OS === "web") {
        const r = target.getBoundingClientRect();
        if (r.width && r.height && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth) {
          reveal();
          return;
        }
      }
      try {
        const stop = watch(target, reveal);
        return () => { active = false; stop(); };
      } catch {
        // Old host or unsupported target: rendering is preferable to a blank.
        reveal();
        return;
      }
    }
    if (!scope || Platform.OS === "web") {
      reveal();
      return;
    }
    const gate = waitInList(node, () => Dimensions.get("window").height, reveal);
    layout.current = gate.check;
    const stop = scope.add(gate.check);
    gate.check();
    return () => { active = false; gate.cancel(); layout.current = undefined; stop(); };
  }, [scope, ready]);
  return ready ? <>{children}</> : <View ref={slot} onLayout={scope && Platform.OS !== "web" ? () => layout.current?.() : undefined} collapsable={false} style={style} pointerEvents="none" accessible={false} />;
}

// The key is on the stateful child, not on a recycled row. The old row's
// intersection must never start a request for the next product in its slot.
export function ImageSlot({ uri, ...props }: Slot & { uri?: string }) {
  const scope = useContext(Scope);
  if (!uri || !/^https?:\/\//i.test(uri) || (typeof IntersectionObserver !== "function" && (!scope || Platform.OS === "web")))
    return <>{props.children}</>;
  return <WaitingImage key={uri} {...props} />;
}

/** Only for remote images with a reserved box. Local art and picked files pass through. */
export function ViewportImage(props: ImageProps) {
  const source = props.source;
  const uri = source && typeof source === "object" && "uri" in source ? source.uri : undefined;
  return <ImageSlot uri={uri} style={props.style as StyleProp<ViewStyle>}><Image {...props} /></ImageSlot>;
}

// React 19 forwards ref as a prop, including refs supplied by pull-to-refresh.
// Keep the original callback and timing if the screen already tracks scroll.
export function ViewportList<T>(props: FlatListProps<T> & { ref?: React.Ref<FlatList<T>> }) {
  if (Platform.OS === "web" || typeof IntersectionObserver === "function") return <FlatList {...props} />;
  return (
    <ImageWindow>{notify => <FlatList {...props} scrollEventThrottle={props.scrollEventThrottle ?? 64}
      onScroll={event => { notify(); props.onScroll?.(event); }} />}</ImageWindow>
  );
}

// Horizontal shelves use their parent vertical signal on native. On web the
// observer also tracks clipping by the scroll container.
export function ViewportScrollView(props: React.ComponentPropsWithRef<typeof ScrollView>) {
  if (props.horizontal || Platform.OS === "web" || typeof IntersectionObserver === "function") return <ScrollView {...props} />;
  return (
    <ImageWindow>{notify => <ScrollView {...props} scrollEventThrottle={props.scrollEventThrottle ?? 64}
      onScroll={event => { notify(); props.onScroll?.(event); }} />}</ImageWindow>
  );
}
