// The count badge of the bag and the bell in the animated family (same size, type and motion for both). The text is the
// real count at every moment; only the badge's scale moves: it appears, pulses for something added, ticks for something
// taken away, and shrinks away at zero. Under reduced motion it changes in place.
import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { usePalette, useThemeName } from "../Theme";
import { accentInk } from "../palettes";
import { font } from "../tokens";
import { badgeText, badgeWidth } from "./badge";
import { iconAmplitude, iconTiming } from "./tokens";
import { ease, halt, later, sequence, weigh } from "./parts";
import { useIconMotion } from "./runtime";
import { useIconTimers } from "./timers";

export type BadgeBeat = { kind: "pulse" | "tick"; seq: number; delay?: number };

export function IconBadge({ count, tone, beat, entrance, style, testID }: {
  count: number;
  /** brand for the bag, danger for unread notifications (the classic colours), gold on the catalogue's brand bar. */
  tone: "brand" | "danger" | "gold";
  /** The latest beat to play (a new seq plays it once). */
  beat?: BadgeBeat;
  /** Its icon's entrance (a new seq): the badge appears with it after `delay`. Otherwise it is simply there. */
  entrance?: { seq: number; delay: number };
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const palette = usePalette();
  const onGold = accentInk(useThemeName());
  const { reduced, active } = useIconMotion();
  const timers = useIconTimers();
  const text = badgeText(count);
  // The last text stays while the badge shrinks away at zero, so it never flashes empty.
  const [previous, setPrevious] = useState(text);
  const [leaving, setLeaving] = useState("");
  if (previous !== text) {
    setPrevious(text);
    // Under reduced motion (or in the background) it simply goes.
    setLeaving(text || reduced || !active ? "" : previous);
  }
  const shown = text || leaving;
  const scale = useSharedValue(text ? 1 : 0.4);
  const opacity = useSharedValue(text ? 1 : 0);
  const had = useRef(!!text);
  const appear = (delay: number) => {
    if (reduced || !active) { scale.set(1); opacity.set(1); return; }
    halt(scale, opacity);
    scale.set(0.6);
    opacity.set(0);
    scale.set(later(delay, weigh(1)));
    opacity.set(later(delay, ease(1, 160)));
  };
  useEffect(() => {
    timers.clear();
    if (text) {
      if (!had.current) { had.current = true; appear(0); }
      return;
    }
    if (!had.current) return;
    had.current = false;
    if (reduced || !active) { opacity.set(0); scale.set(0.4); return; }
    scale.set(ease(0.4, iconTiming.stateShort));
    opacity.set(ease(0, iconTiming.stateShort));
    timers.after(iconTiming.stateShort + 20, () => setLeaving(""));
    // Only the text decides; appear() reads the current motion settings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  useEffect(() => {
    if (!entrance?.seq || !text) return;
    // On a busy phone the text brings the badge in a few frames before its icon's entrance: one already partly on
    // screen finishes coming in (starting over would dip it back to nothing). Read once per entrance, not per frame.
    if (!reduced && active) {
      const part = opacity.get();
      if (part > 0 && part < 1) return;
    }
    appear(entrance.delay);
    // Only a new entrance plays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entrance?.seq]);
  useEffect(() => {
    if (!beat?.seq || !text || reduced || !active) return;
    const peak = beat.kind === "pulse" ? iconAmplitude.badgePulse : 0.9;
    halt(scale);
    scale.set(later(beat.delay ?? 0, sequence(ease(peak, beat.kind === "pulse" ? 110 : 90), ease(1, beat.kind === "pulse" ? 170 : 140))));
    // Only a new beat plays; a count change alone is shown by the text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat?.seq]);
  useEffect(() => {
    if (active) return;
    halt(scale, opacity);
    scale.set(text ? 1 : 0.4);
    opacity.set(text ? 1 : 0);
  }, [active, text, scale, opacity]);
  const motion = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ scale: scale.get() }] }));
  if (!shown) return null;
  const background = tone === "danger" ? palette.danger : tone === "gold" ? palette.gold : palette.brand;
  const ink = tone === "danger" ? palette.surface : tone === "gold" ? onGold : palette.onBrand;
  return (
    <Animated.View testID={testID} pointerEvents="none" accessible={false} aria-hidden
      style={[styles.badge, { minWidth: badgeWidth(shown), backgroundColor: background }, style, motion]}>
      <Text maxFontSizeMultiplier={1} style={[styles.text, { color: ink }]}>{shown}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  badge: { height: 20, paddingHorizontal: 4, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  text: { fontFamily: font.bold, fontSize: 11, lineHeight: 17, textAlign: "center", writingDirection: "ltr", includeFontPadding: false },
});
