// Money pieces for both apps' account screens (owner, 2 December 2026: «حسابي» as a professional banking screen). They
// borrow a bank's clarity (a sync cue, a split balance, quick actions, a ledger grouped by day, a waterfall that explains
// a balance) without a bank's ownership language: each app writes its own words.
//
// Motion map (durations from ./motion; every one lands at once with reduced motion):
//   - SyncChip: its dot breathes while a refresh is pending (the one loop, because it stands for waiting) and pulses once
//     when fresh values arrive.
//   - SplitBar: the parts grow from the right edge (RTL) in 420ms ease-out on first sight and glide to new values.
//   - QuickAction: press settles to 0.96 in 120ms and back in 180ms; a count badge pops when it changes.
//   - Waterfall: each step's bar grows in turn, 70ms apart (an explanation, opened occasionally), then the total settles.
//   - FlowBars: the money in and the money out grow side by side, 360ms ease-out.
// Layout is right-to-left by hand (row-reverse, right-aligned text), as in both apps.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Pressable, View } from "react-native";
import { landRun } from "./readableFade";
import { duration, ease, native, pressTo } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { digits, rtlRow, T, touch } from "./internal";
import { kitShadow } from "./shadow";

// ───────── Sync cue ─────────

/** When the numbers were last confirmed by the server: fresh, refreshing (breathing), or stale (kept from before). */
export function SyncChip({ label, state, onDark, testID }: { label: string; state: "fresh" | "refreshing" | "stale"; onDark?: boolean; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const dot = useRef(new Animated.Value(1)).current;
  const was = useRef(state);
  useEffect(() => {
    if (reduced) { dot.setValue(1); was.current = state; return; }
    if (state === "refreshing") {
      const loop = Animated.loop(Animated.sequence([
        Animated.timing(dot, { toValue: 0.35, duration: duration.breathe / 2, easing: ease.breathe, useNativeDriver: native }),
        Animated.timing(dot, { toValue: 1, duration: duration.breathe / 2, easing: ease.breathe, useNativeDriver: native }),
      ]));
      loop.start();
      was.current = state;
      return () => loop.stop();
    }
    if (was.current === "refreshing" && state === "fresh") {
      dot.setValue(1.8);
      Animated.timing(dot, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }).start();
    } else dot.setValue(1);
    was.current = state;
  }, [state, reduced, dot]);
  const color = state === "stale" ? theme.warning : theme.success;
  const scale = dot.interpolate({ inputRange: [0.35, 1, 1.8], outputRange: [1, 1, 1.6], extrapolate: "clamp" });
  const opacity = dot.interpolate({ inputRange: [0.35, 1, 1.8], outputRange: [0.35, 1, 1], extrapolate: "clamp" });
  return (
    <View testID={testID} accessible accessibilityLabel={label} accessibilityLiveRegion="polite"
      style={[rtlRow, { gap: 6, paddingHorizontal: 10, minHeight: 28, borderRadius: 999, backgroundColor: onDark ? "rgba(255,255,255,0.14)" : theme.surfaceAlt }]}>
      <Animated.View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: state === "stale" ? "#F2C36B" : onDark ? "#7FE0A8" : color, opacity, transform: [{ scale }] }} />
      <T size={12} bold color={onDark ? "rgba(255,255,255,0.92)" : theme.inkSoft} numberOfLines={1}>{label}</T>
    </View>
  );
}

// ───────── Split balance ─────────

export type SplitPart = { key: string; label: string; value: number; text: string; tone: "light" | "accent" };

/** One amount in parts (available and reserved): a bar split by value, then a two-column legend that never wraps a
 *  label into its number at 320. On a dark hero card. */
