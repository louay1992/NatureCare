import { CatalogueImage } from "../imageCache/CatalogueImage";
import { catalogueOrigin } from "../config";
import { allowed, originalPhoto, previewPhoto } from "../imageCache/engine";
import { canPrefetch } from "../imageCache/runtime";
import React, { useEffect, useRef, useState } from "react";
import { dragSurface, SkeletonBlock, ToastLayer, NatureCareUIProvider, useUITheme } from "@naturecare/ui";
import { NightDim } from "../../design/NightDim";
import { useEvent } from "expo";
import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { VideoView, useVideoPlayer, type VideoPlayer } from "expo-video";
import { ChevronLeft, ChevronRight, ImageIcon, Maximize, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX, X, ZoomIn, ZoomOut } from "lucide-react-native";
import { ActivityIndicator, AppState, Modal, PanResponder, Platform, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";
import Animated, { Easing, ReduceMotion, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Circle } from "react-native-svg";
import { Button, Txt } from "../../design/kit";
import { landTiming } from "@naturecare/ui/src/landTiming";
import { DeckDots, SwipeDeck } from "@naturecare/ui/src/SwipeDeck";
import { useSound, useSoundEnabled } from "../../sound/SoundProvider";
import { useCollection } from "../collection/CollectionContext";
import { useCollectionPalette } from "../collection/collectionPalette";
import { DownloadButton } from "@naturecare/ui/src/DownloadButton";
import { useKitHaptics } from "../../design/Feedback";
import { deckStep, releaseSpeed } from "@naturecare/ui/src/deck";
import { useReducedMotionSetting } from "../../design/motion";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles, useTextScale } from "../../design/Theme";
import type { Product } from "../model";
import { coverOf } from "../parts";
import { mediaInfo } from "./cards";
import { IconButton, rtlRow } from "./controls";
import { firstOfKind, mediaKinds, productMedia, wrapFrame, type Media } from "./media";
import { Panorama } from "./Panorama";
import { useWebBack } from "../web/history";
import { playVideo } from "../web/playVideo";
import { savedKind } from "./mediaFile";
import { savedWhat, useMediaSaves } from "./useMediaSaves";

// Above every worklet: a worklet captures what it uses when the module loads.
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

/** Keep gestures and the frame mounted while a lightweight preview gives way to
 * the actual bytes. Neighbouring cards never mount an original. */
function ProductPhoto({ url, preview, label, focused, dark, onFailure }: {
  url: string; preview: string; label: string; focused: boolean; dark?: boolean; onFailure?: () => void;
}) {
  const reduced = useReducedMotionSetting();
  const styles = useStyles();
  const color = usePalette();
  const [small, setSmall] = useState<"waiting" | "ready" | "failed">("waiting");
  const [full, setFull] = useState<"idle" | "waiting" | "ready" | "failed">(dark ? "waiting" : "idle");
  const [attempt, retry] = useState(0);
  if (!focused && full !== "idle") setFull("idle");
  useEffect(() => {
    if (!focused || dark) return;
    // Let quick turns finish before spending data on an intermediate product.
    const timer = setTimeout(() => setFull("waiting"), 140);
    return () => clearTimeout(timer);
  }, [focused, dark]);
  const original = focused && full !== "idle";
  const ready = original && full === "ready";
  return (
    <View style={styles.fill}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill} accessible accessibilityLabel={label} accessibilityRole="image">
        {!ready && small !== "ready" && full !== "failed" && (dark
          ? <View style={styles.state}><ActivityIndicator color={color.onHero} accessibilityLabel="جاري تحميل الصورة" /></View>
          : <SkeletonBlock height={0} radius={0} style={StyleSheet.absoluteFill} />)}
        {(!dark || !ready) && <CatalogueImage loading="eager" resolution="thumb" source={preview} contentFit="contain" accessible={false}
          style={[StyleSheet.absoluteFill, ready && { opacity: 0 }]} onLoad={() => setSmall("ready")} onError={() => setSmall("failed")} />}
        {original && <CatalogueImage loading="eager" key={attempt} resolution="zoom" source={url} contentFit="contain" accessible={false}
          allowDownscaling={!dark} transition={reduced || small === "ready" ? 0 : 120} style={StyleSheet.absoluteFill}
          onDisplay={() => setFull("ready")} onError={() => { setFull("failed"); onFailure?.(); }} />}
      </View>
      <NightDim />
      {!dark && original && full === "failed" && <View style={styles.state} pointerEvents="box-none">
        <Button small title="إعادة تحميل الأصل" variant="secondary" onPress={() => { retry(attempt + 1); setFull("waiting"); }} />
      </View>}
    </View>
  );
}

/** `onDark`: in the full-screen viewer (a dark stage, the photo usually already in the cache from the deck) the wait is a
 *  small light spinner; a pale template over the dark would flash. */
function Picture({ url, label, fallback, onOpen, onDark }: { url: string; label: string; fallback?: string; onOpen?: () => void; onDark?: boolean }) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [retry, setRetry] = useState(0);
  return (
    <View style={styles.fill}>
      {status === "failed" ? (
        <>
          {fallback && fallback !== url && <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <CatalogueImage loading="eager" source={fallback} accessibilityLabel={label} contentFit="contain" style={StyleSheet.absoluteFill} /></View>}
          {(!fallback || fallback === url) && <View style={styles.state}><ImageIcon color={color.inkFaint} size={36} /></View>}
          <View style={styles.state}>
            <Button small title="إعادة تحميل الصورة" variant="secondary" onPress={() => { setRetry(retry + 1); setStatus("loading"); }} />
          </View>
        </>
      ) : (
        <>
          {/* The photo loads inside its own place: the place shimmers (the kit's template) until it arrives, so nothing jumps. */}
          {status === "loading" && onDark && <View style={styles.state}><ActivityIndicator color={color.onHero} accessibilityLabel="جاري تحميل الصورة" /></View>}
          {status === "loading" && !onDark && <View style={StyleSheet.absoluteFill} accessible accessibilityRole="progressbar" accessibilityLabel="جاري تحميل الصورة"
            accessibilityState={{ busy: true }} testID="picture-loading"><SkeletonBlock height={0} radius={0} style={StyleSheet.absoluteFill} /></View>}
          {/* The photo never takes the touch itself: in a browser a pressed <img> starts the page's own image drag, which
              would swallow the deck's swipe. */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <CatalogueImage loading="eager" resolution={onDark ? "zoom" : "detail"} key={retry} source={url} accessibilityLabel={label} contentFit="contain" allowDownscaling
              cachePolicy="memory-disk" transition={reduced ? 0 : 120} recyclingKey={url}
              onLoad={() => setStatus("ready")} onError={() => setStatus("failed")} style={StyleSheet.absoluteFill} />
          </View>
          <NightDim />
          {/* The zoom layer is clear, so a dim would show nothing: the touch lays a faint veil over the photo instead. A swipe
              to the next photo takes the touch away from it, so a swipe shows at most a flash. */}
          {status === "ready" && onOpen && <Pressable style={({ pressed }) => [StyleSheet.absoluteFill, pressed && styles.veil]}
            accessibilityRole="button" accessibilityLabel={`تكبير صورة ${label}`} onPress={onOpen} />}
        </>
      )}
    </View>
  );
}

