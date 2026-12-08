// A light section that opens and closes (development plan §8, the fourth reel: «فتح القسم القابل للطي»): a title row
// with a chevron that turns 180°, the body sliding open under it while the rows below glide down. First used for «عن
// المنتج»، «طريقة الاستخدام» and «المكوّنات» on the product page (owner's brief, 7 December 2026). A closed section may
// show a short preview (the first lines of the description), so it never looks empty. The screen reader hears the
// title as a button with its state (expanded or collapsed).
//
// Reanimated layout animations, so it is imported from its own path (`@naturecare/ui/src/Disclosure`). Reduced motion:
// the body appears at once and the chevron flips without turning.
import React, { type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { Easing, FadeIn, FadeOut, LinearTransition, ReduceMotion, useAnimatedStyle, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { useReduceMotion, useUITheme } from "./theme";
import { rtlRow, T, touch } from "./internal";

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

export type DisclosureProps = {
  title: string;
  open: boolean;
  onToggle: () => void;
  /** Shown under the title while closed (two lines at most). */
  preview?: string;
  children: ReactNode;
  testID?: string;
};

export function Disclosure({ title, open, onToggle, preview, children, testID }: DisclosureProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const turn = useAnimatedStyle(() => ({
    transform: [{ rotate: withTiming(open ? "180deg" : "0deg", { duration: reduced ? 0 : 220, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }) }],
  }), [open, reduced]);
  const layout = reduced ? undefined : LinearTransition.duration(240).easing(EASE_OUT).reduceMotion(ReduceMotion.System);
  return (
    <Animated.View layout={layout} style={[styles.section, { borderColor: theme.line }]} testID={testID}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open}
        accessibilityLabel={title} accessibilityHint={open ? "يطوي القسم" : "يفتح القسم"}
        style={({ pressed }) => [styles.head, pressed && styles.pressed]}>
        <T size={16} bold style={styles.title} accessibilityRole="header">{title}</T>
        <Animated.View style={turn} accessible={false}>
          <Svg width={20} height={20} viewBox="0 0 24 24"><Path d="M6 9 L12 15 L18 9" stroke={theme.brand} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
        </Animated.View>
      </Pressable>
      {!open && !!preview && <T size={14} color={theme.inkSoft} numberOfLines={2} accessible={false} importantForAccessibility="no">{preview}</T>}
      {open && (
        <Animated.View entering={reduced ? undefined : FadeIn.duration(220).easing(EASE_OUT).reduceMotion(ReduceMotion.System)}
          exiting={reduced ? undefined : FadeOut.duration(140).reduceMotion(ReduceMotion.System)} style={styles.body}>
          {children}
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  section: { borderTopWidth: StyleSheet.hairlineWidth, paddingBottom: 6 },
  head: { ...rtlRow, minHeight: touch + 4, gap: 8 },
  title: { flex: 1 },
  pressed: { opacity: 0.7 },
  body: { paddingBottom: 6 },
});

/** Keeps a section's body in a View (a plain helper for several paragraphs). */
export function DisclosureBody({ children }: { children: ReactNode }) {
  return <View style={{ gap: 6 }}>{children}</View>;
}
