// Web build: «تعديل» for the profile photo, the step the phone's own picker gives (square crop) and the browser does not.
// The picked photo opens in a round frame: drag it (finger, mouse or the arrow keys), pinch it with two fingers or a
// trackpad, or zoom with − and +; the frame never keeps an empty edge. «حفظ الصورة» draws the square seen through the
// frame into a 512 px JPEG on a canvas, then uploads it, each step named on the frame («نجهّز الصورة…», «نرفع الصورة…»);
// a failure says what happened and keeps the crop for another try.
// Motion: while a finger is down the photo is the finger (1:1, from where it is shown when caught, even mid-glide); past
// an edge, or past ×1 and ×3 in a pinch, it resists with Apple's rubber band. When the finger lets go a spring carries
// its speed (projected along the throw, then kept inside the frame). The − / + buttons, the arrow keys and a trackpad
// glide over the base duration. Reduced motion: the photo still follows the finger, and stays where she let it go (kept
// inside the frame, without a fling).
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, PanResponder, Platform, StyleSheet, useWindowDimensions, View, type GestureResponderEvent, type PanResponderGestureState } from "react-native";
import Svg, { Circle } from "react-native-svg";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { ImagePlus, ZoomIn, ZoomOut } from "lucide-react-native";
import { Banner, Button, Txt } from "../../design/kit";
import { EASE_OUT, springRelease, useReducedMotionSetting } from "../../design/motion";
import { usePalette } from "../../design/Theme";
import { continuous, motion, radius, space } from "../../design/tokens";
import { IconButton, Sheet, rtlRow } from "../storefront/controls";
import { clampPan, cropRect, dragPan, grabPan, grabZoom, nextZoom, pinchPan, pinchScale, releasePan, releaseVelocity, wheelZoom, zoomLabel, ZOOM_MAX, ZOOM_MIN, ZOOM_STEPS, type Pan } from "./imagePrep";
import { encodeJpeg, PhotoError, type Picked } from "./webImage";

export const AVATAR_SIDE = 512;
type Phase = "editing" | "preparing" | "uploading" | "failed" | "done";
/** One finger or two, from the moment their number last changed: where they started, and the photo then. */
type Hold = { points: Pan[]; origin: Pan; zoom: number; center: Pan | null; raw: Pan; shownZoom: number; mid?: Pan; movedAt: number };

