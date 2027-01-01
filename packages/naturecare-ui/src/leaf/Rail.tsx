// The same bar where the screen is wide (an open foldable, a tablet, a phone on its side): it stands at the side of the page, within reach of
// the thumb that holds it, and stays there over every page. Its places run from above, with the flower of the day in their middle.
import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, View, useWindowDimensions } from "react-native";
import { native } from "../motion";
import { useReduceMotion } from "../theme";
import type { BarStyle, BarTab } from "./Bar";
import { railPlan } from "./bar";
import { alpha, useLeaf } from "./colors";
import { DayFlower } from "./Flower";
import { useRest, useSqueeze, type Holding } from "./press";
import { dragSurface } from "../webTouch";
import { Count } from "./Rows";
import { leaf } from "./shape";
import { springOf } from "./spring";
import { L, LeafIcon } from "./text";

/** From this width on the bar stands at the side. */
export const WIDE = 600;
const EDGE = 14, WIDTH = 84;
/** What a page leaves at its right for the bar that stands there. */
export const RAIL_ROOM = EDGE + WIDTH + 6;

/** Where the flower of the bar stands on a wide screen: how large it is, and its middle from the left and the upper edge of a screen of this size. */
export function railFlower(kind: BarStyle, tabs: number, screen: { width: number; height: number; top: number; bottom: number }) {
  const room = screen.height - screen.top - screen.bottom - EDGE * 2, p = railPlan(kind !== "compact", tabs, room), tall = p.pad * 2 + tabs * (p.tab + p.gap) + p.heart;
  const from = screen.top + EDGE + Math.max(0, (room - tall) / 2) + p.pad + Math.ceil(tabs / 2) * (p.tab + p.gap);
  return { size: p.flower, x: screen.width - EDGE - WIDTH / 2, y: from + (p.words ? 2 : (p.heart - p.flower) / 2) + p.flower / 2 };
}

export function LeafRail({ tabs, active, onChange, flower, top = 0, bottom = 0, kind = "classic", testID = "side-bar" }: {
  tabs: BarTab[]; active?: string; onChange: (key: string) => void;
  flower: { lit: number; label: string; name: string; onPress: () => void; /** What a finger that stays on it opens and moves in. */ hold?: Holding; count?: number; testID?: string };
  /** The phone's own edges. */ top?: number; bottom?: number; kind?: BarStyle; testID?: string;
}) {
  const c = useLeaf(), reduced = useReduceMotion(), { height } = useWindowDimensions(), [measured, setRoom] = useState(0);
  // Until it is measured it has the height of the screen: a phone that is turned shows its bar from the first moment.
  const room = measured || Math.max(0, height - top - bottom - EDGE * 2);
  const p = railPlan(kind !== "compact", tabs.length, room), half = Math.ceil(tabs.length / 2), orb = kind === "orb";
  const index = tabs.findIndex((tab) => tab.key === active), step = p.tab + p.gap, topOf = (i: number) => p.pad + i * step + (i >= half ? p.heart + p.gap : 0);
  const at = useRef(new Animated.Value(0)).current, placed = useRef(0), to = index < 0 || !room ? null : topOf(index);
  useEffect(() => {
    if (to === null) return;
    // A bar that was measured anew stands where it belongs at once: only the choice of another place moves.
    if (reduced || placed.current !== room) { at.stopAnimation(); at.setValue(to); placed.current = room; return; }
    const run = Animated.spring(at, { toValue: to, ...springOf("lens"), useNativeDriver: native, isInteraction: false });
    run.start();
    return () => run.stop();
  }, [to, room, reduced, at]);
  const press = useSqueeze(false, 0.94), rest = useRest(flower.onPress, flower.hold), ground = orb ? c.navy : c.bar, quiet = orb ? "rgba(255,255,255,0.82)" : c.muted, chosen = orb ? "#FFFFFF" : c.primary;
  const word = (text: string, on: boolean) => <L center selectable={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.25} size={12} weight={on ? 700 : 400} color={on ? chosen : quiet} style={{ lineHeight: undefined, alignSelf: "stretch" }}>{text}</L>;
  const places = tabs.map((tab, i) => {
    const on = tab.key === active;
    return (
      <Pressable key={tab.key} testID={tab.testID ?? "tab-" + tab.key} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityHint={tab.count ? `${tab.count} بانتظارك` : undefined} aria-selected={on} accessibilityState={{ selected: on }}
        onPress={() => onChange(tab.key)} style={{ position: "absolute", left: 6, right: 6, top: topOf(i), height: p.tab, alignItems: "center", justifyContent: "center", gap: 1 }}>
        {({ pressed }) => (
          <>
            {pressed && !on && <View style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: orb ? "rgba(255,255,255,0.12)" : c.pressed }, leaf("key")]} />}
            <LeafIcon name={tab.icon} size={24} color={on ? chosen : quiet} />
            {p.words && word(tab.label, on)}
            {!!tab.count && <Count n={tab.count} ring={ground} style={{ position: "absolute", top: 3, right: "50%", marginRight: 7 }} />}
          </>
        )}
      </Pressable>
    );
  });
  return (
    <View pointerEvents="box-none" onLayout={(event) => setRoom(event.nativeEvent.layout.height)} style={{ position: "absolute", right: EDGE, top: top + EDGE, bottom: bottom + EDGE, width: WIDTH, justifyContent: "center" }}>
      {room > 0 && (
        <View testID={testID} accessibilityRole="tablist" accessibilityLabel="الأقسام"
          style={{ height: p.pad * 2 + tabs.length * step + p.heart, backgroundColor: ground, borderRadius: 32, borderBottomLeftRadius: 12, boxShadow: `0px 2px 5px ${alpha(c.shadow, 0.1)}, 0px 14px 18px ${alpha(c.shadow, 0.2)}` }}>
          {to !== null && <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 6, right: 6, top: 0, height: p.tab, backgroundColor: orb ? "rgba(255,255,255,0.17)" : c.tint, transform: [{ translateY: at }] }, leaf("key")]} />}
          {places.slice(0, half)}
          <Pressable {...rest} testID={flower.testID ?? "bar-flower"} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="button" accessibilityLabel={flower.name}
            style={[{ position: "absolute", left: 0, right: 0, top: p.pad + half * step, height: p.heart }, dragSurface]}>
            <Animated.View style={{ flex: 1, alignItems: "center", justifyContent: p.words ? "space-between" : "center", paddingTop: p.words ? 2 : 0, paddingBottom: p.words ? 5 : 0, paddingHorizontal: 4, transform: [{ scale: press.scale }] }}>
              <DayFlower lit={flower.lit} size={p.flower} style={{ borderRadius: p.flower / 2 }} />
              {p.words && word(flower.label, false)}
              {!!flower.count && <Count n={flower.count} ring={ground} style={{ position: "absolute", top: 4, right: "50%", marginRight: 16 }} />}
            </Animated.View>
          </Pressable>
          {places.slice(half)}
        </View>
      )}
    </View>
  );
}
