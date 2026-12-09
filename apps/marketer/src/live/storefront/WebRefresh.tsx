// Refresh in place on a computer (mouse, trackpad, keyboard). On a phone the list's own pull refreshes it (the kit's
// RefreshControl, natively and in the browser); a computer cannot pull, so the screens that refresh by pulling also show
// this button in their header there. Nothing on the phones' builds or on a touch screen in the browser.
//
// The journey: «تحديث» → the arrows turn while the screen refreshes (at least PULL_MIN_SPIN, so a quick answer still
// reads as done) → a check and «تم التحديث» fade in beside it for a moment (the result seen, where the phones would answer
// with a haptic), then the arrows come back. A refresh that failed never shows that check: a warning mark in the danger
// ink and «تعذّر التحديث» take its place for the same moment, beside the screen's own error and its retry. A refresh
// started another way (a reload on return) turns them too. Reduced motion: the arrows dim instead of turning and the
// note appears without moving.
import React, { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Check, CircleAlert, RefreshCw } from "lucide-react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { PULL_MIN_SPIN, coarsePointer } from "@naturecare/ui";
import { Txt } from "../../design/kit";
import { EASE_OUT, useReducedMotionSetting } from "../../design/motion";
import { space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { IconButton } from "./controls";

const DONE_MS = 1600;

type Props = {
  refreshing: boolean;
  onRefresh: () => void;
  /** The screen shows its own «تم التحديث» (the orders list): the button only turns. */
  quiet?: boolean;
  /** On the hero's dark background. */
  dark?: boolean;
  /** In a slim row of 40dp controls (the notification centre's filters): 40dp with a 4dp slop (IconButton `slim`). */
  slim?: boolean;
  /** The screen's refresh ended in an error (its banner shows it): the end is a warning, never the success check. */
  failed?: boolean;
};

/** Whether the screens show it: the browser with a fine pointer (a computer). */
export function showsWebRefresh() {
  return Platform.OS === "web" && !coarsePointer();
}

export function WebRefreshButton(props: Props) {
  if (!showsWebRefresh()) return null;
  return <RefreshButton {...props} />;
}

/** The button alone on a row at the top of a page whose header has no room of its own (invest, NatureCare Plus, ads):
 *  at the row's end (RTL: on the left), with its note inward. Nothing where the button does not show. */
export function WebRefreshBar(props: Props) {
  if (!showsWebRefresh()) return null;
  return <View style={styles.bar} testID="web-refresh-bar"><RefreshButton {...props} /></View>;
}

function RefreshButton({ refreshing, onRefresh, quiet, dark, slim, failed = false }: Props) {
  const color = usePalette();
  const reduced = useReducedMotionSetting();
  const [phase, setPhase] = useState<"idle" | "turning" | "done" | "failed">("idle");
  const startedAt = useRef(0);
  // Read when the spin ends, not when it started: the screen's error lands with (or just before) the end of its refresh.
  const failedNow = useRef(failed);
  useEffect(() => { failedNow.current = failed; }, [failed]);
  const turning = phase === "turning" || refreshing;
  // A refresh this button did not start (a reload on return, a pull on a touch laptop) turns the arrows too, quietly.
  useEffect(() => {
    // The spin's start time is taken here, not during render, and the phase then runs on its own timers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (refreshing && phase === "idle") { startedAt.current = Date.now(); setPhase("turning"); }
  }, [refreshing, phase]);
  // The end: after the screen's refresh and at least PULL_MIN_SPIN, the check (or the warning); then back to the arrows.
  useEffect(() => {
    if (phase === "turning" && !refreshing) {
      const timer = setTimeout(() => setPhase(failedNow.current ? "failed" : "done"), Math.max(0, startedAt.current + PULL_MIN_SPIN - Date.now()));
      return () => clearTimeout(timer);
    }
    if (phase === "done" || phase === "failed") {
      const timer = setTimeout(() => setPhase("idle"), DONE_MS);
      return () => clearTimeout(timer);
    }
  }, [phase, refreshing]);

  const turn = useSharedValue(0);
  useEffect(() => {
    if (turning && !reduced) {
      turn.set(0);
      turn.set(withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1, false));
    } else {
      cancelAnimation(turn);
      turn.set(withTiming(turning ? turn.get() : Math.ceil(turn.get()), { duration: reduced ? 0 : 180, easing: EASE_OUT }));
    }
  }, [turning, reduced, turn]);
  const arrows = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 360}deg` }] }));
  const note = useSharedValue(0);
  const ended = phase === "done" || phase === "failed";
  useEffect(() => {
    note.set(withTiming(ended ? 1 : 0, { duration: reduced ? 0 : ended ? 200 : 160, easing: EASE_OUT }));
  }, [ended, reduced, note]);
  const noteStyle = useAnimatedStyle(() => ({ opacity: note.get(), transform: [{ translateX: reduced ? 0 : (note.get() - 1) * 6 }] }));

  const label = turning ? "جارٍ التحديث" : phase === "failed" ? "تعذّر التحديث، إعادة المحاولة" : "تحديث";
  return (
    <View style={styles.row}>
      <IconButton icon={RefreshCw} label={label} dark={dark} slim={slim} disabled={turning}
        onPress={() => { if (turning) return; startedAt.current = Date.now(); setPhase("turning"); onRefresh(); }}
        visual={({ ink: shown }) => phase === "done"
          ? <Check size={20} strokeWidth={2.2} color={dark ? color.onHero : color.brand} aria-hidden />
          : phase === "failed" ? <CircleAlert size={20} strokeWidth={2} color={dark ? color.onHero : color.danger} aria-hidden />
          : <Animated.View style={[arrows, turning && reduced && styles.dim]}><RefreshCw size={20} strokeWidth={1.8} color={shown} aria-hidden /></Animated.View>} />
      {!quiet && <Animated.View pointerEvents="none" style={[styles.note, noteStyle]} accessibilityLiveRegion="polite" aria-live="polite">
        <Txt kind="caption" tone={dark ? "onBrand" : phase === "failed" ? "danger" : "brand"} numberOfLines={1} style={styles.bold}>
          {phase === "done" ? "تم التحديث" : phase === "failed" ? "تعذّر التحديث" : ""}</Txt>
      </Animated.View>}
    </View>
  );
}

const styles = StyleSheet.create({
  // The note sits on the start side of the button (RTL: to its right), away from the screen's edge, and comes out of it.
  row: { flexDirection: "row", alignItems: "center", gap: space.xs },
  note: { minWidth: 0 },
  bar: { flexDirection: "row", justifyContent: "flex-start" },
  bold: { fontFamily: "ArabicBold" },
  dim: { opacity: 0.5 },
});
