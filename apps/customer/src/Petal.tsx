// A product photo on web or the logo leaf on native flies to the bag. The cart changes before the
// animation. Only the displayed count waits, and interrupted flights never pulse the bag.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Image, Platform } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useReduceMotion } from "@naturecare/ui/src/theme";
import { motion, type ViewNode } from "./identity";
import { travel, type Arrival, type Journey } from "./cartArrival";
import { lineKey, type CartLine } from "./cart";
import { logoArt } from "./logoArt";

type Point = { x: number; y: number };
type Flight = Point & { key: number; to: Point };
type Api = {
  /** From the pressed control (its node) to the bag on screen; `landed` runs as it settles, or at once with no flight. */
  fly: (from: unknown, landed?: () => void, value?: Arrival) => void;
  sync: (lines?: CartLine[]) => void;
  /** The bag a petal lands on: the last one mounted wins (the bottom bar's, or a product page's). */
  bag: (node: React.RefObject<ViewNode | null>) => () => void;
  /** False while a petal is on its way: the count beside the bag waits for it. */
  still: boolean;
};
const PetalContext = createContext<Api>({ fly: (_from, landed) => landed?.(), bag: () => () => undefined, sync: () => undefined, still: true });
export const usePetal = () => useContext(PetalContext);

/** Called from useCartMoves for both the live storefront and the merchant's local preview. */
export function useFlightCart(code: string | undefined, lines: CartLine[]) {
  const { sync } = usePetal();
  useEffect(() => () => sync(), [code,sync]);
  useEffect(() => sync(lines), [lines,sync]);
}

const centre = (node: unknown) => new Promise<Point | null>((resolve) => {
  if (Platform.OS === "web") {
    if (!(node instanceof Element)) return resolve(null);
    const r = node.getBoundingClientRect();
    return resolve(r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null);
  }
  const view = node as ViewNode | null;
  if (!view?.measureInWindow) return resolve(null);
  view.measureInWindow((x, y, w, h) => resolve(w ? { x: x + w / 2, y: y + h / 2 } : null));
});

export function PetalProvider({ children }: { children: ReactNode }) {
  const reduced = useReduceMotion();
  const bags = useRef<React.RefObject<ViewNode | null>[]>([]);
  const [flight, setFlight] = useState<Flight | null>(null);
  // On its way from the touch itself, before the two places are measured: the count waits for the landing.
  const [flying, setFlying] = useState(false);
  const after = useRef<(() => void)[]>([]);
  const busy = useRef(false);
  const land = useCallback(() => {
    busy.current = false;
    setFlight(null);
    setFlying(false);
    after.current.splice(0).forEach((fn) => fn());
  }, []);
  const journey = useRef<Journey | undefined>(undefined);
  const quantity = useRef(0);
  const sync = useCallback((lines?: CartLine[]) => {
    const task = journey.current;
    if (!task) return;
    if (!lines) { task.cancel(); return; }
    if (!task.key) return;
    const row = lines.find(line => lineKey(line) === task.key);
    if (!row || row.qty < quantity.current) { task.cancel(); return; }
    if (row.qty > quantity.current) task.update({key:task.key,qty:row.qty});
    quantity.current = row.qty;
  },[]);
  useEffect(() => { if (reduced) sync(); },[reduced,sync]);
  useEffect(() => () => sync(),[sync]);
  const fly = useCallback((from: unknown, landed?: () => void, value?: Arrival) => {
    if (Platform.OS === "web" && typeof document !== "undefined") {
      const dest = bags.current[bags.current.length-1]?.current as unknown;
      const prior = journey.current;
      if (prior && !reduced && prior.destination === dest && value && prior.update(value)) {
        if (landed) after.current.push(landed);
        quantity.current = value.qty;
        return;
      }
      prior?.cancel();
      if (landed) after.current.push(landed);
      if (!reduced && from instanceof Element && dest instanceof Element) {
        quantity.current = value?.qty || 1;
        journey.current = travel(from,dest,value,land,() => { journey.current = undefined; });
        if (journey.current) { setFlying(true); return; }
      }
      land();
      return;
    }
    if (landed) after.current.push(landed);
    if (busy.current) return;
    const bag = bags.current[bags.current.length - 1]?.current;
    if (reduced || !bag) { land(); return; }
    busy.current = true;
    setFlying(true);
    void Promise.all([centre(from), centre(bag)]).then(([a, b]) => { if (a && b) setFlight({ ...a, to: b, key: Date.now() }); else land(); });
  }, [reduced, land]);
  const bag = useCallback((node: React.RefObject<ViewNode | null>) => {
    bags.current.push(node);
    return () => { bags.current = bags.current.filter((n) => n !== node); };
  }, []);
  const api = useMemo(() => ({ fly, bag, sync, still: !flying }), [fly, bag, sync, flying]);
  return (
    <PetalContext.Provider value={api}>
      {children}
      {flight && <FlyingPetal key={flight.key} flight={flight} land={land} />}
    </PetalContext.Provider>
  );
}

const SIZE = 30;
/** Across at an even pace, up a little and then down onto the bag: the two together draw a falling petal's curve. */
function FlyingPetal({ flight, land }: { flight: Flight; land: () => void }) {
  const across = useSharedValue(0), down = useSharedValue(0);
  const dx = flight.to.x - flight.x, dy = flight.to.y - flight.y;
  useEffect(() => {
    across.set(withTiming(1, { duration: motion.petal, easing: Easing.bezier(0.33, 0, 0.3, 1) }));
    down.set(withTiming(1, { duration: motion.petal, easing: Easing.bezier(dy > 0 ? 0.6 : 0.2, dy > 0 ? -0.28 : 0.8, 0.5, 1) }));
    // The landing is counted on a clock, so a page the browser stopped drawing still gets its count.
    const timer = setTimeout(land, motion.petal);
    return () => clearTimeout(timer);
  }, [across, down, dy, land]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: dx * across.get() }, { translateY: dy * down.get() }, { rotate: `${-150 * across.get()}deg` }, { scale: 1 - 0.45 * across.get() }],
    opacity: across.get() < 0.86 ? 1 : 1 - (across.get() - 0.86) / 0.14,
  }));
  return (
    <Animated.View pointerEvents="none" aria-hidden testID="petal"
      style={[{ position: "absolute", left: flight.x - SIZE / 2, top: flight.y - SIZE / 2, width: SIZE, height: SIZE, zIndex: 50 }, style]}>
      <PetalMark size={SIZE} />
    </Animated.View>
  );
}

/** One leaf cut from the logo itself (scripts/logo-art.py). It travels inside the program: it is there at the first add. */
export function PetalMark({ size }: { size: number }) {
  return <Image source={logoArt.leaf} accessible={false} alt="" fadeDuration={0} style={{ width: size, height: size }} />;
}

/** The count beside a bag, held while a petal is on its way to it, and said once to a screen reader when it changes. */
export function useLandedCount(count: number) {
  const { still } = usePetal();
  const [shown, setShown] = useState(count);
  if (still && shown !== count) setShown(count);
  const said = useRef(count);
  useEffect(() => {
    if (shown > said.current && Platform.OS !== "web") AccessibilityInfo.announceForAccessibility("أُضيف إلى السلة");
    said.current = shown;
  }, [shown]);
  return shown;
}
