// Slide to confirm, right to left: the thumb starts on the right and travels left. It arrives with one nudge towards
// the end and a chevron train running ahead of it (once). Grabbed, it lifts with a soft halo; dragged, it follows the
// finger one to one while a liquid fill grows from the start to its centre and wipes the label (the letters under the
// fill turn to the on-brand ink), its chevron turns into a paper plane past 70%, light ticks mark a third and two
// thirds, and it resists past either end. Armed (82%, or a fast fling past 60%), the dock at the end lights up and the
// label says to let go. Let go short of it and it springs back; let go armed and it snaps into the dock, the plane
// launches and a sheen sweeps the filled track while the parent sends. Success draws a check in the thumb; a failure
// brings the thumb home with a short shake and says so for a moment. Reduced motion keeps the drag one to one and
// drops the decoration (no nudge, pop, flight, sheen or shake). The rules live in slide.ts.
//
// Accessibility: one button («إرسال طلب القبض» in the pickup) that TalkBack double-taps (the activate action) and a
// keyboard confirms with Enter or Space; the slide itself is the gesture for sighted touch users.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, Platform, StyleSheet, View, type GestureResponderEvent, type PanResponderGestureState, type PointerEvent, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path } from "react-native-svg";
import { withAlpha } from "./color";
import type { HapticHandler } from "./haptics";
import { T } from "./internal";
import { duration, ease, native } from "./motion";
import { crossedTicks, slideOffset, slidePhase, slideProgress, slideRelease, slideRules } from "./slide";
import { StateGlyph } from "./StateGlyph";
import { useReduceMotion, useUITheme } from "./theme";

const THUMB = 48;
const INSET = 4;
const HEIGHT = THUMB + INSET * 2;
const FAILED_MS = 2500;
// If the parent does not start sending soon after a confirm (it refused), the thumb goes home without a fuss.
const NO_START_MS = 900;

type Mode = "idle" | "armed" | "launch" | "busy" | "done" | "failed";

export type SlideToConfirmProps = {
  label: string;
  armedLabel?: string;
  busyLabel?: string;
  doneLabel?: string;
  failedLabel?: string;
  /** What the button is called for TalkBack and keyboards. */
  accessibilityLabel: string;
  accessibilityHint?: string;
  disabled?: boolean;
  /** The parent is sending. */
  busy?: boolean;
  /** The parent finished successfully (busy ended with success). */
  done?: boolean;
  onConfirm: () => void;
  onHaptic?: HapticHandler;
  testID?: string;
  thumbTestID?: string;
  /** Outer style (the app's elevation token when the slide floats). */
  style?: StyleProp<ViewStyle>;
};