export function SplitBar({ parts, testID }: { parts: SplitPart[]; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const total = parts.reduce((sum, part) => sum + Math.max(0, part.value), 0);
  const grow = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { grow.setValue(1); return; }
    Animated.timing(grow, { toValue: 1, duration: 420, easing: ease.out, useNativeDriver: false }).start();
  }, [grow, reduced]);
  let at = 0;
  return (
    <View testID={testID} style={{ gap: 8 }}>
      <View accessible accessibilityLabel={parts.map((part) => `${part.label} ${part.text}`).join("، ")}
        style={{ height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.16)", overflow: "hidden" }}>
        {total > 0 && parts.map((part) => {
          const share = Math.max(0, part.value) / total;
          const start = at;
          at += share;
          // Absolute, childless fills: animating their width re-lays out nothing else.
          return (
            <Animated.View key={part.key} style={{
              position: "absolute", top: 0, bottom: 0, right: grow.interpolate({ inputRange: [0, 1], outputRange: ["0%", `${start * 100}%`] }),
              width: grow.interpolate({ inputRange: [0, 1], outputRange: ["0%", `${share * 100}%`] }),
              backgroundColor: part.tone === "accent" ? theme.gold : "rgba(255,255,255,0.92)", borderLeftWidth: 2, borderColor: "transparent",
            }} />
          );
        })}
      </View>
      <View style={[rtlRow, { alignItems: "flex-start", gap: 12 }]}>
        {parts.map((part) => (
          <View key={part.key} style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <View style={[rtlRow, { gap: 6 }]}>
              <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: part.tone === "accent" ? theme.gold : "rgba(255,255,255,0.92)" }} />
              <T size={12} color="rgba(255,255,255,0.78)" numberOfLines={2} style={{ flexShrink: 1 }}>{part.label}</T>
            </View>
            <T size={16} bold color="#FFFFFF" style={{ fontVariant: ["tabular-nums"] }}>{part.text}</T>
          </View>
        ))}
      </View>
    </View>
  );
}

// ───────── Quick actions ─────────

export type QuickActionItem = {
  key: string;
  label: string;
  icon: (color: string) => ReactNode;
  onPress: () => void;
  /** The screen's one accent action (10%). */
  accent?: boolean;
  badge?: number;
  /** A short line under the label (the last round's state). */
  caption?: string;
  /** The caption says something done: a small check is drawn before it (never a ✓ typed in the text). */
  captionDone?: boolean;
  disabled?: boolean;
  /** Why it is disabled, read by screen readers. */
  hint?: string;
  testID?: string;
};

/** Up to four round actions under a balance, as banks do: the label under each, never icon-only. More than four keep
 *  three and an «المزيد» that opens the rest in rows of four under them (owner's review, 8 December 2026: eight circles
 *  in one row overlapped, the first was cut at the edge and «الإيداعات» broke inside the word). */
export function QuickActions({ items, max = 4, moreIcon, testID }: {
  items: QuickActionItem[]; max?: number; moreIcon?: (color: string) => ReactNode; testID?: string;
}) {
  const [open, setOpen] = useState(false);
  const reduced = useReduceMotion();
  const reveal = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const run = Animated.timing(reveal, { toValue: open ? 1 : 0, duration: open ? duration.enter : duration.exit, easing: ease.out, useNativeDriver: native });
    if (reduced) { reveal.setValue(open ? 1 : 0); return; }
    return landRun(run, () => reveal.setValue(open ? 1 : 0), duration.enter);
  }, [open, reduced, reveal]);
  const folded = items.length > max;
  // What is waiting never hides: actions with a badge take the visible places first, then the rest in order; both rows
  // keep the order they were given.
  const shown = new Set<string>();
  if (folded) {
    for (const i of items) if ((i.badge ?? 0) > 0 && shown.size < max - 1) shown.add(i.key);
    for (const i of items) if (shown.size < max - 1) shown.add(i.key);
  }
  const first = folded ? items.filter((i) => shown.has(i.key)) : items;
  const rest = folded ? items.filter((i) => !shown.has(i.key)) : [];
  const waiting = rest.reduce((n, i) => n + (i.badge ?? 0), 0);
  const more: QuickActionItem & { expanded?: boolean } = {
    key: "more", testID: (testID ?? "quick") + "-more", label: open ? "أقل" : "المزيد", badge: open ? 0 : waiting,
    icon: (c) => moreIcon ? moreIcon(c) : <T size={20} bold center fixed color={c} style={{ lineHeight: 24 }}>{open ? "−" : "⋯"}</T>,
    onPress: () => setOpen(!open), expanded: open,
  };
  const rows: QuickActionItem[][] = [];
  for (let i = 0; i < rest.length; i += max) rows.push(rest.slice(i, i + max));
  return (
    <View testID={testID} style={{ gap: 10 }}>
      <View style={[rtlRow, { alignItems: "flex-start", justifyContent: "space-between", gap: 4 }]}>
        {first.map((item) => <QuickAction key={item.key} item={item} />)}
        {folded && <QuickAction item={more} />}
      </View>
      {folded && open && (
        <Animated.View style={{ gap: 10, opacity: reveal, transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }] }}>
          {rows.map((row, r) => (
            <View key={r} style={[rtlRow, { alignItems: "flex-start", justifyContent: "space-between", gap: 4 }]}>
              {row.map((item) => <QuickAction key={item.key} item={item} />)}
              {/* Keep the grid: a short last row leaves empty cells, not wider buttons. */}
              {Array.from({ length: max - row.length }, (_, k) => <View key={"gap" + k} style={{ flex: 1 }} />)}
            </View>
          ))}
        </Animated.View>
      )}
    </View>
  );
}

