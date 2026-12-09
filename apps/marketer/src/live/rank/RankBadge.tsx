// «اللقب الحي»: the marketer's rank as a living badge (هويتك تكبر مع إنجازك). One component for «حسابي» (compact, on the
// identity card), the club (compact in the hero, large in the level card), «رتبتي» (hero) and a level-up popup.
//
// - Inside a <RankStage> with a `slot`, the stage decides when it plays: one entrance per real page visit, in one place
//   on the screen, and a confirmed upgrade once. Outside a stage it plays only what it is given (`playToken`,
//   `upgradeFrom`), for «رتبتي», the review gallery and a level-up popup.
// - Every frame is computed on the UI thread from one clock (poses.ts); React renders only when a play starts or ends.
// - A touch: the symbol answers the press (a leaf bows, petals open, the wreath draws together, the medal tilts) and
//   «رتبتي» opens a beat later, once the reaction has been seen. A tap mid-scene closes the scene in a fifth of a second
//   and opens «رتبتي» at once; a tap during an upgrade skips it.
// - How often: the full entrance on the first appearance of each place after the app opens (the stage decides, memory.ts
//   scenePlays), then settled at once on every later visit; a tap replays it in «رتبتي».
// - Reduced motion: on that first appearance the motif and the name fade in once over the core (the badge is never
//   blank); later visits show it settled; the upgrade is a cross-fade; nothing travels or turns.
// - The space is reserved: loading and failure keep the badge's frame, and the upgrade line floats over the page, so no
//   name or balance ever moves.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSound } from "../../sound/SoundProvider";
import { AccessibilityInfo, AppState, Dimensions, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import Animated, {
  cancelAnimation, Easing, interpolateColor, ReduceMotion, useAnimatedReaction, useAnimatedStyle, useDerivedValue,
  useSharedValue, withSequence, withTiming, type DerivedValue, type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { usePalette, useTextScale, useThemeName } from "../../design/Theme";
import { useImpact } from "../../design/Feedback";
import { EASE_IN_OUT, EASE_OUT, useReducedMotionSetting } from "../../design/motion";
import { font, radius, scale, space, touch as touchSize } from "../../design/tokens";
import { MaskReveal } from "../../design/MaskReveal";
import { useRankStage } from "./context";
import { scenePose, sweepPose, titlePose, upgradePose, upgradeTitle } from "./poses";
import { adjacentSymbols, previousRank, rankA11yLabel, rankKey, type Rank, type RankFrom, type RankSymbol } from "./rank";
import { rankColors, SPRIG, type RankColors, type RankTone } from "./rankArt";
import { RankSymbolArt, type RankMotion } from "./RankSymbol";
import { nextScene, RANK_SCENES, RANK_TIMING, type SceneId } from "./scenes";

export type RankBadgeSize = "compact" | "large" | "hero";
type ViewRef = React.ComponentRef<typeof View>;
type Phase = "rest" | "entrance" | "upgrade";
type Play = { id: number; kind: "entrance" | "upgrade"; staged: boolean; token: number; done?: (completed: boolean) => void };

const DISC: Record<RankBadgeSize, number> = { compact: 28, large: 64, hero: 104 };
const LINEAR = { easing: Easing.linear, reduceMotion: ReduceMotion.Never } as const;
/** When a badge with something to play looks again as the visit starts (ms): the screen's slide-in lasts 190 ms. */
const LOOK_AGAIN = [120, 300, 600];
/** Where in the upgrade the new name takes over: one light tap there, from the animation's own timeline. */
const UPGRADE_TAP = 0.52;

/** A rank title: Arabic in the app's face, «NatureCare» in the wordmark face, one line or wrapping as a whole. */
export function RankTitle({ title, style, lines }: { title: string; style: StyleProp<TextStyle>; lines?: number }) {
  const size = (StyleSheet.flatten(style)?.fontSize ?? 16) as number;
  return <Text maxFontSizeMultiplier={1.6} numberOfLines={lines} style={[{ writingDirection: "rtl" }, style]}>
    {title.split(/(NatureCare)/).map((part, i) => part === "NatureCare"
      ? <Text key={i} style={{ fontFamily: font.wordmark, fontSize: Math.round(size * 0.94), writingDirection: "ltr" }}>{part}</Text>
      : part)}
  </Text>;
}

function Sprig({ colors, width, progress }: { colors: RankColors; width: number; progress: DerivedValue<number> }) {
  const height = (width / SPRIG.width) * SPRIG.height;
  return <MaskReveal progress={progress}>
    <Svg width={width} height={height} viewBox={`0 0 ${SPRIG.width} ${SPRIG.height}`}>
      {SPRIG.shapes.map((s, i) => s.kind === "path"
        ? <Path key={i} d={s.d} fill={s.fill ? colors[s.fill] : "none"} stroke={s.stroke ? colors[s.stroke] : undefined}
          strokeWidth={s.stroke ? s.width ?? 1 : undefined} strokeLinecap="round" />
        : null)}
    </Svg>
  </MaskReveal>;
}

export type RankBadgeProps = {
  rank: Rank | null;
  size?: RankBadgeSize;
  tone?: RankTone;
  /** Joins the screen's <RankStage> under this name; the stage decides when it plays. */
  slot?: string;
  /** The larger, clearer place wins when the badge is shown twice on one screen. */
  priority?: number;
  /** Staged but never a candidate: the badge keeps the stage's held rank and shows settled, and leaves this visit's
   * entrance (or an upgrade) to another place on the screen (NatureCare Plus while a celebration scrolls to the level
   * card). */
  bench?: boolean;
  /** The rank is still loading: the badge keeps its place with a quiet placeholder. */
  loading?: boolean;
  /** The rank could not be read: the badge says so and opens «رتبتي» to try again. */
  failed?: boolean;
  /** The tap. Default: opens «رتبتي» from the stage. `null`: the symbol only answers the touch («رتبتي» itself). */
  onPress?: (() => void) | null;
  /** Large: the line above the name (it gives way to «وصلتِ إلى …» during an upgrade). Hero: the line under it. */
  caption?: string;
  /** Plays `scene` (or the next scene of the rank) each time this changes. Outside a stage only. */
  playToken?: number;
  scene?: SceneId;
  /** Outside a stage: a scene is about to play («رتبتي» opening from a tap), so the motif and the name wait on the core,
   * exactly the scene's first frame, instead of showing at rest first. Reduced motion shows it settled instead. */
  waiting?: boolean;
  /** Plays the upgrade from this rank (once per `upgradeToken`), for «رتبتي»'s review and a level-up popup. */
  upgradeFrom?: RankFrom | null;
  upgradeToken?: number;
  /** The upgrade ended: `completed` false when it was interrupted (the app went to the background). */
  onUpgradeEnd?: (completed: boolean) => void;
  /** Plays the touch reaction each time this changes (review gallery). */
  touchToken?: number;
  /** Overrides the system's reduced-motion setting (review gallery). */
  reduced?: boolean;
  /** The line right under a compact badge (her team on the identity card): the badge writes how far it has given way
   * to the floating «وصلتِ إلى …» (0..1), so the screen fades it out before the line shows and back once it has gone. */
  under?: SharedValue<number>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function RankBadge({ rank, size = "compact", tone = "surface", slot, priority = 1, bench = false, loading = false, failed = false, onPress, caption,
  playToken, scene: chosenScene, waiting = false, upgradeFrom, upgradeToken, onUpgradeEnd, touchToken, reduced: reducedProp, under, style, testID }: RankBadgeProps) {
  const palette = usePalette();
  const theme = useThemeName();
  const textScale = useTextScale();
  // The app's live setting (system or web, followed while the app runs); the review gallery can still override it.
  const systemReduced = useReducedMotionSetting();
  const reduced = reducedProp ?? systemReduced;
  const impact = useImpact();
  const stage = useRankStage();
  const staged = !!stage && !!slot;
  const [phase, setPhase] = useState<Phase>("rest");
  // Until a confirmed upgrade plays here, the badge keeps the rank she last saw: the new rank never shows at rest first.
  const held = staged && phase !== "upgrade" && !!rank && stage!.held && stage!.rank?.position === rank.position ? stage!.held : null;
  const symbol: RankSymbol = held?.symbol ?? rank?.symbol ?? "twig";
  const shownTitle = held?.title ?? rank?.tier.title ?? "";
  const colors = useMemo(() => rankColors(palette, theme, tone, symbol), [palette, theme, tone, symbol]);
  const disc = DISC[size];

  // A badge that mounts waiting for its scene starts with its motif held back (never painted once at rest first).
  const hush = useSharedValue(waiting && !reduced ? 0 : 1), p = useSharedValue(1), sceneValue = useSharedValue<SceneId>(RANK_SCENES[symbol][0]), touchValue = useSharedValue(0),
    sweep = useSharedValue(0), up = useSharedValue(1), mode = useSharedValue(0), adjacent = useSharedValue(true), calm = useSharedValue(0);
  // One stable object, so the memoised symbol art never re-renders for it.
  const motion = useMemo<RankMotion>(() => ({ hush, p, scene: sceneValue, touch: touchValue, sweep, up, mode, adjacent, calm }),
    [hush, p, sceneValue, touchValue, sweep, up, mode, adjacent, calm]);
  const [shownScene, setShownScene] = useState<SceneId | null>(null);
  const [plays, setPlays] = useState(0);
  const [from, setFrom] = useState<RankFrom | null>(null);
  const fromColors = useMemo(() => (from ? rankColors(palette, theme, tone, from.symbol) : colors), [from, palette, theme, tone, colors]);

  const playing = useRef<Play | null>(null);
  /** The motif and the name are held back (the badge waits on its core for its scene). */
  const hushed = useRef(false);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** This upgrade's tap has been given. */
  const buzzed = useRef(false);
  /** «رتبتي» is about to open after a tap at rest. */
  const opening = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The latest props for callbacks that outlive a render (the UI thread's end of a play, timers).
  const sound = useSound();
  const live = useRef({ reduced, symbol, rank, stage, impact, onUpgradeEnd, sound });
  useLayoutEffect(() => { live.current = { reduced, symbol, rank, stage, impact, onUpgradeEnd, sound }; });
  const root = useRef<ViewRef>(null);
  /** The focusable part: «رتبتي» returns focus here when it closes. */
  const press = useRef<ViewRef>(null);
  const mounted = useRef(true);

  // ---- layers only while something moves ----
  // At rest the symbol is one flat SVG (RankSymbol.tsx); its parts become animated layers only while a scene, an
  // upgrade, a touch, the wait on its core or the quiet appearance after it runs, then fold back into one drawing.
  const [awake, setAwake] = useState(false);
  const sleep = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Keeps the layers for `ms` (or until a play ends). */
  const wake = useCallback((ms?: number) => {
    clearTimeout(sleep.current);
    setAwake(true);
    if (ms !== undefined) sleep.current = setTimeout(() => { if (mounted.current) setAwake(false); }, ms);
  }, []);

  // ---- plays ----
  const end = useCallback((id: number, completed = true) => {
    const current = playing.current;
    if (!current || current.id !== id) return;
    playing.current = null;
    clearTimeout(timer.current);
    cancelAnimation(motion.p);
    cancelAnimation(motion.up);
    motion.p.set(1);
    motion.up.set(1);
    motion.mode.set(0);
    motion.calm.set(0);
    clearTimeout(sleep.current);
    if (mounted.current) { setFrom(null); setPhase("rest"); setAwake(false); }
    current.done?.(completed);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- shared values are stable

  const begin = useCallback((kind: Play["kind"], staged: boolean, token: number, done?: Play["done"]) => {
    if (playing.current) end(playing.current.id, false);
    const id = ++seq.current;
    playing.current = { id, kind, staged, token, done };
    cancelAnimation(motion.touch);
    cancelAnimation(motion.sweep);
    motion.touch.set(0);
    motion.sweep.set(0);
    setPhase(kind);
    setPlays((n) => n + 1);
    return id;
  }, [end]); // eslint-disable-line react-hooks/exhaustive-deps

  const playScene = useCallback((scene: SceneId, staged: boolean, token: number, done?: Play["done"]) => {
    const id = begin("entrance", staged, token, done);
    setShownScene(scene);
    cancelAnimation(motion.hush);
    const waited = hushed.current;
    hushed.current = false;
    motion.mode.set(0);
    motion.scene.set(scene);
    if (live.current.reduced) {
      // Reduced motion: the complete badge. If it waited on its core, the motif and the name fade in once; otherwise it
      // is already settled and stays so (never a blink).
      motion.hush.set(waited ? withTiming(1, { duration: RANK_TIMING.fade, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }) : 1);
      motion.p.set(1);
      timer.current = setTimeout(() => end(id), RANK_TIMING.fade);
      return;
    }
    motion.hush.set(1); // the scene's first frame is the waiting frame: the motif starts from nothing
    const duration = RANK_TIMING.scene[scene];
    motion.p.set(0);
    motion.p.set(withTiming(1, { duration, ...LINEAR }, (finished) => {
      "worklet";
      if (finished) scheduleOnRN(end, id, true);
    }));
    // The UI thread's callback ends the play; this covers a lost callback.
    timer.current = setTimeout(() => end(id), duration + 600);
  }, [begin, end]); // eslint-disable-line react-hooks/exhaustive-deps

  /** One light tap as the new name takes over (the app's haptics preference decides), once per upgrade. */
  const buzz = useCallback(() => {
    if (buzzed.current) return;
    buzzed.current = true;
    live.current.impact();
    // The rank's fanfare lands with the new name (assets/sounds: «زمرّد» or «ذهب»).
    live.current.sound("rank");
  }, []);

  const playUpgrade = useCallback((previous: RankFrom, staged: boolean, token: number, done?: Play["done"]) => {
    const { rank: current, reduced: calm } = live.current;
    if (!current) return;
    const id = begin("upgrade", staged, token, done);
    cancelAnimation(motion.hush);
    motion.hush.set(1);
    hushed.current = false;
    setFrom(previous);
    setShownScene(null);
    motion.adjacent.set(adjacentSymbols(previous.symbol, current.symbol));
    motion.calm.set(calm ? 1 : 0);
    motion.mode.set(1);
    motion.up.set(0);
    buzzed.current = false;
    const duration = RANK_TIMING.upgrade;
    // The tap comes from the animation's own timeline, so it lands on the frame where the new name takes over even when
    // the JS thread is busy; with reduced motion the new name is there at once, and so is the tap.
    motion.up.set(withSequence(
      withTiming(UPGRADE_TAP, { duration: duration * UPGRADE_TAP, ...LINEAR }, (finished) => {
        "worklet";
        if (finished) scheduleOnRN(buzz);
      }),
      withTiming(1, { duration: duration * (1 - UPGRADE_TAP), ...LINEAR }, (finished) => {
        "worklet";
        if (finished) scheduleOnRN(end, id, true);
      })));
    if (calm) buzz();
    timer.current = setTimeout(() => end(id), duration + 600);
    AccessibilityInfo.announceForAccessibility(`وصلتِ إلى ${current.tier.title}`);
  }, [begin, end, buzz]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Closes what is playing quickly (a tap): the remaining motion runs in a fifth of a second. */
  const settle = useCallback(() => {
    const current = playing.current;
    if (!current) return;
    const id = current.id;
    if (current.kind === "upgrade") buzz(); // the new name takes over now
    const value = current.kind === "entrance" ? motion.p : motion.up;
    value.set(withTiming(1, { duration: RANK_TIMING.settle, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }, (finished) => {
      "worklet";
      if (finished) scheduleOnRN(end, id, true);
    }));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => end(id), RANK_TIMING.settle + 400);
  }, [end, buzz]); // eslint-disable-line react-hooks/exhaustive-deps

  const pressIn = useCallback(() => {
    if (playing.current || live.current.reduced) return;
    wake();
    motion.touch.set(withTiming(1, { duration: 150, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pressOut = useCallback(() => {
    if (playing.current || live.current.reduced) return;
    wake(RANK_TIMING.sweep + 80);
    motion.touch.set(withTiming(0, { duration: 230, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.Never }));
    const s = live.current.symbol;
    if (s === "wreath" || s === "medal") { motion.sweep.set(0); motion.sweep.set(withTiming(1, { duration: RANK_TIMING.sweep, ...LINEAR })); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The visit the badge has settled for: played, or shown quietly because the scene went elsewhere.
  const visitKey = stage ? (stage.active ? stage.visit : stage.visit + 1) : 0;
  const [settledVisit, setSettledVisit] = useState(-1);

  // ---- the stage's command ----
  const mine = staged && stage!.command?.slot === slot ? stage!.command : null;
  useLayoutEffect(() => {
    const current = playing.current;
    if (!mine) { if (current?.staged) end(current.id, false); return; }
    if (current?.staged && current.token === mine.token) return;
    const finish = (completed: boolean) => { if (completed) live.current.stage?.finish(slot!, mine.token); };
    if (mine.mode === "upgrade" && mine.upgrade && live.current.rank) playUpgrade(previousRank(live.current.rank, mine.upgrade), true, mine.token, finish);
    else if (mine.mode === "entrance" && mine.scene) playScene(mine.scene, true, mine.token, finish);
    setSettledVisit(visitKey);
  }, [mine?.token, mine?.scene]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- manual plays (outside a stage) ----
  // Before paint, so a badge that waited on its core goes straight into its scene.
  const lastManual = useRef<SceneId | null>(null);
  useLayoutEffect(() => {
    if (!playToken || !rank) return;
    const scene = chosenScene && RANK_SCENES[rank.symbol].includes(chosenScene) ? chosenScene : nextScene(rank.symbol, lastManual.current);
    lastManual.current = scene;
    playScene(scene, false, 0);
  }, [playToken]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!upgradeFrom || !rank) return;
    playUpgrade(upgradeFrom, false, 0, (completed) => live.current.onUpgradeEnd?.(completed));
  }, [upgradeToken, upgradeFrom?.position, upgradeFrom?.symbol, rankKey(rank)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!touchToken || playing.current) return;
    const quick = live.current.reduced;
    if (quick) return;
    wake(RANK_TIMING.sweep + 80);
    motion.touch.set(withSequence(withTiming(1, { duration: 150, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }),
      withTiming(0, { duration: 230, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.Never })));
    if (symbol === "wreath" || symbol === "medal") { motion.sweep.set(0); motion.sweep.set(withTiming(1, { duration: RANK_TIMING.sweep, ...LINEAR })); }
  }, [touchToken]); // eslint-disable-line react-hooks/exhaustive-deps

  // The app in the background: whatever plays stops at rest (the stage replays an unfinished upgrade later).
  useEffect(() => {
    const sub = AppState.addEventListener("change", (status) => { if (status !== "active" && playing.current) end(playing.current.id, false); });
    return () => sub.remove();
  }, [end]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
      clearTimeout(opening.current);
      clearTimeout(sleep.current);
      cancelAnimation(motion.p); cancelAnimation(motion.up); cancelAnimation(motion.touch); cancelAnimation(motion.sweep);
      playing.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- on screen? (a stage badge joins only while it is visible with a rank) ----
  const check = useCallback(() => {
    const s = live.current.stage;
    if (!s || !slot) return;
    const r = live.current.rank;
    if (!r || !s.active || bench) { s.gone(slot); return; }
    root.current?.measureInWindow((x, y, w, h) => {
      if (!mounted.current) return;
      const win = Dimensions.get("window");
      const visible = w > 0 && h > 0 && y < win.height && y + h > 0 && x < win.width && x + w > 0;
      if (visible) s.ready(slot, priority, r); else s.gone(slot);
    });
  }, [slot, priority, bench]);
  useEffect(() => { check(); }, [check, stage?.active, stage?.visit, rankKey(rank)]); // eslint-disable-line react-hooks/exhaustive-deps
  // While something is still to play, look again when the page scrolls or its content changes size (RankScrollView), when
  // the window changes, and a few times as the visit starts (a page sliding in, a layout settling, move the badge without
  // a scroll). Joining again with the same values changes nothing; it all stops once the scene or the upgrade has played.
  const looking = staged && !!rank && !!stage?.active && !!stage?.waiting;
  useEffect(() => {
    if (!looking) return;
    const stop = live.current.stage?.look(check);
    const window = Dimensions.addEventListener("change", check);
    const settling = LOOK_AGAIN.map((ms) => setTimeout(check, ms));
    return () => { stop?.(); window.remove(); settling.forEach(clearTimeout); };
  }, [looking, check]);
  useEffect(() => () => { if (slot) live.current.stage?.gone(slot); }, [slot]);

  // ---- waiting on its core while this visit's entrance is decided ----
  // The ring, the core and the frame stay (never a blank badge); only the motif and the name wait, which is exactly the
  // first frame of every scene, so the scene picks up from it and the rest pose never flashes first. An upgrade still to
  // play starts from the complete old rank, so nothing waits then.
  const veiled = !!rank && phase === "rest"
    && (staged ? !bench && stage!.pending && !held && settledVisit !== visitKey : waiting && !reduced);
  const wasVeiled = useRef(false);
  useLayoutEffect(() => {
    // How long the layers stay: through the wait (until a play ends), or through the quiet appearance.
    let keep: number | "play" | null = null;
    if (veiled) { cancelAnimation(motion.hush); motion.hush.set(0); hushed.current = true; keep = "play"; }
    // The scene went elsewhere (or nothing plays): the motif and the name appear quietly.
    else if (wasVeiled.current && !playing.current) {
      hushed.current = false;
      keep = RANK_TIMING.fade + 80;
      motion.hush.set(withTiming(1, { duration: RANK_TIMING.fade, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }));
    }
    wasVeiled.current = veiled;
    // Before paint, so the waiting badge never folds into its complete flat drawing for a frame.
    if (keep !== null) wake(keep === "play" ? undefined : keep);
  }, [veiled]); // eslint-disable-line react-hooks/exhaustive-deps -- shared values are stable
  useEffect(() => {
    if (!veiled) return;
    // Not on screen or never chosen: never stay hidden.
    const t = setTimeout(() => setSettledVisit(visitKey), 450);
    return () => clearTimeout(t);
  }, [veiled, visitKey]);

  const layered = phase !== "rest" || veiled || awake;

  // ---- animated styles ----
  const titleD = useDerivedValue(() => (motion.mode.get() === 1 ? 1 : titlePose(symbol, motion.scene.get(), motion.p.get()).d));
  const sprigD = useDerivedValue(() => (motion.mode.get() === 1 ? 1 : scenePose(symbol, motion.scene.get(), "sprig", motion.p.get()).d));
  const titleStyle = useAnimatedStyle(() => {
    if (motion.mode.get() === 1) return { opacity: upgradeTitle(motion.up.get(), motion.calm.get() === 1).after, transform: [{ translateY: 0 }, { scale: 1 }] };
    const t = titlePose(symbol, motion.scene.get(), motion.p.get());
    return { opacity: t.o * motion.hush.get(), transform: [{ translateY: t.y }, { scale: t.s }] };
  });
  const oldTitleStyle = useAnimatedStyle(() => ({ opacity: motion.mode.get() === 1 ? upgradeTitle(motion.up.get(), motion.calm.get() === 1).before : 0 }));
  // «وصلتِ إلى …» is wiped in from the right as a whole line, opaque, so the line it covers (the team, or the caption)
  // never shows through it; with reduced motion it simply fades.
  const lineD = useDerivedValue(() => (motion.mode.get() === 1 ? upgradeTitle(motion.up.get(), motion.calm.get() === 1).line : 0));
  const lineReveal = useDerivedValue(() => (motion.calm.get() === 1 ? 1 : lineD.get()));
  const lineStyle = useAnimatedStyle(() => ({ opacity: motion.calm.get() === 1 ? lineD.get() : lineD.get() > 0.001 ? 1 : 0 }));
  // The caption it covers (or the screen's line under the badge) is gone before any of the line shows, and comes back
  // only once the line has gone.
  const coverD = useDerivedValue(() => (motion.mode.get() === 1 ? upgradeTitle(motion.up.get(), motion.calm.get() === 1).cover : 0));
  const captionStyle = useAnimatedStyle(() => ({ opacity: 1 - coverD.get() }));
  useAnimatedReaction(() => coverD.get(), (v, before) => { if (under && v !== before) under.set(v); }, [under]);
  const sprigStyle = useAnimatedStyle(() => ({ opacity: motion.mode.get() === 1 ? 1 : scenePose(symbol, motion.scene.get(), "sprig", motion.p.get()).o * motion.hush.get() }));
  const band = Math.max(8, disc * 0.3);
  const shineStyle = useAnimatedStyle(() => {
    let q = motion.mode.get() === 1 ? (motion.calm.get() === 1 ? { o: 0, d: 0 } : upgradePose(symbol, "shine", motion.up.get(), motion.adjacent.get()))
      : scenePose(symbol, motion.scene.get(), "shine", motion.p.get());
    const w = sweepPose(symbol, "shine", motion.sweep.get());
    if (w.o > q.o) q = w;
    // From the right edge (where Arabic starts) to the left.
    return { opacity: q.o, transform: [{ translateX: disc - q.d * (disc + band) }, { rotate: "18deg" }] };
  });
  const frameStyle = useAnimatedStyle(() => {
    const after = motion.mode.get() === 1 ? upgradeTitle(motion.up.get(), motion.calm.get() === 1).after : 1;
    return { borderColor: interpolateColor(after, [0, 1], [fromColors.ornament, colors.ornament]) };
  });

  // ---- what it shows ----
  const ink = colors.text;
  const typeRole = size === "compact" ? scale.caption : scale.title;
  const titleText: TextStyle = {
    fontFamily: font.bold, fontSize: Math.round(typeRole.size * textScale), lineHeight: Math.round(typeRole.line * textScale), color: ink,
    textAlign: size === "hero" ? "center" : "right",
  };
  const captionText: TextStyle = {
    fontFamily: font.regular, fontSize: Math.round(scale.caption.size * textScale), lineHeight: Math.round(scale.caption.line * textScale),
    color: colors.subtitle, textAlign: size === "hero" ? "center" : "right", writingDirection: "rtl",
  };
  const reachedLine = rank ? `وصلتِ إلى ${rank.tier.title}` : "";
  const dataSet = { dataSet: { rankPhase: phase, rankScene: shownScene ?? "", rankPlays: String(plays), rankSymbol: rank ? symbol : "", rankVeiled: veiled ? "1" : "0", rankLayered: layered ? "1" : "0" } };
  const open = onPress === undefined ? () => live.current.stage?.open(press) : onPress;

  if (!rank) {
    if (!loading && !failed) return null;
    // A quiet placeholder of the same size: nothing moves when the rank arrives.
    const label = loading ? "جارٍ تحميل رتبتك" : "تعذّر تحميل رتبتك، عرض التفاصيل";
    const canOpen = failed && !!stage && onPress !== null;
    return <View ref={root} collapsable={false} testID={testID} style={[size === "compact" ? styles.compactRoot : styles.root, style]}>
      <Pressable disabled={!canOpen} accessibilityRole={canOpen ? "button" : "text"} accessibilityLabel={label}
        onPress={canOpen ? () => stage!.open(press) : undefined} ref={press} hitSlop={size === "compact" ? { top: 8, bottom: 8 } : undefined}
        // The placeholder has no touch animation of its own, so a press that can open dims it as the badge does with
        // reduced motion. A disabled Pressable never reports pressed, so while loading it stays still.
        style={({ pressed }) => [size === "compact" ? [styles.pill, { backgroundColor: colors.frameFill, borderColor: alphaLine(colors) }] : styles.largeRow,
          pressed ? { opacity: 0.82 } : null]}>
        <View style={{ width: disc, height: disc, borderRadius: disc / 2, backgroundColor: colors.disc }} />
        {loading
          ? <View style={{ width: size === "compact" ? 56 : 120, height: Math.round(typeRole.size * textScale * 0.7), marginVertical: Math.round(typeRole.size * textScale * 0.25), borderRadius: radius.sm, backgroundColor: colors.disc }} />
          : <Text maxFontSizeMultiplier={1.6} style={[captionText, { color: colors.subtitle }]}>الرتبة غير متاحة</Text>}
      </Pressable>
    </View>;
  }

  // Keyed by the name: a new name mounts with its first frame computed from what plays now (an upgrade starts with it
  // hidden), never painted once at rest first.
  const title = <View>
    <MaskReveal key={shownTitle} progress={titleD}>
      <Animated.View style={titleStyle}><RankTitle title={shownTitle} style={titleText} lines={size === "compact" ? 1 : undefined} /></Animated.View>
    </MaskReveal>
    {from && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, oldTitleStyle]}>
      <RankTitle title={from.title} style={titleText} lines={1} />
    </Animated.View>}
  </View>;
  const symbolView = <View style={{ width: disc, height: disc }}>
    <RankSymbolArt key={symbol} symbol={symbol} size={disc} colors={colors} motion={layered ? motion : undefined} />
    {from && <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <RankSymbolArt symbol={from.symbol} size={disc} colors={fromColors} bare motion={motion} leaving={symbol} />
    </View>}
    {layered && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: disc / 2, overflow: "hidden" }]}>
      <Animated.View style={[{ position: "absolute", top: -disc * 0.3, left: 0, width: band, height: disc * 1.6, backgroundColor: "rgba(255,255,255,0.42)" }, shineStyle]} />
    </View>}
  </View>;
  const sprig = size !== "compact" && <View style={[styles.ornament, size === "hero" && { alignSelf: "center" }]}>
    {symbol === "twig" && <Animated.View style={sprigStyle}><Sprig colors={colors} width={size === "hero" ? 60 : 48} progress={sprigD} /></Animated.View>}
  </View>;
  const label = onPress === null ? `رتبتك ${shownTitle}` : rankA11yLabel({ tier: { title: shownTitle } });

  let body: React.ReactNode;
  if (size === "compact") {
    body = <Animated.View style={[styles.pill, { backgroundColor: colors.frameFill, borderWidth: symbol === "medal" ? 1.5 : 1 }, frameStyle]}>
      <Animated.View style={styles.pillInner}>
        {symbolView}
        <View style={styles.shrink}>{title}</View>
      </Animated.View>
    </Animated.View>;
  } else if (size === "large") {
    body = <Animated.View style={styles.largeRow}>
      {symbolView}
      <View style={styles.flex}>
        <View>
          <Animated.View style={captionStyle}><Text maxFontSizeMultiplier={1.6} style={captionText}>{caption ?? " "}</Text></Animated.View>
          {from && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, lineStyle]}>
            <MaskReveal progress={lineReveal}>
              <RankTitle title={reachedLine} style={[captionText, { fontFamily: font.bold, color: tone === "hero" ? colors.gold : palette.goldInk }]} lines={1} />
            </MaskReveal>
          </Animated.View>}
        </View>
        {title}
        {sprig}
      </View>
    </Animated.View>;
  } else {
    body = <Animated.View style={styles.heroColumn}>
      {symbolView}
      <View style={styles.heroTitle}>{title}</View>
      {sprig}
      {!!caption && <Text maxFontSizeMultiplier={1.6} style={captionText}>{caption}</Text>}
    </Animated.View>;
  }

  return <View ref={root} collapsable={false} onLayout={check} testID={testID} {...(dataSet as object)}
    style={[size === "compact" ? styles.compactRoot : styles.root, style]}>
    <Pressable ref={press} accessibilityRole={onPress === null ? "image" : "button"} accessibilityLabel={label}
      hitSlop={size === "compact" ? { top: Math.max(0, (touchSize - 32) / 2), bottom: Math.max(0, (touchSize - 32) / 2) } : undefined}
      onPressIn={pressIn} onPressOut={pressOut}
      onPress={() => {
        const current = playing.current;
        if (current?.kind === "upgrade") { settle(); return; } // a tap skips the upgrade (it counts as seen)
        if (current) { settle(); open?.(); return; } // mid-scene: close it at once and open the details
        live.current.impact();
        if (!open) return;
        // At rest the touch reaction is seen first: «رتبتي» opens a beat later (at once with reduced motion, which has none).
        if (live.current.reduced) { open(); return; }
        if (opening.current) return; // already on its way
        opening.current = setTimeout(() => { opening.current = undefined; if (mounted.current) open(); }, RANK_TIMING.opens);
      }}
      style={({ pressed }) => [size === "compact" ? styles.compactPress : null, reduced && pressed ? { opacity: 0.82 } : null]}>
      {body}
    </Pressable>
    {from && size === "compact" && <Animated.View pointerEvents="none" style={[styles.bubbleSpace, lineStyle]}>
      <MaskReveal progress={lineReveal} style={styles.bubbleMask}>
        <View style={[styles.bubble, { backgroundColor: colors.bubble }]}>
          <RankTitle title={reachedLine} lines={1} style={[captionText, { fontFamily: font.bold, color: colors.bubbleInk }]} />
        </View>
      </MaskReveal>
    </Animated.View>}
  </View>;
}

const alphaLine = (colors: RankColors) => colors.ring;

const styles = StyleSheet.create({
  root: { alignSelf: "stretch" },
  compactRoot: { alignSelf: "flex-end", zIndex: 3, maxWidth: "100%" },
  compactPress: { maxWidth: "100%" },
  pill: { flexDirection: "row-reverse", alignItems: "center", gap: space.xs + 2, minHeight: 32, paddingVertical: 1, paddingRight: 1, paddingLeft: space.md - 2, borderRadius: radius.pill, borderWidth: 1, overflow: "hidden", maxWidth: "100%" },
  pillInner: { flexDirection: "row-reverse", alignItems: "center", gap: space.xs + 2, flexShrink: 1 },
  shrink: { flexShrink: 1, minWidth: 0 },
  flex: { flex: 1, minWidth: 0 },
  largeRow: { flexDirection: "row-reverse", alignItems: "center", gap: space.md },
  heroColumn: { alignItems: "center", gap: space.xs },
  heroTitle: { alignSelf: "stretch", alignItems: "center", marginTop: space.xs },
  ornament: { height: 10, justifyContent: "center", alignItems: "flex-end" },
  bubbleSpace: { position: "absolute", top: "100%", right: 0, width: 260, alignItems: "flex-end", paddingTop: space.xs, zIndex: 4 },
  bubble: { paddingHorizontal: space.md, paddingVertical: 2, borderRadius: radius.pill, maxWidth: 260 },
  bubbleMask: { borderRadius: radius.pill, maxWidth: 260 },
});