export function SlideToConfirm({ label, armedLabel = "أفلتي للإرسال", busyLabel = "جارٍ إرسال الطلب…", doneLabel = "أُرسل الطلب",
  failedLabel = "تعذّر الإرسال، اسحبي مرة أخرى", accessibilityLabel, accessibilityHint, disabled = false, busy = false, done = false,
  onConfirm, onHaptic, testID, thumbTestID, style }: SlideToConfirmProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const fillColor = theme.brandFill ?? theme.brand;
  const [width, setWidth] = useState(0);
  const travel = Math.max(0, width - THUMB - INSET * 2);
  const [mode, setMode] = useState<Mode>(done ? "done" : busy ? "busy" : "idle");
  const modeRef = useRef(mode);
  const show = useCallback((next: Mode) => { modeRef.current = next; setMode(next); }, []);
  const interactive = !disabled && !busy && !done && travel > 30 && (mode === "idle" || mode === "armed" || mode === "failed");

  // Live values. offset: the thumb's translateX (0 at rest, −travel in the dock).
  const offset = useRef(new Animated.Value(done || busy ? -1 : 0)).current;
  const live = useRef(0);
  useEffect(() => { const id = offset.addListener(({ value }) => { live.current = value; }); return () => offset.removeListener(id); }, [offset]);
  const lift = useRef(new Animated.Value(1)).current;
  const halo = useRef(new Animated.Value(0)).current;
  const dock = useRef(new Animated.Value(done || busy ? 1 : 0)).current;
  const train = useRef(new Animated.Value(0)).current;
  const launch = useRef(new Animated.Value(0)).current;
  const sheen = useRef(new Animated.Value(0)).current;

  // Keep the thumb docked when the track is laid out (or resized) while sending or done.
  useEffect(() => { if (travel && (modeRef.current === "busy" || modeRef.current === "done" || modeRef.current === "launch")) offset.setValue(-travel); }, [travel, offset]);

  const springHome = useCallback((velocity = 0, then?: () => void) => {
    if (reduced) {
      Animated.timing(offset, { toValue: 0, duration: duration.press, easing: ease.out, useNativeDriver: native }).start(() => then?.());
      return;
    }
    // A soft overshoot: the release carried force.
    Animated.spring(offset, { toValue: 0, velocity: velocity * 1000, stiffness: 280, damping: 22, mass: 1, useNativeDriver: native }).start(() => then?.());
  }, [offset, reduced]);

  // ---- Arrival: one nudge towards the end with a chevron train ahead of it, once, the first time it can be used. ----
  const introduced = useRef(false);
  useEffect(() => {
    if (introduced.current || disabled || busy || done || !travel) return;
    introduced.current = true;
    if (reduced) return;
    const timer = setTimeout(() => {
      if (modeRef.current !== "idle") return;
      train.setValue(0);
      Animated.parallel([
        Animated.timing(train, { toValue: 1, duration: 760, easing: ease.inOut, useNativeDriver: native }),
        Animated.sequence([
          Animated.timing(offset, { toValue: -14, duration: 240, easing: ease.out, useNativeDriver: native }),
          Animated.spring(offset, { toValue: 0, stiffness: 220, damping: 16, mass: 1, useNativeDriver: native }),
        ]),
      ]).start();
    }, 420);
    return () => clearTimeout(timer);
  }, [disabled, busy, done, travel, reduced, offset, train]);

  // ---- The gesture ----
  const start = useRef(0);
  const armed = useRef(false);
  const lastProgress = useRef(0);
  const noStart = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const failTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { clearTimeout(noStart.current); clearTimeout(failTimer.current); }, []);

  const settleTouch = useCallback(() => {
    if (reduced) { lift.setValue(1); halo.setValue(0); return; }
    Animated.parallel([
      Animated.timing(lift, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }),
      Animated.timing(halo, { toValue: 0, duration: duration.feedback, easing: ease.out, useNativeDriver: native }),
    ]).start();
  }, [lift, halo, reduced]);

  const lightDock = useCallback((on: boolean) => {
    if (reduced) { dock.setValue(on ? 1 : 0); return; }
    Animated.timing(dock, { toValue: on ? 1 : 0, duration: on ? duration.feedback : duration.press, easing: ease.out, useNativeDriver: native }).start();
  }, [dock, reduced]);

  /** Into the dock, the plane takes off, and the parent is asked to send. */
  const commit = useCallback((animate: boolean) => {
    clearTimeout(failTimer.current);
    show("launch");
    armed.current = false;
    lightDock(true);
    onHaptic?.("heavy");
    onConfirm();
    if (reduced || !animate) { offset.setValue(-travel); launch.setValue(1); }
    else {
      Animated.timing(offset, { toValue: -travel, duration: 140, easing: ease.out, useNativeDriver: native }).start();
      launch.setValue(0);
      Animated.timing(launch, { toValue: 1, duration: duration.enter, delay: 80, easing: ease.out, useNativeDriver: native }).start();
    }
    clearTimeout(noStart.current);
    noStart.current = setTimeout(() => {
      if (modeRef.current !== "launch") return;
      // The parent did not start (it refused): home again, quietly.
      lightDock(false);
      launch.setValue(0);
      springHome(0, () => { if (modeRef.current === "launch") show("idle"); });
    }, NO_START_MS);
  }, [launch, lightDock, offset, onConfirm, onHaptic, reduced, show, springHome, travel]);
  // A keyboard or TalkBack confirm: the thumb glides into the dock as if it were slid.
  const confirmDirect = useCallback(() => { if (interactive) commit(true); }, [commit, interactive]);

  const handlers = useRef({
    grant: () => {},
    move: (_dx: number) => {},
    release: (_g: PanResponderGestureState) => {},
    cancel: () => {},
  });
  handlers.current.grant = () => {
    offset.stopAnimation();
    train.stopAnimation();
    train.setValue(1);
    clearTimeout(failTimer.current);
    if (modeRef.current === "failed") show("idle");
    start.current = Math.min(0, live.current);
    armed.current = false;
    lastProgress.current = slideProgress(start.current, travel);
    onHaptic?.("selection");
    if (reduced) { halo.setValue(1); return; }
    Animated.parallel([
      Animated.timing(lift, { toValue: 1.08, duration: duration.press, easing: ease.out, useNativeDriver: native }),
      Animated.timing(halo, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }),
    ]).start();
  };
  handlers.current.move = (dx: number) => {
    const next = slideOffset(start.current + dx, travel);
    offset.setValue(next);
    const progress = slideProgress(next, travel);
    if (crossedTicks(lastProgress.current, progress).length && !armed.current) onHaptic?.("light");
    lastProgress.current = progress;
    const phase = slidePhase(progress, armed.current);
    if (phase === "armed" && !armed.current) {
      armed.current = true;
      onHaptic?.("medium");
      show("armed");
      lightDock(true);
      if (!reduced) Animated.sequence([
        Animated.timing(lift, { toValue: 1.16, duration: 90, easing: ease.out, useNativeDriver: native }),
        Animated.timing(lift, { toValue: 1.08, duration: 140, easing: ease.inOut, useNativeDriver: native }),
      ]).start();
    } else if (phase === "idle" && armed.current) {
      armed.current = false;
      onHaptic?.("soft");
      show("idle");
      lightDock(false);
    }
  };
  handlers.current.release = (gesture) => {
    settleTouch();
    const progress = slideProgress(slideOffset(start.current + gesture.dx, travel), travel);
    if (slideRelease({ progress, velocity: -gesture.vx }) === "send") { commit(true); return; }
    if (armed.current) { armed.current = false; show("idle"); lightDock(false); }
    // The spring leaves at the speed the finger did (vx > 0 is back towards the start, where the thumb is going).
    springHome(gesture.vx);
  };
  handlers.current.cancel = () => {
    settleTouch();
    if (armed.current) { armed.current = false; show("idle"); lightDock(false); }
    springHome(0);
  };
  const interactiveRef = useRef(interactive);
  interactiveRef.current = interactive;
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => interactiveRef.current,
    onMoveShouldSetPanResponder: (_: GestureResponderEvent, g: PanResponderGestureState) => interactiveRef.current && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => handlers.current.grant(),
    onPanResponderMove: (_: GestureResponderEvent, g: PanResponderGestureState) => handlers.current.move(g.dx),
    onPanResponderRelease: (_: GestureResponderEvent, g: PanResponderGestureState) => handlers.current.release(g),
    onPanResponderTerminate: () => handlers.current.cancel(),
  }), []);

  // ---- Sending, and how it ends ----
  const sheenRun = useRef<Animated.CompositeAnimation | null>(null);
  const wasBusy = useRef(busy);
  useEffect(() => {
    const before = wasBusy.current;
    wasBusy.current = busy;
    if (busy) {
      clearTimeout(noStart.current);
      clearTimeout(failTimer.current);
      if (modeRef.current !== "launch") {
        // Sending started without a slide (a keyboard or TalkBack confirm, or a retry): glide into the dock.
        lightDock(true);
        if (reduced) offset.setValue(-travel);
        else Animated.timing(offset, { toValue: -travel, duration: 230, easing: ease.out, useNativeDriver: native }).start();
        launch.setValue(1);
      }
      show("busy");
      if (!reduced) {
        sheen.setValue(0);
        sheenRun.current = Animated.loop(Animated.timing(sheen, { toValue: 1, duration: 1300, easing: (t) => t, useNativeDriver: native }));
        sheenRun.current.start();
      }
      return;
    }
    sheenRun.current?.stop();
    sheenRun.current = null;
    if (done) {
      offset.setValue(-travel);
      dock.setValue(1);
      if (modeRef.current !== "done") onHaptic?.("success");
      show("done");
      return;
    }
    if (!before) return;
    // Sending ended without success: home with a short shake, and a moment to say so.
    onHaptic?.("error");
    show("failed");
    lightDock(false);
    launch.setValue(0);
    springHome(0, () => {
      if (reduced) return;
      Animated.sequence([-8, 7, -4, 0].map((x) => Animated.timing(offset, { toValue: x, duration: 55, easing: ease.inOut, useNativeDriver: native }))).start();
    });
    clearTimeout(failTimer.current);
    failTimer.current = setTimeout(() => { if (modeRef.current === "failed") show("idle"); }, FAILED_MS);
    // Only the parent's busy and done drive this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, done]);

  // ---- Derived motion ----
  const span = Math.max(1, travel);
  const centre = width - INSET - THUMB / 2;
  const derived = useMemo(() => {
    // Progress stops (0 → 1 along the travel) mapped onto the offset, which runs from 0 down to −travel.
    const along = (stops: number[], values: number[]) => offset.interpolate({
      inputRange: stops.map((p) => -p * span).reverse(), outputRange: [...values].reverse(), extrapolate: "clamp" });
    const alongDeg = (stops: number[], values: number[]) => offset.interpolate({
      inputRange: stops.map((p) => -p * span).reverse(), outputRange: values.map((v) => `${v}deg`).reverse(), extrapolate: "clamp" });
    const m = slideRules.morph;
    const edge = Animated.add(offset, centre);
    return {
      edge,
      unedge: Animated.multiply(edge, -1),
      // At rest the fill would show as a thin crescent where the track's round end is wider than the thumb: it pours
      // in over the first 12dp of the slide instead.
      fillOpacity: offset.interpolate({ inputRange: [-12, 0], outputRange: [1, 0], extrapolate: "clamp" }),
      chevron: along([0, m - 0.1, m + 0.02], [1, 1, 0]),
      chevronTurn: alongDeg([m - 0.1, m + 0.02], [0, -40]),
      plane: Animated.multiply(along([m - 0.04, m + 0.08], [0, 1]), launch.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })),
      planeTurn: alongDeg([m - 0.04, m + 0.08], [30, 0]),
      planeScale: along([m - 0.04, m + 0.08], [0.6, 1]),
      flightX: launch.interpolate({ inputRange: [0, 1], outputRange: [0, -30] }),
      flightY: launch.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }),
      flightTurn: launch.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-14deg"] }),
      haloScale: halo.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.45] }),
      haloOpacity: halo.interpolate({ inputRange: [0, 1], outputRange: [0, 0.22] }),
      dockScale: dock.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }),
      dockOpacity: dock.interpolate({ inputRange: [0, 1], outputRange: [0.28, 1] }),
      sheenX: sheen.interpolate({ inputRange: [0, 1], outputRange: [width, -96] }),
      trainX: train.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }),
      trainDot: [0, 1, 2].map((index) => train.interpolate({
        inputRange: [0, index * 0.16 + 0.05, index * 0.16 + 0.3, index * 0.16 + 0.6, 1], outputRange: [0, 0, 1, 0, 0], extrapolate: "clamp" })),
    };
  }, [offset, span, centre, launch, halo, dock, sheen, train, width]);

  const text = { idle: label, armed: armedLabel, launch: busyLabel, busy: busyLabel, done: doneLabel, failed: failedLabel }[mode];
  const status = mode === "idle" || mode === "armed" ? undefined : text;
  const holdWebPointer = (event: PointerEvent) => {
    if (!interactive || event.nativeEvent.button !== 0) return;
    (event.currentTarget as unknown as Element).setPointerCapture?.(event.nativeEvent.pointerId);
  };
  const webKeys = Platform.OS === "web" ? {
    onKeyDown: (event: { nativeEvent: { key: string }; preventDefault?: () => void }) => {
      if (event.nativeEvent.key !== "Enter" && event.nativeEvent.key !== " ") return;
      event.preventDefault?.();
      confirmDirect();
    },
  } : {};
  const labelBox = (color: string) => (
    <View pointerEvents="none" style={[styles.labelBox, { width: width || undefined }]}>
      <T size={13} bold center color={color} numberOfLines={2}>{text}</T>
    </View>
  );
  return (
    <View testID={testID} accessible focusable={!disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint} accessibilityState={{ disabled: disabled || busy || done, busy }}
      accessibilityValue={status ? { text: status } : undefined} accessibilityLiveRegion="polite"
      accessibilityActions={[{ name: "activate" }]} onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === "activate") confirmDirect(); }}
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      {...webKeys}
      style={[styles.track, { backgroundColor: theme.brandSoft }, style, disabled && !busy && !done && styles.disabled]}>
      <View pointerEvents="none" style={styles.clip}>
        {!!width && <Animated.View style={[styles.fill, { width, backgroundColor: fillColor, opacity: derived.fillOpacity, transform: [{ translateX: derived.edge }] }]} />}
        {(mode === "busy" || mode === "launch") && !reduced && !!width && (
          <Animated.View style={[styles.sheen, { transform: [{ translateX: derived.sheenX }] }]}>
            <LinearGradient colors={[withAlpha(theme.onBrand, 0), withAlpha(theme.onBrand, 0.3), withAlpha(theme.onBrand, 0)]}
              start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
        )}
        {labelBox(theme.brand)}
        {/* The same label in the on-brand ink, clipped to the fill: the letters the fill has passed change colour. */}
        {!!width && <Animated.View style={[styles.wipe, { width, transform: [{ translateX: derived.edge }] }]}>
          <Animated.View style={{ width, transform: [{ translateX: derived.unedge }] }}>{labelBox(theme.onBrand)}</Animated.View>
        </Animated.View>}
      </View>
      {/* The chevron train runs ahead of the thumb once, on arrival. */}
      <Animated.View pointerEvents="none" style={[styles.train, { transform: [{ translateX: derived.trainX }] }]}>
        {derived.trainDot.map((opacity, index) => (
          <Animated.View key={index} style={{ opacity }}><Chevron size={14} color={theme.brand} /></Animated.View>
        ))}
      </Animated.View>
      {/* The dock: a ring at the end that lights up when letting go would send. */}
      <Animated.View pointerEvents="none" style={[styles.dock, { borderColor: theme.gold, opacity: derived.dockOpacity, transform: [{ scale: derived.dockScale }] }]} />
      <Animated.View {...responder.panHandlers} testID={thumbTestID} onPointerDown={Platform.OS === "web" ? holdWebPointer : undefined}
        style={[styles.thumbHost, { transform: [{ translateX: offset }] }]}>
        <Animated.View pointerEvents="none" style={[styles.halo, { backgroundColor: fillColor, opacity: derived.haloOpacity, transform: [{ scale: derived.haloScale }] }]} />
        <Animated.View style={[styles.thumb, { backgroundColor: fillColor, transform: [{ scale: lift }] }]}>
          {mode === "done" ? <StateGlyph meaning="done" size={28} color={theme.onBrand} play={!reduced} />
            : mode === "busy" ? null
              : <>
                <Animated.View style={[styles.glyph, { opacity: derived.chevron, transform: [{ rotate: derived.chevronTurn }] }]}><Chevron size={24} color={theme.onBrand} /></Animated.View>
                <Animated.View style={[styles.glyph, { opacity: derived.plane, transform: [{ translateX: derived.flightX }, { translateY: derived.flightY }, { rotate: derived.flightTurn }, { rotate: derived.planeTurn }, { scale: derived.planeScale }] }]}>
                  <Plane size={22} color={theme.onBrand} />
                </Animated.View>
              </>}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** Points left: in right-to-left, the way forward. */
