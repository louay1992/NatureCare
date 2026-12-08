// Web build: «تعديل» for the profile photo, the step the phone's own picker gives (square crop) and the browser does not.
// The picked photo opens in a round frame: drag it (finger, mouse or the arrow keys) and zoom with − and +; the frame
// never shows an empty edge. «حفظ الصورة» draws the square seen through the frame into a 512 px JPEG on a canvas, then
// uploads it, each step named on the frame («نجهّز الصورة…», «نرفع الصورة…»); a failure says what happened and keeps
// the crop for another try. Motion: zoom and the snap back to an edge glide over 200 ms; still with reduced motion.
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, PanResponder, Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { ImagePlus, ZoomIn, ZoomOut } from "lucide-react-native";
import { Banner, Button, Txt } from "../../design/kit";
import { EASE_OUT, useReducedMotionSetting } from "../../design/motion";
import { usePalette } from "../../design/Theme";
import { radius, space } from "../../design/tokens";
import { IconButton, Sheet, rtlRow } from "../storefront/controls";
import { clampPan, cropRect, nextZoom, ZOOM_STEPS, type Pan } from "./imagePrep";
import { encodeJpeg, PhotoError, type Picked } from "./webImage";

export const AVATAR_SIDE = 512;
type Phase = "editing" | "preparing" | "uploading" | "failed" | "done";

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
  const glide = (to: number) => (reduced ? to : withTiming(to, { duration: 200, easing: EASE_OUT }));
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
  const start = useRef<Pan>({ x: 0, y: 0 });
  const live = useRef({ busy: false, place });
  useEffect(() => { live.current.place = place; });
  // Saved: the sheet leaves with its own motion (it cannot close while busy, so once the phase is done).
  const closeRef = useRef<(() => void) | null>(null);
  useEffect(() => { if (phase === "done") closeRef.current?.(); }, [phase]);
  const busy = phase === "preparing" || phase === "uploading";
  useEffect(() => { live.current.busy = busy; }, [busy]);
  // PanResponder stores these callbacks and invokes them only during a gesture.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !live.current.busy,
    onMoveShouldSetPanResponder: () => !live.current.busy,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { start.current = pan.current; },
    onPanResponderMove: (_, g) => live.current.place({ x: start.current.x + g.dx, y: start.current.y + g.dy }, false),
  }));
  const photo = useAnimatedStyle(() => ({ transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: scale.get() }] }));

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
      <Txt kind="small" tone="soft">اسحبي الصورة لتضعي وجهك في الدائرة، وكبّريها أو صغّريها بالزرين.</Txt>
      <View style={[styles.frame, { width: frame, height: frame, backgroundColor: c.surfaceAlt }]} testID="photo-crop-frame">
        <Animated.View pointerEvents="none" style={[styles.photo, { width: shown.width, height: shown.height, left: (frame - shown.width) / 2, top: (frame - shown.height) / 2 }, photo]}>
          <Image source={{ uri: picked.url }} style={StyleSheet.absoluteFill} resizeMode="stretch" accessibilityIgnoresInvertColors />
        </Animated.View>
        <Svg width={frame} height={frame} style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
          {/* Everything outside the circle is dimmed; the circle is what her photo will show. */}
          <Circle cx={frame / 2} cy={frame / 2} r={frame} stroke={c.scrim} strokeWidth={frame} fill="none" />
          <Circle cx={frame / 2} cy={frame / 2} r={frame / 2 - 1} stroke={c.goldSoft} strokeWidth={2} fill="none" />
        </Svg>
        <View {...responder.panHandlers} {...(keys as object)} focusable accessible accessibilityRole="adjustable"
          accessibilityLabel="الصورة داخل الدائرة. اسحبيها لتحريكها، أو استعملي الأسهم."
          style={[StyleSheet.absoluteFill, Platform.OS === "web" && ({ touchAction: "none", cursor: busy ? "default" : "grab" } as object)]} />
        {busy && (
          <View style={[StyleSheet.absoluteFill, styles.wait, { backgroundColor: c.scrim }]} accessibilityLiveRegion="polite" testID="photo-crop-wait">
            <ActivityIndicator color={c.onHero} />
            <Txt kind="small" tone="onHero">{phase === "preparing" ? "نجهّز الصورة…" : "نرفع الصورة…"}</Txt>
          </View>
        )}
      </View>
      <View style={styles.zoom}>
        <IconButton icon={ZoomOut} label="تصغير الصورة" disabled={busy || zoom <= ZOOM_STEPS[0]} onPress={() => zoomTo(nextZoom(zoomRef.current, -1))} />
        <Txt kind="small" tone="soft" style={styles.zoomValue} accessibilityLiveRegion="polite">{`تكبير ×${zoom}`}</Txt>
        <IconButton icon={ZoomIn} label="تكبير الصورة" disabled={busy || zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]} onPress={() => zoomTo(nextZoom(zoomRef.current, 1))} />
      </View>
      {!!problem && <Banner tone="danger" message={problem} />}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  frame: { alignSelf: "center", borderRadius: radius.lg, overflow: "hidden" },
  photo: { position: "absolute" },
  wait: { alignItems: "center", justifyContent: "center", gap: space.sm },
  zoom: { ...rtlRow, alignSelf: "center", alignItems: "center", gap: space.md },
  zoomValue: { minWidth: 72, textAlign: "center" },
});
