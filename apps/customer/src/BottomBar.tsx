// The app's one bar, within the thumb's reach: الرئيسية، الأقسام، السلة، طلباتي، حسابي, from the right. A floating white
// capsule; the tab she is on stands in a green button that the capsule's edge dips to hold (barShape.ts). The owner chose
// this bar and its motion on 25 December 2026: it is the one place where a chosen tab slides (docs/customer-identity.ar.md).
//
// The route alone says which tab is lit. The bar stays through those five and gives way on a page with an action of its
// own (a product, the cart, the checkout, an order, the conversation); while she types the keyboard has its place.
//
// Motion: one number, the button's x, moves the button and the hollow together, so they cannot part. The icons never leave
// their columns: the one left sinks back to the row and turns dark, the one chosen rises and turns light inside the
// button, and those in between only make way. Only the bar's drawing is updated by the frame; React draws nothing. A direct
// link, a return to the bar and a new width put it in place at once. Reduced motion: no slide.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated as Core, Platform, Pressable, useWindowDimensions, View, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { CircleUserRound, ClipboardList, House, LayoutGrid, ShoppingBag } from "lucide-react-native";
import { CountBadge } from "@naturecare/ui/src/CountBadge";
import { EASE_OUT } from "@naturecare/ui/src/curves";
import { ease, native } from "@naturecare/ui/src/motion";
import { landRun } from "@naturecare/ui/src/readableFade";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { useWebKeyboard } from "@naturecare/ui/src/webKeyboard";
import { barFoot, barPath, barSize, centresOf, lifted, litSeen, moveTime, placeAt, restSeen, turn, type BarSize, type Move } from "./barShape";
import { piecesText } from "./format";
import { motion, type ViewNode } from "./identity";
import { useLandedCount, usePetal } from "./Petal";
import type { Tab } from "./route";

const TABS: { key: Tab; label: string; icon: typeof House }[] = [
  { key: "home", label: "الرئيسية", icon: House }, { key: "sections", label: "الأقسام", icon: LayoutGrid }, { key: "cart", label: "السلة", icon: ShoppingBag },
  { key: "orders", label: "طلباتي", icon: ClipboardList }, { key: "account", label: "حسابي", icon: CircleUserRound },
];
const ICON = 23;
const AnimatedPath = Animated.createAnimatedComponent(Path);
const fill: ViewStyle = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 };

export function BottomBar({ tab, open, count, news = 0 }: { /** Null: the page has an action of its own at the bottom. */ tab: Tab | null; open: (tab: Tab) => void; count: number;
  /** Messages from the seller she has not read: on «حسابي», where the conversation is. */ news?: number }) {
  const insets = useSafeAreaInsets(), { width } = useWindowDimensions();
  const { open: typing } = useWebKeyboard();
  const { bag } = usePetal();
  const mark = useRef<ViewNode>(null);
  const shown = useLandedCount(count);
  const reduced = useReduceMotion();
  const here = tab != null;
  // The last tab stays lit while the bar goes down.
  const [lit, setLit] = useState(tab);
  if (tab && tab !== lit) setLit(tab);
  const [down] = useState(() => new Core.Value(here ? 0 : 1));
  useEffect(() => {
    const to = here ? 0 : 1;
    if (reduced) { down.setValue(to); return; }
    return landRun(Core.timing(down, { toValue: to, duration: motion.state, easing: ease.out, useNativeDriver: native }), () => down.setValue(to), motion.state);
  }, [here, reduced, down]);
  useEffect(() => (here ? bag(mark) : undefined), [bag, here]);
  // While she types, the keyboard has the bottom of the screen; the bar would only cover what she looks for.
  if (typing) return null;
  const size = barSize(width), foot = barFoot(insets.bottom);
  return (
    // Fixed on the web: out of sight below the page, it must not give the page itself anything to scroll to.
    <Core.View testID="bottom-bar" pointerEvents={here ? "box-none" : "none"} aria-hidden={!here} {...(here ? {} : { inert: true } as object)}
      style={[{ position: Platform.OS === "web" ? ("fixed" as never) : "absolute", left: 0, right: 0, bottom: 0, zIndex: 20, paddingBottom: foot, alignItems: "center" },
        { transform: [{ translateY: down.interpolate({ inputRange: [0, 1], outputRange: [0, size.h + foot + 40] }) }] }]}>
      <CurvedBar size={size} lit={lit ?? "home"} still={!here} open={open} count={shown} said={count} news={news} mark={mark} />
    </Core.View>
  );
}

