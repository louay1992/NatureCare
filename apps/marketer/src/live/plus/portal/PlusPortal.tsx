// «نبض Plus»: the living NatureCare Plus mark (owner's brief 1.2 and his direction of 3 December 2026). One free mark over
// the four main tabs, on a clear background: the company's flower exactly as its logo draws it, and above it the word
// «PLUS», two parts that move on their own and belong together. The engine (packages/naturecare-ui/src/portal.ts)
// decides; this component plays.
//
// - The look: the flower at 56 dp with a soft shadow of its own outline (no circle, no tile, no frame), and «PLUS» as a
//   drawing of Playfair Display capitals 11 dp high, in the brand colour with a thin outline in the surface colour, so it
//   reads over a card, a photo or the dark hero band.
// - Its life: between varied gaps the flower plays a scene on its own (an elastic hop, a somersault, a spin, a dance, a
//   short tour, a greeting), each with its own path and rhythm. «PLUS» is never scripted with it: it rides a spring toward
//   its place above the flower on the UI thread, so it trails a jump and floats down after it, sways a beat late in a
//   dance, swings a little with a turn and stays readable, and settles above the flower at the same distance every time.
//   Now and then, after a scene, the flower turns by one leaf (45°: eight leaves, so it lands on the same picture).
// - Her hand comes first: the touch area is the flower where she sees it, even mid-scene. The first touch stops the scene
//   where it is; a tap opens Plus from there; a long press (350 ms) picks it up there and it follows her finger 1:1 while
//   «PLUS» trails by the speed and direction of her hand (and swings round when she turns back); the drop place is kept.
//   A scene, a press without a drag and the way back from Plus all return to the kept place without changing it.
// - Reduced motion (the system), or «ثابتة»: no scene and no idle turn; «PLUS» stays exactly above the flower, a drag
//   still moves it and the drop is final at once.
//
// Threads: the drag writes shared values from the touch responder (no React render per move); every curve and the word's
// spring run on the UI thread (Reanimated). No new native library, so this reaches the installed builds by OTA.
import React, { useCallback, useEffect, useImperativeHandle, useRef } from "react";
import { AppState, Pressable, StyleSheet, View, type GestureResponderEvent } from "react-native";
import Animated, {
  cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useFrameCallback, useSharedValue, withSequence, withTiming, type SharedValue,
} from "react-native-reanimated";
import { Gift, X } from "lucide-react-native";
import { scheduleOnRN } from "react-native-worklets";
import {
  PORTAL_FRAME, PORTAL_MOTION, PORTAL_REST, boundsOf, buildScene, clampPoint, followStep, isLight, nearestFree, pickScene, pointOf, portalStep, sceneGap,
  sceneRoom, settleMs, spotOf, tiltOf, wordAnchor, NatureCareFlower, PlusWord, type Bounds, type Personality, type PortalEffect, type PortalEvent,
  type PortalPhase, type PortalSpot, type PortalVisibility, type Rect, type SceneEase, type SceneId, type Size, type TrackName,
} from "@naturecare/ui";
import { Txt } from "../../../design/kit";
import { usePalette } from "../../../design/Theme";
import { EASE_IN_OUT, EASE_OUT } from "../../../design/motion";
import { font, radius, space } from "../../../design/tokens";

const LOGO = PORTAL_FRAME.logo;
const WORD_H = PORTAL_FRAME.word;
const WORD_W = PORTAL_FRAME.wordWidth;
const GAP = PORTAL_FRAME.gap;
/** The capitals' height of «PLUS» (its drawing is WORD_W × WORD_H with the outline). */
const WORD_CAP = 11;
const NEVER = ReduceMotion.Never;
const EASES: Record<SceneEase, Parameters<typeof withTiming>[1] extends infer C ? C extends { easing?: infer E } ? NonNullable<E> : never : never> = {
  out: EASE_OUT, inOut: EASE_IN_OUT, linear: Easing.linear,
  // Gravity: a jump decelerates to its peak and accelerates back down; `settle` lands with one small overshoot.
  rise: Easing.out(Easing.quad), fall: Easing.in(Easing.quad), settle: Easing.bezier(0.34, 1.4, 0.64, 1),
};
/** How far the word swings round with the flower's turn (degrees at the turn's widest), so it moves with a spin or a
 * flip and never goes round under it. */
