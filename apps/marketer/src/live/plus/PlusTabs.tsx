// The two levels of navigation inside NatureCare Plus (plus/motion.ts, rows 3 and 5).
//
// - PlusTabs: the main destinations, each with its icon, sharing one track. A soft brand
//   pill sits behind the chosen one and slides to the next (200 ms ease-in-out, from its current frame on rapid taps);
//   the label and icon take the brand colour at once, which reads on the track and on the pill alike, so nothing flashes
//   while the pill travels. RTL: the first tab is on the right and the pill moves leftwards to the later ones.
// - SectionTabs: the secondary sections of «مكافآتي» as a quieter underline row (equal widths, one bar sliding under the
//   chosen label in 180 ms), so the two levels never compete. On a narrow phone or with larger text, when the longest
//   label no longer fits its fifth, the row becomes a right-to-left rail at the labels' own widths (never an ellipsis).
// Both place their indicator at once on the first layout (no slide on mount) and snap with reduced motion (read live).
import React, { useEffect, useRef, useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import Animated, { cubicBezier, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { LiveBrandMark } from "../BrandLogo";
import type { LucideIcon } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { useFeedback } from "../../design/Feedback";
import { useCorners, usePalette, useTextScale } from "../../design/Theme";
import { EASE_IN_OUT, useReducedMotionSetting } from "../../design/motion";
import { space, touch } from "../../design/tokens";
import { RtlRail } from "../storefront/RtlRail";
import { railEnds } from "../storefront/railReveal";
import { PLUS_MOTION } from "./motion";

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
                {item.flower&&<View style={{marginTop:-19,width:49,height:49,borderRadius:25,backgroundColor:c.heroFrom,alignItems:"center",justifyContent:"center",borderWidth:2,borderColor:"#fff9dc",boxShadow:"0 4px 10px rgba(22,76,50,0.16)"}}><LiveBrandMark size={36} animated={false}/></View>}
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

// The section labels' horizontal padding, and the room the «جديدة» dot takes beside a label.
const SECTION_PAD = 6;
const DOT_ROOM = 11;
// Labels follow the system's larger text up to 1.6× (the owner's test range), never clipped with an ellipsis: when the
// longest no longer fits a fifth of the row, the row becomes a rail at the labels' own widths.
const SECTION_MAX_SCALE = 1.6;

type SectionProps<K extends string> = { items: readonly TabItem<K>[]; value: K; onChange: (key: K) => void; label: string };

export function SectionTabs<K extends string>(props: SectionProps<K>) {
  const { items } = props;
  const size = Math.min(14, Math.round(13 * useTextScale()));
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  // Each label's own width in its widest state (bold), measured off screen; until then the face's estimate (an Arabic
  // letter of this face is about 0.55 of the font size wide).
  const [natural, setNatural] = useState<Partial<Record<K, number>>>({});
  const labelWidth = (item: TabItem<K>) =>
    (natural[item.key] ?? Math.ceil(0.55 * item.label.length * size * Math.min(fontScale, SECTION_MAX_SCALE))) + (item.dot ? DOT_ROOM : 0);
  const need = Math.max(...items.map((item) => labelWidth(item) + 2 * SECTION_PAD));
  const segment = width > 0 ? width / items.length : 0;
  const rail = segment > 0 && need > segment;
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {/* The measuring copy: invisible, outside the layout and hidden from screen readers. */}
      <View pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{ position: "absolute", left: 0, top: 0, opacity: 0, alignItems: "flex-start" }}>
        {items.map((item) => (
          <Txt key={item.key} kind="small" numberOfLines={1} maxFontSizeMultiplier={SECTION_MAX_SCALE}
            onLayout={(e) => { const w = Math.ceil(e.nativeEvent.layout.width); setNatural((prev) => (prev[item.key] === w ? prev : { ...prev, [item.key]: w })); }}
            style={{ fontFamily: "ArabicBold", fontSize: size, lineHeight: Math.round(size * 1.6) }}>{item.label}</Txt>
        ))}
      </View>
      {width > 0 && (rail ? <RailSections {...props} size={size} widths={items.map((item) => labelWidth(item) + 2 * space.md)} /> : <EqualSections {...props} size={size} segment={segment} />)}
    </View>
  );
}