/** What the viewer hands each media for its gestures (plans 006–008): `lift` follows a vertical drag (down closes the
 *  viewer), `page` a horizontal one (a far or quick drag turns to the next media, `turn`), both on the UI thread. */
type ViewerMotion = {
  lift: SharedValue<number>;
  page: SharedValue<number>;
  /** [index, count] of the media in view, for the resistance at the ends. */
  place: SharedValue<readonly [number, number]>;
  turn: (step: number) => void;
  close: () => void;
  reduced: boolean;
  haptic: (kind: "light") => void;
};

/** Drag down past 120pt (or flick down faster than 800pt/s) to close; up is resisted (×0.3). */
const DISMISS_DISTANCE = 120, DISMISS_SPEED = 800;
/** A turn: past 30% of the width, or a flick faster than 500pt/s. Past the ends the drag is resisted (×0.35). */
const TURN_SHARE = 0.3, TURN_SPEED = 500, EDGE_RESIST = 0.35;
const MAX_ZOOM = 4, TAP_ZOOM = 2.5;
const SNAP = { duration: 400, dampingRatio: 1, reduceMotion: ReduceMotion.Never } as const;

/** The vertical half of the dismiss: shared by the picture's pan and the video's and 360°'s own drag. */
function liftTo(lift: SharedValue<number>, translationY: number) {
  "worklet";
  lift.set(translationY > 0 ? translationY : translationY * 0.3);
}
function releaseLift(motion: Pick<ViewerMotion, "lift" | "close" | "reduced" | "haptic">, velocityY: number) {
  "worklet";
  if (motion.lift.get() > DISMISS_DISTANCE || velocityY > DISMISS_SPEED) {
    scheduleOnRN(motion.haptic, "light");
    scheduleOnRN(motion.close);
    return;
  }
  motion.lift.set(motion.reduced ? withTiming(0, { duration: 160, easing: EASE_OUT })
    : withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: velocityY, reduceMotion: ReduceMotion.Never }));
}

/** The video and the 360° view: only a clearly vertical drag closes the viewer, so the 360°'s own sideways turn, the
 *  play button and the progress bar keep their touches. */
function DragToClose({ motion, children }: { motion: ViewerMotion; children: React.ReactNode }) {
  const styles = useStyles();
  const movedAt = useSharedValue(0);
  const drag = usePanGesture({
    activeOffsetY: [-12, 12],
    failOffsetX: [-12, 12],
    onUpdate: (e) => { "worklet"; movedAt.set(Date.now()); liftTo(motion.lift, e.translationY); },
    onDeactivate: (e) => { "worklet"; releaseLift(motion, releaseSpeed(e.velocityY, Date.now() - movedAt.get())); },
  });
  return <GestureDetector gesture={drag}><View style={styles.fill} collapsable={false}>{children}</View></GestureDetector>;
}

type Pan = "none" | "pending" | "move" | "page" | "lift";

/** The picture in the viewer (plan 008): pinch about the fingers (rubber-banded under 1× and over 4×, settling with a
 *  spring), a double tap zooms 2.5× toward the tapped point and back, and a zoomed picture pans with resistance past its
 *  edges. At 1× the first direction of a one-finger drag decides: sideways turns the media (plan 007), down closes the
 *  viewer (plan 006). Reduced motion: zoom changes at once; her own drags still follow the finger. */
