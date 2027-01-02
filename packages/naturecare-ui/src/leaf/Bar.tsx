// The bottom bar: a white leaf that floats over the page with the four places he chose, and in its heart the flower of the day. Pressing the
// flower asks which bag is in his hand. What runs under the bar melts into its own ground before it reaches the flower.
import React, { useEffect, useRef, useState } from "react";
import { Animated, PanResponder, Pressable, View, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { native } from "../motion";
import { useReduceMotion, useUITheme } from "../theme";
import { barOutline, lensUnder } from "./bar";
import { calm } from "./calm";
import { alpha, useLeaf } from "./colors";
import { DayFlower } from "./Flower";
import { sizeWithin, widthOf } from "./figures";
import { useRoom } from "./frame";
import { Count } from "./Rows";
import { useRest, useSqueeze, type Holding } from "./press";
import { dragSurface } from "../webTouch";
import { leaf } from "./shape";
import { springOf } from "./spring";
import { L, LeafIcon, useLetters } from "./text";

export type BarTab = { key: string; label: string; icon: string; count?: number; testID?: string };
/** `classic`: words under the icons. `compact`: icons alone, lower. `orb`: the same bar on the dark of the leaf. */
export type BarStyle = "classic" | "compact" | "orb";
const measures = (kind: BarStyle, width: number) => (kind === "compact" ? { height: 60, rise: 30, wide: width <= 345 ? 74 : 84, flower: 64 } : { height: 68, rise: 43, wide: width <= 345 ? 70 : 78, flower: width <= 345 ? 64 : 70 });

/** Where the flower of the bar stands: how large it is, and how far its middle is over the phone's own edge. It is in the middle of the width. */
export function flowerPlace(kind: BarStyle, width: number) {
  const m = measures(kind, width);
  return { size: m.flower, up: m.rise + m.height + 12 - m.flower / 2 };
}

/** The room the bar takes at the foot of a page, without the phone's own edge: what is last on a page ends above it. */
export const BAR_ROOM = 92;

function Bar({ tabs, active, onChange, flower, inset = 0, kind = "classic", hidden, picking, onSlide, testID = "bottom-bar" }: {
  tabs: BarTab[]; active?: string; onChange: (key: string) => void; /** A finger that slides along the bar has come to another place: a tick. */ onSlide?: () => void;
  flower: { lit: number; label: string; name: string; onPress: () => void; /** What a finger that stays on it opens and moves in. */ hold?: Holding; count?: number; testID?: string };
  /** The phone's own edge under it. */ inset?: number; kind?: BarStyle;
  /** Under a page that lies over the places: it leaves downwards, and comes back up. */ hidden?: boolean;
  /** The bar where he arranges it: the slot he touched is gold, and waits for what he puts in it. */ picking?: boolean; testID?: string;
}) {
  const c = useLeaf(), reduced = useReduceMotion(), { width } = useWindowDimensions();
  const m = measures(kind, width), [measured, setWide] = useState(0), [words, setWords] = useState<Record<string, number>>({});
  // Until it is measured it has the width of its page: a phone that is turned shows its places from the first moment.
  const room = useRoom().width, wide = measured || Math.min(520, Math.max(0, room - 24));
  const half = Math.ceil(tabs.length / 2), slot = wide ? (wide - 12 - m.wide) / Math.max(1, tabs.length) : 0;
  // A place of the bar is read whole, with large letters on a narrow phone as well.
  const letters = Math.min(useLetters(), 1.25 * (useUITheme().textScale ?? 1)), sized = (word: string, room: number) => (room > 0 ? sizeWithin(widthOf(word), room, 12, letters) : 12);
  const index = tabs.findIndex((tab) => tab.key === active), orb = kind === "orb", compact = kind === "compact";
  // Places run from the right; the flower stands between the two halves.
  const leftOf = (i: number) => wide - 6 - (i + 1) * slot - (i >= half ? m.wide : 0);
  const lens = Math.min(slot + 4, Math.max(Math.min(slot - 10, 78), (words[active ?? ""] ?? 0) + 12));
  const at = useRef(new Animated.Value(0)).current, placed = useRef(0), away = useRef(new Animated.Value(hidden ? 1 : 0)).current;
  const to = index < 0 || !slot ? null : leftOf(index) + (slot - lens) / 2;
  // A finger that slides along the bar takes the light with it: each place it comes to is lit, and he is in the one where he lets go.
  const gap = useRef(new Animated.Value(0)).current, [under, setUnder] = useState(-1), nearest = useRef(-1), box = useRef<React.ElementRef<typeof View>>(null);
  const now = useRef({ to, lens, mids: [] as number[], tabs, active, onChange, onSlide, can: false });
  useEffect(() => { now.current = { to, lens, mids: wide ? tabs.map((_, i) => leftOf(i) + slot / 2) : [], tabs, active, onChange, onSlide, can: to !== null && !picking && !hidden }; });
  const [slide] = useState(() => {
    let left = 0, ready = false;
    const follow = (pageX: number) => {
      const { near, left: x } = lensUnder(pageX - left, now.current.mids, now.current.lens);
      at.setValue(x);
      if (near !== nearest.current) { if (nearest.current >= 0) now.current.onSlide?.(); nearest.current = near; setUnder(near); }
      return x;
    };
    const end = (chosen: boolean) => {
      const { tabs, active, onChange, to } = now.current, tab = chosen ? tabs[nearest.current] : undefined;
      ready = false; nearest.current = -1; setUnder(-1);
      // The place he let go on draws the light to itself; where he already is, it goes back.
      if (tab && tab.key !== active) onChange(tab.key);
      else if (to !== null) Animated.spring(at, { toValue: to, ...springOf("lens"), useNativeDriver: native, isInteraction: false }).start();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => now.current.can && g.numberActiveTouches === 1 && Math.abs(g.dx) > 9 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: (event) => {
        nearest.current = now.current.tabs.findIndex((tab) => tab.key === now.current.active);
        const page = event.nativeEvent.pageX;
        // The light comes to the finger from where it is, and from then on goes with it.
        box.current?.measureInWindow((x) => at.stopAnimation((from) => {
          if (nearest.current < 0) return;
          left = x; ready = true;
          gap.setValue(from - follow(page));
          Animated.spring(gap, { toValue: 0, ...springOf("grip"), useNativeDriver: native, isInteraction: false }).start();
        }));
      },
      onPanResponderMove: (event) => { if (ready) follow(event.nativeEvent.pageX); },
      onPanResponderRelease: () => end(true), onPanResponderTerminate: () => end(false), onPanResponderTerminationRequest: () => false,
    });
  });
  useEffect(() => {
    if (to === null) return;
    if (reduced || placed.current !== wide) { at.stopAnimation(); at.setValue(to); placed.current = wide; return; }
    const run = Animated.spring(at, { toValue: to, ...springOf("lens"), useNativeDriver: native, isInteraction: false });
    run.start();
    return () => run.stop();
  }, [to, wide, reduced, at]);
  const first = useRef(true);
  useEffect(() => {
    const target = hidden ? 1 : 0;
    if (first.current) { first.current = false; away.setValue(target); return; }
    if (reduced) { away.setValue(target); return; }
    const run = Animated.spring(away, { toValue: target, ...springOf("page"), useNativeDriver: native, isInteraction: false });
    run.start();
    return () => run.stop();
  }, [hidden, reduced, away]);
  const press = useSqueeze(false, 0.94), rest = useRest(flower.onPress, flower.hold), r = m.flower / 2;
  const circle = { x: 6 + (tabs.length - half) * slot + m.wide / 2, y: r - m.rise, r };
  const ground = orb ? c.navy : c.bar, quiet = orb ? "rgba(255,255,255,0.82)" : c.muted, chosen = picking ? c.onAccent : orb ? "#FFFFFF" : c.primary;
  const total = m.rise + m.height + 12 + inset;
  return (
    <Animated.View pointerEvents={hidden ? "none" : "box-none"} accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
      style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: total, paddingHorizontal: 12, alignItems: "center", transform: [{ translateY: away.interpolate({ inputRange: [0, 1], outputRange: [0, total + 20] }) }] }}>
      <View pointerEvents="box-none" style={{ width: "100%", maxWidth: 520, height: m.rise + m.height }}>
        <View {...slide.panHandlers} ref={box} testID={testID} onLayout={(event) => setWide(event.nativeEvent.layout.width)} accessibilityRole="tablist" accessibilityLabel="الأقسام"
          style={[{ position: "absolute", left: 0, right: 0, top: m.rise, height: m.height, borderRadius: 30, borderBottomLeftRadius: 11, boxShadow: `0px 2px 5px ${alpha(c.shadow, 0.1)}, 0px 14px 18px ${alpha(c.shadow, 0.2)}` }, dragSurface]}>
          {wide > 0 && <Svg width={wide} height={m.height} style={{ position: "absolute", left: 0, top: 0 }} pointerEvents="none"><Path d={barOutline(wide, m.height, circle)} fill={ground} /></Svg>}
          {to !== null && <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 8, bottom: 8, width: lens, backgroundColor: picking ? c.accent : orb ? "rgba(255,255,255,0.17)" : c.tint, transform: [{ translateX: Animated.add(at, gap) }] }, leaf("key")]} />}
          {wide > 0 && tabs.map((tab, i) => {
            const on = tab.key === active, lit = under < 0 ? on : under === i;
            return (
              <Pressable key={tab.key} testID={tab.testID ?? "tab-" + tab.key} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityHint={tab.count ? `${tab.count} بانتظارك` : undefined} aria-selected={on} accessibilityState={{ selected: on }}
                onPress={() => onChange(tab.key)} style={{ position: "absolute", left: leftOf(i), width: slot, top: 4, bottom: 4, alignItems: "center", justifyContent: "center", gap: 1 }}>
                {({ pressed }) => (
                  <>
                    {pressed && !on && under < 0 && <View style={[{ position: "absolute", top: 4, bottom: 4, width: Math.min(68, slot - 4), backgroundColor: orb ? "rgba(255,255,255,0.12)" : c.pressed }, leaf("key")]} />}
                    <LeafIcon name={tab.icon} size={24} color={lit ? chosen : quiet} />
                    {!compact && <L center selectable={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.25} size={sized(tab.label, slot - 2)} weight={on ? 700 : 400} color={lit ? chosen : quiet} style={{ lineHeight: undefined }}
                      onLayout={(event) => { const w = event.nativeEvent.layout.width; setWords((was) => (Math.abs((was[tab.key] ?? 0) - w) < 1 ? was : { ...was, [tab.key]: w })); }}>{tab.label}</L>}
                    {!!tab.count && <Count n={tab.count} ring={ground} style={{ position: "absolute", top: 1, right: "50%", marginRight: 7 }} />}
                  </>
                )}
              </Pressable>
            );
          })}
        </View>
        {wide > 0 && (
          <Pressable {...rest} testID={flower.testID ?? "bar-flower"} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="button" accessibilityLabel={flower.name}
            style={[{ position: "absolute", top: 0, left: circle.x - m.wide / 2, width: m.wide, height: m.rise + m.height - 6, alignItems: "center" }, dragSurface]}>
            <Animated.View style={{ alignItems: "center", flex: 1, alignSelf: "stretch", justifyContent: "space-between", transform: [{ scale: press.scale }] }}>
              <DayFlower lit={flower.lit} size={m.flower} style={{ borderRadius: r }} />
              {!compact && <L center selectable={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.25} size={sized(flower.label, m.wide - 2)} color={quiet} style={{ lineHeight: undefined, marginBottom: 7 }}>{flower.label}</L>}
              {!!flower.count && <Count n={flower.count} ring={ground} style={{ position: "absolute", top: 2, right: "50%", marginRight: 16 }} />}
            </Animated.View>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}
/** The app asks for it with every change of its own; it is drawn when a word, a count or its place changed. */
export const LeafBar = calm(Bar);

/** What runs under the bar melts into the page's ground. `gone` at the end of the page: there is nothing left to melt. */
export function BarMelt({ color, inset = 0, gone }: { color: string; inset?: number; gone?: boolean }) {
  const reduced = useReduceMotion(), seen = useRef(new Animated.Value(gone ? 0 : 1)).current;
  useEffect(() => {
    const run = Animated.timing(seen, { toValue: gone ? 0 : 1, duration: reduced ? 0 : 160, useNativeDriver: native, isInteraction: false });
    run.start();
    return () => run.stop();
  }, [gone, reduced, seen]);
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: BAR_ROOM + 74 + inset, opacity: seen }}>
      <LinearGradient colors={[alpha(color, 0), color]} style={{ height: 38 }} />
      <View style={{ flex: 1, backgroundColor: color }} />
    </Animated.View>
  );
}