function QuickAction({ item }: { item: QuickActionItem & { expanded?: boolean } }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const press = useRef(new Animated.Value(1)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const last = useRef(item.badge ?? 0);
  useEffect(() => {
    const now = item.badge ?? 0;
    if (now !== last.current && now > 0 && !reduced) {
      pop.setValue(0.6);
      Animated.timing(pop, { toValue: 1, duration: duration.enter, easing: ease.pop, useNativeDriver: native }).start();
    }
    last.current = now;
  }, [item.badge, reduced, pop]);
  const fill = item.accent ? theme.gold : theme.surface;
  const ink = item.accent ? theme.onGold ?? "#14301f" : theme.brand;
  return (
    <Pressable testID={item.testID} accessibilityRole="button" accessibilityLabel={item.label + (item.badge ? `، ${digits(item.badge)}` : "") + (item.caption ? `، ${item.caption}` : "")}
      accessibilityHint={item.hint} accessibilityState={{ disabled: !!item.disabled, ...(item.expanded !== undefined ? { expanded: item.expanded } : {}) }} disabled={item.disabled} onPress={item.onPress}
      onPressIn={() => pressTo(press, 0.96, duration.press, reduced)}
      onPressOut={() => pressTo(press, 1, duration.feedback, reduced)}
      style={{ flex: 1, minWidth: 0, alignItems: "center", gap: 6, minHeight: touch + 24, opacity: item.disabled ? 0.45 : 1 }}>
      <Animated.View style={{ width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", backgroundColor: fill,
        borderWidth: item.accent ? 0 : 1, borderColor: theme.frame ?? theme.line, transform: [{ scale: press }],
        boxShadow: item.accent ? kitShadow.action : kitShadow.actionQuiet }}>
        {item.icon(ink)}
        {!!item.badge && (
          <Animated.View style={{ position: "absolute", top: -3, right: -3, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 5, alignItems: "center", justifyContent: "center",
            backgroundColor: theme.danger, borderWidth: 2, borderColor: theme.surface, transform: [{ scale: pop }] }}>
            <T size={11} bold center fixed color="#FFFFFF" style={{ lineHeight: 15 }}>{item.badge > 99 ? "99+" : digits(item.badge)}</T>
          </Animated.View>
        )}
      </Animated.View>
      <T size={12} bold center fixed numberOfLines={2} style={{ lineHeight: 17, alignSelf: "stretch" }}>{item.label}</T>
      {!!item.caption && (
        <View style={[rtlRow, { alignSelf: "stretch", justifyContent: "center", alignItems: "center", gap: 3, marginTop: -4 }]}>
          {item.captionDone && <View style={{ width: 6, height: 10, marginTop: -3, borderColor: theme.success, borderBottomWidth: 2, borderRightWidth: 2, transform: [{ rotate: "45deg" }] }} />}
          <T size={11} center fixed numberOfLines={1} color={theme.inkSoft} style={{ flexShrink: 1 }}>{item.caption}</T>
        </View>
      )}
    </Pressable>
  );
}

// ───────── Ledger day header ─────────

/** «اليوم · الأربعاء 2/12» with the day's net on the other side. */
export function DayHeader({ title, trailing, testID }: { title: string; trailing?: string; testID?: string }) {
  const theme = useUITheme();
  return (
    <View testID={testID} accessibilityRole="header" style={[rtlRow, { gap: 8, paddingHorizontal: 4, paddingTop: 6, paddingBottom: 2 }]}>
      <T size={13} bold color={theme.inkSoft} style={{ flex: 1 }} numberOfLines={1}>{title}</T>
      {!!trailing && <T size={12} bold color={theme.inkSoft} style={{ fontVariant: ["tabular-nums"] }}>{trailing}</T>}
    </View>
  );
}

// ───────── In and out ─────────

/** Money in and money out of a period as two neutral bars (direction is not good or bad), then the net. */
export function FlowBars({ rows, footer }: { rows: { key: string; label: string; value: number; text: string }[]; footer?: ReactNode }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const max = Math.max(1, ...rows.map((row) => Math.abs(row.value)));
  const grow = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const key = rows.map((row) => row.value).join("|");
  useEffect(() => {
    if (reduced) { grow.setValue(1); return; }
    grow.setValue(0);
    Animated.timing(grow, { toValue: 1, duration: 360, easing: ease.out, useNativeDriver: false }).start();
  }, [key, grow, reduced]);
  return (
    <View style={{ gap: 10 }}>
      {rows.map((row, i) => (
        <View key={row.key} accessible accessibilityLabel={`${row.label} ${row.text}`} style={[rtlRow, { gap: 10 }]}>
          <T size={13} color={theme.inkSoft} style={{ width: 78 }} numberOfLines={1}>{row.label}</T>
          <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: theme.surfaceAlt, overflow: "hidden" }}>
            <Animated.View style={{ position: "absolute", top: 0, bottom: 0, right: 0, borderRadius: 5, backgroundColor: i === 0 ? theme.brandFill ?? theme.brand : theme.inkSoft,
              width: grow.interpolate({ inputRange: [0, 1], outputRange: ["0%", `${(Math.abs(row.value) / max) * 100}%`] }) }} />
          </View>
          <T size={14} bold style={{ minWidth: 72, textAlign: "left", fontVariant: ["tabular-nums"] }} numberOfLines={1}>{row.text}</T>
        </View>
      ))}
      {footer}
    </View>
  );
}