export function Zoomable({ url, label, flat, motion, preview }: { url: string; label: string; flat?: boolean; motion?: ViewerMotion; preview?: string }) {
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const styles = useStyles();
  const systemReduced = useReducedMotionSetting();
  // Alone (the shipping receipt) the picture only zooms: no media to turn to and no viewer to close by dragging.
  const ownLift = useSharedValue(0), ownPage = useSharedValue(0);
  const ownPlace = useSharedValue<readonly [number, number]>([0, 1]);
  const lift = motion?.lift ?? ownLift, page = motion?.page ?? ownPage, place = motion?.place ?? ownPlace;
  const reduced = motion?.reduced ?? systemReduced;
  const turn = motion?.turn;
  const canPage = !flat && !!motion, canLift = !!motion;
  const scale = useSharedValue(1), x = useSharedValue(0), y = useSharedValue(0);
  const size = useSharedValue({ width: 1, height: 1 });
  const pinching = useSharedValue(false);
  const mode = useSharedValue<Pan>("none");
  // When the finger last moved: Gesture Handler keeps the last move's speed through a hold, so a drag held still before
  // the lift must not turn the media or close the viewer as a flick would (the deck's releaseSpeed).
  const movedAt = useSharedValue(0);
  const origin = useSharedValue({ scale: 1, x: 0, y: 0, fx: 0, fy: 0 });
  // The zoom buttons' disabled states follow the scale's thresholds (not every frame).
  const [level, setLevel] = useState(0);
  useAnimatedReaction(() => (scale.get() <= 1.001 ? 0 : scale.get() >= MAX_ZOOM - 0.001 ? 2 : 1), (now, before) => {
    if (now !== before) scheduleOnRN(setLevel, now);
  });

  const bound = (zoom: number) => {
    "worklet";
    const box = size.get();
    return { x: Math.max(0, (zoom - 1) * box.width / 2), y: Math.max(0, (zoom - 1) * box.height / 2) };
  };
  /** Moves the camera to a scale and offset (clamped), animated unless reduced motion. */
  const settle = (zoom: number, toX: number, toY: number, timed = false) => {
    "worklet";
    const z = Math.min(MAX_ZOOM, Math.max(1, zoom));
    const b = bound(z);
    const nx = Math.min(b.x, Math.max(-b.x, toX)), ny = Math.min(b.y, Math.max(-b.y, toY));
    if (reduced) { scale.set(z); x.set(nx); y.set(ny); return; }
    const to = (v: number) => (timed ? withTiming(v, { duration: 240, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }) : withSpring(v, SNAP));
    scale.set(to(z)); x.set(to(nx)); y.set(to(ny));
  };

  const pinch = usePinchGesture({
    onActivate: (e) => {
      "worklet";
      pinching.set(true);
      // A pinch takes over from a page or lift drag the finger had started.
      if (mode.get() === "page") page.set(withSpring(0, SNAP));
      if (mode.get() === "lift") lift.set(withSpring(0, SNAP));
      mode.set("none");
      const box = size.get();
      origin.set({ scale: scale.get(), x: x.get(), y: y.get(), fx: e.focalX - box.width / 2, fy: e.focalY - box.height / 2 });
    },
    onUpdate: (e) => {
      "worklet";
      const o = origin.get(), box = size.get();
      const raw = o.scale * e.scale;
      const z = raw < 1 ? 1 - (1 - raw) * 0.4 : raw > MAX_ZOOM ? MAX_ZOOM + (raw - MAX_ZOOM) * 0.4 : raw;
      // The point that was under the fingers stays under them (and follows them as they move together).
      const fx = e.focalX - box.width / 2, fy = e.focalY - box.height / 2;
      scale.set(z);
      x.set(fx - z * (o.fx - o.x) / o.scale);
      y.set(fy - z * (o.fy - o.y) / o.scale);
    },
    onDeactivate: () => { "worklet"; settle(scale.get(), x.get(), y.get()); },
    onFinalize: () => { "worklet"; pinching.set(false); },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    maxDelay: 320,
    onActivate: (e) => {
      "worklet";
      if (scale.get() > 1.01) { settle(1, 0, 0, true); return; }
      const box = size.get();
      const px = e.x - box.width / 2, py = e.y - box.height / 2;
      settle(TAP_ZOOM, -px * (TAP_ZOOM - 1), -py * (TAP_ZOOM - 1), true);
    },
  });

  const pan = usePanGesture({
    minDistance: 8,
    onActivate: () => {
      "worklet";
      // The direction is read from the first movement (the activation event can carry none, as in a browser).
      mode.set(scale.get() > 1.01 ? "move" : "pending");
    },
    onUpdate: (e) => {
      "worklet";
      movedAt.set(Date.now());
      if (pinching.get()) return;
      if (mode.get() === "pending") {
        if (Math.abs(e.translationX) + Math.abs(e.translationY) < 1) return;
        if (Math.abs(e.translationX) > Math.abs(e.translationY)) mode.set(canPage ? "page" : "none");
        else mode.set(canLift ? "lift" : "none");
      }
      const m = mode.get();
      if (m === "move") {
        const b = bound(scale.get());
        const nx = x.get(), ny = y.get();
        x.set(nx + e.changeX * (Math.abs(nx) > b.x ? EDGE_RESIST : 1));
        y.set(ny + e.changeY * (Math.abs(ny) > b.y ? EDGE_RESIST : 1));
      } else if (m === "page") {
        const [at, count] = place.get();
        // In Arabic the next media comes with a drag to the right (as the deck).
        const blocked = (e.translationX > 0 && at >= count - 1) || (e.translationX < 0 && at <= 0);
        page.set(blocked ? e.translationX * EDGE_RESIST : e.translationX);
      } else if (m === "lift") {
        liftTo(lift, e.translationY);
      }
    },
    onDeactivate: (e) => {
      "worklet";
      const m = mode.get();
      mode.set("none");
      const since = Date.now() - movedAt.get();
      const vx = releaseSpeed(e.velocityX, since), vy = releaseSpeed(e.velocityY, since);
      if (m === "move") { settle(scale.get(), x.get(), y.get()); return; }
      if (m === "lift") { if (motion) releaseLift(motion, vy); return; }
      if (m !== "page" || !turn) return;
      const [at, count] = place.get();
      const width = size.get().width;
      const fling = Math.abs(vx) > TURN_SPEED;
      const far = Math.abs(e.translationX) > width * TURN_SHARE;
      const step = (fling ? vx : e.translationX) > 0 ? 1 : -1;
      const target = at + step;
      if ((far || fling) && target >= 0 && target < count && Math.sign(e.translationX) === step) scheduleOnRN(turn, step);
      else page.set(reduced ? withTiming(0, { duration: 160, easing: EASE_OUT }) : withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: vx, reduceMotion: ReduceMotion.Never }));
    },
  });

  const gestures = useSimultaneousGestures(pinch, pan, doubleTap);
  const camera = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }] }));
  const zoomBy = (factor: number) => settle(factor === 0 ? 1 : scale.get() * factor, factor === 0 ? 0 : x.get(), factor === 0 ? 0 : y.get(), true);
  return (
    <View style={styles.zoomSurface} onLayout={({ nativeEvent }) => { size.set({ width: nativeEvent.layout.width || 1, height: nativeEvent.layout.height || 1 }); }}>
      <Animated.View style={[styles.fill, camera]}>
        {preview
          ? <ProductPhoto key={attempt} url={url} preview={preview} label={label} focused dark onFailure={() => setFailed(true)} />
          : <Picture url={url} label={label} onDark />}
      </Animated.View>
      {/* On the web the pinch, the pan and the double tap belong to the image, never to the page's zoom or scroll. */}
      <GestureDetector gesture={gestures}>
        <View style={[StyleSheet.absoluteFill, dragSurface]} collapsable={false} testID="viewer-zoom-surface" />
      </GestureDetector>
      {failed && <View style={styles.state} pointerEvents="box-none">
        <Button small title="إعادة تحميل الأصل" variant="secondary" onPress={() => { retry(attempt + 1); setFailed(false); }} />
      </View>}
      {flat && <Txt kind="caption" tone="onHero" style={styles.overlayLabel}>عرض مسطّح</Txt>}
      {/* On a dark pill: a zoomed picture fills the screen behind the buttons, often light. */}
      <View style={styles.toolbar} pointerEvents="box-none">
        <View style={styles.toolPill}>
          <IconButton dark icon={ZoomIn} label="تكبير الصورة" disabled={level === 2} onPress={() => zoomBy(1.5)} />
          <IconButton dark icon={ZoomOut} label="تصغير الصورة" disabled={level === 0} onPress={() => zoomBy(1 / 1.5)} />
          <IconButton dark icon={RotateCcw} label="إعادة حجم الصورة" onPress={() => zoomBy(0)} />
        </View>
      </View>
    </View>
  );
}

/** The product turning between its angles: a horizontal drag turns it (the drag belongs to the product here; the media
 *  keys move to the pictures and the video), the buttons turn it a step each way, a small arc shows which way it faces,
 *  and «إعادة للواجهة» brings its front back. The next angles are fetched as she turns. */
