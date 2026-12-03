// The two levels of navigation inside NatureCare Plus (plus/motion.ts, rows 3 and 5).
//
// - PlusTabs: the three destinations «مكافآتي — أهدافي — استثماري», each with its icon, sharing one track. A soft brand
//   pill sits behind the chosen one and slides to the next (200 ms ease-in-out, from its current frame on rapid taps);
//   the label and icon take the brand colour at once, which reads on the track and on the pill alike, so nothing flashes
//   while the pill travels. RTL: the first tab is on the right and the pill moves leftwards to the later ones.
// - SectionTabs: the secondary sections of «مكافآتي» as a quieter underline row (equal widths, one bar sliding under the
//   chosen label in 180 ms), so the two levels never compete.
// Both place their indicator at once on the first layout (no slide on mount) and snap with reduced motion.
import React, { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { cubicBezier, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import type { LucideIcon } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { useFeedback } from "../../design/Feedback";
import { useCorners, usePalette, useTextScale } from "../../design/Theme";
import { EASE_IN_OUT } from "../../design/motion";
import { space, touch } from "../../design/tokens";
import { PLUS_MOTION } from "./motion";

const PAD = space.xs;

export type TabItem<K extends string> = { key: K; label: string; icon?: LucideIcon; dot?: boolean; hint?: string };

export function PlusTabs<K extends string>({ items, value, onChange, label }: { items: readonly TabItem<K>[]; value: K; onChange: (key: K) => void; label: string }) {
  const c = usePalette();
  const corners = useCorners();
  const tick = useFeedback();
  const size = Math.min(15, Math.round(14 * useTextScale()));
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const placed = useRef(false);
  const index = Math.max(0, items.findIndex((item) => item.key === value));
  const segment = width > 0 ? (width - PAD * 2) / items.length : 0;
  useEffect(() => {
    if (!segment) return;
    const to = -index * segment;
    if (!placed.current) { placed.current = true; x.set(to); return; }
    x.set(withTiming(to, { duration: PLUS_MOTION.tab, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }));
  }, [index, segment, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ flexDirection: "row-reverse", padding: PAD, borderRadius: corners.md + PAD, borderCurve: "continuous", backgroundColor: c.surface,
        borderWidth: 1, borderColor: c.line }}>
      {segment > 0 && <Animated.View pointerEvents="none" style={[{ position: "absolute", top: PAD, bottom: PAD, right: PAD, width: segment,
        borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.brandSoft }, pill]} />}
      {items.map((item) => {
        const active = item.key === value;
        const Icon = item.icon;
        const ink = active ? c.brand : c.inkSoft;
        return (
          <Pressable key={item.key} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityHint={item.hint}
            accessibilityState={{ selected: active }} aria-selected={active}
            onPress={() => { if (!active) { tick(); onChange(item.key); } }}
            style={{ flex: 1, minWidth: 0, minHeight: touch, justifyContent: "center", alignItems: "center", paddingHorizontal: space.xs }}>
            {({ pressed }) => (
              <Animated.View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 6, maxWidth: "100%",
                opacity: pressed && !active ? 0.7 : 1, transform: [{ scale: pressed ? 0.97 : 1 }],
                transitionProperty: "transform", transitionDuration: PLUS_MOTION.press, transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1) }}>
                {Icon && <Icon size={19} color={ink} strokeWidth={active ? 2.1 : 1.7} aria-hidden />}
                <Txt kind="small" numberOfLines={1} maxFontSizeMultiplier={1.15}
                  style={{ flexShrink: 1, fontFamily: active ? "ArabicBold" : "Arabic", fontSize: size, lineHeight: Math.round(size * 1.6), color: ink }}>{item.label}</Txt>
              </Animated.View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

export function SectionTabs<K extends string>({ items, value, onChange, label }: { items: readonly TabItem<K>[]; value: K; onChange: (key: K) => void; label: string }) {
  const c = usePalette();
  const tick = useFeedback();
  const size = Math.min(14, Math.round(13 * useTextScale()));
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const placed = useRef(false);
  const index = Math.max(0, items.findIndex((item) => item.key === value));
  const segment = width > 0 ? width / items.length : 0;
  const bar = Math.max(24, segment - space.xl);
  useEffect(() => {
    if (!segment) return;
    const to = -index * segment;
    if (!placed.current) { placed.current = true; x.set(to); return; }
    x.set(withTiming(to, { duration: PLUS_MOTION.section, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }));
  }, [index, segment, x]);
  const underline = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ flexDirection: "row-reverse", borderBottomWidth: 1, borderBottomColor: c.line }}>
      {segment > 0 && <Animated.View pointerEvents="none" style={[{ position: "absolute", bottom: -1, height: 3, borderRadius: 2,
        right: (segment - bar) / 2, width: bar, backgroundColor: c.brand }, underline]} />}
      {items.map((item) => {
        const active = item.key === value;
        return (
          <Pressable key={item.key} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityHint={item.hint}
            accessibilityState={{ selected: active }} aria-selected={active}
            onPress={() => { if (!active) { tick(); onChange(item.key); } }}
            style={({ pressed }) => ({ flex: 1, minWidth: 0, minHeight: touch, justifyContent: "center", alignItems: "center", paddingHorizontal: 2,
              opacity: pressed && !active ? 0.65 : 1 })}>
            <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 4, maxWidth: "100%" }}>
              <Txt kind="small" numberOfLines={1} maxFontSizeMultiplier={1.15}
                style={{ flexShrink: 1, textAlign: "center", fontFamily: active ? "ArabicBold" : "Arabic", fontSize: size, lineHeight: Math.round(size * 1.6),
                  color: active ? c.brand : c.inkSoft }}>{item.label}</Txt>
              {item.dot && <View accessible={false} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.gold }} />}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
