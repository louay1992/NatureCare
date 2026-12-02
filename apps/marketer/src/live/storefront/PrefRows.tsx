import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import type { LucideIcon } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { FlexSwitch as Switch } from "../../design/FlexSwitch";
import { timing } from "../../design/motion";
import { font, radius, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { useFeedback } from "../../design/Feedback";
import { rtlRow } from "./controls";

// The preferences vocabulary: a section bar of icon tiles, grouped cards with divided rows, a switch row and a
// segmented choice. Same row anatomy as «حسابي» (icon chip, title, detail, control) so settings read as one system.

/** `dot`: the section holds changes not applied yet (a gold dot pops on its tile). */
export type PrefSectionItem<K extends string> = { key: K; title: string; short?: string; icon: LucideIcon; dot?: boolean };

export function PrefSections<K extends string>({ items, value, onChange }: { items: PrefSectionItem<K>[]; value: K; onChange: (key: K) => void }) {
  const styles = useStyles();
  return (
    <View style={styles.sections} accessibilityRole="radiogroup" accessibilityLabel="أقسام التفضيلات">
      {items.map((item) => <SectionTile key={item.key} item={item} active={item.key === value} onPress={() => onChange(item.key)} />)}
    </View>
  );
}

function SectionTile<K extends string>({ item, active, onPress }: { item: PrefSectionItem<K>; active: boolean; onPress: () => void }) {
  const color = usePalette();
  const styles = useStyles();
  const tick = useFeedback();
  const on = useSharedValue(active ? 1 : 0);
  useEffect(() => { on.set(timing(active ? 1 : 0, 180)); }, [active, on]);
  const lift = useAnimatedStyle(() => ({ opacity: on.get(), transform: [{ scale: 0.92 + on.get() * 0.08 }] }));
  // The dot pops in with a small overshoot when the section gets its first pending change, and shrinks away faster
  // when the last one is applied, undone or discarded. Reduced motion: it simply appears and goes.
  const reduced = useReducedMotion();
  const dot = useSharedValue(item.dot ? 1 : 0);
  useEffect(() => {
    if (reduced) { dot.set(item.dot ? 1 : 0); return; }
    dot.set(item.dot ? withSequence(withTiming(1.25, { duration: 160 }), withTiming(1, { duration: 120 })) : withTiming(0, { duration: 140 }));
  }, [item.dot, dot, reduced]);
  const dotStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, dot.get()), transform: [{ scale: dot.get() }] }));
  const Icon = item.icon;
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={item.title} accessibilityHint={item.dot ? "فيه تغييرات غير معتمدة" : undefined} accessibilityState={{ checked: active }} aria-checked={active}
      onPress={() => { if (!active) { tick(); onPress(); } }} style={({ pressed }) => [styles.tile, pressed && { transform: [{ scale: 0.97 }] }]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.tileOn, lift]} />
      <View style={styles.tileContent}>
        <Icon size={20} color={active ? color.onBrand : color.brand} aria-hidden />
        <Txt kind="caption" tone={active ? "onBrand" : "brand"} numberOfLines={2} style={styles.tileLabel}>{item.short ?? item.title}</Txt>
      </View>
      <Animated.View pointerEvents="none" testID={item.dot ? "pref-dot-" + item.key : undefined} style={[styles.dot, dotStyle]} />
    </Pressable>
  );
}

export function PrefGroup({ title, caption, children }: { title: string; caption?: string; children: React.ReactNode }) {
  const styles = useStyles();
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={styles.group}>
      <View style={styles.groupHead}>
        <Txt kind="heading" accessibilityRole="header">{title}</Txt>
        {!!caption && <Txt kind="caption" tone="soft">{caption}</Txt>}
      </View>
      <View style={styles.groupBody}>{rows.map((row, i) => <View key={i} style={i > 0 && styles.separator}>{row}</View>)}</View>
    </View>
  );
}

export function PrefSwitch({ icon: Icon, title, detail, value, onChange, disabled }: {
  icon: LucideIcon; title: string; detail?: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean;
}) {
  const color = usePalette();
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <View style={styles.rowIcon}><Icon size={18} color={color.brand} aria-hidden /></View>
      <View style={styles.rowText}>
        <Txt style={styles.bold}>{title}</Txt>
        {!!detail && <Txt kind="caption" tone="soft">{detail}</Txt>}
      </View>
      <Switch accessibilityLabel={title} value={value} disabled={disabled} onValueChange={onChange} trackColor={{ true: color.brand, false: color.lineStrong }} />
    </View>
  );
}