function Spin({ frames, label, cover }: { frames: string[]; label: string; cover?: string }) {
  const color = usePalette();
  const styles = useStyles();
  const [frame, setFrame] = useState(0);
  const [shown, setShown] = useState("");
  const [failed, setFailed] = useState("");
  const [retry, setRetry] = useState(0);
  const index = useRef(0);
  const start = useRef(0);
  // The finger has travelled the claim's slop before the drag is granted: that distance is not a turn (no jump).
  const grab = useRef(0);
  const uri = frames[frame];
  const go = (count: number) => { index.current = wrapFrame(count, frames.length); setFrame(index.current); };
  // PanResponder stores these callbacks and invokes them only during a gesture.
  // eslint-disable-next-line react-hooks/refs
  const [drag] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 7 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: (_, g) => { start.current = index.current; grab.current = g.dx; },
    onPanResponderMove: (_, g) => go(start.current - Math.round((g.dx - grab.current) / 12)),
    onPanResponderTerminationRequest: () => false,
  }));
  useEffect(() => {
    // Keep the currently displayed frame and warm just the adjacent frames.
    if (shown !== uri) return;
    const idle = setTimeout(() => {
      if (canPrefetch()) void Image.prefetch([frames[wrapFrame(frame - 1, frames.length)], frames[wrapFrame(frame + 1, frames.length)]], "memory-disk").catch(() => {});
    }, 125);
    return () => clearTimeout(idle);
  }, [frame, frames, shown, uri]);
  const angle = (frame / frames.length) * Math.PI * 2;
  return (
    <View style={styles.fill} testID="viewer-spin">
      {!!(shown || cover) && <Image source={shown || cover} contentFit="contain" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} />}
      <Image key={retry} source={uri} accessibilityLabel={`${label}، الزاوية ${frame + 1} من ${frames.length}`} contentFit="contain" cachePolicy="memory-disk"
        recyclingKey={uri} allowDownscaling onLoad={() => setShown(uri)} onError={() => setFailed(uri)}
        style={[StyleSheet.absoluteFill, { opacity: shown === uri ? 1 : 0 }]} />
      <View style={[StyleSheet.absoluteFill, dragSurface]} {...drag.panHandlers} />
      <View style={styles.overlayLabel} accessible={false}>
        {/* Which way it faces: a dot running round a small arc. */}
        <Svg width={22} height={22} viewBox="0 0 22 22">
          <Circle cx={11} cy={11} r={8} stroke={color.onHero} strokeOpacity={0.45} strokeWidth={2} fill="none" />
          <Circle cx={11 + 8 * Math.sin(angle)} cy={11 - 8 * Math.cos(angle)} r={3} fill={color.gold} />
        </Svg>
        <Txt kind="caption" tone="onHero">اسحبي لتدوير المنتج · {frame + 1}/{frames.length}</Txt>
      </View>
      {shown !== uri && (
        <View style={styles.state} pointerEvents="box-none">
          {failed === uri
            ? <Button small title="إعادة تحميل زاوية المنتج" onPress={() => { setFailed(""); setRetry(retry + 1); }} />
            : <ActivityIndicator color={color.onHero} accessibilityLabel="تحميل زاوية المنتج" />}
        </View>
      )}
      <View style={styles.toolbar}>
        <IconButton dark icon={RotateCw} label="تدوير المنتج يميناً" onPress={() => go(frame - 1)} />
        <Button small variant="secondary" title="إعادة للواجهة" disabled={frame === 0} onPress={() => go(0)} />
        <IconButton dark icon={RotateCcw} label="تدوير المنتج يساراً" onPress={() => go(frame + 1)} />
      </View>
    </View>
  );
}

/** The player is a native object the controls drive (not React state). */
function seek(player: VideoPlayer, seconds: number) { player.currentTime = seconds; }
function mute(player: VideoPlayer, muted: boolean) { player.muted = muted; }

function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The video: fetched only once she presses play, with clear controls of its own (play and pause, sound, progress she
 *  can tap to seek). It pauses when the app leaves the screen, and stops for good when she changes the media or closes
 *  the viewer (the player goes with its view). Loading and error stay inside the video, with a retry and a way back to
 *  the pictures. */
function PlayingVideo({ url, retry, back }: { url: string; retry: () => void; back?: () => void }) {
  const color = usePalette();
  const styles = useStyles();
  const player = useVideoPlayer(url, (ready) => {
    ready.muted = false;
    ready.timeUpdateEventInterval = 0.25;
    ready.pause();
  });
  const { status } = useEvent(player, "statusChange", { status: player.status });
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });
  const { muted } = useEvent(player, "mutedChange", { muted: player.muted });
  const { currentTime } = useEvent(player, "timeUpdate", { currentTime: player.currentTime, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });
  const started = useRef(false);
  // Web: started at once, muted and inline. iOS Safari loads nothing until play() is called (readyToPlay would never come)
  // and lets only a muted inline video start without a tap; the viewer's sound key unmutes it.
  useEffect(() => {
    if (Platform.OS !== "web" || started.current) return;
    started.current = true;
    mute(player, true);
    playVideo(player);
  }, [player]);
  const [bar, setBar] = useState(1);
  useEffect(() => {
    if (status === "readyToPlay" && !started.current && AppState.currentState !== "background") {
      started.current = true;
      playVideo(player);
    }
  }, [status, player]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => { if (state !== "active") player.pause(); });
    return () => listener.remove();
  }, [player]);
  const length = player.duration || 0;
  const ratio = length > 0 ? Math.min(1, currentTime / length) : 0;
  return (
    <View style={styles.fill} testID="viewer-video">
      {/* playsInline: on iPhone the video plays inside the viewer instead of leaving for the system's full-screen player. */}
      <VideoView player={player} nativeControls={false} allowsPictureInPicture={false} surfaceType="textureView" playsInline contentFit="contain" style={styles.fill} />
      {status === "loading" && <View pointerEvents="none" style={styles.state}><ActivityIndicator color={color.onHero} accessibilityLabel="تحميل الفيديو" /></View>}
      {status === "error" && (
        <View style={styles.state}>
          <Txt tone="onHero">تعذّر تشغيل الفيديو.</Txt>
          <Button title="إعادة المحاولة" variant="secondary" onPress={retry} />
          {back && <Button title="العودة إلى الصور" variant="ghost" onPress={back} />}
        </View>
      )}
      {status !== "error" && (
        <View style={styles.videoBar}>
          <IconButton dark icon={isPlaying ? Pause : Play} label={isPlaying ? "إيقاف الفيديو مؤقتاً" : "تشغيل الفيديو"} onPress={() => (isPlaying ? player.pause() : playVideo(player))} />
          {/* Progress, tap to seek. Read left to right like the time under it. */}
          <Pressable accessibilityRole="adjustable" accessibilityLabel="تقدم الفيديو" accessibilityValue={{ text: `${clock(currentTime)} من ${clock(length)}` }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(e) => seek(player, Math.max(0, Math.min(length, currentTime + (e.nativeEvent.actionName === "increment" ? 5 : -5))))}
            onLayout={(e) => setBar(e.nativeEvent.layout.width || 1)}
            onPress={(e) => { if (length > 0) seek(player, Math.max(0, Math.min(1, e.nativeEvent.locationX / bar)) * length); }}
            style={({ pressed }) => [styles.track, pressed && styles.pressed]} hitSlop={{ top: 14, bottom: 14 }}>
            <View style={styles.trackLine}><View style={[styles.trackFill, { width: `${ratio * 100}%`, backgroundColor: color.gold }]} /></View>
          </Pressable>
          <Txt kind="caption" tone="onHero" style={styles.time}>{`\u2066${clock(currentTime)} / ${clock(length)}\u2069`}</Txt>
          <IconButton dark icon={muted ? VolumeX : Volume2} label={muted ? "تشغيل الصوت" : "كتم الصوت"} onPress={() => mute(player, !muted)} />
        </View>
      )}
    </View>
  );
}