const SWING = 26;
const HINT_W = 150;
const SHADOW_W = LOGO * 0.8;
const SHADOW_INK = "#0b1a10";
const TRACKS: readonly TrackName[] = ["x", "y", "rotate", "scaleX", "scaleY", "wr"];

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
  const dark = !isLight(c.surface);

  // The logo centre at its place (or under the finger while dragging) and the scene's offsets.
  const bx = useSharedValue(0);
  const by = useSharedValue(0);
  const v = {
    x: useSharedValue(0), y: useSharedValue(0), rotate: useSharedValue(0), scaleX: useSharedValue(1), scaleY: useSharedValue(1), wr: useSharedValue(0),
  } satisfies Values;
  // The word's spring (its centre, velocity and lean) and the logo's last height, for the push.
  const wx = useSharedValue(0);
  const wy = useSharedValue(0);
  const wvx = useSharedValue(0);
  const wvy = useSharedValue(0);
  const tilt = useSharedValue(0);
  const lastY = useSharedValue(0);
  /** 1: the word jumps to its place on the next frame (a placement at once, the way back from Plus). */
  const reset = useSharedValue(1);
  const lift = useSharedValue(0);
  const press = useSharedValue(0);
  const shown = useSharedValue(0);
  const turn = useSharedValue(0);
  /** 1 while a scene plays: the ground shadow exists only then (and while she lifts it). */
  const airborne = useSharedValue(0);
  const snap = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { snap.set(reduced ? 1 : 0); }, [reduced, snap]);

  const phase = useRef<PortalPhase>("rest");
  const placed = useRef(false);
  const wasMasked = useRef(masked);
  const sceneToken = useRef(0);
  const timers = useRef<{ scene?: ReturnType<typeof setTimeout>; long?: ReturnType<typeof setTimeout>; settle?: ReturnType<typeof setTimeout>; fallback?: ReturnType<typeof setTimeout> }>({});
  const grab = useRef({ id: "", x0: 0, y0: 0, bx: 0, by: 0, t: 0, lx: 0, ly: 0, speed: 0 });
  const appActive = useRef(AppState.currentState === "active");
  const [hinting, setHinting] = React.useState(false);

  const home = useCallback(() => (boundsRef.current ? pointOf(live.current.spot, boundsRef.current) : null), []);

  // ------------------------------------------------------------------------------------------------- the word
  // Every frame while the mark is on screen: the word's place above the logo (swung a little by the logo's turn), then
  // one spring step toward it. At rest the step changes nothing, so no style is recomputed.
  const follower = useFrameCallback((frame) => {
    const cx = bx.get() + v.x.get();
    const cy = by.get() + v.y.get() - lift.get() * 3;
    const swing = Math.sin((v.rotate.get() * Math.PI) / 180) * SWING;
    const target = wordAnchor(cx, cy - lift.get() * 4, swing);
    const dt = frame.timeSincePreviousFrame == null ? 1 / 60 : frame.timeSincePreviousFrame / 1000;
    const logoVy = dt > 0 ? (cy - lastY.get()) / dt : 0;
    lastY.set(cy);
    if (snap.get() || reset.get()) {
      reset.set(0);
      if (wx.get() !== target.x || wy.get() !== target.y) { wx.set(target.x); wy.set(target.y); }
      wvx.set(0); wvy.set(0);
      if (tilt.get() !== 0) tilt.set(0);
      return;
    }
    // What is drawn: squash and stretch pin the flower's base, so a stretched flower's top reaches higher (logoStyle).
    const drawnY = cy + LOGO * (1 - v.scaleY.get());
    const f = followStep({ x: wx.get(), y: wy.get(), vx: wvx.get(), vy: wvy.get() }, target, { x: cx, y: drawnY, vy: logoVy }, dt);
    if (f.x !== wx.get()) wx.set(f.x);
    if (f.y !== wy.get()) wy.set(f.y);
    wvx.set(f.vx); wvy.set(f.vy);
    const lean = tiltOf(f.x - target.x);
    if (lean !== tilt.get()) tilt.set(lean);
  }, false);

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
   * `fold` (her touch mid-scene): the scene's offset becomes part of the place, so the flower stays under her finger. */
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
      v[name].set(instant ? PORTAL_REST[name] : withTiming(PORTAL_REST[name], { duration: fold ? 140 : 220, easing: EASE_OUT, reduceMotion: NEVER }));
    }
    airborne.set(instant ? 0 : withTiming(0, { duration: 160, easing: EASE_OUT, reduceMotion: NEVER }));
    if (phase.current === "scene") dispatch({ type: "sceneEnd" });
  }, [dispatch]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Back to the kept place after a scene was folded in, a press let go or a drag cancelled. */
  const goHome = useCallback((ms = 260) => {
    const target = home();
    if (!target) return;
    const config = { duration: ms, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System };
    bx.set(withTiming(target.x, config));
    by.set(withTiming(target.y, config));
  }, [home, bx, by]);

  /** The mark at its kept place now, the word above it, nothing in flight. */
  const placeNow = useCallback(() => {
    const at = home();
    if (!at) return;
    cancelAnimation(bx); cancelAnimation(by);
    bx.set(at.x); by.set(at.y);
    reset.set(1);
  }, [home, bx, by, reset]);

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
    // Every third scene, once it has landed, the flower turns by one leaf: eight leaves, so 45° ends on the same picture.
    if (sessionHistory.length % 3 === 0) {
      turn.set(withSequence(withTiming(0, { duration: 0 }), withTiming(45, { duration: 900, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }), withTiming(0, { duration: 0 })));
    }
    schedule(false);
  }, [dispatch]); // eslint-disable-line react-hooks/exhaustive-deps

  const roomAt = (at: { x: number; y: number }, limitsNow: Bounds) => sceneRoom(at, limitsNow, live.current.reserved, Math.random);

  const playScene = useCallback((id: SceneId) => {
    const limitsNow = boundsRef.current;
    const at = home();
    if (!limitsNow || !at || phase.current !== "rest") return;
    const scene = buildScene(id, roomAt(at, limitsNow), Math.random() < 0.5 ? 1 : -1);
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
      const next = pickScene({ personality: live.current.personality, history: sessionHistory, room: roomAt(at, limitsNow), random: Math.random });
      if (next) playScene(next);
      else schedule(false);
    }, gap);
  }, [home, playScene]);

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
  // The kept place, fitted to the area: at once the first time, while hidden and before it has appeared (so it never
  // slides in from the default place to hers), with a short move otherwise (a rotation, the side buttons). Never while
  // she holds it.
  useEffect(() => {
    if (!bounds) return;
    if (phase.current === "pressed" || phase.current === "armed" || phase.current === "dragging") return;
    if (!placed.current || visibility === "hidden" || masked || shown.get() < 0.01) {
      placed.current = true;
      placeNow();
      return;
    }
    if (phase.current === "scene") restScene(false);
    goHome(reduced ? 0 : 260);
  }, [spot.fx, spot.fy, bounds?.minX, bounds?.maxX, bounds?.minY, bounds?.maxY]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const hidden = visibility === "hidden" || masked || !bounds;
    const unmasked = wasMasked.current && !masked;
    wasMasked.current = masked;
    if (hidden) {
      clearTimer("scene");
      clearTimer("long");
      if (phase.current === "dragging" || phase.current === "armed" || phase.current === "pressed") cancelGesture();
      restScene(true);
      placeNow();
      cancelAnimation(shown);
      shown.set(masked || reduced ? 0 : withTiming(0, { duration: 120, easing: EASE_OUT }));
      follower.setActive(false);
      return;
    }
    follower.setActive(true);
    // Back from Plus the flight has drawn the mark onto its place: it is simply there (no fade from nothing).
    if (unmasked) { placeNow(); cancelAnimation(shown); shown.set(1); }
    else shown.set(reduced ? 1 : withTiming(1, { duration: 200, easing: EASE_OUT }));
    if (visibility === "quiet") {
      clearTimer("scene");
      if (phase.current === "scene") restScene(false);
      return;
    }
    schedule(!sessionHistory.length);
    return () => clearTimer("scene");
  }, [visibility, masked, !bounds, personality, reduced, !!props.capsule, !!props.intro]); // eslint-disable-line react-hooks/exhaustive-deps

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

  useEffect(() => () => {
    for (const name of Object.keys(timers.current) as (keyof typeof timers.current)[]) clearTimer(name);
    follower.setActive(false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
      if (effect === "drop") { putDown(); goHome(260); finishSettle(280); }
      if (effect === "open") {
        putDown(120);
        // Plus opens from where the flower is now (mid-scene too); the mark waits at its kept place for the way back.
        const origin = { x: bx.get() + v.x.get() - LOGO / 2, y: by.get() + v.y.get() - LOGO / 2, width: LOGO, height: LOGO };
        live.current.onOpen(origin);
        dispatch({ type: "opened" });
        placeNow();
      }
      if (effect === "commit") commitDrop();
      if (effect === "revert") { putDown(); goHome(260); finishSettle(280); }
    }
  }

  function commitDrop() {
    const limitsNow = boundsRef.current;
    if (!limitsNow) return;
    const dropped = { x: bx.get(), y: by.get() };
    const target = nearestFree(dropped, limitsNow, live.current.reserved);
    const moved = Math.hypot(target.x - dropped.x, target.y - dropped.y) > 0.5;
    // No throw: the flower stays where she let go (a short move only out of a reserved zone); the word does the settling.
    if (moved) {
      const config = { duration: live.current.reduced ? 0 : 220, easing: EASE_OUT, reduceMotion: ReduceMotion.System };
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
    const { pageX, pageY, identifier } = e.nativeEvent;
    grab.current = { id: String(identifier), x0: pageX, y0: pageY, bx: bx.get(), by: by.get(), t: Date.now(), lx: pageX, ly: pageY, speed: 0 };
    press.set(withTiming(1, { duration: PORTAL_MOTION.press, easing: EASE_OUT, reduceMotion: NEVER }));
    clearTimer("long");
    timers.current.long = setTimeout(() => apply(dispatch({ type: "longPress" })), PORTAL_MOTION.longPress);
  };

  const onMove = (e: GestureResponderEvent) => {
    const g = grab.current;
    // Only the finger that took it moves it (a second finger on the screen never makes it jump).
    const touch = e.nativeEvent.touches?.find((t) => String(t.identifier) === g.id)
      ?? (String(e.nativeEvent.identifier) === g.id ? e.nativeEvent : null);
    if (!touch) return;
    const { pageX, pageY } = touch;
    const distance = Math.hypot(pageX - g.x0, pageY - g.y0);
    if (phase.current === "pressed" || phase.current === "armed") {
      const effects = dispatch({ type: "move", distance });
      if ((phase.current as PortalPhase) !== "dragging") { if (effects.length) { clearTimer("long"); apply(effects); } return; }
      // The drag starts from where she held it: the place the scene stopped at, never the centre under her finger.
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
    const s = (1 + lift.get() * (PORTAL_MOTION.liftScale - 1)) * (1 - press.get() * 0.04) * (0.94 + 0.06 * shown.get());
    // Squash and stretch about the flower's base, so it presses into the ground instead of shrinking in the air.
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

  // The ground shadow exists only while the flower is in play (lifted by her finger, or in a scene): it stays on the
  // ground under the flower, shrinks and fades as it rises and is darkest as it lands. A soft dark ellipse whose opacity
  // and scale move (never an animated elevation).
  const shadowStyle = useAnimatedStyle(() => {
    const height = Math.max(0, -v.y.get());
    const far = Math.min(1, height / 80);
    return {
      opacity: shown.get() * Math.max(lift.get() * 0.9, airborne.get() * (1 - far * 0.6)),
      transform: [
        { translateX: bx.get() + v.x.get() - SHADOW_W / 2 },
        { translateY: by.get() + LOGO / 2 - 5 + lift.get() * 3 },
        { scaleX: (1 - far * 0.45) * (1 + lift.get() * 0.2) * (2 - v.scaleY.get()) },
      ],
    };
  });

  const wordStyle = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [
      { translateX: wx.get() - WORD_W / 2 },
      { translateY: wy.get() - WORD_H / 2 },
      { rotate: `${tilt.get() + v.wr.get()}deg` },
      { scale: 0.94 + 0.06 * shown.get() },
    ],
  }));

  const turnStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  const besideStyle = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ translateX: bx.get() }, { translateY: by.get() }] }));
  const fadeStyle = useAnimatedStyle(() => ({ opacity: shown.get() }));

  if (!area || !bounds) return null;
  const at = pointOf(spot, bounds);
  const onLeft = at.x < area.width / 2;
  const hidden = visibility === "hidden" || masked;
  const besideBox = onLeft ? { left: at.x + LOGO / 2 + space.sm, right: space.sm } : { right: area.width - at.x + LOGO / 2 + space.sm, left: space.sm };

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} importantForAccessibility={hidden ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={hidden}>
      {/* A soft ground shadow: a wide faint ellipse and a narrow darker core (no blur on Android, so two layers). */}
      <Animated.View pointerEvents="none" style={[styles.shadow, shadowStyle]}>
        <View style={[styles.shadowOuter, { backgroundColor: SHADOW_INK }]} />
        <View style={[styles.shadowCore, { backgroundColor: SHADOW_INK }]} />
      </Animated.View>
      {/* «PLUS» is part of the button's name, so TalkBack never stops on it alone. */}
      <Animated.View pointerEvents="none" testID="portal-word" accessibilityLabel="PLUS" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
        style={[styles.word, wordStyle]}>
        <PlusWord cap={WORD_CAP} color={c.brand} edge={c.surface} />
      </Animated.View>
      <Animated.View testID="portal-logo" collapsable={false} pointerEvents={hidden ? "none" : "auto"}
        accessible accessibilityRole="button" accessibilityLabel="NatureCare Plus — المكافآت والنمو"
        accessibilityHint="يفتح مساحة المكافآت. اضغطي مطوّلاً ثم اسحبي لتغيير مكانها."
        accessibilityActions={[{ name: "activate" }, { name: "moveLeft", label: "نقل إلى اليسار" }, { name: "moveRight", label: "نقل إلى اليمين" }, { name: "reset", label: "استعادة الموضع الافتراضي" }]}
        onAccessibilityAction={(e) => {
          const name = e.nativeEvent.actionName;
          if (name === "activate") { const rest = home(); if (rest) props.onOpen({ x: rest.x - LOGO / 2, y: rest.y - LOGO / 2, width: LOGO, height: LOGO }); }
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
        <Animated.View style={turnStyle}><NatureCareFlower size={LOGO} backing={c.surface} shade={dark ? 1.4 : 1} /></Animated.View>
      </Animated.View>
      {/* The drag hint rides with the mark (it never takes touches). The capsule and the introduction are laid out in the
          area itself, beside the kept place (they only show while the mark rests there), so Android delivers their taps. */}
      {!hidden && hinting && (
        <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.beside, besideStyle]}>
          <View style={[styles.hint, { backgroundColor: c.ink, bottom: LOGO / 2 + WORD_H + GAP + 10,
            left: Math.min(area.width - at.x - HINT_W - space.sm, Math.max(space.sm - at.x, -HINT_W / 2)) }]}>
            <Txt kind="caption" style={{ color: c.surface }}>اسحبي لتغيير المكان</Txt>
          </View>
        </Animated.View>
      )}
      {!hidden && !hinting && !!props.capsule && (
        <Animated.View pointerEvents="box-none" style={[styles.besideBox, { top: at.y - 30, height: 60, justifyContent: "center" }, besideBox,
          { alignItems: onLeft ? "flex-start" : "flex-end" }, fadeStyle]}>
          <Pressable key={props.capsule.key} testID="portal-capsule" accessibilityRole="button" accessibilityLabel={`${props.capsule.label}، في NatureCare Plus`}
            onPress={props.capsule.onPress} hitSlop={8}
            style={({ pressed }) => [styles.capsule, { backgroundColor: c.surface, borderColor: c.gold, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
            <Gift size={15} color={c.goldInk} strokeWidth={1.8} aria-hidden />
            <Txt kind="small" numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.bold, color: c.ink, flexShrink: 1 }}>{props.capsule.label}</Txt>
          </Pressable>
        </Animated.View>
      )}
      {/* The first-time introduction: one line beside the flower, like a capsule, so it never covers the page. A tap on it
          enters; × (or any touch on the page, or a few seconds in view: PortalHost) answers it. */}
      {!hidden && !hinting && !props.capsule && !!props.intro && (
        <Animated.View pointerEvents="box-none" testID="portal-intro" accessibilityRole="alert" style={[styles.besideBox, { top: at.y - 40, height: 80, justifyContent: "center" }, besideBox,
          { alignItems: onLeft ? "flex-start" : "flex-end" }, fadeStyle]}>
          <View style={[styles.capsule, styles.introBubble, { backgroundColor: c.surface, borderColor: c.gold }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="هذه مساحتكِ للمكافآت والنمو. ادخلي إلى NatureCare Plus"
              accessibilityHint="واضغطي مطوّلاً على الشعار ثم اسحبيه لتغيير مكانه." onPress={props.intro.onEnter} hitSlop={6}
              style={({ pressed }) => ({ flexShrink: 1, opacity: pressed ? 0.7 : 1 })}>
              <Txt kind="small" numberOfLines={2} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.bold, color: c.ink }}>هذه مساحتكِ للمكافآت والنمو</Txt>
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
  shadow: { position: "absolute", left: 0, top: 0, width: SHADOW_W, height: 10, alignItems: "center", justifyContent: "center" },
  shadowOuter: { position: "absolute", width: SHADOW_W, height: 10, borderRadius: 5, opacity: 0.08 },
  shadowCore: { position: "absolute", width: SHADOW_W * 0.62, height: 5, borderRadius: 2.5, opacity: 0.16 },
  word: { position: "absolute", left: 0, top: 0, width: WORD_W, height: WORD_H, alignItems: "center", justifyContent: "center", overflow: "visible" },
  beside: { position: "absolute", left: 0, top: 0, width: 0, height: 0 },
  besideBox: { position: "absolute" },
  hint: { position: "absolute", width: HINT_W, alignItems: "center", paddingVertical: 4, paddingHorizontal: space.sm, borderRadius: radius.pill },
  capsule: {
    minHeight: 34, maxWidth: "100%", flexDirection: "row-reverse", alignItems: "center", gap: 6, paddingHorizontal: space.md, paddingVertical: 4,
    borderRadius: radius.pill, borderWidth: 1, shadowColor: "#0b1a10", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4,
  },
  introBubble: { minHeight: 40, paddingVertical: 6, paddingEnd: 6, gap: space.xs },
  introClose: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
