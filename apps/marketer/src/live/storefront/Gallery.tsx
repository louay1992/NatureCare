import React, { useCallback, useEffect, useRef, useState } from "react";
import { NightDim } from "../../design/NightDim";
import { useEvent } from "expo";
import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { VideoView, useVideoPlayer } from "expo-video";
import { ChevronLeft, ChevronRight, ImageIcon, Maximize, Play, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react-native";
import { ActivityIndicator, AppState, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from "react-native";
import { dragSurface, swipeSurface, ToastLayer } from "@naturecare/ui";
import { fingerTrail, sheetLeave } from "@naturecare/ui/src/sheetDrag";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { cancelAnimation, Easing, Extrapolation, interpolate, interpolateColor, ReduceMotion, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { Button, Txt } from "../../design/kit";
import { ease, EASE_OUT, springRelease, timing, useReducedMotionSetting } from "../../design/motion";
import { font, motion, radius, space, tabular, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import type { Product } from "../model";
import { coverOf } from "../parts";
import { mediaInfo } from "./cards";
import { IconButton, rtlRow } from "./controls";
import { clamp, productMedia, wrapFrame, type Media } from "./media";
import { Panorama } from "./Panorama";
import { pagerStep, pagerTrack, panAxis, panRest, pinchScale, restScale, ZOOM, zoomBounds } from "./zoomMath";
import { swallowDragClick } from "./dragClick";
import { useWebBack, webBack } from "../web/history";

const stampOf = (event: GestureResponderEvent) => {
  const t = event.nativeEvent.timestamp;
  return typeof t === "number" && t > 0 ? t : Date.now();
};

function Picture({ url, label, fallback, onOpen }: { url: string; label: string; fallback?: string; onOpen?: () => void }) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [retry, setRetry] = useState(0);
  return (
    <View style={styles.fill}>
      {status === "failed" ? (
        <>
          {fallback && fallback !== url && <Image source={fallback} accessibilityLabel={label} contentFit="contain" style={StyleSheet.absoluteFill} />}
          {(!fallback || fallback === url) && <View style={styles.state}><ImageIcon color={color.inkFaint} size={36} /></View>}
          <View style={styles.state}>
            <Button small title="إعادة تحميل الصورة" variant="secondary" onPress={() => { setRetry(retry + 1); setStatus("loading"); }} />
          </View>
        </>
      ) : (
        <>
          {status === "loading" && <View style={styles.state}><ActivityIndicator color={color.brand} accessibilityLabel="جاري تحميل الصورة" /></View>}
          <Image key={retry} source={url} accessibilityLabel={label} contentFit="contain" allowDownscaling
            cachePolicy="memory-disk" transition={reduced ? 0 : 120} recyclingKey={url}
            onLoad={() => setStatus("ready")} onError={() => setStatus("failed")} style={StyleSheet.absoluteFill} />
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

/** How a picture of the viewer arrives: from the side she swiped it in from, at her finger's speed (px per ms; 0 for an
 *  arrow, which slides it in on the motion token instead). Right to left, the next one comes in from the left. */
export type Arrival = { step: number; velocity: number };

function touchDistance(event: GestureResponderEvent) {
  const [a, b] = event.nativeEvent.touches ?? [];
  return a && b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0;
}
function touchMiddle(event: GestureResponderEvent) {
  const [a, b] = event.nativeEvent.touches ?? [];
  return a && b ? { x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 } : null;
}

/**
 * The full-screen picture (the product's gallery, the shipping receipt), driven by the finger on the UI thread (shop-06):
 * scale and position live in shared values, never in React state, so a pinch or a pan does not re-render. A pinch zooms
 * around the point between the fingers and gives with the rubber band past 1x and 4x; a pan follows the finger one to one
 * and gives past the picture's edges. Let go, the picture glides on with her speed and springs back inside its bounds. A
 * double tap zooms to 2.5x around the tapped point, or back to 1x. At 1x a sideways drag moves the picture with the
 * finger and the release turns to the next or previous picture when heading past half the screen (zoomMath's pagerStep);
 * with nothing on that side it gives with the rubber band. Reduced motion: the finger still moves it, and the release,
 * the double tap and the buttons land at once.
 */
export function Zoomable({ url, label, flat, slide, canNext = false, canPrev = false, arrival }: {
  url: string; label: string; flat?: boolean;
  /** Turns to the next (1) or previous (−1) picture at the release's speed (px per ms). */
  slide?: (step: number, velocity: number) => void;
  canNext?: boolean; canPrev?: boolean; arrival?: Arrival;
}) {
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const { width: screenWidth } = useWindowDimensions();
  const scale = useSharedValue(1);
  const x = useSharedValue(arrival && !reduced ? -arrival.step * screenWidth : 0);
  const y = useSharedValue(0);
  // Only for the buttons' disabled state: read when a gesture or a button ends, never while the fingers move.
  const [level, setLevel] = useState(1);
  const size = useRef({ width: screenWidth, height: 1 });
  const live = useRef({ reduced, slide, canNext, canPrev, flat: !!flat });
  useEffect(() => { live.current = { reduced, slide, canNext, canPrev, flat: !!flat }; });
  const picture = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }] }));

  // The picture swiped in comes from its side with the release's speed; an arrow's slides in on the motion token.
  useEffect(() => {
    if (!arrival || reduced) return;
    x.set(arrival.velocity ? withSpring(0, springRelease(arrival.velocity)) : timing(0, motion.slow));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Zoom to `to` keeping the point `focus` (from the centre) where it is; a double tap springs, a button arrives on time.
  const zoomTo = useCallback((to: number, focus: { x: number; y: number }, how: "spring" | "timing") => {
    const now = scale.get();
    const target = restScale(to);
    const bounds = zoomBounds(target, size.current);
    const k = target / now;
    const tx = clamp(focus.x - (focus.x - x.get()) * k, -bounds.x, bounds.x);
    const ty = clamp(focus.y - (focus.y - y.get()) * k, -bounds.y, bounds.y);
    setLevel(target);
    if (live.current.reduced) {
      cancelAnimation(scale); cancelAnimation(x); cancelAnimation(y);
      scale.set(target); x.set(tx); y.set(ty);
      return;
    }
    const move = (value: number) => how === "spring" ? withSpring(value, springRelease(0)) : timing(value, motion.base);
    scale.set(move(target)); x.set(move(tx)); y.set(move(ty));
  }, [scale, x, y]);

  // PanResponder stores these callbacks and invokes them only during a gesture.
  // eslint-disable-next-line react-hooks/refs
  const [gestures] = useState(() => {
    const trail = fingerTrail();
    const g = { mode: "idle" as "idle" | "drag" | "pinch", pinched: false, s0: 1, x0: 0, y0: 0, d0: 0, fx: 0, fy: 0, ox: 0, oy: 0, lastTap: -Infinity };
    const note = (event: GestureResponderEvent) => trail.note(stampOf(event), event.nativeEvent.pageX, event.nativeEvent.pageY);
    // The middle of the two fingers, measured from the picture's centre.
    const middle = (event: GestureResponderEvent) => {
      const m = touchMiddle(event);
      return m ? { x: m.x - g.ox - size.current.width / 2, y: m.y - g.oy - size.current.height / 2 } : { x: 0, y: 0 };
    };
    const beginPinch = (event: GestureResponderEvent, distance: number) => {
      const m = middle(event);
      Object.assign(g, { mode: "pinch", pinched: true, s0: scale.get(), x0: x.get(), y0: y.get(), d0: distance, fx: m.x, fy: m.y });
    };
    // Back inside the bounds of the scale it rests at, carried on by the release's speed.
    const settle = (vx: number, vy: number) => {
      const to = restScale(scale.get());
      const bounds = zoomBounds(to, size.current);
      const tx = panRest(x.get(), vx, bounds.x);
      const ty = panRest(y.get(), vy, bounds.y);
      setLevel(to);
      if (live.current.reduced) { scale.set(to); x.set(tx); y.set(ty); return; }
      scale.set(withSpring(to, springRelease(0)));
      x.set(withSpring(tx, springRelease(vx)));
      y.set(withSpring(ty, springRelease(vy)));
    };
    const turn = (step: number, velocity: number) => live.current.slide?.(step, velocity);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        const n = event.nativeEvent;
        trail.reset();
        note(event);
        cancelAnimation(scale); cancelAnimation(x); cancelAnimation(y);
        // The picture's top left on the page: the touch's page position less its position inside the picture.
        g.ox = n.pageX - n.locationX;
        g.oy = n.pageY - n.locationY;
        Object.assign(g, { mode: "drag", pinched: false, s0: scale.get(), x0: x.get(), y0: y.get() });
        const distance = touchDistance(event);
        if (distance > 0) beginPinch(event, distance);
      },
      onPanResponderMove: (event, gesture) => {
        note(event);
        const distance = touchDistance(event);
        const { width, height } = size.current;
        if (distance > 0) {
          if (g.mode !== "pinch") beginPinch(event, distance);
          const s = pinchScale((g.s0 * distance) / g.d0);
          const k = s / g.s0;
          const m = middle(event);
          const bounds = zoomBounds(Math.max(1, s), size.current);
          scale.set(s);
          x.set(panAxis(m.x - (g.fx - g.x0) * k, bounds.x, width));
          y.set(panAxis(m.y - (g.fy - g.y0) * k, bounds.y, height));
        } else if (g.pinched) {
          // One finger lifted from a pinch: the picture stays where the pinch left it until she lets go.
        } else if (g.s0 > 1.001) {
          const bounds = zoomBounds(g.s0, size.current);
          x.set(panAxis(g.x0 + gesture.dx, bounds.x, width));
          y.set(panAxis(g.y0 + gesture.dy, bounds.y, height));
        } else if (!live.current.flat) {
          const { canNext: next, canPrev: prev } = live.current;
          x.set(pagerTrack(g.x0 + gesture.dx, width, !!live.current.slide && next, !!live.current.slide && prev));
        }
      },
      onPanResponderRelease: (event, gesture) => {
        const v = trail.velocity(stampOf(event));
        g.mode = "idle";
        if (g.pinched) { settle(0, 0); return; }
        const moved = Math.abs(gesture.dx) + Math.abs(gesture.dy);
        if (moved < 10) {
          const now = stampOf(event);
          if (now - g.lastTap < 320) {
            g.lastTap = -Infinity;
            const n = event.nativeEvent;
            const focus = { x: n.pageX - g.ox - size.current.width / 2, y: n.pageY - g.oy - size.current.height / 2 };
            zoomTo(scale.get() > 1.001 ? ZOOM.min : ZOOM.double, scale.get() > 1.001 ? { x: 0, y: 0 } : focus, "spring");
          } else {
            g.lastTap = now;
            settle(0, 0);
          }
          return;
        }
        if (g.s0 > 1.001 || live.current.flat) { settle(v.x, v.y); return; }
        const { width } = size.current;
        const { canNext: next, canPrev: prev, reduced: still } = live.current;
        const offset = g.x0 + gesture.dx;
        const step = pagerStep({ offset, velocity: v.x, width, canNext: !!live.current.slide && next, canPrev: !!live.current.slide && prev });
        if (!step) { if (still) x.set(0); else x.set(withSpring(0, springRelease(v.x))); return; }
        if (still) { x.set(0); turn(step, 0); return; }
        // Off along the swipe at her speed (the sheet's exit curve), then the next picture comes in from the other side.
        const leave = sheetLeave({ offset: Math.abs(offset), velocity: v.x * step, height: width });
        x.set(withTiming(step * width, { duration: leave.duration, easing: Easing.bezier(...leave.bezier), reduceMotion: ReduceMotion.System }, (done) => {
          if (done) runOnJS(turn)(step, v.x);
        }));
      },
      onPanResponderTerminate: () => { g.mode = "idle"; settle(0, 0); },
    });
  });
  return (
    <View style={styles.zoomSurface} onLayout={({ nativeEvent }) => { size.current = nativeEvent.layout; }}>
      <Animated.View style={[styles.fill, picture]}>
        <Picture url={url} label={label} />
      </Animated.View>
      {/* On the web the pinch, the pan and the double tap belong to the image, never to the page's zoom or scroll. */}
      <View pointerEvents="box-only" style={[StyleSheet.absoluteFill, dragSurface]} testID="zoom-surface" {...gestures.panHandlers} />
      {flat && <Txt kind="caption" tone="onHero" style={styles.overlayLabel}>عرض مسطّح</Txt>}
      <View style={styles.toolbar}>
        <IconButton dark icon={ZoomIn} label="تكبير الصورة" disabled={level >= ZOOM.max} onPress={() => zoomTo(level * 1.5, { x: 0, y: 0 }, "timing")} />
        <IconButton dark icon={ZoomOut} label="تصغير الصورة" disabled={level <= ZOOM.min} onPress={() => zoomTo(level / 1.5, { x: 0, y: 0 }, "timing")} />
        <IconButton dark icon={RotateCcw} label="إعادة حجم الصورة" onPress={() => zoomTo(ZOOM.min, { x: 0, y: 0 }, "timing")} />
      </View>
    </View>
  );
}

function Spin({ frames, label, cover }: { frames: string[]; label: string; cover?: string }) {
  const color = usePalette();
  const styles = useStyles();
  const [frame, setFrame] = useState(0);
  const [shown, setShown] = useState("");
  const [failed, setFailed] = useState("");
  const [retry, setRetry] = useState(0);
  const index = useRef(0);
  const start = useRef(0);
  // The turn counts from where the finger was when the drag was claimed (shop-08). PanResponder starts dx at 0 there on
  // both platforms today; kept so the product never turns a frame at the grab whatever the responder reports.
  const grab = useRef(0);
  const uri = frames[frame];
  const go = (count: number) => { index.current = wrapFrame(count, frames.length); setFrame(index.current); };
  // PanResponder stores these callbacks and invokes them only during a gesture.
  // eslint-disable-next-line react-hooks/refs
  const [drag] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 7 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: (_, g) => { start.current = index.current; grab.current = g.dx; },
    onPanResponderMove: (_, g) => go(start.current - Math.round((g.dx - grab.current) / 12)),
  }));
  useEffect(() => {
    // Keep the currently displayed frame and warm just the adjacent frames.
    if (shown !== uri) return;
    const idle = setTimeout(() => {
      void Image.prefetch([frames[wrapFrame(frame - 1, frames.length)], frames[wrapFrame(frame + 1, frames.length)]], "memory-disk").catch(() => {});
    }, 125);
    return () => clearTimeout(idle);
  }, [frame, frames, shown, uri]);
  return (
    <View style={styles.fill}>
      {!!(shown || cover) && <Image source={shown || cover} contentFit="contain" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} />}
      <Image key={retry} source={uri} accessibilityLabel={label} contentFit="contain" cachePolicy="memory-disk"
        recyclingKey={uri} allowDownscaling onLoad={() => setShown(uri)} onError={() => setFailed(uri)}
        style={[StyleSheet.absoluteFill, { opacity: shown === uri ? 1 : 0 }]} />
      <View style={[StyleSheet.absoluteFill, dragSurface]} {...drag.panHandlers} />
      <Txt kind="caption" tone="onHero" style={[styles.overlayLabel, tabular]}>اسحبي لتدوير المنتج · {frame + 1}/{frames.length}</Txt>
      {shown !== uri && (
        <View style={styles.state} pointerEvents="box-none">
          {failed === uri
            ? <Button small title="إعادة تحميل زاوية المنتج" onPress={() => { setFailed(""); setRetry(retry + 1); }} />
            : <ActivityIndicator color={color.onHero} accessibilityLabel="تحميل زاوية المنتج" />}
        </View>
      )}
      <View style={styles.toolbar}>
        <IconButton dark icon={ChevronRight} label="الزاوية السابقة" onPress={() => go(frame - 1)} />
        <IconButton dark icon={ChevronLeft} label="الزاوية التالية" onPress={() => go(frame + 1)} />
        <IconButton dark icon={RotateCcw} label="إعادة وضع الدوران" onPress={() => go(0)} />
      </View>
    </View>
  );
}

