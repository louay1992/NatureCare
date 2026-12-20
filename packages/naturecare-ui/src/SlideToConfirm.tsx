// Slide to confirm, right to left: the thumb starts on the right and travels left. It arrives with one nudge towards
// the end and a chevron train running ahead of it (once). Grabbed, it lifts with a soft halo; dragged, it follows the
// finger one to one while a liquid fill grows from the start to its centre and wipes the label (the letters under the
// fill turn to the on-brand ink), its chevron turns into a paper plane past 70%, light ticks mark a third and two
// thirds, and it resists past either end. Armed (82%, or a fast fling past 60%), the dock at the end lights up and the
// label says to let go. Let go short of it and it springs back; let go armed and it snaps into the dock, the plane
// launches and a sheen sweeps the filled track while the parent sends. Success draws a check in the thumb; a failure
// of the send itself brings the thumb home with a short shake towards the end and says so for a moment. Reduced motion
// keeps the drag one to one and drops the decoration (no nudge, pop, flight, sheen or shake). The rules live in
// slide.ts.
//
// Without dragging (WCAG 2.5.7): a tap on the thumb glides it to the end and asks for a second tap, which sends within
// three seconds; otherwise it glides home. Accessibility: one button («إرسال طلب القبض» in the pickup) that TalkBack
// double-taps (the activate action) and a keyboard confirms with Enter or Space.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dragSurface } from "./webTouch";
import { Animated, PanResponder, Platform, StyleSheet, View, useWindowDimensions, type GestureResponderEvent, type PanResponderGestureState, type PointerEvent, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path } from "react-native-svg";
import { withAlpha } from "./color";
import type { HapticHandler } from "./haptics";
import { T } from "./internal";
import { duration, ease, native } from "./motion";
import { firedTicks, liftOffDx, slideGrab, slideOffset, slidePhase, slideProgress, slideRelease, slideRules, slideTap } from "./slide";
import { StateGlyph } from "./StateGlyph";
import { useReduceMotion, useUITheme } from "./theme";
import { SLIDE_HEIGHT, slideTrackHeight } from "./trackMath";

const THUMB = 48;
const INSET = 4;
// 56dp at the default text size; the track grows with the label's two lines at larger sizes (slideTrackHeight).
const HEIGHT = SLIDE_HEIGHT;
const FAILED_MS = 2500;
// If the parent does not start sending soon after a confirm (it refused), the thumb goes home without a fuss. A parent
// whose onConfirm returns a promise is waited for instead (a device check can take longer than this).
const NO_START_MS = 900;
// Where a tap leaves the thumb: past the arm line, short of the dock.
const PRIMED = 0.86;

type Mode = "idle" | "armed" | "primed" | "launch" | "busy" | "done" | "failed";
/** A let-go to decide: the finger's travel to where she lifted it, and its speed (px per ms, > 0 back towards the start). */
type LetGo = { dx: number; vx: number };

export type SlideToConfirmProps = {
  label: string;
  armedLabel?: string;
  /** After a tap: the second tap sends. */
  tappedLabel?: string;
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
  /** Asked to send. A returned promise settling while sending never started (the parent refused before it began)
   *  brings the thumb home quietly. */
  onConfirm: () => void | Promise<unknown>;
  onHaptic?: HapticHandler;
  testID?: string;
  thumbTestID?: string;
  /** Outer style (the app's elevation token when the slide floats). */
  style?: StyleProp<ViewStyle>;
};