// ───────── Waterfall ─────────

export type WaterfallStep = { key: string; label: string; value: number; text: string; kind: "start" | "plus" | "minus" | "total" };

/** How a balance formed, from the opening to what is left: each step a bar in turn, the total last. */
export function Waterfall({ steps, testID }: { steps: WaterfallStep[]; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const max = Math.max(1, ...steps.map((step) => Math.abs(step.value)));
  const grows = useRef(steps.map(() => new Animated.Value(reduced ? 1 : 0))).current;
  const [shown] = useState(steps.length);
  useEffect(() => {
    if (reduced) { grows.forEach((g) => g.setValue(1)); return; }
    const run = Animated.stagger(70, grows.slice(0, shown).map((g, i) => Animated.timing(g, {
      toValue: 1, duration: 320, delay: i === shown - 1 ? 80 : 0, easing: i === shown - 1 ? ease.pop : ease.out, useNativeDriver: false,
    })));
    run.start();
    return () => run.stop();
  }, [grows, reduced, shown]);
  return (
    <View testID={testID} style={{ gap: 4 }}>
      {steps.map((step, i) => {
        const total = step.kind === "total", start = step.kind === "start";
        const color = total ? theme.gold : start ? theme.brandFill ?? theme.brand : step.kind === "plus" ? theme.info : theme.inkSoft;
        return (
          <View key={step.key} accessible accessibilityLabel={`${step.label} ${step.text}`}
            style={{ gap: 6, paddingVertical: 8, borderTopWidth: total ? 1 : 0, borderColor: theme.line, marginTop: total ? 4 : 0 }}>
            <View style={[rtlRow, { gap: 8 }]}>
              <T size={total ? 15 : 14} bold={total || start} style={{ flex: 1 }} numberOfLines={2}>{step.label}</T>
              <T size={total ? 18 : 14} bold style={{ fontVariant: ["tabular-nums"] }}>{step.text}</T>
            </View>
            <View style={{ height: total ? 10 : 6, borderRadius: 5, backgroundColor: theme.surfaceAlt, overflow: "hidden" }}>
              <Animated.View style={{ position: "absolute", top: 0, bottom: 0, right: 0, borderRadius: 5, backgroundColor: color,
                width: (grows[i] ?? grows[0]).interpolate({ inputRange: [0, 1], outputRange: ["0%", `${Math.max(2, (Math.abs(step.value) / max) * 100)}%`] }) }} />
            </View>
          </View>
        );
      })}
    </View>
  );
}
