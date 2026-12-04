// The way into a wallet from another surface (a supervisor's shop → «استثماري»): one dark hero card with the wallet's
// mark, its name, one figure the server gave (already masked by the caller when amounts are hidden) and the way
// forward. It appears once the server has said the section is open, with a short fade (duration.enter, opacity only);
// a press answers with a 2% dip (duration.press down, duration.feedback back), transform only. Reduced motion: no fade
// and no dip. The figure is never animated here: it is a still copy of the server's value.
import React, { useEffect, useRef, type ReactNode } from "react";
import { Animated, Pressable, View } from "react-native";
import { Chevron, T, rtlRow, touch } from "./internal";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

export type WalletEntryProps = {
  title: string;
  /** One calm line under the title (what opens). */
  caption?: string;
  /** The figure's name and the figure as text («الرصيد المتاح», «120,000 ل.س» or the mask). */
  figureLabel?: string;
  figure?: string;
  /** A small note in gold under the figure (a section that is stopped, a copy that is not current). */
  note?: string;
  icon?: (color: string) => ReactNode;
  onPress: () => void;
  /** Read by screen readers instead of the visible texts. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
};

export function WalletEntry({ title, caption, figureLabel, figure, note, icon, onPress, accessibilityLabel, accessibilityHint, testID }: WalletEntryProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const shown = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const press = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) { shown.setValue(1); return; }
    const run = Animated.timing(shown, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [reduced, shown]);
  return (
    <Animated.View style={{ opacity: shown, transform: [{ scale: press }] }}>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? [title, figureLabel && figure ? `${figureLabel} ${figure}` : "", note ?? ""].filter(Boolean).join("، ")}
        accessibilityHint={accessibilityHint} onPress={onPress}
        onPressIn={() => { if (!reduced) Animated.timing(press, { toValue: 0.98, duration: duration.press, easing: ease.out, useNativeDriver: native }).start(); }}
        onPressOut={() => { Animated.timing(press, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }).start(); }}
        style={{ minHeight: touch, borderRadius: theme.radius.lg, backgroundColor: theme.heroTo, borderWidth: 1, borderColor: theme.heroEdge ?? theme.heroTo,
          paddingHorizontal: 16, paddingVertical: 14, gap: 10, overflow: "hidden" }}>
        {/* The bag's gold as one quiet edge: the card's own art, never moving. */}
        <View pointerEvents="none" style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 4, backgroundColor: theme.gold, opacity: 0.9 }} />
        <View style={[rtlRow, { gap: 12 }]}>
          {!!icon && <View style={{ width: 40, height: 40, borderRadius: theme.radius.sm, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" }}>{icon(theme.gold)}</View>}
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={17} bold color={theme.onHero} numberOfLines={1}>{title}</T>
            {!!caption && <T size={12} color={theme.onHero} style={{ opacity: 0.82 }} numberOfLines={2}>{caption}</T>}
          </View>
          <Chevron color={theme.onHero} />
        </View>
        {!!figure && (
          <View style={[rtlRow, { justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline" }]}>
            {!!figureLabel && <T size={12} color={theme.onHero} style={{ opacity: 0.82 }}>{figureLabel}</T>}
            <T size={18} bold color={theme.onHero} style={{ fontVariant: ["tabular-nums"] }} numberOfLines={1}>{figure}</T>
          </View>
        )}
        {!!note && <T size={12} color={theme.gold}>{note}</T>}
      </Pressable>
    </Animated.View>
  );
}