function SectionLabel({ item, active, size }: { item: TabItem<string>; active: boolean; size: number }) {
  const c = usePalette();
  return (
    <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 4, maxWidth: "100%" }}>
      <Txt kind="small" numberOfLines={1} maxFontSizeMultiplier={SECTION_MAX_SCALE}
        style={{ flexShrink: 1, textAlign: "center", fontFamily: active ? "ArabicBold" : "Arabic", fontSize: size, lineHeight: Math.round(size * 1.6),
          color: active ? c.brand : c.inkSoft }}>{item.label}</Txt>
      {item.dot && <View accessible={false} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.gold }} />}
    </View>
  );
}

/** Equal fifths, one bar sliding under the chosen label (180 ms ease-in-out; at once with reduced motion). */
function EqualSections<K extends string>({ items, value, onChange, label, size, segment }: SectionProps<K> & { size: number; segment: number }) {
  const c = usePalette();
  const tick = useFeedback();
  const reduced = useReducedMotionSetting();
  const x = useSharedValue(0);
  const placed = useRef(false);
  const index = items.findIndex((item) => item.key === value);
  const bar = Math.max(24, segment - space.xl);
  useEffect(() => {
    if (index < 0) { placed.current = false; return; }
    const to = -index * segment;
    if (!placed.current || reduced) { placed.current = true; x.set(to); return; }
    x.set(withTiming(to, { duration: PLUS_MOTION.section, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }));
  }, [index, segment, reduced, x]);
  const underline = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ flexDirection: "row-reverse", borderBottomWidth: 1, borderBottomColor: c.line }}>
      {index >= 0 && <Animated.View pointerEvents="none" style={[{ position: "absolute", bottom: -1, height: 3, borderRadius: 2,
        right: (segment - bar) / 2, width: bar, backgroundColor: c.brand }, underline]} />}
      {items.map((item) => {
        const active = item.key === value;
        return (
          <Pressable key={item.key} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityHint={item.hint}
            accessibilityState={{ selected: active }} aria-selected={active}
            onPress={() => { if (!active) { tick(); onChange(item.key); } }}
            style={({ pressed }) => ({ flex: 1, minWidth: 0, minHeight: touch, justifyContent: "center", alignItems: "center", paddingHorizontal: 2,
              opacity: pressed && !active ? 0.65 : 1 })}>
            <SectionLabel item={item} active={active} size={size} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** Labels at their own widths in a right-to-left rail (the first section on the right, the far edge fading while more
 * follow), the chosen one kept in view; the bar follows its place and width, in the same 180 ms. Every tab reserves
 * its label's bold width (measured by SectionTabs), so choosing one never shifts its neighbours, and the frames are
 * counted from the rail's right-hand start (railEnds), which no later content change can make stale. */
function RailSections<K extends string>({ items, value, onChange, label, size, widths }: SectionProps<K> & { size: number; widths: number[] }) {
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
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ borderBottomWidth: 1, borderBottomColor: c.line }}>
      <RtlRail fade={c.ivory} reveal={target} contentContainerStyle={{ position: "relative" }}>
        {target && <Animated.View pointerEvents="none" style={[{ position: "absolute", right: 0, bottom: 0, height: 3, borderRadius: 2, backgroundColor: c.brand }, underline]} />}
        {items.map((item, i) => {
          const active = item.key === value;
          return (
            <Pressable key={item.key} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityHint={item.hint}
              accessibilityState={{ selected: active }} aria-selected={active}
              onPress={() => { if (!active) { tick(); onChange(item.key); } }}
              style={({ pressed }) => ({ width: widths[i], minHeight: touch, justifyContent: "center", alignItems: "center", paddingHorizontal: space.md,
                opacity: pressed && !active ? 0.65 : 1 })}>
              <SectionLabel item={item} active={active} size={size} />
            </Pressable>
          );
        })}
      </RtlRail>
    </View>
  );
}
