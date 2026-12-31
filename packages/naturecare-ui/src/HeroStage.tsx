// The home's hero stage (owner's brief, 8 December 2026; rules in stage.ts). One frame of a fixed height, the brand's
// deep green, in which the marketer's panels take turns: the frame never grows or shrinks, so nothing under it moves.
//
// What moves, and why:
//  - a turn (feedback and spatial consistency): the content in front leaves 22pt toward where it goes and fades
//    (180 ms, ease-out); the next panel's lines arrive from the other side one after another (300 ms each, 48 ms apart,
//    ease-out), top line first, through `StageRise`; a panel's own figures (a ring, bars, a counter) start with their
//    line (`useStageEntry`). In Arabic the next panel lies to the left: it comes with a drag to the right.
//  - the backdrop (state indication): every panel has its own glow and a large faint mark of its subject; they arrive
//    more slowly than the text and travel half as far under the finger, so the stage reads in depth. The glow's tint
//    is the panel's accent (gold for money, mint for a delivery, amber for what needs her), from the app's palette.
//  - the drag (her own gesture, on the UI thread): the content follows her finger one to one and fades as it goes;
//    past 28% of the width or on a flick the turn completes, otherwise it springs home with the gesture's speed.
//  - the segments (waiting): the panel in front fills its segment over its dwell, linearly, then the next comes. Her
//    finger on the stage holds it; the pause button stops it; a turn of her own restarts the count.
//  - reduced motion: no travel, no glow drift, no turning by itself; panels change with a short fade and the segment
//    in front is drawn full. A screen reader turns the panels with the arrows only (the app passes autoplay false).
//
// Needs react-native-reanimated, react-native-worklets and react-native-gesture-handler; imported from its own path
// (`@naturecare/ui/src/HeroStage`), like SwipeDeck and PageDots, so the kit's index keeps to core Animated.
import React, { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Defs, Path, RadialGradient, Stop } from "react-native-svg";
import Animated, {
  cancelAnimation, Easing, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { landTiming } from "./landTiming";
import { LANDING_GRACE, landFade } from "./readableFade";
import { useReduceMotion, useUITheme } from "./theme";
import { withAlpha } from "./color";
import type { HapticHandler } from "./haptics";
import { STAGE_DWELL, STAGE_FOOTER, stageDrag, stageHeight, stageMotion, stagePlace, stageRelease, stageReleaseSpeed, stageSegments } from "./stage";
import { EASE_OUT } from "./curves";
import { circlePath, rectPath } from "./svgPath";

const NEVER = ReduceMotion.Never;
/** A swipe's turn: the content goes on under the finger's way for this long, then the panels change (ms). */
const RELEASE_MS = 140;

export type StagePanel = {
  id: string;
  /** The glow's tint behind this panel: one of the app's palette colours. */
  accent: string;
  /** Where the glow stands, as a share of the stage (0,0 the top right in reading order). Defaults to the far corner. */
  glow?: { x: number; y: number };
  /** A large faint drawing of the panel's subject in the far corner (an icon, drawn by the app at `size`). */
  mark?: (size: number, color: string) => ReactNode;
  /** A picture filling the panel (a campaign): it settles in slowly and the glow and mark step aside. */
  backdrop?: ReactNode;
  /** How long the panel stays before the next comes. */
  dwell?: number;
  render: () => ReactNode;
};

export type StageCause = "auto" | "button" | "drag";

type Entry = { entering: boolean; dir: number; reduced: boolean; still: boolean };
const EntryContext = createContext<Entry>({ entering: false, dir: 0, reduced: true, still: true });

/** The panel being drawn: whether it is arriving now, from which side, and when its line `order` starts. */
export function useStageEntry() {
  const entry = useContext(EntryContext);
  return useMemo(() => ({
    ...entry,
    /** Milliseconds after the turn at which line `order` starts to arrive. */
    delay: (order: number) => (entry.entering && !entry.reduced ? order * stageMotion.stagger + 60 : 0),
    animate: entry.entering && !entry.reduced,
  }), [entry]);
}

/** One line of a panel: it arrives with the panel, `order` lines after the first. */
export function StageRise({ order = 0, style, children }: { order?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const entry = useStageEntry();
  const from = entry.animate ? 0 : 1;
  const t = useSharedValue(from);
  const side = entry.dir === 0 ? 0 : -entry.dir;
  useEffect(() => {
    if (!entry.animate) { t.set(1); return; }
    t.set(withDelay(entry.delay(order), withTiming(1, { duration: stageMotion.enter, easing: EASE_OUT, reduceMotion: NEVER })));
    // Once per arrival: the line's mount is the turn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const look = useAnimatedStyle(() => ({
    opacity: t.get(),
    transform: [{ translateX: (1 - t.get()) * side * stageMotion.shift }, { translateY: side === 0 ? (1 - t.get()) * 8 : 0 }],
  }));
  return <Animated.View style={[style, look]}>{children}</Animated.View>;
}

type Layer = { id: string; dir: number; leaving: boolean; key: number };

/** Optional detached controls share the same drag, pause and autoplay state as the built-in controls. */
export type StageControls = {
  count: number; index: number; progress: SharedValue<number>; playing: boolean; autoplay: boolean; paused: boolean;
  onPause: () => void; onStep: (by: number) => void;
};
export type StageTransition = "leaf" | "slide" | "dissolve" | "original";

export type StageTrackProps = {
  panels: StagePanel[]; index: number; width: number; height: number; transition: StageTransition;
  reduced: boolean; still: boolean; hold: (held: boolean) => void; advance: (direction:number) => void;
  draw: (panel:StagePanel, key:number, parked:boolean)=>ReactNode;
};
export type HeroStageProps = {
  track?: React.ComponentType<StageTrackProps>;
  footer?: (controls: StageControls) => ReactNode;
  transition?: StageTransition;
  panels: StagePanel[];
  /** The panel in front (the app keeps the place, so a panel that leaves the list never loses her place). */
  index: number;
  /** A turn asked for by the timer, an arrow or a drag: the app moves `index` by `by`. */
  onStep: (by: number, cause: StageCause) => void;
  /** Whether the panels may turn by themselves now (on screen, in the foreground, no screen reader, no reduced motion,
   *  promotions not paused). Her pause button stops them as well. */
  autoplay: boolean;
  onHaptic?: HapticHandler;
  /** A fixed height instead of the stage's own (reviews). */
  height?: number;
  testID?: string;
};

export function HeroStage({ track: Track, panels, index, onStep, autoplay, onHaptic, height: fixed, testID, footer, transition = "original" }: HeroStageProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(Math.max(1, windowWidth - 32));
  const height = fixed ?? stageHeight(width, Math.min(fontScale, 1.6) * (theme.textScale ?? 1));
  const count = panels.length;
  const current = panels[Math.max(0, Math.min(count - 1, index))];

  // The panels drawn: the one in front and, for 180 ms after a turn, the one leaving.
  const cache = useRef(new Map<string, StagePanel>());
  if (!Track) for (const panel of panels) cache.current.set(panel.id, panel);
  const pending = useRef<{ dir: number; quick: boolean }>({ dir: 0, quick: false });
  const serial = useRef(0);
  const [layers, setLayers] = useState<Layer[]>(() => current ? [{ id: current.id, dir: 0, leaving: false, key: 0 }] : []);
  const front = layers.find((layer) => !layer.leaving);
  if (!Track && current && front?.id !== current.id) {
    const { dir, quick } = pending.current;
    pending.current = { dir: 0, quick: false };
    serial.current += 1;
    setLayers((previous) => [
      ...(quick ? [] : previous.filter((layer) => !layer.leaving).map((layer) => ({ ...layer, leaving: true, dir }))),
      { id: current.id, dir, leaving: false, key: serial.current },
    ]);
  }
  const gone = useCallback((key: number) => setLayers((previous) => previous.filter((layer) => layer.key !== key)), []);

  // The turn and the timer.
  const drag = useSharedValue(0);
  const progress = useSharedValue(0);
  const [paused, setPaused] = useState(false);
  const [holding, setHolding] = useState(false);
  const playing = autoplay && !reduced && !paused && !holding && count > 1;
  // A swipe's turn waits for its 140 ms release, and for no longer than its deadline: `told` is the release's own end.
  const release = useRef<{ told: () => void; drop: () => void } | null>(null);
  const dropRelease = useCallback(() => { release.current?.drop(); release.current = null; }, []);
  useEffect(() => dropRelease, [dropRelease]);
  const step = useCallback((by: number, cause: StageCause) => {
    dropRelease();
    pending.current = { dir: by, quick: cause === "drag" };
    progress.set(0);
    onStep(by, cause);
  }, [dropRelease, onStep, progress]);
  const dwell = current?.dwell ?? STAGE_DWELL;
  useEffect(() => {
    if (!playing) { cancelAnimation(progress); return; }
    const left = Math.max(0, 1 - progress.get());
    progress.set(withTiming(1, { duration: dwell * left, easing: Easing.linear, reduceMotion: NEVER }, (finished) => {
      "worklet";
      if (finished) scheduleOnRN(step, 1, "auto");
    }));
    return () => cancelAnimation(progress);
  }, [playing, dwell, current?.id, progress, step]);
  // A new panel in front starts from an untouched place.
  useEffect(() => { drag.set(0); }, [current?.id, drag]);

  // When the finger last moved (ms): a finger held still before it lifts lets go with no speed (stageReleaseSpeed).
  const movedAt = useSharedValue(0);
  const commitDrag = useCallback((by: number) => { onHaptic?.("light"); step(by, "drag"); }, [onHaptic, step]);
  const awaitRelease = useCallback((by: number) => {
    dropRelease();
    let told = () => {};
    const drop = landFade((ended) => { told = ended; return () => {}; }, () => commitDrag(by), RELEASE_MS + LANDING_GRACE);
    release.current = { told, drop };
  }, [commitDrag, dropRelease]);
  const releaseTold = useCallback(() => release.current?.told(), []);
  const grabbed = useCallback(() => { dropRelease(); setHolding(true); }, [dropRelease]);
  const pan = usePanGesture({
    enabled: count > 1,
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    onActivate: () => { "worklet"; scheduleOnRN(grabbed); },
    onUpdate: (e) => { "worklet"; movedAt.set(Date.now()); drag.set(stageDrag(e.translationX, count)); },
    onDeactivate: (e) => {
      "worklet";
      const speed = stageReleaseSpeed(e.velocityX, Date.now() - movedAt.get());
      const by = count > 1 ? stageRelease(e.translationX, speed, width) : 0;
      // With reduced motion a release lands at once: the turn happens (its fade still tells a new panel came) and a
      // short drag is simply back in place.
      if (by !== 0) {
        if (reduced) scheduleOnRN(commitDrag, by);
        else {
          scheduleOnRN(awaitRelease, by);
          drag.set(withTiming(by * width * 0.42, { duration: RELEASE_MS, easing: EASE_OUT, reduceMotion: NEVER }, (finished) => {
            "worklet";
            if (finished) scheduleOnRN(releaseTold);
          }));
        }
      } else {
        drag.set(reduced ? 0 : withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: speed, reduceMotion: NEVER }));
      }
    },
    onFinalize: () => { "worklet"; scheduleOnRN(setHolding, false); },
  });

  // Her finger on the stage holds the panel in front (the story's hold), on every engine.
  const hold = Platform.OS === "web"
    ? { onPointerDown: () => setHolding(true), onPointerUp: () => setHolding(false), onPointerCancel: () => setHolding(false), onPointerLeave: () => setHolding(false) }
    : { onTouchStart: () => setHolding(true), onTouchEnd: () => setHolding(false), onTouchCancel: () => setHolding(false) };

  const onLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next > 0 && next !== width) setWidth(next);
  };
  const edge = theme.heroEdge ?? withAlpha(theme.onHero, 0.1);
  const body = height - STAGE_FOOTER;
  const controls: StageControls = { count, index, progress, playing, autoplay: autoplay && !reduced, paused,
    onPause: () => setPaused((value) => !value), onStep: (by) => step(by, "button") };
  const frame = (
    <View testID={footer ? undefined : testID} onLayout={onLayout} style={[styles.stage, { height: footer ? body : height, borderRadius: theme.radius.xl ?? theme.radius.lg, borderColor: edge }]}>
      <LinearGradient colors={[theme.heroFrom, theme.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
      {/* A sheen from the top edge, like light on lacquer. */}
      <LinearGradient pointerEvents="none" colors={[withAlpha(theme.onHero, 0.09), withAlpha(theme.onHero, 0)]} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 0.55 }} style={StyleSheet.absoluteFill} />
      {Track ? <Track panels={panels} index={index} width={width} height={body} transition={transition} reduced={reduced}
        still={!autoplay} hold={setHolding} advance={commitDrag}
        draw={(panel,key,parked)=><StageLayer layer={{id:panel.id, key, dir:0, leaving:false}}
          panel={panel} width={width} height={body} drag={drag} reduced={reduced} still={!autoplay||parked}
          onGone={gone} transition="original" />} /> : <GestureDetector gesture={pan}>
        <View collapsable={false} style={[styles.body, { height: body }]} {...hold}>
          {layers.map((layer) => {
            const panel = cache.current.get(layer.id);
            if (!panel) return null;
            return <StageLayer key={layer.key} layer={layer} panel={panel} width={width} height={body} drag={drag} reduced={reduced}
              still={!autoplay} onGone={gone} transition={transition} />;
          })}
        </View>
      </GestureDetector>}
      {!footer && <StageFooter {...controls} />}
    </View>
  );
  return footer ? <View testID={testID}>{frame}{footer(controls)}</View> : frame;
}

