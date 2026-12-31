// What the app says over any page: a passing word (what was done, what failed), and the strip that says the phone has no connection.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, Pressable, View, useWindowDimensions } from "react-native";
import { rtlRow } from "../internal";
import { ease, native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { alpha, useLeaf } from "./colors";
import { useFootHeight, type Feet } from "./feet";
import { leaf } from "./shape";
import { springOf, standsAfter } from "./spring";
import { L, LeafIcon } from "./text";

export type News = { text: string; error?: boolean; icon?: string; action?: { label: string; onPress: () => void } };

/** One word at a time, over the bar (or under the phone's upper edge when the foot of the page is busy). It rises, stays, and goes. */
export function LeafToast({ news, at = "foot", inset, feet, aside = 0, settled = false, testID = "toast" }: { news: News | null; at?: "foot" | "head"; /** How far from that edge. */ inset: number; /** The feet of what it is said over: it stands over the one he reads now. */ feet?: Feet; /** What stands beside the page on a wide screen. */ aside?: number; /** He has seen it come in already: only the window it stands in is another. */ settled?: boolean; testID?: string }) {
  const c = useLeaf(), reduced = useReduceMotion(), [shown, setShown] = useState(news), seen = useRef(new Animated.Value(settled && news ? 1 : 0)).current;
  if (news && news !== shown) setShown(news);
  const here = !!news, foot = useFootHeight(feet), bottom = foot ? foot + 10 : inset, stood = useRef(bottom), lift = useRef(new Animated.Value(0)).current;
  // The foot under it became another: it moves there, it does not jump.
  useLayoutEffect(() => {
    const by = bottom - stood.current;
    stood.current = bottom;
    if (!by || !here || reduced || at !== "foot") return;
    lift.setValue(by);
    const run = Animated.spring(lift, { toValue: 0, ...springOf("release"), useNativeDriver: native, isInteraction: false });
    run.start();
    return () => { run.stop(); lift.setValue(0); };
  }, [bottom, here, reduced, at, lift]);
  useEffect(() => {
    if (!shown) return;
    if (reduced) { seen.setValue(here ? 1 : 0); if (!here) setShown(null); return; }
    if (here) return landRun(Animated.spring(seen, { toValue: 1, ...springOf("release"), useNativeDriver: native, isInteraction: false }), () => seen.setValue(1), standsAfter("release"));
    return landRun(Animated.timing(seen, { toValue: 0, duration: 180, easing: ease.out, useNativeDriver: native, isInteraction: false }), () => setShown(null), 180);
  }, [here, shown, reduced, seen]);
  // Nothing under it takes a finger that was on its way when it came.
  const [ready, setReady] = useState(false);
  useEffect(() => { const wait = setTimeout(() => setReady(here), here ? 380 : 0); return () => clearTimeout(wait); }, [here, shown]);
  if (!shown) return null;
  const ground = c.dark ? "#EAF3E4" : c.navy, ink = c.dark ? "#0B1410" : "#FFFFFF", mark = c.dark ? "#14522C" : shown.error ? "#FFC2B0" : c.lit;
  return (
    <Animated.View pointerEvents={shown.action && ready ? "box-none" : "none"} accessibilityLiveRegion="polite" style={[{ position: "absolute", left: 14, right: 14 + aside, alignItems: "center", zIndex: 70, elevation: 30 }, at === "foot" ? { bottom } : { top: inset },
      { opacity: seen, transform: [{ translateY: Animated.add(lift, seen.interpolate({ inputRange: [0, 1], outputRange: [at === "foot" ? 24 : -24, 0] })) }] }]}>
      <View testID={testID} style={[rtlRow, { width: "100%", maxWidth: 480, minHeight: 58, gap: 12, paddingVertical: 8, paddingRight: 18, paddingLeft: shown.action ? 8 : 18, backgroundColor: ground, boxShadow: `0px 18px 40px -12px ${alpha(c.shadow, 0.6)}` }, leaf("body")]}>
        <LeafIcon name={shown.icon ?? (shown.error ? "info" : "checkc")} size={23} color={mark} />
        <L color={ink} style={{ flex: 1, minWidth: 0 }}>{shown.text}</L>
        {!!shown.action && (
          <Pressable accessibilityRole="button" onPress={shown.action.onPress} style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: 14, borderRadius: 16, justifyContent: "center", opacity: pressed ? 0.7 : 1 })}>
            <L weight={700} color={c.dark ? "#14522C" : c.gold}>{shown.action.label}</L>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

/** Above the page while it reads what is kept on the phone: what that means, and one press to try again. */
export function NetStrip({ title, note, action, icon = "clock", busy, onRetry, onPress, tone = "wait", testID }: {
  title: string; note?: string; action: string; icon?: string; busy?: boolean; onRetry: () => void; /** More about it. */ onPress?: () => void; tone?: "wait" | "bad"; testID?: string;
}) {
  const c = useLeaf(), { width } = useWindowDimensions(), reduced = useReduceMotion(), small = width <= 345, turn = useRef(new Animated.Value(0)).current;
  const ink = tone === "bad" ? c.red : c.warn;
  useEffect(() => {
    if (!busy || reduced) { turn.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 1200, easing: (t) => t, useNativeDriver: native, isInteraction: false }));
    loop.start();
    return () => loop.stop();
  }, [busy, reduced, turn]);
  const words = (
    <>
      <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}><LeafIcon name={busy ? "refresh" : icon} size={22} color={ink} /></Animated.View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <L weight={700} color={ink}>{title}</L>
        {!!note && <L size={13} color={ink}>{note}</L>}
      </View>
    </>
  );
  const inside = [rtlRow, { flex: 1, minWidth: 0, minHeight: 44, gap: 10, paddingHorizontal: 9, paddingVertical: 3 }];
  return (
    <View testID={testID} accessibilityLiveRegion="polite" style={[rtlRow, { alignItems: "stretch", gap: 8, padding: 5, backgroundColor: tone === "bad" ? c.redFill : c.warnFill, boxShadow: "0px 14px 26px -16px rgba(58,34,0,0.6)" }, leaf("track")]}>
      {onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [inside, pressed && { opacity: 0.7 }]}>{words}</Pressable> : <View style={inside}>{words}</View>}
      <Pressable accessibilityRole="button" accessibilityLabel={action} accessibilityState={{ busy: !!busy, disabled: !!busy }} disabled={busy} onPress={onRetry}
        style={({ pressed }) => [{ minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: small ? 8 : 13, backgroundColor: c.bg, opacity: busy ? 0.6 : pressed ? 0.78 : 1 }, leaf("small")]}>
        {small ? <LeafIcon name="refresh" size={24} color={ink} /> : <L size={14} weight={700} color={ink}>{action}</L>}
      </Pressable>
    </View>
  );
}
