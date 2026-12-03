// «نبض Plus»: the living NatureCare Plus portal (owner's brief 1.2, 3 December 2026). One floating mark over the four main
// tabs: the company's flower exactly as its logo draws it (eight connected leaves, no circle, no tile: owner, 3 December
// 2026, «لوغو الشركة + PLUS، بدون اضافات») and, above it in its own layer, the word «PLUS». The engine
// (packages/naturecare-ui/src/portal.ts) decides; this component plays.
//
// - Presence: «PLUS» breathes, now and then the flower turns by one leaf (45°, so it lands looking exactly as it started),
//   and between varied gaps the mark plays a scene on its own (hop, flip, spin, dance, a short tour, a greeting). The word
//   reacts in its own way and always reads.
// - A tap opens Plus from where the mark is now, even mid-scene. A long press (350 ms) lifts it; then it follows the
//   finger 1:1 from where it was held while «Plus» trails by the drag's speed and direction, and settles above it after
//   the drop. The drop place is kept once; a cancelled drag goes back.
// - The touch area is the logo itself, so it moves with what she sees. Nothing covers the screen.
// - Reduced motion (the system), or «ثابتة»: no scene, no breathing; «PLUS» stays exactly above the logo, a drag still
//   moves it and the drop is final at once.
//
// Threads: the drag writes shared values from the touch responder (no React render per move); every curve and the word's
// spring run on the UI thread (Reanimated). No new native library, so this reaches the installed builds by OTA.
import React, { useCallback, useEffect, useImperativeHandle, useRef } from "react";
import { AppState, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import Animated, {
  cancelAnimation, Easing, ReduceMotion, useAnimatedReaction, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { Gift, X } from "lucide-react-native";
import { scheduleOnRN } from "react-native-worklets";
import {
  PORTAL_FRAME, PORTAL_MOTION, PORTAL_REST, boundsOf, buildScene, clampPoint, lagOf, lagRoom, nearestFree, pickScene, pointOf, portalStep, sceneGap,
  sceneRoom, settleMs, spotOf, tiltOf, withAlpha, NatureCareFlower, type Bounds, type Personality, type PortalEffect, type PortalEvent, type PortalPhase, type PortalSpot,
  type PortalVisibility, type Rect, type SceneEase, type SceneId, type Size, type TrackName,
} from "@naturecare/ui";
import { Txt } from "../../../design/kit";
import { usePalette } from "../../../design/Theme";
import { EASE_IN_OUT, EASE_OUT } from "../../../design/motion";
import { font, radius, space } from "../../../design/tokens";

const LOGO = PORTAL_FRAME.logo;
const WORD_H = 18;
const WORD_W = PORTAL_FRAME.wordWidth;
const GAP = PORTAL_FRAME.gap;
const NEVER = ReduceMotion.Never;
const EASES: Record<SceneEase, Parameters<typeof withTiming>[1] extends infer C ? C extends { easing?: infer E } ? NonNullable<E> : never : never> = {
  out: EASE_OUT, inOut: EASE_IN_OUT, linear: Easing.linear,
  rise: Easing.out(Easing.quad), fall: Easing.in(Easing.quad), settle: Easing.bezier(0.34, 1.4, 0.64, 1),
};
/** The word's spring toward its anchor: a short trail and one small overshoot when the logo stops. */
const FOLLOW = { duration: 420, dampingRatio: 0.58 } as const;
const TRACKS: readonly TrackName[] = ["x", "y", "rotate", "scaleX", "scaleY", "shadow", "wx", "wy", "wr"];

/** The scenes played this app session (the process), so remounting never resets the rotation. Never stored. */
const sessionHistory: SceneId[] = [];

export type PortalHandle = {
  /** Plays one scene now (the preview's scene gallery). */
  play(id: SceneId): void;
  /** The logo's rectangle at its kept place, in the area's coordinates (where Plus closes back to). */
  restRect(): Rect | null;
};

export type PlusPortalProps = {
  /** The area the mark floats in (between the top bar and the navigation bar). */
  area: Size | null;
  visibility: PortalVisibility;
  /** Hidden at once, without its exit (a flight to or from Plus is drawing the mark instead). */
  masked: boolean;
  personality: Personality;
  reduced: boolean;
  spot: PortalSpot;
  reserved: readonly Rect[];
  /** A real new event to announce once, with where its tap leads. */
  capsule: { key: string; label: string; onPress: () => void } | null;
  /** The first-time introduction, until answered. */
  intro: { onEnter: () => void; onLater: () => void } | null;
  /** The first drag shows «اسحبي لتغيير المكان» once. */
  dragHint: boolean;
  onDragHintShown: () => void;
  onOpen: (origin: Rect) => void;
  /** Keeps the dropped place; a rejection leaves the mark where it is and the parent says so. */
  onMove: (spot: PortalSpot) => void;
  onLift: () => void;
  onMoveBy: (action: "left" | "right" | "reset") => void;
};

type Values = Record<TrackName, SharedValue<number>>;

export const PlusPortal = React.forwardRef<PortalHandle, PlusPortalProps>(function PlusPortal(props, ref) {
  const c = usePalette();
  const { area, visibility, masked, personality, reduced, spot } = props;
  const live = useRef(props);
  live.current = props;
  const bounds = area ? boundsOf(area) : null;
  const boundsRef = useRef<Bounds | null>(bounds);
  boundsRef.current = bounds;

  // The logo centre at its place (or under the finger while dragging), the scene's offsets, and the word's follower.
  const bx = useSharedValue(0);
  const by = useSharedValue(0);
  const v: Values = {
    x: useSharedValue(0), y: useSharedValue(0), rotate: useSharedValue(0), scaleX: useSharedValue(1), scaleY: useSharedValue(1),
    shadow: useSharedValue(1), wx: useSharedValue(0), wy: useSharedValue(0), wr: useSharedValue(0),
  };
  const fx = useSharedValue(0);
  const fy = useSharedValue(0);
  const lift = useSharedValue(0);
  const press = useSharedValue(0);
  const shown = useSharedValue(0);
  const breath = useSharedValue(0);
  const turn = useSharedValue(0);
  /** 1 while a scene plays: the ground shadow exists only then (and while she lifts it). */
  const airborne = useSharedValue(0);
  const snap = useSharedValue(reduced ? 1 : 0);
  const limits = useSharedValue<Bounds>(bounds ?? { minX: 0, maxX: 0, minY: 0, maxY: 0 });
  useEffect(() => { if (bounds) limits.set(bounds); }, [bounds?.minX, bounds?.maxX, bounds?.minY, bounds?.maxY]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { snap.set(reduced ? 1 : 0); }, [reduced, snap]);

  const phase = useRef<PortalPhase>("rest");
  const placed = useRef(false);
  const sceneToken = useRef(0);
  const timers = useRef<{ scene?: ReturnType<typeof setTimeout>; long?: ReturnType<typeof setTimeout>; settle?: ReturnType<typeof setTimeout>; fallback?: ReturnType<typeof setTimeout> }>({});
  const grab = useRef({ x0: 0, y0: 0, bx: 0, by: 0, t: 0, lx: 0, ly: 0, speed: 0 });
  const appActive = useRef(AppState.currentState === "active");
  const [hinting, setHinting] = React.useState(false);

  const home = useCallback(() => (boundsRef.current ? pointOf(live.current.spot, boundsRef.current) : null), []);

  // ------------------------------------------------------------------------------------------------- the follower
  useAnimatedReaction(() => ({ x: bx.get() + v.x.get(), y: by.get() + v.y.get() }), (now) => {
    if (snap.get()) { fx.set(now.x); fy.set(now.y); return; }
    fx.set(withSpring(now.x, FOLLOW));
    fy.set(withSpring(now.y, FOLLOW));
  });

  // ------------------------------------------------------------------------------------------------- the machine
  const dispatch = useCallback((event: PortalEvent): PortalEffect[] => {
    const step = portalStep(phase.current, event);
    phase.current = step.phase;
    return step.effects;
  }, []);

  const clearTimer = (name: keyof typeof timers.current) => {
    const id = timers.current[name];
    if (id) clearTimeout(id);
    timers.current[name] = undefined;
  };

  /** All scene values back to rest: at once (hidden, the app left), or quickly from where they are (a quiet moment).
   * `fold` (a press mid-scene): the scene's offset becomes part of the place, so the mark stays under her finger. */
  const restScene = useCallback((instant: boolean, fold = false) => {
    sceneToken.current += 1;
    clearTimer("fallback");
    for (const name of TRACKS) cancelAnimation(v[name]);
    if (fold) {
      bx.set(bx.get() + v.x.get());
      by.set(by.get() + v.y.get());
      v.x.set(0);
      v.y.set(0);
    }
    v.rotate.set(((v.rotate.get() % 360) + 540) % 360 - 180);
    for (const name of TRACKS) {
      v[name].set(instant ? PORTAL_REST[name] : withTiming(PORTAL_REST[name], { duration: fold ? 140 : 200, easing: EASE_OUT, reduceMotion: NEVER }));
    }
    airborne.set(instant ? 0 : withTiming(0, { duration: 160, easing: EASE_OUT, reduceMotion: NEVER }));
    if (phase.current === "scene") dispatch({ type: "sceneEnd" });
  }, [dispatch]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Back to the kept place after a scene was folded in or a drag was cancelled. */
  const goHome = useCallback((ms = 220) => {
    const target = home();
    if (!target) return;
    const config = { duration: ms, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System };
    bx.set(withTiming(target.x, config));
    by.set(withTiming(target.y, config));
  }, [home, bx, by]);

  // --------------------------------------------------------------------------------------------------- scenes
  const canPlay = () => {
    const p = live.current;
    return p.visibility === "shown" && !p.masked && p.personality !== "still" && !p.reduced && appActive.current && !p.capsule && !p.intro && !!boundsRef.current;
  };

  const endScene = useCallback((token: number) => {
    if (token !== sceneToken.current) return;
    clearTimer("fallback");
    for (const name of TRACKS) { cancelAnimation(v[name]); v[name].set(PORTAL_REST[name]); }
    airborne.set(withTiming(0, { duration: 200, easing: EASE_OUT, reduceMotion: NEVER }));
    dispatch({ type: "sceneEnd" });
    // Every other scene, the flower turns by one leaf once it has landed: eight leaves, so 45° ends on the same picture.
    if (sessionHistory.length % 2 === 0) turn.set(withSequence(withTiming(0, { duration: 0 }), withTiming(45, { duration: 900, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }), withTiming(0, { duration: 0 })));
    schedule(false);
  }, [dispatch]); // eslint-disable-line react-hooks/exhaustive-deps

  const playScene = useCallback((id: SceneId) => {
    const limitsNow = boundsRef.current;
    const at = home();
    if (!limitsNow || !at || phase.current !== "rest") return;
    const room = sceneRoom(at, limitsNow, live.current.reserved, Math.random);
    const scene = buildScene(id, room, Math.random() < 0.5 ? 1 : -1);
    const token = ++sceneToken.current;
    dispatch({ type: "sceneStart" });
    airborne.set(withTiming(1, { duration: 120, easing: EASE_OUT, reduceMotion: NEVER }));
    sessionHistory.push(id);
    if (sessionHistory.length > 12) sessionHistory.shift();
    let ender = true;
    for (const [name, segments] of Object.entries(scene.tracks) as [TrackName, { to: number; ms: number; ease: SceneEase }[]][]) {
      const steps = segments.map((segment, index) => {
        const last = ender && index === segments.length - 1;
        return withTiming(segment.to, { duration: segment.ms, easing: EASES[segment.ease], reduceMotion: NEVER }, last ? (finished) => {
          "worklet";
          if (finished) scheduleOnRN(endScene, token);
        } : undefined);
      });
      ender = false;
      v[name].set(steps.length === 1 ? steps[0] : withSequence(...steps));
    }
    // The UI thread's callback ends the scene; this covers a lost callback.
    timers.current.fallback = setTimeout(() => endScene(token), scene.total + 500);
  }, [dispatch, endScene, home]); // eslint-disable-line react-hooks/exhaustive-deps

  const schedule = useCallback((first: boolean) => {
    clearTimer("scene");
    if (!canPlay()) return;
    const gap = sceneGap(live.current.personality, Math.random, first);
    if (gap === null) return;
    timers.current.scene = setTimeout(() => {
      if (!canPlay() || phase.current !== "rest") { schedule(false); return; }
      const at = home();
      const limitsNow = boundsRef.current;
      if (!at || !limitsNow) return;
      const next = pickScene({ personality: live.current.personality, history: sessionHistory, room: sceneRoom(at, limitsNow, live.current.reserved, Math.random), random: Math.random });
      if (next) playScene(next);
      else schedule(false);
    }, gap);
  }, [home, playScene]); // eslint-disable-line react-hooks/exhaustive-deps

  useImperativeHandle(ref, () => ({
    play(id) {
      if (phase.current === "scene") restScene(true);
      if (phase.current === "rest") playScene(id);
    },
    // (A scene always starts from the kept place: playScene reads it, never a folded one.)
    restRect() {
      const at = home();
      return at ? { x: at.x - LOGO / 2, y: at.y - LOGO / 2, width: LOGO, height: LOGO } : null;
    },
  }), [home, playScene, restScene]);

  // ------------------------------------------------------------------------------------------- place and presence
  // The kept place, fitted to the area: at once the first time (and while hidden), with a short move otherwise (a
  // rotation, the side buttons). Never while she holds it.
  useEffect(() => {
    if (!bounds) return;
    if (phase.current === "pressed" || phase.current === "armed" || phase.current === "dragging") return;
    const target = pointOf(spot, bounds);
    if (!placed.current || visibility === "hidden" || masked) {
      placed.current = true;
      bx.set(target.x); by.set(target.y); fx.set(target.x); fy.set(target.y);
      return;
    }
    if (phase.current === "scene") restScene(false);
    goHome(reduced ? 0 : 240);
  }, [spot.fx, spot.fy, bounds?.minX, bounds?.maxX, bounds?.minY, bounds?.maxY]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const hidden = visibility === "hidden" || masked || !bounds;
    if (hidden) {
      clearTimer("scene");
      clearTimer("long");
      if (phase.current === "dragging" || phase.current === "armed" || phase.current === "pressed") cancelGesture();
      restScene(true);
      const at = home();
      if (at) { cancelAnimation(bx); cancelAnimation(by); bx.set(at.x); by.set(at.y); fx.set(at.x); fy.set(at.y); }
      cancelAnimation(shown);
      shown.set(masked || reduced ? 0 : withTiming(0, { duration: 120, easing: EASE_OUT }));
      return;
    }
    shown.set(masked || reduced ? 1 : withTiming(1, { duration: 200, easing: EASE_OUT }));
    if (visibility === "quiet") {
      clearTimer("scene");
      if (phase.current === "scene") restScene(false);
      return;
    }
    schedule(!sessionHistory.length);
    return () => clearTimer("scene");
  }, [visibility, masked, !bounds, personality, reduced, !!props.capsule, !!props.intro]); // eslint-disable-line react-hooks/exhaustive-deps

  // «Plus» breathes while the mark is on screen and alive; nothing loops when it is hidden, still or reduced.
  useEffect(() => {
    const alive = visibility !== "hidden" && !masked && personality !== "still" && !reduced;
    cancelAnimation(breath);
    if (!alive) { breath.set(0); return; }
    breath.set(withRepeat(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.sin), reduceMotion: NEVER }), -1, true));
    return () => cancelAnimation(breath);
  }, [visibility, masked, personality, reduced, breath]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      appActive.current = state === "active";
      if (state === "active") { schedule(false); return; }
      // Leaving the app: stop at once, never replay missed scenes on return, and never keep a half-made drag.
      clearTimer("scene");
      if (phase.current === "dragging" || phase.current === "armed" || phase.current === "pressed") cancelGesture();
      restScene(true);
    });
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { for (const name of Object.keys(timers.current) as (keyof typeof timers.current)[]) clearTimer(name); }, []);

  // ----------------------------------------------------------------------------------------------------- touch
  function liftUp() {
    if (live.current.reduced) lift.set(1);
    else lift.set(withTiming(1, { duration: PORTAL_MOTION.lift, easing: EASE_OUT, reduceMotion: NEVER }));
    live.current.onLift();
    if (live.current.dragHint) { setHinting(true); live.current.onDragHintShown(); }
  }

  function putDown(ms = 200) {
    lift.set(live.current.reduced ? 0 : withTiming(0, { duration: ms, easing: EASE_OUT, reduceMotion: NEVER }));
    press.set(withTiming(0, { duration: 140, easing: EASE_OUT, reduceMotion: NEVER }));
    setHinting(false);
  }

  function apply(effects: PortalEffect[]) {
    for (const effect of effects) {
      if (effect === "stopScene") restScene(false, true);
      if (effect === "lift") liftUp();
      if (effect === "drop") { putDown(); goHome(180); schedule(false); }
      if (effect === "open") {
        putDown(120);
        const origin = { x: bx.get() - LOGO / 2, y: by.get() - LOGO / 2, width: LOGO, height: LOGO };
        live.current.onOpen(origin);
        dispatch({ type: "opened" });
        // The mark is hidden by the flight now; it waits at its kept place for the way back.
        const target = home();
        if (target) { bx.set(target.x); by.set(target.y); }
      }
      if (effect === "commit") commitDrop();
      if (effect === "revert") { putDown(); goHome(220); finishSettle(240); }
    }
  }

  function commitDrop() {
    const limitsNow = boundsRef.current;
    if (!limitsNow) return;
    const dropped = { x: bx.get(), y: by.get() };
    const target = nearestFree(dropped, limitsNow, live.current.reserved);
    const moved = Math.hypot(target.x - dropped.x, target.y - dropped.y) > 0.5;
    // No throw: the logo stays where she let go (a short move only out of a reserved zone); the word does the settling.
    if (moved) {
      const config = { duration: live.current.reduced ? 0 : 200, easing: EASE_OUT, reduceMotion: ReduceMotion.System };
      bx.set(withTiming(target.x, config));
      by.set(withTiming(target.y, config));
    }
    putDown(220);
    live.current.onMove(spotOf(target, limitsNow));
    finishSettle(live.current.reduced ? 0 : settleMs(grab.current.speed));
  }

  function finishSettle(ms: number) {
    clearTimer("settle");
    timers.current.settle = setTimeout(() => { dispatch({ type: "settled" }); schedule(false); }, ms);
  }

  function cancelGesture() {
    clearTimer("long");
    apply(dispatch({ type: "cancel" }));
  }

  const onGrant = (e: GestureResponderEvent) => {
    clearTimer("scene");
    clearTimer("settle");
    if (phase.current === "settling") { cancelAnimation(bx); cancelAnimation(by); }
    const effects = dispatch({ type: "pressIn" });
    apply(effects);
    if (phase.current !== "pressed") return;
    const { pageX, pageY } = e.nativeEvent;
    grab.current = { x0: pageX, y0: pageY, bx: bx.get() + v.x.get(), by: by.get() + v.y.get(), t: Date.now(), lx: pageX, ly: pageY, speed: 0 };
    press.set(withTiming(1, { duration: PORTAL_MOTION.press, easing: EASE_OUT, reduceMotion: NEVER }));
    clearTimer("long");
    timers.current.long = setTimeout(() => apply(dispatch({ type: "longPress" })), PORTAL_MOTION.longPress);
  };

  const onMove = (e: GestureResponderEvent) => {
    const { pageX, pageY } = e.nativeEvent;
    const g = grab.current;
    const distance = Math.hypot(pageX - g.x0, pageY - g.y0);
    if (phase.current === "pressed" || phase.current === "armed") {
      const effects = dispatch({ type: "move", distance });
      if ((phase.current as PortalPhase) !== "dragging") { if (effects.length) { clearTimer("long"); apply(effects); } return; }
      // The drag starts from where she held it: the folded scene place, never the centre under her finger.
      g.bx = bx.get(); g.by = by.get();
      g.x0 = pageX; g.y0 = pageY;
    }
    if (phase.current !== "dragging" || !boundsRef.current) return;
    const now = Date.now();
    const dt = Math.max(1, now - g.t);
    g.speed = g.speed * 0.6 + (Math.hypot(pageX - g.lx, pageY - g.ly) / dt) * 1000 * 0.4;
    g.t = now; g.lx = pageX; g.ly = pageY;
    const next = clampPoint({ x: g.bx + pageX - g.x0, y: g.by + pageY - g.y0 }, boundsRef.current);
    bx.set(next.x);
    by.set(next.y);
  };

  const onRelease = () => {
    clearTimer("long");
    const effects = dispatch({ type: "release" });
    if (!effects.length) { putDown(); return; }
    apply(effects);
  };

  const onTerminate = () => cancelGesture();

  // ---------------------------------------------------------------------------------------------------- styles
  const logoStyle = useAnimatedStyle(() => {
    const s = (1 + lift.get() * (PORTAL_MOTION.liftScale - 1)) * (1 - press.get() * 0.03) * (0.92 + 0.08 * shown.get());
    const squash = (1 - v.scaleY.get()) * LOGO / 2;
    return {
      opacity: shown.get(),
      transform: [
        { translateX: bx.get() + v.x.get() - LOGO / 2 },
        { translateY: by.get() + v.y.get() - LOGO / 2 + squash - lift.get() * 3 },
        { rotate: `${v.rotate.get()}deg` },
        { scaleX: v.scaleX.get() * s },
        { scaleY: v.scaleY.get() * s },
      ],
    };
  });

  // The ground shadow exists only while the flower is in play: lifted by her finger, or during a scene, where it follows
  // the mark sideways, shrinks while it is in the air and deepens as it lands. At rest there is none, so the logo stands
  // alone. A plain dark ellipse whose opacity and scale move (never an animated elevation).
  const shadowStyle = useAnimatedStyle(() => ({
    opacity: shown.get() * Math.max(lift.get() * 0.32, airborne.get() * 0.24 * Math.min(1.1, v.shadow.get())),
    transform: [
      { translateX: bx.get() + v.x.get() - LOGO * 0.4 },
      { translateY: by.get() + LOGO / 2 - 3 + lift.get() * 3 },
      { scaleX: v.shadow.get() * (1 + lift.get() * 0.18) },
    ],
  }));

  const wordStyle = useAnimatedStyle(() => {
    const cx = bx.get() + v.x.get(), cy = by.get() + v.y.get();
    const limit = lagRoom({ x: cx, y: cy }, limits.get());
    const lag = lagOf(fx.get() - cx, fy.get() - cy, limit);
    const tilt = tiltOf(lag.dx, limit);
    const anchorY = cy - LOGO / 2 - GAP - WORD_H / 2 - lift.get() * 5;
    return {
      opacity: shown.get(),
      transform: [
        { translateX: cx + lag.dx + v.wx.get() - WORD_W / 2 },
        { translateY: anchorY + lag.dy + v.wy.get() - WORD_H / 2 },
        { rotate: `${tilt + v.wr.get()}deg` },
        { scale: (1 + breath.get() * 0.035) * (0.9 + 0.1 * shown.get()) },
      ],
    };
  });

  const turnStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  const besideStyle = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ translateX: bx.get() }, { translateY: by.get() }] }));
  const fadeStyle = useAnimatedStyle(() => ({ opacity: shown.get() }));

  if (!area || !bounds) return null;
  const at = pointOf(spot, bounds);
  const onLeft = at.x < area.width / 2;
  const hidden = visibility === "hidden" || masked;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} importantForAccessibility={hidden ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={hidden}>
      <Animated.View pointerEvents="none" style={[styles.shadow, shadowStyle]} />
      <Animated.View pointerEvents="none" testID="portal-word" style={[styles.word, { backgroundColor: withAlpha(c.surface, 0.9) }, wordStyle]}>
        <Text maxFontSizeMultiplier={1} numberOfLines={1} style={[styles.wordText, { color: c.brand }]}>PLUS</Text>
      </Animated.View>
      <Animated.View testID="portal-logo" collapsable={false} pointerEvents={hidden ? "none" : "auto"}
        accessible accessibilityRole="button" accessibilityLabel="NatureCare Plus — المكافآت والنمو"
        accessibilityHint="يفتح مساحة المكافآت. اضغطي مطوّلاً ثم اسحبي لتغيير مكانها."
        accessibilityActions={[{ name: "activate" }, { name: "moveLeft", label: "نقل إلى اليسار" }, { name: "moveRight", label: "نقل إلى اليمين" }, { name: "reset", label: "استعادة الموضع الافتراضي" }]}
        onAccessibilityAction={(e) => {
          const name = e.nativeEvent.actionName;
          if (name === "activate") { const at = home(); if (at) props.onOpen({ x: at.x - LOGO / 2, y: at.y - LOGO / 2, width: LOGO, height: LOGO }); }
          if (name === "moveLeft") props.onMoveBy("left");
          if (name === "moveRight") props.onMoveBy("right");
          if (name === "reset") props.onMoveBy("reset");
        }}
        hitSlop={6}
        onStartShouldSetResponder={() => !hidden}
        onResponderGrant={onGrant} onResponderMove={onMove} onResponderRelease={onRelease}
        onResponderTerminationRequest={() => phase.current === "pressed" || phase.current === "rest"}
        onResponderTerminate={onTerminate}
        style={[styles.logo, logoStyle]}>
        <Animated.View style={turnStyle}><NatureCareFlower size={LOGO} backing={c.surface} /></Animated.View>
      </Animated.View>
      {/* The drag hint rides with the mark (it never takes touches). The capsule and the introduction are laid out in the
          area itself, beside the kept place (they only show while the mark rests there), so Android delivers their taps. */}
      {!hidden && hinting && (
        <Animated.View pointerEvents="none" style={[styles.beside, besideStyle]}>
          <View style={[styles.hint, { backgroundColor: c.ink, bottom: LOGO / 2 + WORD_H + GAP + 10 }]}>
            <Txt kind="caption" style={{ color: c.surface }}>اسحبي لتغيير المكان</Txt>
          </View>
        </Animated.View>
      )}
      {!hidden && !hinting && !!props.capsule && (
        <Animated.View pointerEvents="box-none" style={[styles.besideBox, { top: at.y - 17, height: 34 },
          onLeft ? { left: at.x + LOGO / 2 + space.sm, right: space.sm } : { right: area.width - at.x + LOGO / 2 + space.sm, left: space.sm },
          { alignItems: onLeft ? "flex-start" : "flex-end" }, fadeStyle]}>
          <Pressable key={props.capsule.key} testID="portal-capsule" accessibilityRole="button" accessibilityLabel={`${props.capsule.label}، في NatureCare Plus`}
            onPress={props.capsule.onPress} hitSlop={8}
            style={({ pressed }) => [styles.capsule, { backgroundColor: c.surface, borderColor: c.gold, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
            <Gift size={15} color={c.goldInk} strokeWidth={1.8} aria-hidden />
            <Txt kind="small" numberOfLines={1} style={{ fontFamily: font.bold, color: c.ink, flexShrink: 1 }}>{props.capsule.label}</Txt>
          </Pressable>
        </Animated.View>
      )}
      {/* The first-time introduction: one line beside the flower, like a capsule, so it never covers the page. A tap on it
          enters; × (or any touch on the page, or a few seconds in view: PortalHost) answers it. */}
      {!hidden && !hinting && !props.capsule && !!props.intro && (
        <Animated.View pointerEvents="box-none" testID="portal-intro" accessibilityRole="alert" style={[styles.besideBox, { top: at.y - 30, height: 60, justifyContent: "center" },
          onLeft ? { left: at.x + LOGO / 2 + space.sm, right: space.sm } : { right: area.width - at.x + LOGO / 2 + space.sm, left: space.sm },
          { alignItems: onLeft ? "flex-start" : "flex-end" }, fadeStyle]}>
          <View style={[styles.capsule, styles.introBubble, { backgroundColor: c.surface, borderColor: c.gold }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="هذه مساحتكِ للمكافآت والنمو. ادخلي إلى NatureCare Plus"
              accessibilityHint="واضغطي مطوّلاً على الشعار ثم اسحبيه لتغيير مكانه." onPress={props.intro.onEnter} hitSlop={6}
              style={({ pressed }) => ({ flexShrink: 1, opacity: pressed ? 0.7 : 1 })}>
              <Txt kind="small" numberOfLines={2} style={{ fontFamily: font.bold, color: c.ink }}>هذه مساحتكِ للمكافآت والنمو</Txt>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="لاحقاً" onPress={props.intro.onLater} hitSlop={10}
              style={({ pressed }) => [styles.introClose, { backgroundColor: pressed ? c.surfaceAlt : "transparent" }]}>
              <X size={16} color={c.inkSoft} strokeWidth={2} aria-hidden />
            </Pressable>
          </View>
        </Animated.View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  logo: { position: "absolute", left: 0, top: 0, width: LOGO, height: LOGO, alignItems: "center", justifyContent: "center" },
  shadow: { position: "absolute", left: 0, top: 0, width: LOGO * 0.8, height: 9, borderRadius: 5, backgroundColor: "#0b1a10" },
  // The word on the page's own surface (no border, no colour of its own), so it reads over a photo or a card the way the
  // flower's white lines do; on the ivory page it is all but invisible.
  word: { position: "absolute", left: 0, top: 0, width: WORD_W, height: WORD_H, borderRadius: WORD_H / 2, alignItems: "center", justifyContent: "center" },
  wordText: {
    fontFamily: font.wordmark, fontSize: 13, lineHeight: 16, letterSpacing: 1.4, writingDirection: "ltr", includeFontPadding: false,
  },
  beside: { position: "absolute", left: 0, top: 0, width: 0, height: 0 },
  besideBox: { position: "absolute" },
  hint: { position: "absolute", left: -70, width: 140, alignItems: "center", paddingVertical: 4, borderRadius: radius.pill },
  capsule: {
    height: 34, maxWidth: "100%", flexDirection: "row-reverse", alignItems: "center", gap: 6, paddingHorizontal: space.md,
    borderRadius: radius.pill, borderWidth: 1, shadowColor: "#0b1a10", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4,
  },
  introBubble: { height: undefined, minHeight: 40, paddingVertical: 6, paddingEnd: 6, gap: space.xs },
  introClose: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