function Chevron({ size, color }: { size: number; color: string }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}><Path d="M15 5 L8 12 L15 19" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>;
}

/** A paper plane heading up and to the left (forward in right-to-left). */
function Plane({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path d="M3 3 L21 10.5 L13.5 13.5 L10.5 21 Z M3 3 L13.5 13.5" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  track: { height: HEIGHT, borderRadius: HEIGHT / 2, justifyContent: "center" },
  clip: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: HEIGHT / 2, overflow: "hidden" },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: HEIGHT / 2 },
  sheen: { position: "absolute", top: 0, bottom: 0, left: 0, width: 96 },
  labelBox: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, justifyContent: "center", paddingHorizontal: THUMB + 12 },
  wipe: { position: "absolute", left: 0, top: 0, bottom: 0, overflow: "hidden" },
  train: { position: "absolute", right: INSET + THUMB + 6, top: 0, bottom: 0, flexDirection: "row", alignItems: "center", gap: 0 },
  dock: { position: "absolute", left: INSET - 3, top: INSET - 3, width: THUMB + 6, height: THUMB + 6, borderRadius: (THUMB + 6) / 2, borderWidth: 2 },
  thumbHost: { position: "absolute", right: INSET, top: INSET, width: THUMB, height: THUMB, alignItems: "center", justifyContent: "center" },
  halo: { position: "absolute", width: THUMB, height: THUMB, borderRadius: THUMB / 2 },
  thumb: { width: THUMB, height: THUMB, borderRadius: THUMB / 2, alignItems: "center", justifyContent: "center" },
  glyph: { position: "absolute", alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.55 },
});