const fit = (zoom: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
const middle = (points: Pan[]) => ({ x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 });
const apart = (points: Pan[]) => Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
/** The fingers on the photo (page coordinates): every touch, or the mouse. */
function pointsOf(event: GestureResponderEvent): Pan[] {
  const touches = event.nativeEvent.touches;
  if (touches?.length) return Array.from(touches).slice(0, 2).map((touch) => ({ x: touch.pageX, y: touch.pageY }));
  return [{ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY }];
}

export function PhotoCropSheet({ picked, onSave, onPickAnother, onClose }: {
  picked: Picked;
  /** Uploads the prepared JPEG; a rejection is shown in the sheet with its message. */
  onSave: (bytes: Uint8Array) => Promise<void>;
  onPickAnother: () => void;
  onClose: () => void;
}) {
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  const screen = useWindowDimensions();
  const frame = Math.round(Math.max(200, Math.min(300, screen.width - 2 * space.lg - 24, screen.height * 0.36)));
  const { size } = picked;
  const [zoom, setZoom] = useState(1);
  const [phase, setPhase] = useState<Phase>("editing");
  const [problem, setProblem] = useState("");
  const pan = useRef<Pan>({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  const tx = useSharedValue(0), ty = useSharedValue(0), scale = useSharedValue(1);
  const glide = (to: number) => (reduced ? to : withTiming(to, { duration: motion.base, easing: EASE_OUT }));
  // Where a finger let go: a spring that carries its speed (px per ms), critically damped or 0.8 after a flick.
  const settle = (to: number, velocity: number) => (reduced ? to : withSpring(to, springRelease(velocity, { duration: 300 })));
  const base = frame / Math.min(size.width, size.height);
  const shown = { width: size.width * base, height: size.height * base };
  const place = (next: Pan, animate: boolean) => {
    pan.current = clampPan(size, frame, zoomRef.current, next);
    tx.set(animate ? glide(pan.current.x) : pan.current.x);
    ty.set(animate ? glide(pan.current.y) : pan.current.y);
  };
  const zoomTo = (to: number) => {
    const ratio = to / zoomRef.current;
    zoomRef.current = to;
    setZoom(to);
    scale.set(glide(to));
    place({ x: pan.current.x * ratio, y: pan.current.y * ratio }, true);
  };
  // A new frame size (rotation, a keyboard): the photo keeps its place, scaled with the frame and kept inside it.
  const lastFrame = useRef(frame);
  useEffect(() => {
    const ratio = frame / lastFrame.current;
    lastFrame.current = frame;
    if (ratio !== 1) place({ x: pan.current.x * ratio, y: pan.current.y * ratio }, false);
  }, [frame]); // eslint-disable-line react-hooks/exhaustive-deps
  // Saved: the sheet leaves with its own motion (it cannot close while busy, so once the phase is done).
  const closeRef = useRef<(() => void) | null>(null);
  useEffect(() => { if (phase === "done") closeRef.current?.(); }, [phase]);
  const busy = phase === "preparing" || phase === "uploading";
  const surface = useRef<React.ComponentRef<typeof View>>(null);

  // The fingers on the photo. Each change in their number starts again from what is shown, so a second finger landing
  // or lifting never makes the photo jump.
  const hold = useRef<Hold | null>(null);
  const centerOf = (): Pan | null => {
    const node = surface.current as unknown as { getBoundingClientRect?: () => DOMRect } | null;
    const box = Platform.OS === "web" ? node?.getBoundingClientRect?.() : undefined;
    return box ? { x: box.left + box.width / 2 + (window.scrollX || 0), y: box.top + box.height / 2 + (window.scrollY || 0) } : null;
  };
  const begin = (points: Pan[]) => {
    cancelAnimation(tx); cancelAnimation(ty); cancelAnimation(scale);
    const zoomStart = grabZoom(scale.get());
    const origin = grabPan(size, frame, fit(scale.get()), { x: tx.get(), y: ty.get() });
    hold.current = { points, origin, zoom: zoomStart, center: points.length > 1 ? centerOf() : null, raw: origin, shownZoom: scale.get(), movedAt: Date.now() };
  };
  const follow = (points: Pan[]) => {
    const now = hold.current;
    if (!now || points.length !== now.points.length) { begin(points); return; }
    now.movedAt = Date.now();
    if (points.length === 1) {
      now.raw = { x: now.origin.x + points[0].x - now.points[0].x, y: now.origin.y + points[0].y - now.points[0].y };
      const at = dragPan(size, frame, fit(now.shownZoom), now.raw);
      tx.set(at.x); ty.set(at.y);
      return;
    }
    // Two fingers: the zoom follows their spread 1:1 (resisting past ×1 and ×3), and the point of the photo that was
    // between them stays under them as they move (frame pixels from the frame's centre).
    const anchor = now.center ?? middle(now.points);
    const rel = (p: Pan) => ({ x: p.x - anchor.x, y: p.y - anchor.y });
    const zoomNow = pinchScale(now.zoom, apart(now.points), apart(points));
    now.mid = rel(middle(points));
    now.raw = pinchPan({ mid: rel(middle(now.points)), pan: now.origin, zoom: now.zoom }, now.mid, zoomNow);
    now.shownZoom = zoomNow;
    const at = dragPan(size, frame, fit(zoomNow), now.raw);
    scale.set(zoomNow); tx.set(at.x); ty.set(at.y);
  };
  const letGo = (gesture: PanResponderGestureState) => {
    const now = hold.current;
    hold.current = null;
    if (!now) return;
    const pinched = now.points.length > 1;
    const landing = fit(now.shownZoom);
    // After a pinch the point between the fingers stays put while the zoom settles back inside ×1–×3.
    const raw = pinched && now.mid ? pinchPan({ mid: now.mid, pan: now.raw, zoom: now.shownZoom }, now.mid, landing) : now.raw;
    // Reduced motion: no fling either; the photo stays where she let go (kept inside the frame).
    const velocity = pinched || reduced ? { x: 0, y: 0 } : releaseVelocity({ x: gesture.vx, y: gesture.vy }, Date.now() - now.movedAt);
    const target = releasePan(size, frame, landing, raw, velocity);
    zoomRef.current = landing;
    pan.current = target;
    setZoom(landing);
    if (Math.abs(scale.get() - landing) > 1e-4) scale.set(settle(landing, 0));
    tx.set(settle(target.x, velocity.x));
    ty.set(settle(target.y, velocity.y));
  };
  const live = useRef({ busy: false, place, begin, follow, letGo });
  useEffect(() => { Object.assign(live.current, { place, begin, follow, letGo }); });
  useEffect(() => { live.current.busy = busy; }, [busy]);
  // PanResponder stores these callbacks and invokes them only during a gesture.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !live.current.busy,
    onMoveShouldSetPanResponder: () => !live.current.busy,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => live.current.begin(pointsOf(event)),
    // A second finger lands, or one of two lifts: start again from what is shown.
    onPanResponderStart: (event) => { if (hold.current) live.current.begin(pointsOf(event)); },
    onPanResponderEnd: (event) => { if (event.nativeEvent.touches?.length) live.current.begin(pointsOf(event)); },
    onPanResponderMove: (event) => live.current.follow(pointsOf(event)),
    onPanResponderRelease: (_, gesture) => live.current.letGo(gesture),
    onPanResponderTerminate: (_, gesture) => live.current.letGo(gesture),
  }));
  const photo = useAnimatedStyle(() => ({ transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: scale.get() }] }));

  // A trackpad pinch on a computer (the browser's ctrl + wheel): the photo zooms around the pointer, and the page itself
  // does not zoom. A plain wheel still scrolls the sheet. The label follows once a frame.
  const wheelAt = useRef(0);
  const wheel = (event: WheelEvent, box: DOMRect) => {
    cancelAnimation(tx); cancelAnimation(ty); cancelAnimation(scale);
    const from = zoomRef.current, to = wheelZoom(from, event.deltaY);
    if (to === from) return;
    const at = { x: event.clientX - box.left - box.width / 2, y: event.clientY - box.top - box.height / 2 };
    zoomRef.current = to;
    scale.set(to);
    pan.current = clampPan(size, frame, to, pinchPan({ mid: at, pan: pan.current, zoom: from }, at, to));
    tx.set(pan.current.x); ty.set(pan.current.y);
    if (!wheelAt.current) wheelAt.current = requestAnimationFrame(() => { wheelAt.current = 0; setZoom(zoomRef.current); });
  };
  const wheelRef = useRef(wheel);
  useEffect(() => { wheelRef.current = wheel; });
  useEffect(() => {
    const node = surface.current as unknown as HTMLElement | null;
    if (Platform.OS !== "web" || !node?.addEventListener) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey || live.current.busy) return;
      event.preventDefault();
      wheelRef.current(event, node.getBoundingClientRect());
    };
    // A mouse drag must never become the browser's own drag of a selection or of the picture: that cancels the pointer
    // after the first move, and the photo stops following (a second drag on a computer after the first one).
    const keep = (event: Event) => event.preventDefault();
    node.addEventListener("wheel", onWheel, { passive: false });
    node.addEventListener("dragstart", keep);
    node.addEventListener("selectstart", keep);
    return () => {
      node.removeEventListener("wheel", onWheel);
      node.removeEventListener("dragstart", keep);
      node.removeEventListener("selectstart", keep);
      cancelAnimationFrame(wheelAt.current);
    };
  }, []);

  async function save() {
    if (busy) return;
    setProblem("");
    setPhase("preparing");
    let bytes: Uint8Array;
    try {
      bytes = await encodeJpeg(picked, cropRect(size, frame, zoomRef.current, pan.current), { width: AVATAR_SIDE, height: AVATAR_SIDE }, 0.86);
    } catch (error) {
      setPhase("failed");
      setProblem(error instanceof PhotoError ? error.message : "تعذّر تجهيز الصورة على هذا المتصفح.");
      return;
    }
    setPhase("uploading");
    try {
      await onSave(bytes);
      setPhase("done");
    } catch (error) {
      setPhase("failed");
      setProblem((error as Error)?.message || "تعذّر رفع الصورة. حاولي مجدداً.");
    }
  }

  const keys = Platform.OS === "web" ? { onKeyDown: (event: { key: string; preventDefault: () => void }) => {
    const step = 16, moves: Record<string, Pan> = { ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 }, ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step } };
    const move = moves[event.key];
    if (move && !busy) { event.preventDefault(); place({ x: pan.current.x + move.x, y: pan.current.y + move.y }, true); }
    else if ((event.key === "+" || event.key === "=") && !busy) zoomTo(nextZoom(zoomRef.current, 1));
    else if (event.key === "-" && !busy) zoomTo(nextZoom(zoomRef.current, -1));
  } } : {};
  const footer = (
    <View style={{ gap: space.sm }}>
      <Button title={phase === "failed" ? "إعادة المحاولة" : "حفظ الصورة"} loading={busy} onPress={() => void save()} testID="photo-crop-save" />
      <Button title="اختيار صورة أخرى" icon={ImagePlus} variant="secondary" disabled={busy} onPress={onPickAnother} testID="photo-crop-another" />
    </View>
  );
  return (
    <Sheet title="ضبط الصورة الشخصية" busy={busy} onClose={onClose} footer={footer} closeRef={closeRef}>
      <Txt kind="small" tone="soft">اسحبي الصورة لتضعي وجهك في الدائرة، وكبّريها بإصبعين أو بالزرين.</Txt>
      <View style={[styles.frame, { width: frame, height: frame, backgroundColor: c.surfaceAlt }]} testID="photo-crop-frame">
        <Animated.View pointerEvents="none" style={[styles.photo, { width: shown.width, height: shown.height, left: (frame - shown.width) / 2, top: (frame - shown.height) / 2 }, photo]}>
          <Image source={{ uri: picked.url }} style={StyleSheet.absoluteFill} resizeMode="stretch" accessibilityIgnoresInvertColors />
        </Animated.View>
        <Svg width={frame} height={frame} style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
          {/* Everything outside the circle is dimmed; the circle is what her photo will show. */}
          <Circle cx={frame / 2} cy={frame / 2} r={frame} stroke={c.scrim} strokeWidth={frame} fill="none" />
          <Circle cx={frame / 2} cy={frame / 2} r={frame / 2 - 1} stroke={c.goldSoft} strokeWidth={2} fill="none" />
        </Svg>
        <View ref={surface} {...responder.panHandlers} {...(keys as object)} focusable accessible accessibilityRole="adjustable"
          accessibilityLabel="الصورة داخل الدائرة. اسحبيها لتحريكها، أو استعملي الأسهم."
          style={[StyleSheet.absoluteFill, Platform.OS === "web" && ({ touchAction: "none", userSelect: "none", cursor: busy ? "default" : "grab" } as object)]} testID="photo-crop-surface" />
        {busy && (
          <View style={[StyleSheet.absoluteFill, styles.wait, { backgroundColor: c.scrim }]} accessibilityLiveRegion="polite" testID="photo-crop-wait">
            <ActivityIndicator color={c.onHero} />
            <Txt kind="small" tone="onHero">{phase === "preparing" ? "نجهّز الصورة…" : "نرفع الصورة…"}</Txt>
          </View>
        )}
      </View>
      <View style={styles.zoom}>
        <IconButton icon={ZoomOut} label="تصغير الصورة" disabled={busy || zoom <= ZOOM_STEPS[0]} onPress={() => zoomTo(nextZoom(zoomRef.current, -1))} />
        <Txt kind="small" tone="soft" style={styles.zoomValue} accessibilityLiveRegion="polite" numeric testID="photo-crop-zoom">{zoomLabel(zoom)}</Txt>
        <IconButton icon={ZoomIn} label="تكبير الصورة" disabled={busy || zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]} onPress={() => zoomTo(nextZoom(zoomRef.current, 1))} />
      </View>
      {!!problem && <Banner tone="danger" message={problem} />}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  frame: { alignSelf: "center", borderRadius: radius.lg, ...continuous, overflow: "hidden" },
  photo: { position: "absolute" },
  wait: { alignItems: "center", justifyContent: "center", gap: space.sm },
  zoom: { ...rtlRow, alignSelf: "center", alignItems: "center", gap: space.md },
  zoomValue: { minWidth: 88, textAlign: "center" },
});