function Film({ url, cover, back }: { url: string; cover?: string; back?: () => void }) {
  const color = usePalette();
  const styles = useStyles();
  const [playing, setPlaying] = useState(false);
  const [attempt, setAttempt] = useState(0);
  if (playing) return <PlayingVideo key={attempt} url={url} retry={() => setAttempt(attempt + 1)} back={back} />;
  return (
    <View style={styles.fill}>
      {cover && <CatalogueImage loading="eager" source={cover} contentFit="contain" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} />}
      <Pressable style={({ pressed }) => [styles.state, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="تشغيل الفيديو" onPress={() => setPlaying(true)} testID="viewer-play">
        <View style={styles.play}><Play color={color.onHero} size={24} fill={color.onHero} /></View>
        <Txt kind="small" tone="onHero" style={styles.playLabel}>تشغيل الفيديو</Txt>
      </Pressable>
    </View>
  );
}

function Viewing({ media, cover, label, motion, toPictures }: { media: Media; cover?: string; label: string; motion: ViewerMotion; toPictures?: () => void }) {
  const [flat, setFlat] = useState(false);
  const name = media.alt || label;
  if (media.kind === "spin360") return <DragToClose motion={motion}><Spin frames={media.frames} label={name} cover={cover} /></DragToClose>;
  if (media.kind === "video") return <DragToClose motion={motion}><Film url={media.url} cover={cover} back={toPictures} /></DragToClose>;
  // The sphere keeps every drag for looking around; its close button and Back still close the viewer.
  if (media.kind === "panorama" && !flat) return <Panorama url={media.url} label={name} onFlat={() => setFlat(true)} />;
  return <Zoomable url={media.url} preview={media.preview} label={name} flat={flat} motion={motion} />;
}

const KEY_LABEL: Record<Media["kind"], string> = { image: "صور", video: "فيديو", panorama: "بانوراما", spin360: "360°" };
const KEY_ICON = { image: ImageIcon, video: Play, panorama: Maximize, spin360: RotateCw } as const;
type Rect = { x: number; y: number; width: number; height: number };

/** One card of the deck: the picture itself, or a media's cover with its kind's badge (the viewer plays it). */
function DeckFace({ item, cover, label, active }: { active: boolean; item: Media; cover?: string; label: string }) {
  const color = usePalette();
  const styles = useStyles();
  const url = item.kind === "image" || item.kind === "panorama" ? item.url : item.kind === "spin360" ? item.frames[0] : cover;
  const Icon = KEY_ICON[item.kind];
  return (
    <View style={styles.fill}>
      {item.kind === "image" && item.preview
        ? <ProductPhoto key={item.url} url={item.url} preview={item.preview} label={item.alt || label} focused={active} />
        : url ? <Picture key={url} url={url} label={item.alt || label} fallback={cover} />
        : <View style={styles.state}><ImageIcon size={42} strokeWidth={1.2} color={color.inkFaint} /></View>}
      {item.kind !== "image" && (
        <View pointerEvents="none" style={styles.state}>
          <View style={styles.play}><Icon size={22} color={color.onHero} fill={item.kind === "video" ? color.onHero : "none"} /></View>
          <Txt kind="caption" tone="onHero" style={styles.playLabel}>{mediaInfo[item.kind].label}</Txt>
        </View>
      )}
    </View>
  );
}

/** Saves the media at `index` on her phone (owner's brief, 7 December 2026): the kit's animated download button over
 *  the product's shared download state, so the card and the viewer show the same progress. */
function SaveButton({ saves, media, index, dark }: { saves: ReturnType<typeof useMediaSaves>; media: Media[]; index: number; dark?: boolean }) {
  const haptic = useKitHaptics();
  const state = saves.stateOf(index);
  const c = useCollectionPalette();
  const theme = useUITheme();
  const reduced = useReducedMotionSetting();
  const download = <DownloadButton phase={state.phase} progress={state.progress} what={savedWhat(savedKind(media[index]))} tone={dark ? "dark" : "light"}
      onPress={() => void saves.save(index)} onHaptic={haptic} testID={dark ? "viewer-download" : "deck-download"} />;
  if (dark) return download;
  const label = state.phase === "ready" ? "احفظي" : state.phase === "failed" ? "إعادة" : state.phase === "done" ? "تمّ" : "تنزيل";
  return (
    <NatureCareUIProvider theme={{ ...theme, surface: c.brand, ink: c.onBrand, brand: c.onBrand, brandFill: c.brand }} reduceMotion={reduced}>
      <View style={{ alignItems: "center", gap: 3 }}>
        {download}
        {state.phase !== "downloading" && <View pointerEvents="none" style={{ backgroundColor: c.surface, paddingHorizontal: 7, borderRadius: 10 }}>
          <Txt kind="caption" style={{ fontFamily: font.bold, color: c.brand, lineHeight: 18 }}>{label}</Txt>
        </View>}
      </View>
    </NatureCareUIProvider>
  );
}

/** The deck leans once toward the next picture the first time she meets it in a session (plan 011); never again after. */
let deckHinted = false;

/** The product's media (owner's brief, 7 December 2026): the pictures as a swipe-cards deck (the kit's SwipeDeck) with
 *  one position indicator, «السابق» and «التالي», and direct keys for the video, the panorama and the 360° view when the
 *  product has them. A tap on the picture (or the zoom button) grows it into the full-screen viewer from where it is;
 *  closing it returns her to the same picture, with the page's scroll, quantity and profit untouched. */
type GalleryProps = { product: Product; height: number; originRef?: React.Ref<React.ComponentRef<typeof View>> };
export function Gallery(props: GalleryProps) {
  return <ProductGallery key={props.product.id} {...props} />;
}

function useGalleryMedia(product: Product) {
  return React.useMemo(() => productMedia(product).map((m) => {
    if (m.kind !== "image" || !allowed(catalogueOrigin, m.url)) return m;
    const url = originalPhoto(catalogueOrigin, m.url);
    const thumb = product.media.find((entry) => entry.kind === "image" && entry.url === m.url)?.thumb;
    return { ...m, url, preview: previewPhoto(catalogueOrigin, url, thumb ?? undefined) };
  }), [product]);
}

/** An image in the quick sheet leads straight to the same full-resolution
 * viewer. It keeps both the quantity and the unsaved price in the sheet. */
export function QuickZoom({ product, children }: { product: Product; children: React.ReactNode }) {
  const collection = useCollection();
  const reduced = useReducedMotionSetting();
  const sound = useSound();
  const media = useGalleryMedia(product);
  const saves = useMediaSaves(product.name, media);
  const [viewer, setViewer] = useState<{ index: number; from: Rect | null } | null>(null);
  const anchor = useRef<React.ComponentRef<typeof View>>(null);
  const index = Math.min(collection?.frame(product.id) ?? 0, media.length - 1);
  const select = (i: number) => collection?.selectFrame(product.id, i);
  const zoom = () => anchor.current?.measureInWindow((x,y,width,height) =>
    setViewer({ index, from: width > 0 && height > 0 ? { x, y, width, height } : null }));
  if (!media.length) return children;
  return <View ref={anchor} collapsable={false}>
    <Pressable testID="quick-zoom" accessibilityRole="button" accessibilityLabel="تكبير الصورة" onPress={zoom}
      style={({pressed})=>({opacity:pressed?0.76:1})}>{children}</Pressable>
    {viewer && <MediaViewer sound={sound} media={media} onSelected={select} start={viewer.index} from={viewer.from}
      cover={coverOf(product)} title={product.name} reduced={reduced} saves={saves} onClosed={(i)=>{select(i);setViewer(null)}} />}
  </View>;
}

function ProductGallery({ product, height, originRef }: GalleryProps) {
  const color = useCollectionPalette();
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const collection = useCollection();
  const [selected, select] = useState(() => collection?.frame(product.id) ?? 0);
  const [muted, mute] = useState(false);
  const enabled = useSoundEnabled();
  const playSound = useSound();
  const sound: typeof playSound = muted ? () => {} : playSound;
  const setSelected = (at: number) => {
    select(at);
    collection?.selectFrame(product.id, at);
  };
  // Her own turn of the pictures (a button or a dot) ticks like a drag does: never an automatic move (there is none here).
  const pick = (at: number) => { if (at !== index) sound("swipe_photo", { index: at }); setSelected(at); };
  const viewport = useWindowDimensions();
  const textScale = useTextScale();
  const [viewer, setViewer] = useState<{ index: number; from: Rect | null } | null>(null);
  const stage = useRef<React.ComponentRef<typeof View>>(null);
  const media = useGalleryMedia(product);
  const theme = useUITheme();
  const index = Math.min(selected, Math.max(0, media.length - 1));
  const cover = coverOf(product);
  const kinds = mediaKinds(media);
  const saves = useMediaSaves(product.name, media);
  const [nudge] = useState(() => {
    if (deckHinted || reduced || media.length < 2) return false;
    deckHinted = true;
    return true;
  });
  // SwipeDeck already mounts its neighbours with their previews.
  const open = (at: number) => {
    const node = stage.current;
    if (!node) { setViewer({ index: at, from: null }); return; }
    node.measureInWindow((x, y, width, h) => setViewer({ index: at, from: width > 0 && h > 0 ? { x, y, width, height: h } : null }));
  };
  const counter = (at: number) => `${mediaInfo[media[at]?.kind ?? "image"].label} ${at + 1} من ${media.length}`;
  // The keys stay on one row: on a narrow phone or with large text they keep their words and drop the icons.
  const roomyKeys = viewport.width / textScale >= 360;
  if (!media.length) {
    return (
      <View ref={originRef} collapsable={false} style={[styles.empty, { height: Math.round(height * 0.7) }]}>
        {cover ? <Picture url={cover} label={product.name} /> : <><ImageIcon size={42} strokeWidth={1.2} color={color.inkFaint} /><Txt tone="soft" kind="small">لا توجد صور لهذا المنتج</Txt></>}
      </View>
    );
  }
  // Small photo sets use one thumbnail per picture. Only use derivatives
  // here: don't preload another original while viewing the first.
  const thumbs = media.length > 1 && media.length <= Math.floor((viewport.width-130)/55)
    && media.every(m => m.kind === "image" && m.preview && m.preview !== m.url);
  const FrontIcon = KEY_ICON[media[index].kind];
  return (
    <View style={styles.gallery} testID="product-gallery">
      <View ref={(node) => {
        stage.current = node;
        if (typeof originRef === "function") originRef(node);
        else if (originRef) (originRef as React.RefObject<React.ComponentRef<typeof View> | null>).current = node;
      }} collapsable={false} style={{height, overflow: "hidden", borderRadius: 18}}>
        <NatureCareUIProvider theme={{...theme, surfaceAlt: color.surface, line: color.line, radius: {...theme.radius, xl: 18}}} reduceMotion={reduced}>
        <SwipeDeck flush testID="product-deck" count={media.length} index={index} onIndex={setSelected} height={height} reduced={reduced} nudge={nudge}
          onStep={(at) => sound("swipe_photo", { index: at })} onEdge={() => sound("swipe_edge")}
          renderItem={(at, active) => <DeckFace active={active && (!viewer || viewer.index === at)} item={media[at]} cover={cover} label={product.name} />}
          onOpen={open} labelOf={counter} hint="اضغطي مرتين لفتح المعاينة، واسحبي للتنقل بين الصور"
          overlay={(position) => <>
            <View style={styles.stageTools} pointerEvents="box-none">
              <View style={styles.counter} accessible={false}><FrontIcon size={14} color={color.brand} /><Txt kind="caption" tone="brand" testID="deck-counter">{index + 1} من {media.length}</Txt></View>
              <View style={styles.toolPair} pointerEvents="box-none">
                {enabled && media.length>1 && <IconButton icon={muted ? VolumeX : Volume2} label={muted?"تشغيل صوت التقليب":"كتم صوت التقليب"} onPress={()=>mute(!muted)} />}
                <SaveButton saves={saves} media={media} index={index} />
              </View>
            </View>
            <View style={{position:"absolute",right:9,bottom:media.length>1&&!thumbs?58:10}}>
              <IconButton icon={Maximize} label="فتح المعاينة بملء الشاشة" onPress={() => open(index)} />
            </View>
            {/* The way through the pictures sits on the card itself (no row of its own under it), so on a short phone the
                name and the price card still reach the first screen. */}
            {media.length > 1 && !thumbs && (
              <View style={styles.deckNav} pointerEvents="box-none">
                <IconButton icon={ChevronRight} label="الصورة السابقة" disabled={index === 0} onPress={() => pick(deckStep(index, -1, media.length))} />
                <View style={styles.dotsPill}>
                  <DeckDots count={media.length} index={index} position={position} onPick={pick} color={color.brand} idle={color.line} labelOf={(at) => counter(at)} />
                </View>
                <IconButton icon={ChevronLeft} label="الصورة التالية" disabled={index === media.length - 1} onPress={() => pick(deckStep(index, 1, media.length))} />
              </View>
            )}
          </>} />
        </NatureCareUIProvider>
      </View>
      {thumbs && <View style={[rtlRow,{justifyContent:"space-between"}]} testID="gallery-thumbnails">
        <IconButton icon={ChevronRight} label="الصورة السابقة" disabled={index === 0} onPress={() => pick(deckStep(index,-1,media.length))} />
        <View style={[rtlRow,{gap:5}]}>
          {media.map((entry,at)=>entry.kind==="image" && <Pressable key={at} testID={"gallery-thumb-"+at} accessibilityRole="button"
            accessibilityState={{selected:at===index}} accessibilityLabel={counter(at)} onPress={()=>pick(at)}
            style={({pressed})=>({width:49,height:49,borderRadius:14,overflow:"hidden",borderWidth:at===index?2:1,borderColor:at===index?color.brand:color.line,opacity:pressed?.7:1})}>
            <CatalogueImage source={entry.preview} contentFit="contain" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} />
          </Pressable>)}
        </View>
        <IconButton icon={ChevronLeft} label="الصورة التالية" disabled={index===media.length-1} onPress={()=>pick(deckStep(index,1,media.length))} />
      </View>}
      {/* Direct keys for the media she has beyond pictures: each opens the viewer on its media. */}
      {kinds.some((k) => k !== "image") && (
        <View style={styles.keys}>
          {kinds.map((kind) => {
            const Icon = KEY_ICON[kind];
            return (
              <Pressable key={kind} accessibilityRole="button" accessibilityLabel={`فتح ${mediaInfo[kind].label}`} onPress={() => open(firstOfKind(media, kind))} testID={`media-key-${kind}`}
                style={({ pressed }) => [styles.key, pressed && styles.pressed]}>
                {roomyKeys && <Icon size={15} color={color.brand} />}
                <Txt kind="caption" tone="brand" style={styles.bold} numberOfLines={1}>{KEY_LABEL[kind]}</Txt>
              </Pressable>
            );
          })}
        </View>
      )}
      {viewer && (
        <MediaViewer sound={sound} media={media} onSelected={setSelected} start={viewer.index} from={viewer.from} cover={cover} title={product.name} reduced={reduced} saves={saves}
          onClosed={(at) => { setSelected(at); setViewer(null); }} />
      )}
    </View>
  );
}