const StageLayer = memo(function StageLayer({ layer, panel, width, height, drag, reduced, still, onGone, transition }: {
  transition: StageTransition;
  layer: Layer; panel: StagePanel; width: number; height: number; drag: SharedValue<number>; reduced: boolean; still: boolean; onGone: (key: number) => void;
}) {
  const theme = useUITheme();
  const page = reduced || !layer.dir ? "original" : transition;
  const arriving = !layer.leaving && layer.key > 0;
  const presence = useSharedValue(arriving ? 0 : 1);
  const backdrop = useSharedValue(arriving && !reduced ? 0 : 1);
  useEffect(() => {
    if (layer.leaving) {
      // Taken away after its exit, and even if that end is never told.
      return landTiming(presence, 0, { duration: page === "leaf" ? 290 : page === "original" ? stageMotion.exit : 235, easing: EASE_OUT, reduceMotion: NEVER }, () => onGone(layer.key));
    }
    // Reduced motion keeps the fade that tells a new panel came, and drops the travel.
    presence.set(withTiming(1, { duration: reduced ? stageMotion.exit : page === "leaf" ? 465 : page === "original" ? stageMotion.enter : 360, easing: EASE_OUT, reduceMotion: NEVER }));
    if (reduced) { backdrop.set(1); return; }
    backdrop.set(withTiming(1, { duration: stageMotion.backdrop, easing: EASE_OUT, reduceMotion: NEVER }));
  }, [layer.leaving, layer.key, reduced, presence, backdrop, onGone, page]);

  const sign = layer.dir === 0 ? 0 : layer.dir;
  const contentLook = useAnimatedStyle(() => {
    const d = layer.leaving ? 0 : drag.get();
    const travel = layer.leaving ? (1 - presence.get()) * sign * stageMotion.shift : 0;
    const fade = 1 - Math.min(1, Math.abs(d) / Math.max(1, width)) * 0.9;
    const remaining = 1 - presence.get();
    const way = layer.leaving ? sign : -sign;
    if (page === "leaf") return { opacity: presence.get() * fade, transform: [
      { perspective: 1000 }, { translateX: d + remaining * way * width * .68 },
      { rotateY: (remaining * way * (layer.leaving ? 52 : 38)) + "deg" }, { scale: 1 - .07 * remaining },
    ] };
    if (page === "slide") return { opacity: presence.get() * fade, transform: [{ translateX: d + remaining * way * width * .84 }] };
    if (page === "dissolve") return { opacity: presence.get() * fade, transform: [{ translateX: d }, { scale: 1 + (layer.leaving ? .03 : -.05) * remaining }] };
    return { opacity: presence.get() * fade, transform: [{ translateX: d + travel }] };
  });
  const backLook = useAnimatedStyle(() => {
    const d = layer.leaving ? 0 : drag.get();
    const shown = layer.leaving ? presence.get() : backdrop.get();
    const from = layer.leaving ? (1 - presence.get()) * sign * 30 : (1 - backdrop.get()) * -sign * 46;
    return { opacity: shown, transform: [{ translateX: d * 0.5 + from }] };
  });
  const markLook = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${interpolate(backdrop.get(), [0, 1], [-20, -9])}deg` },
      { scale: interpolate(backdrop.get(), [0, 1], [0.86, 1]) },
    ],
  }));
  const pictureLook = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(backdrop.get(), [0, 1], [1.08, 1]) }] }));

  const glow = panel.glow ?? { x: 0.12, y: 0.18 };
  const radiusOfGlow = Math.max(width, height) * 0.62;
  const markSize = Math.round(height * 0.86);
  const entry = useMemo<Entry>(() => ({ entering: arriving, dir: layer.dir, reduced, still }), [arriving, layer.dir, reduced, still]);
  return (
    <Animated.View pointerEvents={layer.leaving ? "none" : "auto"} accessibilityElementsHidden={layer.leaving}
      importantForAccessibility={layer.leaving ? "no-hide-descendants" : "auto"} style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, backLook]}>
        {panel.backdrop ? <Animated.View style={[StyleSheet.absoluteFill, pictureLook]}>{panel.backdrop}</Animated.View> : <>
          {/* The glow: a soft radial light of the panel's accent; the far corner in reading order by default. */}
          <Svg style={StyleSheet.absoluteFill} width={width} height={height}>
            <Defs>
              <RadialGradient id={`glow-${layer.key}`} cx={(1 - glow.x) * width} cy={glow.y * height} r={radiusOfGlow} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={panel.accent} stopOpacity={0.36} />
                <Stop offset="0.55" stopColor={panel.accent} stopOpacity={0.1} />
                <Stop offset="1" stopColor={panel.accent} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            {/* Paths only: this layer mounts on every turn, and a Rect or Circle created on Android without its lengths
                throws in react-native-svg (svgPath.ts). */}
            <Path d={rectPath(0, 0, width, height)} fill={`url(#glow-${layer.key})`} />
            {/* Two fine rings around the glow's centre: the NatureCare seal, barely there. */}
            <Path d={circlePath((1 - glow.x) * width, glow.y * height, radiusOfGlow * 0.42)} stroke={withAlpha(theme.onHero, 0.05)} strokeWidth={1} fill="none" />
            <Path d={circlePath((1 - glow.x) * width, glow.y * height, radiusOfGlow * 0.7)} stroke={withAlpha(theme.onHero, 0.035)} strokeWidth={1} fill="none" />
          </Svg>
          {panel.mark && <Animated.View style={[styles.mark, { width: markSize, height: markSize, left: -markSize * 0.18, bottom: -markSize * 0.2 }, markLook]}>
            {panel.mark(markSize, withAlpha(theme.onHero, 0.075))}
          </Animated.View>}
        </>}
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, contentLook]}>
        <EntryContext.Provider value={entry}>{panel.render()}</EntryContext.Provider>
      </Animated.View>
    </Animated.View>
  );
});