function PlayingVideo({ url, retry }: { url: string; retry: () => void }) {
  const color = usePalette();
  const styles = useStyles();
  const player = useVideoPlayer(url, (ready) => {
    ready.muted = true;
    ready.pause();
  });
  const { status } = useEvent(player, "statusChange", { status: player.status });
  const started = useRef(false);
  // Web: started at once, muted and inline. iOS Safari loads nothing until play() is called (readyToPlay would never come)
  // and allows a muted inline video to start without a tap; the player's own controls unmute it.
  useEffect(() => {
    if (Platform.OS !== "web" || started.current) return;
    started.current = true;
    player.play();
  }, [player]);
  useEffect(() => {
    if (status === "readyToPlay" && !started.current && AppState.currentState !== "background") {
      started.current = true;
      player.play();
    }
  }, [status, player]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => { if (state !== "active") player.pause(); });
    return () => listener.remove();
  }, [player]);
  return (
    <View style={styles.fill}>
      {/* playsInline: on iPhone the video plays inside the gallery instead of leaving for the system's full-screen player. */}
      <VideoView player={player} nativeControls allowsPictureInPicture={false} surfaceType="textureView" playsInline
        contentFit="contain" style={styles.fill} />
      {status === "loading" && <View pointerEvents="none" style={styles.state}><ActivityIndicator color={color.onHero} accessibilityLabel="تحميل الفيديو" /></View>}
      {status === "error" && <View style={styles.state}><Button title="إعادة تحميل الفيديو" variant="secondary" onPress={retry} /></View>}
    </View>
  );
}