/** The full-screen viewer. It grows out of the picture she tapped (a quick 260 ms zoom from the card's place) and
 *  shrinks back into it on close (200 ms); reduced motion fades it instead. A switch of the kinds the product has stays
 *  at the top; «السابق» and «التالي» step through every media. Android's Back closes it.
 *
 *  Gestures (plans 006–008, react-native-gesture-handler on the UI thread): a drag down carries the media with the
 *  finger, shrinking it a little and fading the dark behind it, and past 120pt (or on a flick) closes the viewer into the
 *  card; a shorter drag springs back. A sideways drag on a picture follows the finger and turns to the next media (right
 *  in Arabic) past 30% of the width or on a flick; the buttons and the tabs turn the same way. The panorama sphere keeps
 *  its own drags. Reduced motion: the turn fades (160 ms) instead of sliding. */
function MediaViewer({ sound, media, start, from, cover, title, reduced, saves, onSelected, onClosed }: {
  sound: ReturnType<typeof useSound>;
  media: Media[]; start: number; from: Rect | null; cover?: string; title: string; reduced: boolean; saves: ReturnType<typeof useMediaSaves>;
  onSelected: (index: number) => void; onClosed: (index: number) => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const screen = useWindowDimensions();
  // Header, media tabs and footer have different heights. Measure the untransformed
  // slot so both directions of the zoom use the visible picture as their anchor.
  const slot = useSharedValue<Rect | null>(null);
  const [index, setIndex] = useState(start);
  const progress = useSharedValue(0);
  const lift = useSharedValue(0), page = useSharedValue(0), shown = useSharedValue(1);
  const place = useSharedValue<readonly [number, number]>([start, media.length]);
  const closing = useRef(false);
  const haptic = useKitHaptics();
  // The media in view, for callbacks a gesture may hold from an earlier render.
  const current = useRef(start);
  useEffect(() => { current.current = index; place.set([index, media.length]); }, [index, media.length, place]);
  const entry = media[index];
  const kinds = mediaKinds(media);
  const scale = useTextScale();
  const roomyKinds = screen.width / scale >= 360;
  useEffect(() => {
    progress.set(withTiming(1, { duration: reduced ? 160 : 260, easing: EASE_OUT }));
  }, [progress, reduced]);
  // What waits for the way out, and for the media sliding out: gone with the viewer.
  const leaving = useRef<(() => void) | null>(null), slide = useRef<(() => void) | null>(null);
  useEffect(() => () => { leaving.current?.(); slide.current?.(); }, []);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    const leave = { duration: reduced ? 120 : 200, easing: EASE_IN_OUT };
    // From a drag down the media travels from where the finger left it back into the card.
    lift.set(withTiming(0, leave));
    const at = current.current;
    // Unseen and still mounted, it would keep every touch of the page: it goes even if its end is never told.
    leaving.current = landTiming(progress, 0, leave, () => onClosed(at));
  };
  // The browser's Back (the Android gesture, the iOS swipe) closes the viewer first, like Android's Back.
  useWebBack(true, close);
  // A drag down lightens the dark behind the media and the chrome (to 40% at most).
  const backdrop = useAnimatedStyle(() => ({ opacity: progress.get() * (1 - Math.min(0.6, Math.abs(lift.get()) / 400)) }));
  const chrome = useAnimatedStyle(() => ({ opacity: Math.max(0, progress.get() * 1.4 - 0.4) * (1 - Math.min(0.6, Math.abs(lift.get()) / 400)) }));
  const body = useAnimatedStyle(() => {
    const p = progress.get();
    const l = lift.get();
    const shrink = 1 - Math.min(0.15, Math.abs(l) / Math.max(1, screen.height) * 0.5);
    if (reduced || !from) return { opacity: p * shown.get(), transform: [{ translateX: page.get() }, { translateY: l }, { scale: reduced ? 1 : (0.97 + 0.03 * p) * shrink }] };
    const frame = slot.get() ?? { x: 0, y: 0, width: screen.width, height: screen.height };
    const scale = from.width / Math.max(1, frame.width);
    const dx = from.x + from.width / 2 - (frame.x + frame.width / 2);
    const dy = from.y + from.height / 2 - (frame.y + frame.height / 2);
    return { opacity: shown.get(), transform: [{ translateX: dx * (1 - p) + page.get() }, { translateY: dy * (1 - p) + l }, { scale: (scale + (1 - scale) * p) * shrink }] };
  });
  // A turn (plan 007): the media slides out the way it goes (180 ms), the next one comes in from the other side (220 ms).
  // From a drag the slide starts where the finger let go. Reduced motion: the next media fades in (160 ms).
  const turning = useRef<number | null>(null);
  const comeIn = useRef<number | null>(null);
  const landTurn = (target: number, from: number | null) => {
    if (closing.current) return;
    comeIn.current = from;
    turning.current = null;
    current.current = target;
    setIndex(target);
    onSelected(target);
  };
  const turn = (step: number) => {
    const at = current.current;
    const target = Math.max(0, Math.min(media.length - 1, at + step));
    if (closing.current || turning.current != null) return;
    if (target === at) { if (step) sound("swipe_edge"); return; }
    sound("swipe_photo", { index: target });
    if (reduced) {
      page.set(0);
      shown.set(0);
      landTurn(target, null);
      shown.set(withTiming(1, { duration: 160, easing: EASE_OUT }));
      return;
    }
    turning.current = target;
    const out = step > 0 ? screen.width : -screen.width;
    slide.current = landTiming(page, out, { duration: 180, easing: EASE_OUT }, () => landTurn(target, -out));
  };
  useEffect(() => {
    const from = comeIn.current;
    if (from == null) return;
    comeIn.current = null;
    // The new media is in place (off screen); it slides in from the side the last one left from.
    page.set(withSequence(withTiming(from, { duration: 0 }), withTiming(0, { duration: 220, easing: EASE_OUT })));
  }, [index, page]);
  const jump = (target: number) => { if (target !== current.current) turn(target - current.current); };
  const motion: ViewerMotion = { lift, page, place, turn, close, reduced, haptic };
  return (
    <Modal visible transparent statusBarTranslucent animationType="none" onRequestClose={close}>
      {/* A Modal is a window of its own: its gestures need their own root. */}
      <GestureHandlerRootView style={styles.full}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color.heroFrom }, backdrop]} />
      <SafeAreaView style={styles.full} accessibilityViewIsModal testID="media-viewer">
        <StatusBar style="light" />
        <Animated.View style={[styles.fullHeader, chrome]}>
          <View style={styles.fill}>
            <Txt kind="heading" tone="onHero" numberOfLines={1}>{title}</Txt>
            <Txt kind="caption" tone="onHero" testID="viewer-counter">{mediaInfo[entry.kind].label} · {index + 1} من {media.length}</Txt>
          </View>
          <SaveButton saves={saves} media={media} index={index} dark />
          <IconButton dark icon={X} label="إغلاق المعاينة" onPress={close} />
        </Animated.View>
        {kinds.length > 1 && (
          <Animated.View style={[styles.switcher, !roomyKinds && styles.switcherTight, chrome]} accessibilityRole="tablist">
            {kinds.map((kind) => {
              const on = entry.kind === kind;
              const Icon = KEY_ICON[kind];
              return (
                <Pressable key={kind} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={mediaInfo[kind].label}
                  onPress={() => jump(firstOfKind(media, kind))} testID={`viewer-kind-${kind}`}
                  style={({ pressed }) => [styles.kind, !roomyKinds && styles.kindTight, on && { backgroundColor: color.onHero }, pressed && styles.pressed]}>
                  {roomyKinds && <Icon size={15} color={on ? color.heroFrom : color.onHero} />}
                  {/* The selected key is a light fill in both themes: its label takes the dark hero colour, never the
                      night brand green, which is light too. */}
                  <Txt kind="caption" tone="onHero" numberOfLines={1} style={[styles.bold, on && { color: color.heroFrom }]}>{KEY_LABEL[kind]}</Txt>
                </Pressable>
              );
            })}
          </Animated.View>
        )}
        <View style={styles.fill} onLayout={({ nativeEvent: { layout: { x, y, width, height } } }) => {
          if (width > 0 && height > 0) slot.set({ x, y, width, height });
        }}>
          <Animated.View style={[styles.fill, body]}>
            <Viewing key={entry.kind === "spin360" ? entry.frames.join("|") : entry.url} media={entry} cover={cover} label={title} motion={motion}
              toPictures={kinds.includes("image") ? () => jump(firstOfKind(media, "image")) : undefined} />
          </Animated.View>
        </View>
        {media.length > 1 && <Animated.View style={[styles.navigation, chrome]}>
          <IconButton dark icon={ChevronRight} label="الوسيط السابق" disabled={index === 0} onPress={() => turn(-1)} />
          <Txt kind="caption" tone="onHero">{index + 1} من {media.length}</Txt>
          <IconButton dark icon={ChevronLeft} label="الوسيط التالي" disabled={index === media.length - 1} onPress={() => turn(1)} />
        </Animated.View>}
      </SafeAreaView>
      {/* A toast fired while the full-screen viewer is open shows above it, not behind its window. */}
      <ToastLayer />
      </GestureHandlerRootView>
    </Modal>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  gallery: { gap: 3 },
  fill: { flex: 1 },
  empty: { backgroundColor: color.surfaceAlt, borderRadius: radius.xl, overflow: "hidden", alignItems: "center", justifyContent: "center", gap: space.sm },
  state: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: space.sm },
  pressed: { opacity: 0.78 },
  veil: { backgroundColor: color.scrim, opacity: 0.18 },
  play: { width: 54, height: 54, borderRadius: 27, backgroundColor: color.heroFrom, alignItems: "center", justifyContent: "center", opacity: 0.92 },
  playLabel: { paddingHorizontal: space.md, paddingVertical: space.xs, backgroundColor: color.scrim, borderRadius: radius.pill, overflow: "hidden" },
  counter: { ...rtlRow, gap: space.xs, backgroundColor: color.surface, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6 },
  toolPair: { ...rtlRow, gap: 6, alignItems: "flex-start" },
  stageTools: { position: "absolute", left: space.sm, right: space.sm, top: space.sm, ...rtlRow, justifyContent: "space-between", alignItems:"flex-start" },
  deckNav: { position: "absolute", left: space.sm, right: space.sm, bottom: space.sm, ...rtlRow, justifyContent: "space-between", alignItems: "center" },
  dotsPill: { flexShrink: 1, minWidth: 0, backgroundColor: color.surface, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  keys: { ...rtlRow, gap: space.xs },
  key: { ...rtlRow, flex: 1, minWidth: 0, minHeight: touch, gap: space.xs, justifyContent: "center", paddingHorizontal: space.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  bold: { fontFamily: font.bold },
  full: { flex: 1 },
  fullHeader: { ...rtlRow, gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  switcher: { ...rtlRow, gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm, flexWrap: "wrap" },
  // Narrow or large text: one row of keys sharing the width, labels only (as on the page).
  switcherTight: { flexWrap: "nowrap", gap: space.xs, paddingHorizontal: space.md },
  kindTight: { flex: 1, minWidth: 0, justifyContent: "center", paddingHorizontal: space.xs },
  kind: { ...rtlRow, minHeight: touch - 4, gap: space.xs, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: color.onHero },
  overlayLabel: { position: "absolute", right: space.sm, top: space.sm, ...rtlRow, gap: space.xs, backgroundColor: color.scrim, paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.pill },
  zoomSurface: { flex: 1, overflow: "hidden" },
  toolbar: { position: "absolute", bottom: space.sm, left: space.sm, right: space.sm, ...rtlRow, justifyContent: "center", gap: space.sm },
  toolPill: { ...rtlRow, gap: space.xs, backgroundColor: color.scrim, borderRadius: radius.pill, padding: space.xs },
  navigation: { ...rtlRow, justifyContent: "space-between", padding: space.md },
  videoBar: { position: "absolute", left: space.sm, right: space.sm, bottom: space.sm, ...rtlRow, gap: space.xs, backgroundColor: color.scrim, borderRadius: radius.pill, paddingHorizontal: space.xs },
  track: { flex: 1, height: touch, justifyContent: "center" },
  trackLine: { height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.3)", overflow: "hidden", flexDirection: "row" },
  trackFill: { height: 4 },
  time: { fontVariant: ["tabular-nums"], minWidth: 72, textAlign: "center" },
}));