/** A labelled segmented control: the options share one track and the selected one carries a sliding pill. */
export function PrefChoice<K extends string>({ icon: Icon, title, detail, options, value, onChange, disabled }: {
  icon?: LucideIcon; title: string; detail?: string; options: { key: K; label: string; disabled?: boolean }[]; value: K; onChange: (key: K) => void; disabled?: boolean;
}) {
  const color = usePalette();
  const styles = useStyles();
  const tick = useFeedback();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((option) => option.key === value));
  const segment = options.length ? (width - 8) / options.length : 0;
  const offset = useSharedValue(index * segment);
  useEffect(() => { offset.set(timing(index * segment, 200)); }, [index, segment, offset]);
  // The track is laid out right to left; the pill starts at the right edge and moves towards the left.
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: -offset.get() }] }));
  const wrap = options.length > 3 || options.some((option) => option.label.length > 16);
  return (
    <View style={[styles.row, styles.choiceRow]}>
      <View style={[rtlRow, { gap: space.md }]}>
        {Icon && <View style={styles.rowIcon}><Icon size={18} color={color.brand} aria-hidden /></View>}
        <View style={styles.rowText}>
          <Txt style={styles.bold}>{title}</Txt>
          {!!detail && <Txt kind="caption" tone="soft">{detail}</Txt>}
        </View>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={title} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={[styles.track, wrap && styles.trackWrap]}>
        {!wrap && width > 0 && <Animated.View pointerEvents="none" style={[styles.pill, { width: segment }, pill]} />}
        {options.map((option) => {
          const active = option.key === value;
          return (
            <Pressable key={option.key} accessibilityRole="radio" accessibilityLabel={option.label} accessibilityState={{ checked: active, disabled: disabled || option.disabled }}
              aria-checked={active} disabled={disabled || option.disabled} onPress={() => { if (!active) { tick(); onChange(option.key); } }}
              style={({ pressed }) => [styles.segment, wrap && styles.segmentWrap, wrap && active && styles.segmentOn, (disabled || option.disabled) && styles.dim, pressed && { opacity: 0.8 }]}>
              <Txt kind="small" tone={active ? "onBrand" : "brand"} numberOfLines={2} style={styles.segmentLabel}>{option.label}</Txt>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  sections: { ...rtlRow, gap: space.xs, padding: space.xs, borderRadius: radius.lg, backgroundColor: color.surfaceAlt },
  tile: { flex: 1, minWidth: 0, minHeight: touch + 18, borderRadius: radius.md, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 2, paddingVertical: space.xs, overflow: "hidden" },
  tileContent: { alignItems: "center", gap: 2, zIndex: 1 },
  tileOn: { backgroundColor: color.brand, borderRadius: radius.md },
  tileLabel: { textAlign: "center", fontFamily: font.bold },
  dot: { position: "absolute", top: 6, left: 8, width: 9, height: 9, borderRadius: 5, backgroundColor: color.gold, borderWidth: 1.5, borderColor: color.surface, zIndex: 2 },
  group: { gap: space.sm },
  groupHead: { gap: 2, paddingHorizontal: space.xs },
  groupBody: { backgroundColor: color.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, overflow: "hidden" },
  separator: { borderTopWidth: 1, borderColor: color.line },
  row: { ...rtlRow, gap: space.md, minHeight: touch + 8, paddingHorizontal: space.md, paddingVertical: space.sm },
  choiceRow: { flexDirection: "column", alignItems: "stretch", gap: space.sm },
  rowIcon: { width: 34, height: 34, borderRadius: radius.sm, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
  rowText: { flex: 1, minWidth: 0, gap: 1 },
  bold: { fontFamily: font.bold },
  track: { ...rtlRow, padding: 4, borderRadius: radius.pill, backgroundColor: color.brandSoft },
  trackWrap: { flexWrap: "wrap", gap: space.xs, borderRadius: radius.md, backgroundColor: "transparent", padding: 0 },
  pill: { position: "absolute", top: 4, bottom: 4, right: 4, borderRadius: radius.pill, backgroundColor: color.brand },
  segment: { flex: 1, minHeight: touch - 4, alignItems: "center", justifyContent: "center", paddingHorizontal: space.xs, borderRadius: radius.pill },
  segmentWrap: { flex: 0, flexGrow: 1, minWidth: "30%", paddingHorizontal: space.md, backgroundColor: color.brandSoft },
  segmentOn: { backgroundColor: color.brand },
  segmentLabel: { textAlign: "center", fontFamily: font.bold, zIndex: 1 },
  dim: { opacity: 0.5 },
}));