function Film({ url, cover }: { url: string; cover?: string }) {
  const color = usePalette();
  const styles = useStyles();
  const [playing, setPlaying] = useState(false);
  const [attempt, setAttempt] = useState(0);
  if (playing) return <PlayingVideo key={attempt} url={url} retry={() => setAttempt(attempt + 1)} />;
  return (
    <View style={styles.fill}>
      {cover && <Image source={cover} contentFit="contain" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} />}
      <Pressable style={({ pressed }) => [styles.state, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="تشغيل الفيديو" onPress={() => setPlaying(true)}>
        <View style={styles.play}><Play color={color.onHero} size={21} fill={color.onHero} /></View>
        <Txt kind="small" tone="onHero" style={styles.playLabel}>تشغيل الفيديو</Txt>
      </Pressable>
    </View>
  );
}

function Viewing({ media, cover, label, slide, canNext, canPrev, arrival }: {
  media: Media; cover?: string; label: string; slide: (step: number, velocity: number) => void;
  canNext: boolean; canPrev: boolean; arrival?: Arrival;
}) {
  const [flat, setFlat] = useState(false);
  const name = media.alt || label;
  if (media.kind === "spin360") return <Spin frames={media.frames} label={name} cover={cover} />;
  if (media.kind === "video") return <Film url={media.url} cover={cover} />;
  if (media.kind === "panorama" && !flat) return <Panorama url={media.url} label={name} onFlat={() => setFlat(true)} />;
  return <Zoomable url={media.url} label={name} flat={flat} slide={slide} canNext={canNext} canPrev={canPrev} arrival={arrival} />;
}

/** The frame, in the window, of the picture a viewer grows out of (radius and colour so the frame starts as that card). */
export type ViewerOrigin = { x: number; y: number; width: number; height: number; radius: number; tint?: string };

/** Reads where a viewer grows from; undefined when the picture cannot be measured (the viewer then fades in). */
export function measureOrigin(node: React.ComponentRef<typeof View> | null, look: { radius: number; tint?: string }, done: (origin?: ViewerOrigin) => void) {
  if (!node?.measureInWindow) { done(undefined); return; }
  node.measureInWindow((x, y, width, height) => done(width > 0 && height > 0 ? { x, y, width, height, ...look } : undefined));
}

// The header gets the viewer's own close, so its ✕ goes back into the picture the same way as Back.
function Slot({ render, close }: { render: (close: () => void) => React.ReactNode; close: () => void }) {
  return <>{render(close)}</>;
}

const VIEWER_OPEN = motion.slow;
const VIEWER_CLOSE = 260;
const VIEWER_FADE = 200;

/**
 * The full-screen media viewer (the product's gallery, the shipping receipt) grows out of the picture she tapped and goes
 * back into it (shop-23): its frame moves from the picture's frame to the screen's, from the card's corners and colour to
 * the viewer's, and clips what is inside, while the content scales up from the picture's width. The header and the footer
 * come in once the frame is nearly open. Without a measured picture, or with reduced motion, it fades in and out. Back
 * (Android, the browser's, the iOS edge swipe) closes it the same way; after a Back the browser already animated, at once.
 */
export function MediaViewer({ origin, onClosed, header, footer, children }: {
  origin?: ViewerOrigin;
  /** Called once it has gone (after the way back). */
  onClosed: () => void;
  header: (close: () => void) => React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // Fixed at the opening: the way back returns to the same picture.
  const [from] = useState(() => (reduced ? undefined : origin));
  const tint = from?.tint ?? color.heroFrom;
  const progress = useSharedValue(0);
  const closing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const closed = useRef(onClosed);
  useEffect(() => { closed.current = onClosed; });
  const move = useCallback((to: number, ms: number) => from ? timing(to, ms)
    : withTiming(to, { duration: VIEWER_FADE, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }), [from]);
  useEffect(() => {
    progress.set(move(1, VIEWER_OPEN));
    return () => clearTimeout(timer.current);
  }, [progress, move]);
  const close = useCallback((now = false) => {
    if (closing.current) return;
    closing.current = true;
    if (now) { closed.current(); return; }
    progress.set(move(0, VIEWER_CLOSE));
    timer.current = setTimeout(() => closed.current(), from ? VIEWER_CLOSE : VIEWER_FADE);
  }, [progress, move, from]);
  const closeByButton = useCallback(() => close(), [close]);
  // The browser's Back (the Android gesture, the iOS swipe) closes the viewer first, like Android's Back.
  useWebBack(true, () => { close(!!webBack()?.lastBack()?.visual); });
  const scrim = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const frame = useAnimatedStyle(() => {
    const p = progress.get();
    if (!from) return { left: 0, top: 0, width, height, borderRadius: 0, opacity: p, backgroundColor: color.heroFrom };
    return {
      left: from.x * (1 - p), top: from.y * (1 - p),
      width: from.width + (width - from.width) * p, height: from.height + (height - from.height) * p,
      borderRadius: from.radius * (1 - p), opacity: 1,
      backgroundColor: interpolateColor(p, [0, 0.6], [tint, color.heroFrom]),
    };
  });
  const content = useAnimatedStyle(() => {
    if (!from) return { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] };
    const p = progress.get();
    const fw = from.width + (width - from.width) * p;
    const fh = from.height + (height - from.height) * p;
    const start = Math.min(1, from.width / Math.max(1, width));
    return { transform: [{ translateX: (fw - width) / 2 }, { translateY: (fh - height) / 2 }, { scale: start + (1 - start) * p }] };
  });
  const chrome = useAnimatedStyle(() => ({ opacity: from ? interpolate(progress.get(), [0.55, 1], [0, 1], Extrapolation.CLAMP) : 1 }));
  return (
    <Modal visible transparent statusBarTranslucent animationType="none" onRequestClose={closeByButton}>
      <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
        <StatusBar style="light" />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color.scrim }, scrim]} />
        <Animated.View style={[styles.viewerFrame, frame]} testID="media-viewer">
          <Animated.View style={[styles.viewerContent, { width, height, paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }, content]}>
            <Animated.View style={chrome}><Slot render={header} close={closeByButton} /></Animated.View>
            <View style={styles.fill}>{children}</View>
            {footer && <Animated.View style={chrome}>{footer}</Animated.View>}
          </Animated.View>
        </Animated.View>
      </View>
      {/* A toast fired while the full-screen viewer is open shows above it, not behind its window. */}
      <ToastLayer />
    </Modal>
  );
}