/** The bar itself, drawn at one size wherever it stands (the guide shows its five states). */
export function CurvedBar({ size, lit, still = false, open, count, said = count, news, mark, name = "tab" }: {
  size: BarSize; lit: Tab; /** Out of sight: what changes meanwhile is simply there when it comes back. */ still?: boolean; open: (tab: Tab) => void;
  /** The count drawn, which waits for a petal, and the one read out, which is the cart's. */ count: number; said?: number;
  news: number; mark?: React.Ref<ViewNode>; /** The tabs' test names. */ name?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const { w, h, d, cy, by, cell } = size, centres = centresOf(size);
  const chosen = TABS.findIndex((t) => t.key === lit), to = centres[chosen];
  const move = useSharedValue<Move>({ from: to, to, v: 0 }), t = useSharedValue(1);
  const x = useDerivedValue(() => placeAt(move.get(), t.get()));
  // The tab the button is leaving: with the chosen one, the only icons ever seen inside it.
  const left = useSharedValue(-1), on = useSharedValue(chosen);
  const pressed = useSharedValue(-1), depth = useSharedValue(0);
  const was = useRef({ to, w, still });
  useLayoutEffect(() => {
    const before = was.current;
    was.current = { to, w, still };
    if (before.to === to && before.w === w) return;
    const next = turn(move.get(), t.get(), to), step = centres.findIndex((c) => Math.abs(c - next.from) < d * 0.48);
    left.set(step === chosen ? -1 : step);
    on.set(chosen);
    if (reduced || still || before.still || before.w !== w) { move.set({ from: to, to, v: 0 }); t.set(1); return; }
    move.set(next);
    t.set(0);
    t.set(withTiming(1, { duration: moveTime(to - next.from, size), easing: Easing.linear }));
  });
  const press = (i: number, isDown: boolean) => {
    if (isDown) pressed.set(i);
    depth.set(withTiming(isDown ? 1 : 0, { duration: isDown ? motion.press : motion.state, easing: EASE_OUT }));
  };
  const outline = useAnimatedProps(() => ({ d: barPath(x.get(), size) }), [size.w, size.h]);
  const button = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() - d / 2 }] }), [d]);
  const column = { d, cy, by, x, pressed, depth, left, on };
  return (
    <View accessibilityRole={"tablist" as never} accessibilityLabel="التنقل" style={{ width: w, height: h }}>
      <View pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={fill} testID={`${name}-art`}>
        {/* The shade falls outside the capsule only: the hollow shows the page itself. */}
        <View style={[fill, { borderRadius: h / 2, boxShadow: "0 14px 22px -6px rgba(20,48,31,0.17), 0 5px 6px -2px rgba(20,48,31,0.07)" }]} />
        <Svg width={w} height={h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" } as never}>
          <AnimatedPath testID={`${name}-shape`} animatedProps={outline} fill={theme.surface} stroke={theme.line} strokeWidth={1} />
        </Svg>
        {TABS.map(({ key, icon: Icon }, i) => (
          <Column key={key} {...column} centre={centres[i]} i={i} kind="rest"><Icon size={ICON} color={theme.ink} strokeWidth={1.9} /></Column>))}
        <Animated.View testID={`${name}-disc`} style={[{ position: "absolute", left: 0, top: cy - d / 2, width: d, height: d, borderRadius: d / 2, overflow: "hidden",
          backgroundColor: theme.brandFill ?? theme.brand, boxShadow: "0 5px 12px rgba(15,74,43,0.26), 0 1px 3px rgba(15,74,43,0.12)" }, button]}>
          {TABS.map(({ key, icon: Icon }, i) => (
            <Lit key={key} {...column} centre={centres[i]} i={i}><Icon size={ICON} color={theme.onBrand} strokeWidth={2.1} /></Lit>))}
        </Animated.View>
        {TABS.map(({ key }, i) => (key === "cart" || key === "account") && (
          <Column key={key} {...column} centre={centres[i]} i={i} kind="count" mark={key === "cart" ? mark : undefined}>
            {/* Beside the icon's shoulder and growing away from it, whatever the count. */}
            <CountBadge count={key === "cart" ? count : news} numerals="arabic" testID={`${name}-${key === "cart" ? "cart-count" : "account-news"}`} style={{ top: -11, right: ICON - 5, minWidth: 19, height: 19, borderRadius: 9.5 }} />
          </Column>))}
      </View>
      {TABS.map(({ key, label }, i) => (
        <Pressable key={key} onPress={() => open(key)} onPressIn={() => press(i, true)} onPressOut={() => press(i, false)}
          accessibilityRole={"tab" as never} accessibilityState={{ selected: i === chosen }} aria-selected={i === chosen} testID={`${name}-${key}`}
          accessibilityLabel={key === "cart" ? (said ? `السلة، ${piecesText(said)}` : "السلة فارغة") : key === "account" && news ? `${label}، رسائل جديدة` : label}
          style={{ position: "absolute", left: centres[i] - cell / 2 + 4, width: cell - 8, top: Math.min(0, cy - d / 2), bottom: 0, borderRadius: 18, outlineColor: theme.brand } as never} />))}
    </View>
  );
}