export function SlideToConfirm({ label, armedLabel = "أفلتي للإرسال", tappedLabel = "اضغطي مرة أخرى للإرسال", busyLabel = "جارٍ إرسال الطلب…", doneLabel = "أُرسل الطلب",
  failedLabel = "تعذّر الإرسال، اسحبي مرة أخرى", accessibilityLabel, accessibilityHint, disabled = false, busy = false, done = false,
  onConfirm, onHaptic, testID, thumbTestID, style }: SlideToConfirmProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const fillColor = theme.brandFill ?? theme.brand;
  const [width, setWidth] = useState(0);
  // Tall enough for the label's two lines at her text size (the app's and the phone's), so a long label such as
  // «اسحبي لإعلان التحدّي وحجز الجائزة» keeps its top and bottom; the thumb, the dock and the train stay centred in it.
  const { fontScale } = useWindowDimensions();
  const height = slideTrackHeight(theme.textScale ?? 1, fontScale);
  const half = height / 2;
  const thumbTop = (height - THUMB) / 2;
  const travel = Math.max(0, width - THUMB - INSET * 2);
  const [mode, setMode] = useState<Mode>(done ? "done" : busy ? "busy" : "idle");
  const modeRef = useRef(mode);
  const show = useCallback((next: Mode) => { modeRef.current = next; setMode(next); }, []);
  const interactive = !disabled && !busy && !done && travel > 30 && (mode === "idle" || mode === "armed" || mode === "primed" || mode === "failed");

  // Live values. offset: the thumb's translateX (0 at rest, −travel in the dock).
  const offset = useRef(new Animated.Value(done || busy ? -1 : 0)).current;
  // The thumb's value lives on the native side from the start, so a drag (setValue) and the springs never hand it over
  // between drivers mid-gesture.
  useEffect(() => {
    Animated.timing(offset, { toValue: done || busy ? -1 : 0, duration: 0, useNativeDriver: native }).start();
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const lift = useRef(new Animated.Value(1)).current;
  const halo = useRef(new Animated.Value(0)).current;
  const dock = useRef(new Animated.Value(done || busy ? 1 : 0)).current;
  const train = useRef(new Animated.Value(0)).current;
  const launch = useRef(new Animated.Value(0)).current;
  const sheen = useRef(new Animated.Value(0)).current;

  // Keep the thumb docked when the track is laid out (or resized) while sending or done.
  useEffect(() => { if (travel && (modeRef.current === "busy" || modeRef.current === "done" || modeRef.current === "launch")) offset.setValue(-travel); }, [travel, offset]);

  // `then` runs only when it arrives: a grab that catches it on the way stops it, and nothing follows.
  const springHome = useCallback((velocity = 0, then?: () => void) => {
    if (reduced) {
      Animated.timing(offset, { toValue: 0, duration: duration.press, easing: ease.out, useNativeDriver: native }).start(({ finished }) => { if (finished) then?.(); });
      return;
    }
    // It leaves at the release's speed and settles without bouncing off the start.
    Animated.spring(offset, { toValue: 0, velocity: velocity * 1000, stiffness: 280, damping: 27, mass: 1, overshootClamping: true, useNativeDriver: native })
      .start(({ finished }) => { if (finished) then?.(); });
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
  // The grab is measured before the drag counts: a thumb caught mid-flight starts from where it is. A release that comes
  // before the measure waits for it (slideGrab), so it is never decided as if the thumb had not moved.
  const grab = useRef(slideGrab<LetGo>()).current;
  // The highest tick played in this drag: a wobble back and forth over a tick stays silent.
  const highestTick = useRef(0);
  // The furthest the finger has moved in this touch: under the tap slop it is a tap.
  const reach = useRef(0);
  // Primed by a tap: a second tap before this moment sends.
  const primedUntil = useRef<number | null>(null);
  const noStart = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const failTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { clearTimeout(noStart.current); clearTimeout(failTimer.current); clearTimeout(tapTimer.current); }, []);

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
    clearTimeout(tapTimer.current);
    primedUntil.current = null;
    show("launch");
    armed.current = false;
    lightDock(true);
    onHaptic?.("heavy");
    if (reduced || !animate) { offset.setValue(-travel); launch.setValue(1); }
    else {
      Animated.timing(offset, { toValue: -travel, duration: 140, easing: ease.out, useNativeDriver: native }).start();
      launch.setValue(0);
      Animated.timing(launch, { toValue: 1, duration: duration.enter, delay: 80, easing: ease.out, useNativeDriver: native }).start();
    }
    // The parent did not start sending (it refused, and says why itself): home again, quietly.
    const quietHome = () => {
      if (modeRef.current !== "launch") return;
      show("idle");
      lightDock(false);
      launch.setValue(0);
      springHome(0);
    };
    clearTimeout(noStart.current);
    const asked = onConfirm() as Promise<unknown> | undefined;
    if (asked && typeof asked.then === "function") asked.then(quietHome, quietHome);
    else noStart.current = setTimeout(quietHome, NO_START_MS);
  }, [launch, lightDock, offset, onConfirm, onHaptic, reduced, show, springHome, travel]);
  // A keyboard or TalkBack confirm: the thumb glides into the dock as if it were slid.
  const confirmDirect = useCallback(() => { if (interactive) commit(true); }, [commit, interactive]);

  /** A tap without a drag: the thumb glides past the arm line and waits for a second tap. */
  const prime = useCallback(() => {
    primedUntil.current = Date.now() + slideRules.tapWindow;
    armed.current = false;
    show("primed");
    lightDock(true);
    onHaptic?.("medium");
    const to = -Math.round(travel * PRIMED);
    if (reduced) offset.setValue(to);
    else Animated.timing(offset, { toValue: to, duration: duration.enter, easing: ease.out, useNativeDriver: native }).start();
    clearTimeout(tapTimer.current);
    tapTimer.current = setTimeout(() => {
      if (modeRef.current !== "primed") return;
      primedUntil.current = null;
      show("idle");
      lightDock(false);
      springHome(0);
    }, slideRules.tapWindow);
  }, [lightDock, offset, onHaptic, reduced, show, springHome, travel]);
  const handlers = useRef({
    grant: () => {},
    move: (_dx: number) => {},
    release: (_e: GestureResponderEvent, _g: PanResponderGestureState) => {},
    decide: (_l: LetGo) => {},
    cancel: () => {},
  });
  handlers.current.grant = () => {
    train.stopAnimation();
    train.setValue(1);
    clearTimeout(failTimer.current);
    clearTimeout(tapTimer.current);
    if (modeRef.current === "failed") show("idle");
    const primed = modeRef.current === "primed";
    reach.current = 0;
    const id = grab.grab();
    // Caught wherever it is (mid-spring, mid-glide): the drag starts from the value the animation stopped at.
    offset.stopAnimation((value) => {
      if (!grab.isCurrent(id)) return;
      start.current = Math.min(0, value);
      // A primed thumb already sits past the arm line.
      armed.current = primed;
      highestTick.current = slideProgress(start.current, travel);
      // She let go before the thumb's position came back: decide now, from where it was and where she lifted.
      const late = grab.measured(id);
      if (late) handlers.current.decide(late);
    });
    if (reduced) { halo.setValue(1); return; }
    Animated.parallel([
      Animated.timing(lift, { toValue: 1.08, duration: duration.press, easing: ease.out, useNativeDriver: native }),
      Animated.timing(halo, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }),
    ]).start();
  };
  handlers.current.move = (dx: number) => {
    reach.current = Math.max(reach.current, Math.abs(dx));
    if (!grab.ready) return;
    const next = slideOffset(start.current + dx, travel);
    offset.setValue(next);
    const progress = slideProgress(next, travel);
    const ticks = firedTicks(highestTick.current, progress);
    highestTick.current = ticks.highest;
    if (ticks.play.length && !armed.current) onHaptic?.("light");
    // A primed thumb being dragged: letting go now decides, as in any drag.
    if (modeRef.current === "primed" && reach.current >= slideRules.tapSlop) { primedUntil.current = null; show(armed.current ? "armed" : "idle"); }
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
  handlers.current.release = (event, gesture) => {
    settleTouch();
    highestTick.current = 0;
    // Where she lifted the finger, not the last move handled: on a busy phone that move can lag well behind.
    const dx = liftOffDx(gesture.dx, event?.nativeEvent?.pageX, gesture.x0);
    if (Math.max(reach.current, Math.abs(gesture.dx), Math.abs(dx)) < slideRules.tapSlop) {
      grab.drop();
      // A tap: the first primes, a second one in time sends.
      if (slideTap(primedUntil.current, Date.now()) === "send") commit(true);
      else prime();
      return;
    }
    primedUntil.current = null;
    const now = grab.letGo({ dx, vx: gesture.vx });
    if (now) handlers.current.decide(now);
  };
  handlers.current.decide = ({ dx, vx }) => {
    highestTick.current = 0;
    // Sending or done already (a keyboard confirm, the parent): nothing for this touch to decide.
    if (!(modeRef.current === "idle" || modeRef.current === "armed" || modeRef.current === "primed" || modeRef.current === "failed")) return;
    const progress = slideProgress(slideOffset(start.current + dx, travel), travel);
    if (slideRelease({ progress, velocity: -vx }) === "send") { commit(true); return; }
    if (armed.current || modeRef.current !== "idle") { armed.current = false; show("idle"); lightDock(false); }
    // The spring leaves at the speed the finger did (vx > 0 is back towards the start, where the thumb is going).
    springHome(vx);
  };
  handlers.current.cancel = () => {
    grab.drop();
    settleTouch();
    highestTick.current = 0;
    primedUntil.current = null;
    if (armed.current || modeRef.current !== "idle") { armed.current = false; show("idle"); lightDock(false); }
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
    onPanResponderRelease: (e: GestureResponderEvent, g: PanResponderGestureState) => handlers.current.release(e, g),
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
    // Sending ended without success: home with a short shake (towards the end only, never into the start's wall), and a
    // moment to say so.
    onHaptic?.("error");
    show("failed");
    lightDock(false);
    launch.setValue(0);
    springHome(0, () => {
      if (reduced) return;
      Animated.sequence([-8, -1, -5, 0].map((x) => Animated.timing(offset, { toValue: x, duration: 55, easing: ease.inOut, useNativeDriver: native }))).start();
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
      chevronTurn: alongDeg([m - 0.1, m + 0.02], [0, 40]),
      plane: Animated.multiply(along([m - 0.04, m + 0.08], [0, 1]), launch.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })),
      planeTurn: alongDeg([m - 0.04, m + 0.08], [-45, 0]),
      planeScale: along([m - 0.04, m + 0.08], [0.6, 1]),
      flightX: launch.interpolate({ inputRange: [0, 1], outputRange: [0, -30] }),
      flightY: launch.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }),
      flightTurn: launch.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-14deg"] }),
      haloScale: halo.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.45] }),
      haloOpacity: halo.interpolate({ inputRange: [0, 1], outputRange: [0, 0.22] }),
      dockScale: dock.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }),
      // The faint gold ring at rest hands over to the deep gold ink (legible on the track) as it lights.
      dockRest: dock.interpolate({ inputRange: [0, 1], outputRange: [0.28, 0] }),
      dockLit: dock,
      sheenX: sheen.interpolate({ inputRange: [0, 1], outputRange: [width, -96] }),
      trainX: train.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }),
      trainDot: [0, 1, 2].map((index) => train.interpolate({
        inputRange: [0, index * 0.16 + 0.05, index * 0.16 + 0.3, index * 0.16 + 0.6, 1], outputRange: [0, 0, 1, 0, 0], extrapolate: "clamp" })),
    };
  }, [offset, span, centre, launch, halo, dock, sheen, train, width]);

  const text = { idle: label, armed: armedLabel, primed: tappedLabel, launch: busyLabel, busy: busyLabel, done: doneLabel, failed: failedLabel }[mode];
  const status = mode === "idle" || mode === "armed" || mode === "primed" ? undefined : text;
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
  // With the thumb waiting at the end (primed, sending, sent), the label centres in the room beside it instead of
  // running under it.
  const thumbAway = mode === "primed" || mode === "launch" || mode === "busy" || mode === "done";
  const labelRoom = thumbAway ? { paddingLeft: INSET + THUMB + 8 + (mode === "primed" ? Math.round(travel * (1 - PRIMED)) : 0), paddingRight: 16 } : null;
  const labelBox = (color: string) => (
    <View pointerEvents="none" style={[styles.labelBox, labelRoom, { width: width || undefined }]}>
      <T size={15} bold center color={color} numberOfLines={2}>{text}</T>
    </View>
  );
  return (
    <View testID={testID} accessible focusable={!disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint} accessibilityState={{ disabled: disabled || busy || done, busy }}
      accessibilityValue={status ? { text: status } : undefined} accessibilityLiveRegion="polite"
      accessibilityActions={[{ name: "activate" }]} onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === "activate") confirmDirect(); }}
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      {...webKeys}
      style={[styles.track, { height, borderRadius: half, backgroundColor: theme.brandSoft }, style, disabled && !busy && !done && styles.disabled]}>
      <View pointerEvents="none" style={[styles.clip, { borderRadius: half }]}>
        {!!width && <Animated.View style={[styles.fill, { borderRadius: half, width, backgroundColor: fillColor, opacity: derived.fillOpacity, transform: [{ translateX: derived.edge }] }]} />}
        {(mode === "busy" || mode === "launch") && !reduced && !!width && (
          <Animated.View style={[styles.sheen, { transform: [{ translateX: derived.sheenX }] }]}>
            <LinearGradient colors={[withAlpha(theme.onBrand, 0), withAlpha(theme.onBrand, 0.3), withAlpha(theme.onBrand, 0)]}
              start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
        )}
        {labelBox(theme.brand)}
        {/* The same label in the on-brand ink, clipped to the fill: the letters the fill has passed change colour. */}
        {!!width && <Animated.View style={[styles.wipe, { width, transform: [{ translateX: derived.edge }] }]}>
          <Animated.View style={[styles.wipeFace, { width, transform: [{ translateX: derived.unedge }] }]}>{labelBox(theme.onBrand)}</Animated.View>
        </Animated.View>}
      </View>
      {/* The chevron train runs ahead of the thumb once, on arrival. */}
      <Animated.View pointerEvents="none" style={[styles.train, { transform: [{ translateX: derived.trainX }] }]}>
        {derived.trainDot.map((opacity, index) => (
          <Animated.View key={index} style={{ opacity }}><Chevron size={14} color={theme.brand} /></Animated.View>
        ))}
      </Animated.View>
      {/* The dock: a ring at the end that lights up when letting go would send. */}
      <Animated.View pointerEvents="none" style={[styles.dock, { top: thumbTop - 3, borderColor: theme.gold, opacity: derived.dockRest, transform: [{ scale: derived.dockScale }] }]} />
      <Animated.View pointerEvents="none" style={[styles.dock, { top: thumbTop - 3, borderColor: theme.goldInk, opacity: derived.dockLit, transform: [{ scale: derived.dockScale }] }]} />
      <Animated.View {...responder.panHandlers} testID={thumbTestID} onPointerDown={Platform.OS === "web" ? holdWebPointer : undefined}
        style={[styles.thumbHost, dragSurface, { top: thumbTop, transform: [{ translateX: offset }] }]}>
        <Animated.View pointerEvents="none" style={[styles.halo, { backgroundColor: fillColor, opacity: derived.haloOpacity, transform: [{ scale: derived.haloScale }] }]} />
        <Animated.View style={[styles.thumb, { backgroundColor: fillColor, transform: [{ scale: lift }] }]}>
          {/* The chevron and the plane stay mounted while sending (the plane has flown, the chevron has faded), so a
              failure brings them back without a remount. */}
          {mode === "done" ? <StateGlyph meaning="done" size={28} color={theme.onBrand} play={!reduced} />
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
  // Never wider than 440dp: on a tablet or an unfolded phone the slide stays a thumb's reach, centred.
  track: { height: HEIGHT, borderRadius: HEIGHT / 2, justifyContent: "center", width: "100%", maxWidth: 440, alignSelf: "center" },
  clip: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: HEIGHT / 2, overflow: "hidden" },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: HEIGHT / 2 },
  sheen: { position: "absolute", top: 0, bottom: 0, left: 0, width: 96 },
  labelBox: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, justifyContent: "center", paddingHorizontal: THUMB + 12 },
  wipe: { position: "absolute", left: 0, top: 0, bottom: 0, overflow: "hidden" },
  // The full-height face inside the wipe, so its label centres on the track like the one under it.
  wipeFace: { position: "absolute", left: 0, top: 0, bottom: 0 },
  // The first chevron sits next to the thumb and the train runs away from it, towards the end.
  train: { position: "absolute", right: INSET + THUMB + 6, top: 0, bottom: 0, flexDirection: "row-reverse", alignItems: "center", gap: 0 },
  dock: { position: "absolute", left: INSET - 3, top: INSET - 3, width: THUMB + 6, height: THUMB + 6, borderRadius: (THUMB + 6) / 2, borderWidth: 2 },
  thumbHost: { position: "absolute", right: INSET, top: INSET, width: THUMB, height: THUMB, alignItems: "center", justifyContent: "center" },
  halo: { position: "absolute", width: THUMB, height: THUMB, borderRadius: THUMB / 2 },
  thumb: { width: THUMB, height: THUMB, borderRadius: THUMB / 2, alignItems: "center", justifyContent: "center" },
  glyph: { position: "absolute", alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.55 },
});
