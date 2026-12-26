// A page that scrolls, and what its lists need to know of it: how far it is and how tall its window is, told to those
// who asked without re-rendering the page. It returns to where she was when she comes back (one place kept per page and
// view, for this visit), and gives lists the room to draw only the rows near the screen.
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ScrollView, View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { underBar } from "./barShape";

/** How far the page is and how tall its window is, kept outside React: a scroll draws nothing by itself. */
function createBus(first: number) {
  let y = first, height = 900, said = false;
  const listeners = new Set<() => void>();
  return {
    at: () => ({ y, height }),
    move: (to: number) => { y = to; },
    size: (h: number) => { height = h; },
    /** Tells those who asked, once a frame. */
    tell: () => {
      if (said) return;
      said = true;
      requestAnimationFrame(() => { said = false; listeners.forEach((fn) => fn()); });
    },
    listen: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
}
type Bus = ReturnType<typeof createBus>;
const ScrollContext = createContext<Bus | null>(null);
/** Where she was on each page this visit. */
const places = new Map<string, number>();
export const placeOf = (key: string) => places.get(key) ?? 0;

export type ScrollHandle = { top: (animated?: boolean) => void };

export function ScrollPage({ place, restore, children, sticky, testID, handle, bar = true, onDragStart }: {
  /** The page and view this place belongs to. */
  place: string; restore: boolean; children: ReactNode;
  /** The index of the child that stays at the top. */
  sticky?: number; testID?: string; handle?: React.Ref<ScrollHandle>; bar?: boolean; onDragStart?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const view = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [first] = useState(() => (restore ? placeOf(place) : 0));
  // Where this view is to be put once its content is tall enough; null once it is there and hers to scroll.
  const target = useRef<number | null>(first || null);
  const [bus] = useState(() => createBus(first));
  React.useImperativeHandle(handle, () => ({ top: (animated = true) => view.current?.scrollTo({ y: 0, animated }) }), []);
  // Another view on the same page (a list opened from the home, a filter): from its top, or, on the way back, where she was.
  const now = useRef(place);
  useLayoutEffect(() => {
    if (now.current === place) return;
    now.current = place;
    const y = restore ? placeOf(place) : 0;
    bus.move(y);
    target.current = y || null;
    view.current?.scrollTo({ y, animated: false });
    bus.tell();
  }, [place, restore, bus]);
  const moved = (y: number) => {
    bus.move(y);
    if (target.current == null || Math.abs(y - target.current) < 2) { target.current = null; places.set(place, y); }
    bus.tell();
  };
  return (
    <ScrollContext.Provider value={bus}>
      <ScrollView ref={view} testID={testID} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" stickyHeaderIndices={sticky == null ? undefined : [sticky]}
        contentContainerStyle={{ paddingBottom: bar ? underBar(insets.bottom) : 24 + insets.bottom }} scrollEventThrottle={16} onScrollBeginDrag={onDragStart}
        onLayout={(e) => { bus.size(e.nativeEvent.layout.height); bus.tell(); }}
        onScroll={(e) => moved(e.nativeEvent.contentOffset.y)}
        onContentSizeChange={(_, h) => {
          const y = target.current;
          if (y == null || h < y + Math.min(bus.at().height, 400)) return;
          target.current = null;
          view.current?.scrollTo({ y, animated: false });
        }}>
        {children}
      </ScrollView>
    </ScrollContext.Provider>
  );
}

/** A direct child of the page that is drawn once it comes near the screen, and then stays; until then its place is kept
 *  at `height`, so nothing under it moves. */
export function Near({ height, children, ahead = 260, now = false, style, testID }: { height: number; children: ReactNode; ahead?: number;
  /** Among the first on the page: drawn from the start. */ now?: boolean; style?: ViewStyle; testID?: string }) {
  const bus = useContext(ScrollContext);
  const [near, setNear] = useState(now || !bus);
  const top = useRef<number | null>(null);
  const check = useCallback(() => {
    if (!bus || top.current == null) return;
    const { y, height: tall } = bus.at();
    if (top.current < y + tall + ahead && top.current + height > y - ahead * 3) setNear(true);
  }, [bus, ahead, height]);
  useEffect(() => {
    if (near || !bus) return;
    return bus.listen(check);
  }, [near, bus, check]);
  return <View testID={testID} style={[{ minHeight: height }, style]} onLayout={(e) => { top.current = e.nativeEvent.layout.y; if (!near) check(); }}>{near ? children : null}</View>;
}

/** Which rows of a tall list are near the screen. The list is a direct child of the page. */
export function useRows(count: number, rowHeight: number, over = 1) {
  const bus = useContext(ScrollContext);
  // The list's own place in the page, known once it is laid out.
  const [top] = useState(() => { let y = 0; return { get: () => y, set: (to: number) => { y = to; } }; });
  // One word for the rows on screen, so a scroll inside the same rows draws nothing.
  const range = useCallback(() => {
    if (!bus) return `0-${count}`;
    const { y, height } = bus.at(), inside = (n: number) => Math.max(0, Math.min(n, count));
    return `${inside(Math.floor((y - top.get()) / rowHeight) - over)}-${inside(Math.ceil((y + height - top.get()) / rowHeight) + over)}`;
  }, [bus, top, count, rowHeight, over]);
  const listen = useCallback((fn: () => void) => bus?.listen(fn) ?? (() => undefined), [bus]);
  const now = useSyncExternalStore(listen, range, range);
  const onLayout = useCallback((e: LayoutChangeEvent) => { top.set(e.nativeEvent.layout.y); bus?.tell(); }, [top, bus]);
  return useMemo(() => ({ rows: now.split("-").map(Number) as [number, number], onLayout }), [now, onLayout]);
}

/** A sideways rail that reads from the right: its first item is at the right edge, and `selected` is brought into view. */
export function Rail({ children, selected, gap = 8, pad = 16, label, testID }: {
  children: ReactNode; selected?: string; gap?: number; pad?: number; label?: string; testID?: string;
}) {
  const view = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    const node = view.current as unknown as { getScrollableNode?: () => unknown } | null;
    const el = (node?.getScrollableNode?.() ?? node) as Element | null;
    if (typeof Element === "undefined" || !(el instanceof Element)) return;
    const item = selected ? el.querySelector<HTMLElement>(`[data-testid="${CSS.escape(selected)}"]`) : null;
    if (!item) return;
    // Measured from the rail itself: scrollIntoView would move the page too.
    const a = item.getBoundingClientRect(), b = el.getBoundingClientRect();
    if (a.left < b.left + 8 || a.right > b.right - 8) el.scrollLeft += a.left + a.width / 2 - (b.left + b.width / 2);
  }, [selected]);
  return (
    <ScrollView ref={view} horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={label} testID={testID} keyboardShouldPersistTaps="handled"
      style={{ direction: "rtl", overscrollBehaviorX: "contain" } as never} contentContainerStyle={{ flexDirection: "row", gap, paddingHorizontal: pad, alignItems: "flex-start" }}>
      {children}
    </ScrollView>
  );
}