type ColumnProps = { d: number; cy: number; by: number; x: SharedValue<number>; pressed: SharedValue<number>; depth: SharedValue<number>; left: SharedValue<number>; on: SharedValue<number>; centre: number; i: number; children?: React.ReactNode };
const box: ViewStyle = { position: "absolute", width: ICON, height: ICON };

/** What stands in a tab's column under or over the button: its dark icon, or its count, which rises with it and
 *  stays; those the button only passes keep to their row and make way. */
function Column({ d, cy, by, x, pressed, depth, left, on, centre, i, kind, mark, children }: ColumnProps & { kind: "rest" | "count"; mark?: React.Ref<ViewNode> }) {
  const move = useAnimatedStyle(() => {
    const dist = Math.abs(centre - x.get()), mine = on.get() === i || left.get() === i;
    return { opacity: kind === "count" && mine ? 1 : restSeen(dist, d),
      transform: [{ translateY: mine ? (cy - by) * lifted(dist, d) : 0 }, { scale: pressed.get() === i ? 1 - 0.12 * depth.get() : 1 }] };
  }, [d, cy, by, centre, i, kind]);
  return <Animated.View ref={mark as never} style={[box, { left: centre - ICON / 2, top: by - ICON / 2 }, move]}>{children}</Animated.View>;
}

/** The same icon in its light form, inside the button: it stays in its column while the button moves over it. */
function Lit({ d, cy, by, x, pressed, depth, left, on, centre, i, children }: ColumnProps) {
  const move = useAnimatedStyle(() => {
    const dist = Math.abs(centre - x.get()), mine = on.get() === i || left.get() === i;
    return { opacity: mine ? litSeen(dist, d) : 0,
      transform: [{ translateX: centre - x.get() }, { translateY: (by - cy) * (1 - lifted(dist, d)) }, { scale: pressed.get() === i ? 1 - 0.12 * depth.get() : 1 }] };
  }, [d, cy, by, centre, i]);
  return <Animated.View style={[box, { left: (d - ICON) / 2, top: (d - ICON) / 2 }, move]}>{children}</Animated.View>;
}
