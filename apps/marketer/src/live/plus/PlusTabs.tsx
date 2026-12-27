// The two levels of navigation inside NatureCare Plus (plus/motion.ts, rows 3 and 5).
//
// - PlusTabs: the main destinations, each with its icon, sharing one track. A soft brand
//   pill sits behind the chosen one and slides to the next (200 ms ease-in-out, from its current frame on rapid taps);
//   the label and icon take the brand colour at once, which reads on the track and on the pill alike, so nothing flashes
//   while the pill travels. RTL: the first tab is on the right and the pill moves leftwards to the later ones.
// - SectionTabs: give the five rewards labels the room they need, splitting a phrase only at its spaces.
//   At large font sizes a right-to-left rail keeps the chosen label in view.
// Both place their indicator at once on the first layout (no slide on mount) and snap with reduced motion (read live).
import React, { useEffect, useRef, useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import Animated, { cubicBezier, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { NatureCareFlower } from "@naturecare/ui";
import type { LucideIcon } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { useFeedback } from "../../design/Feedback";
import { useCorners, usePalette, useTextScale } from "../../design/Theme";
import { EASE_IN_OUT, useReducedMotionSetting } from "../../design/motion";
import { space, touch } from "../../design/tokens";
import { RtlRail } from "../storefront/RtlRail";
import { railEnds } from "../storefront/railReveal";
import { PLUS_MOTION } from "./motion";
import { rewardSectionLayout } from "./rewardSectionLayout";

const PAD = space.xs;

export type TabItem<K extends string> = { key: K; label: string; icon?: LucideIcon; dot?: boolean; hint?: string; testID?: string; caption?:string; flower?:boolean };

export function PlusTabs<K extends string>({ items, value, onChange, label, disabled = false, multiline = false, dock = false }: { items: readonly TabItem<K>[]; value: K; onChange: (key: K) => void; label: string; disabled?: boolean; multiline?: boolean; dock?:boolean }) {
  const c = usePalette();
  const corners = useCorners();
  const tick = useFeedback();
  const scale = useTextScale();
  const size = dock ? Math.min(13, Math.round(11 * scale)) : Math.min(15, Math.round(14 * scale));
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const fourTabs = items.length >= 4;
  const reduced = useReducedMotionSetting();
  const available = (width || windowWidth - 2 * space.lg) - 2 * PAD;
  // The longest compact label («استثماري») needs about 4.3 times its font size in the app's Arabic face.
  const labelWidth = Math.ceil(4.3 * size * Math.min(fontScale, 1.6)) + 2 * space.xs;
  const wrap = !dock && fourTabs && available < items.length * labelWidth;
  const stacked = dock || multiline || (fourTabs && !wrap && available < items.length * (labelWidth + 26));
  const x = useSharedValue(0);
  const placed = useRef(false);
  const index = Math.max(0, items.findIndex((item) => item.key === value));
  const segment = width > 0 ? (width - PAD * 2) / items.length : 0;
  useEffect(() => {
    if (!segment) return;
    const to = -index * segment;
    if (!placed.current || reduced || wrap) { placed.current = true; x.set(to); return; }
    x.set(withTiming(to, { duration: PLUS_MOTION.tab, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }));
  }, [index, reduced, segment, wrap, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[{ flexDirection: "row-reverse", padding: PAD, borderRadius: dock?24:corners.md + PAD, borderCurve: "continuous", backgroundColor: c.surface, opacity: disabled ? 0.6 : 1,
        borderWidth: 1, borderColor: c.line }, dock&&{borderBottomLeftRadius:0,borderBottomRightRadius:0,boxShadow:"0 -4px 22px rgba(29,70,55,0.04)"}, wrap && { flexWrap: "wrap" }]}>
      {!wrap && segment > 0 && <Animated.View pointerEvents="none" style={[{ position: "absolute", top: PAD, bottom: PAD, right: PAD, width: segment,
        borderRadius: dock?17:corners.md, borderCurve: "continuous", backgroundColor: c.brandSoft }, pill]} />}
      {items.map((item) => {
        const active = item.key === value;
        const Icon = item.icon;
        const ink = active ? c.brand : c.inkSoft;
        return (
          <Pressable key={item.key} testID={item.testID} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityHint={item.hint}
            accessibilityState={{ selected: active, disabled }} aria-selected={active} disabled={disabled}
            onPress={() => { if (!active) { tick(); onChange(item.key); } }}
            style={[{ minWidth: 0, minHeight: touch, justifyContent: "center", alignItems: "center", paddingHorizontal: space.xs },
              wrap ? { flexBasis: items.length > 4 && available >= 3 * labelWidth ? "33.33%" : "50%", flexGrow: 1, borderRadius: corners.md, backgroundColor: active ? c.brandSoft : undefined } : { flex: 1 },
              stacked && { justifyContent: "flex-start", paddingVertical: space.sm },dock&&{paddingHorizontal:1,paddingVertical:6,minHeight:61}]}>
            {({ pressed }) => (
              <Animated.View style={{ flexDirection: stacked ? "column" : "row-reverse", alignItems: "center", justifyContent: "center", gap: stacked ? space.xs : 6, maxWidth: "100%",
                opacity: pressed && !active ? 0.7 : 1, transform: [{ scale: pressed && !reduced ? 0.97 : 1 }],
                transitionProperty: "transform", transitionDuration: PLUS_MOTION.press, transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1) }}>
                {item.flower && (
                  <View style={{ marginTop: -19, width: 49, height: 49, borderRadius: 25, backgroundColor: c.heroFrom,
                    alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.heroAccent,
                    boxShadow: "0 4px 10px rgba(22,76,50,0.16)" }}>
                    {/* The tinted lotus always uses the flower paths, even when the app logo is the shopping bag. */}
                    <NatureCareFlower size={34} color={c.heroAccent} testID="plus-assistant-flower" />
                  </View>
                )}
                {Icon && <Icon size={dock?22:19} color={ink} strokeWidth={active ? 2.1 : 1.7} aria-hidden />}
                <Txt kind="small" numberOfLines={fourTabs || multiline ? undefined : 1} maxFontSizeMultiplier={fourTabs || multiline ? 1.6 : 1.15}
                  style={[{ flexShrink: 1, fontFamily: active ? "ArabicBold" : "Arabic", fontSize: size, lineHeight: Math.round(size * 1.6), color: ink },
                    (fourTabs || multiline) && { textAlign: "center" }]}>{item.caption??item.label}</Txt>
              </Animated.View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const DOT_ROOM = 11;
const SECTION_MAX_SCALE = 1.6;
const splitWords = (text: string) => text.replace(/\s+/g, "\n");

type SectionProps<K extends string> = { items: readonly TabItem<K>[]; value: K; onChange: (key: K) => void; label: string };

export function SectionTabs<K extends string>(props: SectionProps<K>) {
  const size = Math.round(13 * useTextScale());
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [measured, setMeasured] = useState<Record<string, number>>({});
  // Reserve the wider of the two weights, including after a font or appearance change. Measuring
  // «خطوتكِ الأقرب» twice lets the row wrap at the word boundary without breaking «استبدالاتي».
  const captions = new Set(props.items.flatMap(({ label }) => [label, splitWords(label)]));
  const textWidth = (text: string) => {
    const longest = Math.max(...text.split("\n").map((line) => line.length));
    return measured[text] ?? Math.ceil(0.55 * longest * size * Math.min(fontScale, SECTION_MAX_SCALE));
  };
  const labels = props.items.map(({ label, dot }) => {
    const extra = 2 * space.xs + (dot ? DOT_ROOM : 0);
    return { full: textWidth(label) + extra, compact: textWidth(splitWords(label)) + extra };
  });
  const layout = rewardSectionLayout(width, labels, touch);
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{ position: "absolute", right: 0, top: 0, left: 0, minHeight: touch, opacity: 0 }}>
        {Array.from(captions, (text) => (
          <View key={text} style={{ position: "absolute", top: 0, right: 0, alignItems: "flex-start" }}
            onLayout={(e) => {
              const w = Math.ceil(e.nativeEvent.layout.width);
              if (w > 0) setMeasured((prev) => prev[text] === w ? prev : { ...prev, [text]: w });
            }}>
            {["Arabic", "ArabicBold"].map((fontFamily) => (
              <Txt key={fontFamily} kind="small" maxFontSizeMultiplier={SECTION_MAX_SCALE}
                style={{ fontFamily, fontSize: size, lineHeight: Math.ceil(size * 1.6) }}>{text}</Txt>
            ))}
          </View>
        ))}
      </View>
      {width > 0 && <RailSections {...props} size={size} {...layout} />}
    </View>
  );
}

// One sliding marker for both layouts. The start-relative positions stay valid when the content grows.
function RailSections<K extends string>({ items, value, onChange, label, size, widths, rail, wrap }:
  SectionProps<K> & { size: number } & ReturnType<typeof rewardSectionLayout>) {
  const corners = useCorners();
  const c = usePalette();
  const tick = useFeedback();
  const reduced = useReducedMotionSetting();
  const x = useSharedValue(0), w = useSharedValue(0);
  const placed = useRef(false);
  const index = items.findIndex((item) => item.key === value);
  const frames = railEnds(widths);
  const target = frames[index];
  const end = target?.end ?? 0, width = target?.width ?? 0;
  useEffect(() => {
    if (!width) { placed.current = false; return; }
    // The bar hangs from the content's right edge: translateX runs leftwards from the first section.
    const bar = Math.max(24, width - 2 * space.sm), to = -(end + (width - bar) / 2);
    if (!placed.current || reduced) { placed.current = true; x.set(to); w.set(bar); return; }
    const timing = { duration: PLUS_MOTION.section, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System };
    x.set(withTiming(to, timing));
    w.set(withTiming(bar, timing));
  }, [end, width, reduced, x, w]);
  const underline = useAnimatedStyle(() => ({ width: w.get(), transform: [{ translateX: x.get() }] }));
  const controls = (
    <>
      {items.map((item, i) => {
        const active = item.key === value;
        return (
          <Pressable key={item.key} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityHint={item.hint}
            accessibilityState={{ selected: active }} aria-selected={active}
            onPress={() => { if (!active) { tick(); onChange(item.key); } }}
            style={({ pressed }) => ({
              width: widths[i], flexShrink: 0, minHeight: touch, paddingVertical: space.xs,
              justifyContent: "center", alignItems: "center", flexDirection: "row-reverse", gap: space.xs,
              borderRadius: corners.sm, backgroundColor: active ? c.brandSoft : pressed ? c.surfaceAlt : undefined,
            })}>
            <Txt kind="small" maxFontSizeMultiplier={SECTION_MAX_SCALE}
              style={{ textAlign: "center", fontFamily: active ? "ArabicBold" : "Arabic", fontSize: size,
                lineHeight: Math.ceil(size * 1.6), color: active ? c.brand : c.inkSoft }}>
              {wrap ? splitWords(item.label) : item.label}
            </Txt>
            {item.dot && <View accessible={false} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.goldInk }} />}
          </Pressable>
        );
      })}
      {target && <Animated.View pointerEvents="none" style={[{ position: "absolute", right: 0, bottom: 0,
        height: 3, borderRadius: 2, backgroundColor: c.brand }, underline]} />}
    </>
  );
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ borderBottomWidth: 1, borderBottomColor: c.line }}>
      {rail ? (
        <RtlRail reveal={target} contentContainerStyle={{ position: "relative" }}>{controls}</RtlRail>
      ) : (
        <View style={{ direction: "ltr", flexDirection: "row-reverse" }}>{controls}</View>
      )}
    </View>
  );
}
