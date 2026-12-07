import React, { useEffect, useRef, useState } from "react";
import { NightDim } from "../../design/NightDim";
import { useEvent } from "expo";
import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { VideoView, useVideoPlayer } from "expo-video";
import { ChevronLeft, ChevronRight, ImageIcon, Maximize, Play, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react-native";
import { ActivityIndicator, AppState, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, type GestureResponderEvent } from "react-native";
import { dragSurface, swipeSurface } from "@naturecare/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import { Button, Txt } from "../../design/kit";
import { ToastLayer } from "@naturecare/ui";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import type { Product } from "../model";
import { coverOf } from "../parts";
import { mediaInfo } from "./cards";
import { IconButton, rtlRow } from "./controls";
import { clamp, productMedia, wrapFrame, type Media } from "./media";
import { Panorama } from "./Panorama";
import { useWebBack } from "../web/history";

function Picture({ url, label, fallback, onOpen }: { url: string; label: string; fallback?: string; onOpen?: () => void }) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotion();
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

type Camera = { scale: number; x: number; y: number };
const centered: Camera = { scale: 1, x: 0, y: 0 };
function touchDistance(event: GestureResponderEvent) {
  const [a, b] = event.nativeEvent.touches ?? [];
  return a && b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0;
}

export function Zoomable({ url, label, flat, slide }: { url: string; label: string; flat?: boolean; slide: (step: number) => void }) {
  const styles = useStyles();
  const [view, setView] = useState(centered);
  const camera = useRef(centered);
  const start = useRef(centered);
  const distance = useRef(0);
  const hadPinch = useRef(false);
  const lastTap = useRef(-Infinity);
  const size = useRef({ width: 1, height: 1 });
  function update(scale: number, x = 0, y = 0) {
    const zoom = clamp(scale, 1, 4);
    const boundX = (zoom - 1) * size.current.width / 2;
    const boundY = (zoom - 1) * size.current.height / 2;
    const next = { scale: zoom, x: clamp(x, -boundX, boundX), y: clamp(y, -boundY, boundY) };
    camera.current = next;
    setView(next);
  }
  // PanResponder stores these callbacks and invokes them only during a gesture.
  // eslint-disable-next-line react-hooks/refs
  const [gestures] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => {
      start.current = camera.current;
      distance.current = touchDistance(event);
      hadPinch.current = distance.current > 0;
    },
    onPanResponderMove: (event, g) => {
      const d = touchDistance(event);
      if (d > 0) {
        if (!distance.current) {
          start.current = camera.current;
          distance.current = d;
          hadPinch.current = true;
        }
        update(start.current.scale * d / distance.current, start.current.x, start.current.y);
      } else if (!hadPinch.current && start.current.scale > 1) {
        update(start.current.scale, start.current.x + g.dx, start.current.y + g.dy);
      }
    },
    onPanResponderRelease: (event, g) => {
      if (hadPinch.current) return;
      if (!flat && start.current.scale === 1 && Math.abs(g.dx) > 55 && Math.abs(g.dx) > Math.abs(g.dy)) {
        slide(g.dx > 0 ? 1 : -1);
      } else if (Math.abs(g.dx) + Math.abs(g.dy) < 10) {
        const now = event.timeStamp;
        if (now - lastTap.current < 320) {
          update(camera.current.scale === 1 ? 2.5 : 1);
          lastTap.current = -Infinity;
        } else {
          lastTap.current = now;
        }
      }
    },
  }));
  return (
    <View style={styles.zoomSurface} onLayout={({ nativeEvent }) => { size.current = nativeEvent.layout; }}>
      <View style={[styles.fill, { transform: [{ translateX: view.x }, { translateY: view.y }, { scale: view.scale }] }]}>
        <Picture url={url} label={label} />
      </View>
      {/* On the web the pinch, the pan and the double tap belong to the image, never to the page's zoom or scroll. */}
      <View pointerEvents="box-only" style={[StyleSheet.absoluteFill, dragSurface]} {...gestures.panHandlers} />
      {flat && <Txt kind="caption" tone="onHero" style={styles.overlayLabel}>عرض مسطّح</Txt>}
      <View style={styles.toolbar}>
        <IconButton dark icon={ZoomIn} label="تكبير الصورة" disabled={view.scale >= 4} onPress={() => update(view.scale * 1.5, view.x, view.y)} />
        <IconButton dark icon={ZoomOut} label="تصغير الصورة" disabled={view.scale <= 1} onPress={() => update(view.scale / 1.5, view.x, view.y)} />
        <IconButton dark icon={RotateCcw} label="إعادة حجم الصورة" onPress={() => update(1)} />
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
  const uri = frames[frame];
  const go = (count: number) => { index.current = wrapFrame(count, frames.length); setFrame(index.current); };
  // PanResponder stores these callbacks and invokes them only during a gesture.
  // eslint-disable-next-line react-hooks/refs
  const [drag] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 7 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: () => { start.current = index.current; },
    onPanResponderMove: (_, g) => go(start.current - Math.round(g.dx / 12)),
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
      <Txt kind="caption" tone="onHero" style={styles.overlayLabel}>اسحبي لتدوير المنتج · {frame + 1}/{frames.length}</Txt>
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

function Viewing({ media, cover, label, slide }: { media: Media; cover?: string; label: string; slide: (value: number) => void }) {
  const [flat, setFlat] = useState(false);
  const name = media.alt || label;
  if (media.kind === "spin360") return <Spin frames={media.frames} label={name} cover={cover} />;
  if (media.kind === "video") return <Film url={media.url} cover={cover} />;
  if (media.kind === "panorama" && !flat) return <Panorama url={media.url} label={name} onFlat={() => setFlat(true)} />;
  return <Zoomable url={media.url} label={name} flat={flat} slide={slide} />;
}

export function Gallery({ product, height, originRef }: { product: Product; height: number; originRef?: React.Ref<React.ComponentRef<typeof View>> }) {
  const color = usePalette();
  const styles = useStyles();
  const reduceMotion = useReducedMotion();
  const [selected, setSelected] = useState(0);
  const [full, setFull] = useState(false);
  const media = productMedia(product);
  const index = Math.min(selected, media.length - 1);
  const entry = media[index];
  const cover = coverOf(product);
  const previewUrl = entry?.kind === "spin360" ? entry.frames[0] : entry?.kind === "video" ? cover : entry?.url;
  const go = (step: number) => setSelected(clamp(index + step, 0, media.length - 1));
  const swipe = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > 1.5 * Math.abs(g.dy),
    onPanResponderRelease: (_, g) => { if (Math.abs(g.dx) > 42) go(g.dx > 0 ? 1 : -1); },
  });
  const previewIcon = entry ? mediaInfo[entry.kind].icon : ImageIcon;
  const PreviewIcon = previewIcon;
  // The browser's Back (the Android gesture, the iOS swipe) closes the full-screen viewer first, like Android's Back.
  useWebBack(full && !!entry, () => setFull(false));

  return (
    <View style={styles.gallery}>
      <View ref={originRef} collapsable={false} style={[styles.stage, { height }, swipeSurface]} {...swipe.panHandlers}>
        {previewUrl
          ? <Picture key={previewUrl} url={previewUrl} label={entry?.alt || product.name} fallback={cover} onOpen={entry?.kind === "image" ? () => setFull(true) : undefined} />
          : <View style={styles.state}><ImageIcon size={42} strokeWidth={1.2} color={color.inkFaint} />{!entry && <Txt tone="soft" kind="small">لا توجد صور لهذا المنتج</Txt>}</View>}
        {entry && (
          <>
            {entry.kind !== "image" && (
              <Pressable style={({ pressed }) => [styles.overlayCenter, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`فتح ${mediaInfo[entry.kind].label}`}
                onPress={() => setFull(true)}>
                <View style={styles.play}><PreviewIcon size={23} color={color.onHero} /></View>
              </Pressable>
            )}
            <View style={styles.stageTools} pointerEvents="box-none">
              <View style={styles.counter}><PreviewIcon size={15} color={color.brand} /><Txt kind="caption" tone="brand">{index + 1} / {media.length}</Txt></View>
              <IconButton icon={Maximize} label="عرض الوسائط بملء الشاشة" onPress={() => setFull(true)} />
            </View>
          </>
        )}
      </View>
      {media.length > 1 && (
        <ScrollView horizontal fadingEdgeLength={20} style={styles.rtlScroll} contentContainerStyle={styles.thumbRail} showsHorizontalScrollIndicator={false}>
          {media.map((item, i) => {
            const { icon: Icon, label } = mediaInfo[item.kind];
            const image = item.kind === "image" ? item.url : item.kind === "spin360" ? item.frames[0] : undefined;
            return (
              <Pressable key={i} onPress={() => setSelected(i)} accessibilityRole="button"
                accessibilityLabel={`${label} ${i + 1} من ${media.length}`} accessibilityState={{ selected: i === index }}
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
        <Modal visible onRequestClose={() => setFull(false)} animationType={reduceMotion ? "none" : "fade"}>
          <SafeAreaView style={styles.full} accessibilityViewIsModal>
            <StatusBar style="light" />
            <View style={styles.fullHeader}>
              <View style={styles.fill}>
                <Txt kind="heading" tone="onHero" numberOfLines={1}>{product.name}</Txt>
                <Txt kind="caption" tone="onHero">{mediaInfo[entry.kind].label} · {index + 1} من {media.length}</Txt>
              </View>
              <IconButton dark icon={X} label="إغلاق معرض الوسائط" onPress={() => setFull(false)} />
            </View>
            <Viewing key={entry.kind === "spin360" ? entry.frames.join("|") : entry.url} media={entry} cover={cover} label={product.name} slide={go} />
            {media.length > 1 && <View style={styles.navigation}>
              <IconButton dark icon={ChevronRight} label="الوسيط السابق" disabled={index === 0} onPress={() => go(-1)} />
              <IconButton dark icon={ChevronLeft} label="الوسيط التالي" disabled={index === media.length - 1} onPress={() => go(1)} />
            </View>}
          </SafeAreaView>
          {/* A toast fired while the full-screen viewer is open shows above it, not behind its window. */}
          <ToastLayer />
        </Modal>
      )}
    </View>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  gallery: { gap: space.sm },
  fill: { flex: 1 },
  rtlScroll: { direction: "rtl" },
  stage: { backgroundColor: color.surfaceAlt, borderRadius: radius.xl, overflow: "hidden" },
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
  full: { flex: 1, backgroundColor: color.heroFrom },
  fullHeader: { ...rtlRow, gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  overlayLabel: { position: "absolute", right: space.sm, top: space.sm, backgroundColor: color.scrim, paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.pill },
  zoomSurface: { flex: 1, overflow: "hidden" },
  toolbar: { position: "absolute", bottom: space.sm, left: space.sm, right: space.sm, ...rtlRow, justifyContent: "center", gap: space.sm },
  navigation: { ...rtlRow, justifyContent: "space-between", padding: space.md },
}));