function StageFooter({ count, index, progress, playing, autoplay, paused, onPause, onStep }: StageControls) {
  const theme = useUITheme();
  if (count < 2) return <View style={styles.footer} />;
  const segments = stageSegments(count, index);
  return (
    <View style={styles.footer}>
      <FooterButton label="البطاقة السابقة" onPress={() => onStep(-1)}><Arrow color={theme.onHero} side="previous" /></FooterButton>
      <View accessible accessibilityRole="progressbar" accessibilityLabel={stagePlace(index, count)}
        accessibilityValue={{ min: 1, max: count, now: index + 1 }} style={styles.segments}>
        {segments.map((segment) => <Segment key={segment.index} state={segment.state} edge={segment.edge} progress={progress}
          live={playing || (autoplay && paused)} color={theme.onHero} />)}
      </View>
      <FooterButton label="البطاقة التالية" onPress={() => onStep(1)}><Arrow color={theme.onHero} side="next" /></FooterButton>
      {autoplay && <FooterButton label={paused ? "تشغيل التنقل التلقائي" : "إيقاف التنقل التلقائي"} onPress={onPause}>
        <Playback playing={!paused} color={theme.onHero} />
      </FooterButton>}
    </View>
  );
}

function Segment({ state, edge, progress, live, color }: { state: "seen" | "current" | "ahead"; edge: boolean; progress: SharedValue<number>; live: boolean; color: string }) {
  const fill = useAnimatedStyle(() => ({ width: `${(state === "seen" ? 1 : state === "current" ? (live ? progress.get() : 1) : 0) * 100}%` }));
  return (
    <View style={[styles.segment, { backgroundColor: withAlpha(color, edge ? 0.14 : 0.24), flex: edge ? 0.55 : 1 }]}>
      {/* Absolute and childless: its width moves without laying anything else out, and grows from the right. */}
      <Animated.View style={[styles.segmentFill, { backgroundColor: withAlpha(color, state === "seen" ? 0.72 : 0.95) }, fill]} />
    </View>
  );
}