// The stage is measured for the viewer and handed on to the page (the cart's flight starts from it).
function assignRef<T>(ref: React.Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node);
  else if (ref) (ref as React.RefObject<T | null>).current = node;
}

const previewOf = (item: Media, cover?: string) => item.kind === "spin360" ? item.frames[0] : item.kind === "video" ? cover : item.url;

/**
 * The product page's gallery. The stage is a pager (shop-07): the pictures sit side by side (right to left, the next one
 * to the left), the current one follows the finger one to one with its neighbours coming into view, and gives with the
 * rubber band at the first and the last. Let go, it turns when heading past half the stage (pagerStep) and springs to
 * the picture with the release's speed; a thumbnail or the viewer's arrows move it on the motion token. Reduced motion:
 * the finger still moves it, and it lands at once. Only the current picture and its neighbours are mounted.
 */
export function Gallery({ product, height, originRef }: { product: Product; height: number; originRef?: React.Ref<React.ComponentRef<typeof View>> }) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const [selected, setSelected] = useState(0);
  const [full, setFull] = useState(false);
  const [origin, setOrigin] = useState<ViewerOrigin>();
  const [arrival, setArrival] = useState<Arrival>();
  const [stageWidth, setStageWidth] = useState(0);
  const media = productMedia(product);
  const count = media.length;
  const index = Math.min(selected, count - 1);
  const entry = media[index];
  const cover = coverOf(product);
  const pos = useSharedValue(0);
  const track = useAnimatedStyle(() => ({ transform: [{ translateX: pos.get() }] }));
  // What the responder (made once) reads; `index` is moved at once when a release or a tap chooses a picture.
  const live = useRef({ index: Math.max(0, index), count, width: 0, reduced });
  useEffect(() => { live.current = { ...live.current, index: Math.max(0, index), count, reduced }; });
  const stage = useRef<React.ComponentRef<typeof View> | null>(null);
  const stageRef = useCallback((node: React.ComponentRef<typeof View> | null) => {
    stage.current = node;
    assignRef(originRef, node);
  }, [originRef]);

  // While the stage glides (a release's spring, a thumbnail's move), a touch stops it where it is and is no tap, as a
  // scroll view in motion does: the responder takes the touch at once instead of waiting for a move.
  const moving = useRef(false);
  const halt = useCallback(() => { moving.current = false; }, []);
  const spring = useCallback((target: number, velocity: number) => {
    moving.current = true;
    pos.set(withSpring(target, springRelease(velocity), (finished) => { if (finished) runOnJS(halt)(); }));
  }, [pos, halt]);
  const jump = useCallback((target: number) => { cancelAnimation(pos); moving.current = false; pos.set(target); }, [pos]);

  // `how`: a thumbnail moves the stage on the motion token; while the viewer covers it, the stage just follows.
  const choose = useCallback((next: number, how: "tap" | "hidden") => {
    const { width, count: total, reduced: still } = live.current;
    const to = clamp(next, 0, Math.max(0, total - 1));
    const from = live.current.index;
    live.current.index = to;
    setSelected(to);
    if (how === "hidden" || still || Math.abs(to - from) !== 1) { jump(to * width); return; }
    moving.current = true;
    pos.set(withTiming(to * width, { duration: motion.base, easing: ease, reduceMotion: ReduceMotion.System }, (finished) => { if (finished) runOnJS(halt)(); }));
  }, [pos, halt, jump]);

  // PanResponder stores these callbacks and invokes them only during a gesture.
  // eslint-disable-next-line react-hooks/refs
  const [swipe] = useState(() => {
    const trail = fingerTrail();
    let grab = 0;
    const sides = () => ({ canNext: live.current.index < live.current.count - 1, canPrev: live.current.index > 0 });
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => moving.current,
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > 1.5 * Math.abs(g.dy),
      onPanResponderGrant: (event) => {
        trail.reset();
        trail.note(stampOf(event), event.nativeEvent.pageX, event.nativeEvent.pageY);
        cancelAnimation(pos);
        moving.current = false;
        grab = pos.get() - live.current.index * live.current.width;
      },
      onPanResponderMove: (event, g) => {
        trail.note(stampOf(event), event.nativeEvent.pageX, event.nativeEvent.pageY);
        const { canNext, canPrev } = sides();
        pos.set(live.current.index * live.current.width + pagerTrack(grab + g.dx, live.current.width, canNext, canPrev));
      },
      onPanResponderRelease: (event, g) => {
        // A mouse let go over the picture does not open the viewer.
        swallowDragClick(event);
        const { width, reduced: still } = live.current;
        const velocity = trail.velocity(stampOf(event)).x;
        const step = pagerStep({ offset: grab + g.dx, velocity, width, ...sides() });
        const next = live.current.index + step;
        if (step) { live.current.index = next; setSelected(next); }
        if (still) jump(next * width);
        else spring(next * width, velocity);
      },
      onPanResponderTerminate: () => {
        const { index: at, width, reduced: still } = live.current;
        if (still) jump(at * width);
        else spring(at * width, 0);
      },
    });
  });

  const open = useCallback(() => {
    setArrival(undefined);
    if (live.current.reduced) { setOrigin(undefined); setFull(true); return; }
    measureOrigin(stage.current, { radius: radius.xl, tint: color.surfaceAlt }, (measured) => { setOrigin(measured); setFull(true); });
  }, [color.surfaceAlt]);
  const viewerSlide = useCallback((step: number, velocity: number) => {
    setArrival({ step, velocity });
    choose(live.current.index + step, "hidden");
  }, [choose]);
  const previewIcon = entry ? mediaInfo[entry.kind].icon : ImageIcon;
  const PreviewIcon = previewIcon;

  return (
    <View style={styles.gallery}>
      <View ref={stageRef} collapsable={false} style={[styles.stage, { height }, swipeSurface]} testID="gallery-stage" {...swipe.panHandlers}
        onLayout={({ nativeEvent }) => {
          const width = nativeEvent.layout.width;
          if (width === live.current.width) return;
          live.current.width = width;
          setStageWidth(width);
          jump(live.current.index * width);
        }}>
        {entry ? (
          <Animated.View style={[StyleSheet.absoluteFill, track]}>
            {media.map((item, i) => {
              if (Math.abs(i - index) > 1 || (i !== index && !stageWidth)) return null;
              const current = i === index;
              const preview = previewOf(item, cover);
              const { icon: Icon, label } = mediaInfo[item.kind];
              return (
                <View key={`${i}|${preview ?? ""}`} style={[StyleSheet.absoluteFill, { transform: [{ translateX: -i * stageWidth }] }]}
                  aria-hidden={!current} accessibilityElementsHidden={!current} importantForAccessibility={current ? "auto" : "no-hide-descendants"}>
                  {preview
                    ? <Picture url={preview} label={item.alt || product.name} fallback={cover} onOpen={current && item.kind === "image" ? open : undefined} />
                    : <View style={styles.state}><ImageIcon size={42} strokeWidth={1.2} color={color.inkFaint} /></View>}
                  {item.kind !== "image" && (
                    <Pressable style={({ pressed }) => [styles.overlayCenter, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`فتح ${label}`}
                      disabled={!current} onPress={open}>
                      <View style={styles.play}><Icon size={23} color={color.onHero} /></View>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </Animated.View>
        ) : <View style={styles.state}><ImageIcon size={42} strokeWidth={1.2} color={color.inkFaint} /><Txt tone="soft" kind="small">لا توجد صور لهذا المنتج</Txt></View>}
        {entry && (
          <View style={styles.stageTools} pointerEvents="box-none">
            <View style={styles.counter}><PreviewIcon size={15} color={color.brand} /><Txt kind="caption" tone="brand" style={tabular}>{index + 1} / {count}</Txt></View>
            <IconButton icon={Maximize} label="عرض الوسائط بملء الشاشة" onPress={open} />
          </View>
        )}
      </View>
      {count > 1 && (
        <ScrollView horizontal fadingEdgeLength={20} style={styles.rtlScroll} contentContainerStyle={styles.thumbRail} showsHorizontalScrollIndicator={false}>
          {media.map((item, i) => {
            const { icon: Icon, label } = mediaInfo[item.kind];
            const image = item.kind === "image" ? item.url : item.kind === "spin360" ? item.frames[0] : undefined;
            return (
              <Pressable key={i} onPress={() => choose(i, "tap")} accessibilityRole="button"
                accessibilityLabel={`${label} ${i + 1} من ${count}`} accessibilityState={{ selected: i === index }}
                style={({ pressed }) => [styles.thumb, index === i && styles.thumbActive, pressed && styles.pressed]}>
                {image && <Image source={image} cachePolicy="memory-disk" recyclingKey={image} contentFit="contain" style={styles.thumbImage} />}
                <Icon size={15} color={color.brand} />
                <Txt kind="caption" tone="brand" style={index === i && styles.bold}>{label}</Txt>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {full && entry && (
        <MediaViewer origin={origin} onClosed={() => setFull(false)}
          header={(close) => (
            <View style={styles.fullHeader}>
              <View style={styles.fill}>
                <Txt kind="heading" tone="onHero" numberOfLines={1}>{product.name}</Txt>
                <Txt kind="caption" tone="onHero" style={tabular}>{mediaInfo[entry.kind].label} · {index + 1} من {count}</Txt>
              </View>
              <IconButton dark icon={X} label="إغلاق معرض الوسائط" onPress={close} />
            </View>
          )}
          footer={count > 1 ? (
            <View style={styles.navigation}>
              <IconButton dark icon={ChevronRight} label="الوسيط السابق" disabled={index === 0} onPress={() => viewerSlide(-1, 0)} />
              <IconButton dark icon={ChevronLeft} label="الوسيط التالي" disabled={index === count - 1} onPress={() => viewerSlide(1, 0)} />
            </View>
          ) : undefined}>
          <Viewing key={entry.kind === "spin360" ? entry.frames.join("|") : entry.url} media={entry} cover={cover} label={product.name}
            slide={viewerSlide} canNext={index < count - 1} canPrev={index > 0} arrival={arrival} />
        </MediaViewer>
      )}
    </View>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  gallery: { gap: space.sm },
  fill: { flex: 1 },
  rtlScroll: { direction: "rtl" },
  stage: { backgroundColor: color.surfaceAlt, borderRadius: radius.xl, overflow: "hidden", borderCurve: "continuous" },
  state: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: space.sm },
  overlayCenter: { position: "absolute", top: "50%", left: "50%", marginTop: -26, marginLeft: -26 },
  pressed: { opacity: 0.78 },
  veil: { backgroundColor: color.scrim, opacity: 0.18 },
  play: { width: 52, height: 52, borderRadius: 26, backgroundColor: color.heroFrom, alignItems: "center", justifyContent: "center" },
  playLabel: { paddingHorizontal: space.md, paddingVertical: space.xs, backgroundColor: color.scrim, borderRadius: radius.pill },
  counter: { ...rtlRow, gap: space.xs, backgroundColor: color.surface, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6 },
  stageTools: { position: "absolute", left: space.sm, right: space.sm, top: space.sm, ...rtlRow, justifyContent: "space-between" },
  thumbRail: { gap: space.sm },
  thumb: { ...rtlRow, minHeight: touch, borderWidth: 1, borderColor: color.line, borderRadius: radius.md, paddingHorizontal: space.sm, backgroundColor: color.surface, gap: space.xs },
  thumbActive: { backgroundColor: color.brandSoft, borderColor: color.brand },
  thumbImage: { width: 27, height: 27, borderRadius: 6, backgroundColor: color.surfaceAlt },
  bold: { fontFamily: font.bold },
  viewerFrame: { position: "absolute", overflow: "hidden", borderCurve: "continuous" },
  viewerContent: { position: "absolute", left: 0, top: 0 },
  fullHeader: { ...rtlRow, gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  overlayLabel: { position: "absolute", right: space.sm, top: space.sm, backgroundColor: color.scrim, paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.pill },
  zoomSurface: { flex: 1, overflow: "hidden" },
  toolbar: { position: "absolute", bottom: space.sm, left: space.sm, right: space.sm, ...rtlRow, justifyContent: "center", gap: space.sm },
  navigation: { ...rtlRow, justifyContent: "space-between", padding: space.md },
}));