function FooterButton({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  const theme = useUITheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [styles.button, pressed && { backgroundColor: withAlpha(theme.onHero, 0.12), transform: [{ scale: 0.94 }] }]}>
      {children}
    </Pressable>
  );
}

function Arrow({ color, side }: { color: string; side: "previous" | "next" }) {
  // In Arabic the previous panel lies to the right and the next to the left.
  const d = side === "next" ? "M14.5 6 L8.5 12 L14.5 18" : "M9.5 6 L15.5 12 L9.5 18";
  return <Svg width={20} height={20} viewBox="0 0 24 24"><Path d={d} stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>;
}

function Playback({ playing, color }: { playing: boolean; color: string }) {
  const reduced = useReduceMotion();
  const t = useSharedValue(playing ? 1 : 0);
  useEffect(() => { t.set(reduced ? (playing ? 1 : 0) : withTiming(playing ? 1 : 0, { duration: 180, easing: EASE_OUT, reduceMotion: NEVER })); }, [playing, reduced, t]);
  const pause = useAnimatedStyle(() => ({ opacity: t.get(), transform: [{ scale: 0.7 + t.get() * 0.3 }] }));
  const play = useAnimatedStyle(() => ({ opacity: 1 - t.get(), transform: [{ scale: 1 - t.get() * 0.3 }] }));
  return (
    <View style={styles.playback}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.center, pause]}>
        <Svg width={16} height={16} viewBox="0 0 24 24"><Path d="M8 5v14M16 5v14" stroke={color} strokeWidth={3} strokeLinecap="round" /></Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.center, play]}>
        <Svg width={16} height={16} viewBox="0 0 24 24"><Path d="M8 5.5 L18.5 12 L8 18.5 Z" fill={color} stroke={color} strokeWidth={1.6} strokeLinejoin="round" /></Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, width: "100%" },
  body: { width: "100%", overflow: "hidden" },
  mark: { position: "absolute", alignItems: "center", justifyContent: "center" },
  footer: { height: STAGE_FOOTER, flexDirection: "row-reverse", alignItems: "center", paddingHorizontal: 4 },
  segments: { flex: 1, flexDirection: "row-reverse", alignItems: "center", gap: 5, paddingHorizontal: 6 },
  segment: { height: 3, borderRadius: 2, overflow: "hidden" },
  segmentFill: { position: "absolute", top: 0, bottom: 0, right: 0, borderRadius: 2 },
  button: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  playback: { width: 20, height: 20 },
  center: { alignItems: "center", justifyContent: "center" },
});
