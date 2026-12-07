import React, { useEffect, useRef, useState } from "react";
import { NightDim } from "../../design/NightDim";
import { useEvent } from "expo";
import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { VideoView, useVideoPlayer, type VideoPlayer } from "expo-video";
import { ChevronLeft, ChevronRight, ImageIcon, Maximize, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX, X, ZoomIn, ZoomOut } from "lucide-react-native";
import { ActivityIndicator, AppState, Modal, PanResponder, Pressable, StyleSheet, View, useWindowDimensions, type GestureResponderEvent } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Circle } from "react-native-svg";
import { Button, Txt } from "../../design/kit";
import { ToastLayer } from "@naturecare/ui";
import { DeckDots, SwipeDeck } from "@naturecare/ui/src/SwipeDeck";
import { DownloadButton } from "@naturecare/ui/src/DownloadButton";
import { useKitHaptics } from "../../design/Feedback";
import { deckStep } from "@naturecare/ui/src/deck";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles, useTextScale } from "../../design/Theme";
import type { Product } from "../model";
import { coverOf } from "../parts";
import { mediaInfo } from "./cards";
import { IconButton, rtlRow } from "./controls";
import { clamp, firstOfKind, mediaKinds, productMedia, wrapFrame, type Media } from "./media";
import { Panorama } from "./Panorama";
import { savedKind } from "./mediaFile";
import { savedWhat, useMediaSaves } from "./useMediaSaves";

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
          {fallback && fallback !== url && <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Image source={fallback} accessibilityLabel={label} contentFit="contain" style={StyleSheet.absoluteFill} /></View>}
          {(!fallback || fallback === url) && <View style={styles.state}><ImageIcon color={color.inkFaint} size={36} /></View>}
          <View style={styles.state}>
            <Button small title="إعادة تحميل الصورة" variant="secondary" onPress={() => { setRetry(retry + 1); setStatus("loading"); }} />
          </View>
        </>
      ) : (
        <>
          {status === "loading" && <View style={styles.state}><ActivityIndicator color={color.brand} accessibilityLabel="جاري تحميل الصورة" /></View>}
          {/* The photo never takes the touch itself: in a browser a pressed <img> starts the page's own image drag, which
              would swallow the deck's swipe. */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Image key={retry} source={url} accessibilityLabel={label} contentFit="contain" allowDownscaling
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
      <View pointerEvents="box-only" style={StyleSheet.absoluteFill} {...gestures.panHandlers} />
      {flat && <Txt kind="caption" tone="onHero" style={styles.overlayLabel}>عرض مسطّح</Txt>}
      <View style={styles.toolbar}>
        <IconButton dark icon={ZoomIn} label="تكبير الصورة" disabled={view.scale >= 4} onPress={() => update(view.scale * 1.5, view.x, view.y)} />
        <IconButton dark icon={ZoomOut} label="تصغير الصورة" disabled={view.scale <= 1} onPress={() => update(view.scale / 1.5, view.x, view.y)} />
        <IconButton dark icon={RotateCcw} label="إعادة حجم الصورة" onPress={() => update(1)} />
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
  const uri = frames[frame];
  const go = (count: number) => { index.current = wrapFrame(count, frames.length); setFrame(index.current); };
  // PanResponder stores these callbacks and invokes them only during a gesture.
  // eslint-disable-next-line react-hooks/refs
  const [drag] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 7 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: () => { start.current = index.current; },
    onPanResponderMove: (_, g) => go(start.current - Math.round(g.dx / 12)),
    onPanResponderTerminationRequest: () => false,
  }));
  useEffect(() => {
    // Keep the currently displayed frame and warm just the adjacent frames.
    if (shown !== uri) return;
    const idle = setTimeout(() => {
      void Image.prefetch([frames[wrapFrame(frame - 1, frames.length)], frames[wrapFrame(frame + 1, frames.length)]], "memory-disk").catch(() => {});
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
      <View style={StyleSheet.absoluteFill} {...drag.panHandlers} />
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
  const [bar, setBar] = useState(1);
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
  const length = player.duration || 0;
  const ratio = length > 0 ? Math.min(1, currentTime / length) : 0;
  return (
    <View style={styles.fill} testID="viewer-video">
      <VideoView player={player} nativeControls={false} allowsPictureInPicture={false} surfaceType="textureView" contentFit="contain" style={styles.fill} />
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
          <IconButton dark icon={isPlaying ? Pause : Play} label={isPlaying ? "إيقاف الفيديو مؤقتاً" : "تشغيل الفيديو"} onPress={() => (isPlaying ? player.pause() : player.play())} />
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
      {cover && <Image source={cover} contentFit="contain" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} />}
      <Pressable style={({ pressed }) => [styles.state, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="تشغيل الفيديو" onPress={() => setPlaying(true)} testID="viewer-play">
        <View style={styles.play}><Play color={color.onHero} size={24} fill={color.onHero} /></View>
        <Txt kind="small" tone="onHero" style={styles.playLabel}>تشغيل الفيديو</Txt>
      </Pressable>
    </View>
  );
}

function Viewing({ media, cover, label, slide, toPictures }: { media: Media; cover?: string; label: string; slide: (value: number) => void; toPictures?: () => void }) {
  const [flat, setFlat] = useState(false);
  const name = media.alt || label;
  if (media.kind === "spin360") return <Spin frames={media.frames} label={name} cover={cover} />;
  if (media.kind === "video") return <Film url={media.url} cover={cover} back={toPictures} />;
  if (media.kind === "panorama" && !flat) return <Panorama url={media.url} label={name} onFlat={() => setFlat(true)} />;
  return <Zoomable url={media.url} label={name} flat={flat} slide={slide} />;
}

const KEY_LABEL: Record<Media["kind"], string> = { image: "صور", video: "فيديو", panorama: "بانوراما", spin360: "360°" };
const KEY_ICON = { image: ImageIcon, video: Play, panorama: Maximize, spin360: RotateCw } as const;
type Rect = { x: number; y: number; width: number; height: number };

/** One card of the deck: the picture itself, or a media's cover with its kind's badge (the viewer plays it). */
function DeckFace({ item, cover, label }: { item: Media; cover?: string; label: string }) {
  const color = usePalette();
  const styles = useStyles();
  const url = item.kind === "image" || item.kind === "panorama" ? item.url : item.kind === "spin360" ? item.frames[0] : cover;
  const Icon = KEY_ICON[item.kind];
  return (
    <View style={styles.fill}>
      {url ? <Picture key={url} url={url} label={item.alt || label} fallback={cover} />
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
  return (
    <DownloadButton phase={state.phase} progress={state.progress} what={savedWhat(savedKind(media[index]))} tone={dark ? "dark" : "light"}
      onPress={() => void saves.save(index)} onHaptic={haptic} testID={dark ? "viewer-download" : "deck-download"} />
  );
}

/** The product's media (owner's brief, 7 December 2026): the pictures as a swipe-cards deck (the kit's SwipeDeck) with
 *  one position indicator, «السابق» and «التالي», and direct keys for the video, the panorama and the 360° view when the
 *  product has them. A tap on the picture (or the zoom button) grows it into the full-screen viewer from where it is;
 *  closing it returns her to the same picture, with the page's scroll, quantity and profit untouched. */
export function Gallery({ product, height, originRef }: { product: Product; height: number; originRef?: React.Ref<React.ComponentRef<typeof View>> }) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotion() ?? false;
  const [selected, setSelected] = useState(0);
  const viewport = useWindowDimensions();
  const textScale = useTextScale();
  const [viewer, setViewer] = useState<{ index: number; from: Rect | null } | null>(null);
  const stage = useRef<React.ComponentRef<typeof View>>(null);
  const media = productMedia(product);
  const index = Math.min(selected, Math.max(0, media.length - 1));
  const cover = coverOf(product);
  const kinds = mediaKinds(media);
  const saves = useMediaSaves(product.name, media);
  // The pictures next to the front one are fetched ahead, so a throw shows the next picture already drawn.
  useEffect(() => {
    const near = [media[index + 1], media[index - 1]].flatMap((m) => (m?.kind === "image" ? [m.url] : m?.kind === "spin360" ? [m.frames[0]] : []));
    if (near.length) void Image.prefetch(near, "memory-disk").catch(() => {});
  }, [index, media]);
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
  const FrontIcon = KEY_ICON[media[index].kind];
  return (
    <View style={styles.gallery} testID="product-gallery">
      <View ref={(node) => {
        stage.current = node;
        if (typeof originRef === "function") originRef(node);
        else if (originRef) (originRef as React.RefObject<React.ComponentRef<typeof View> | null>).current = node;
      }} collapsable={false}>
        <SwipeDeck testID="product-deck" count={media.length} index={index} onIndex={setSelected} height={height} reduced={reduced}
          renderItem={(at) => <DeckFace item={media[at]} cover={cover} label={product.name} />}
          onOpen={open} labelOf={counter} hint="اضغطي مرتين لفتح المعاينة، واسحبي للتنقل بين الصور"
          overlay={<>
            <View style={styles.stageTools} pointerEvents="box-none">
              <View style={styles.counter} accessible={false}><FrontIcon size={14} color={color.brand} /><Txt kind="caption" tone="brand" testID="deck-counter">{index + 1} من {media.length}</Txt></View>
              <View style={styles.toolPair} pointerEvents="box-none">
                <SaveButton saves={saves} media={media} index={index} />
                <IconButton icon={Maximize} label="فتح المعاينة بملء الشاشة" onPress={() => open(index)} />
              </View>
            </View>
            {/* The way through the pictures sits on the card itself (no row of its own under it), so on a short phone the
                name and the price card still reach the first screen. */}
            {media.length > 1 && (
              <View style={styles.deckNav} pointerEvents="box-none">
                <IconButton icon={ChevronRight} label="الصورة السابقة" disabled={index === 0} onPress={() => setSelected(deckStep(index, -1, media.length))} />
                <View style={styles.dotsPill}>
                  <DeckDots count={media.length} index={index} onPick={setSelected} color={color.brand} idle={color.line} labelOf={(at) => counter(at)} />
                </View>
                <IconButton icon={ChevronLeft} label="الصورة التالية" disabled={index === media.length - 1} onPress={() => setSelected(deckStep(index, 1, media.length))} />
              </View>
            )}
          </>} />
      </View>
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
        <MediaViewer media={media} start={viewer.index} from={viewer.from} cover={cover} title={product.name} reduced={reduced} saves={saves}
          onClosed={(at) => { setSelected(at); setViewer(null); }} />
      )}
    </View>
  );
}

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

/** The full-screen viewer. It grows out of the picture she tapped (a quick 260 ms zoom from the card's place) and
 *  shrinks back into it on close (200 ms); reduced motion fades it instead. A switch of the kinds the product has stays
 *  at the top; «السابق» and «التالي» step through every media. Android's Back closes it. */
function MediaViewer({ media, start, from, cover, title, reduced, saves, onClosed }: {
  media: Media[]; start: number; from: Rect | null; cover?: string; title: string; reduced: boolean; saves: ReturnType<typeof useMediaSaves>;
  onClosed: (index: number) => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const screen = useWindowDimensions();
  const [index, setIndex] = useState(start);
  const progress = useSharedValue(0);
  const closing = useRef(false);
  const entry = media[index];
  const kinds = mediaKinds(media);
  const scale = useTextScale();
  const roomyKinds = screen.width / scale >= 360;
  useEffect(() => {
    progress.set(withTiming(1, { duration: reduced ? 160 : 260, easing: EASE_OUT }));
  }, [progress, reduced]);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    progress.set(withTiming(0, { duration: reduced ? 120 : 200, easing: EASE_IN_OUT }, (done) => { if (done) scheduleOnRN(onClosed, index); }));
  };
  const backdrop = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const chrome = useAnimatedStyle(() => ({ opacity: Math.max(0, progress.get() * 1.4 - 0.4) }));
  const body = useAnimatedStyle(() => {
    const p = progress.get();
    if (reduced || !from) return { opacity: p, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.97 + 0.03 * p }] };
    const scale = from.width / Math.max(1, screen.width);
    const dx = from.x + from.width / 2 - screen.width / 2;
    const dy = from.y + from.height / 2 - screen.height / 2;
    return { opacity: 1, transform: [{ translateX: dx * (1 - p) }, { translateY: dy * (1 - p) }, { scale: scale + (1 - scale) * p }] };
  });
  const go = (step: number) => setIndex((at) => Math.max(0, Math.min(media.length - 1, at + step)));
  return (
    <Modal visible transparent statusBarTranslucent animationType="none" onRequestClose={close}>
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
                  onPress={() => setIndex(firstOfKind(media, kind))} testID={`viewer-kind-${kind}`}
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
        <Animated.View style={[styles.fill, body]}>
          <Viewing key={entry.kind === "spin360" ? entry.frames.join("|") : entry.url} media={entry} cover={cover} label={title} slide={go}
            toPictures={kinds.includes("image") ? () => setIndex(firstOfKind(media, "image")) : undefined} />
        </Animated.View>
        {media.length > 1 && <Animated.View style={[styles.navigation, chrome]}>
          <IconButton dark icon={ChevronRight} label="الوسيط السابق" disabled={index === 0} onPress={() => go(-1)} />
          <Txt kind="caption" tone="onHero">{index + 1} من {media.length}</Txt>
          <IconButton dark icon={ChevronLeft} label="الوسيط التالي" disabled={index === media.length - 1} onPress={() => go(1)} />
        </Animated.View>}
      </SafeAreaView>
      {/* A toast fired while the full-screen viewer is open shows above it, not behind its window. */}
      <ToastLayer />
    </Modal>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  gallery: { gap: space.sm },
  fill: { flex: 1 },
  empty: { backgroundColor: color.surfaceAlt, borderRadius: radius.xl, overflow: "hidden", alignItems: "center", justifyContent: "center", gap: space.sm },
  state: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: space.sm },
  pressed: { opacity: 0.78 },
  veil: { backgroundColor: color.scrim, opacity: 0.18 },
  play: { width: 54, height: 54, borderRadius: 27, backgroundColor: color.heroFrom, alignItems: "center", justifyContent: "center", opacity: 0.92 },
  playLabel: { paddingHorizontal: space.md, paddingVertical: space.xs, backgroundColor: color.scrim, borderRadius: radius.pill, overflow: "hidden" },
  counter: { ...rtlRow, gap: space.xs, backgroundColor: color.surface, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6 },
  toolPair: { ...rtlRow, gap: space.sm },
  stageTools: { position: "absolute", left: space.sm, right: space.sm, top: space.sm, ...rtlRow, justifyContent: "space-between" },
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
  navigation: { ...rtlRow, justifyContent: "space-between", padding: space.md },
  videoBar: { position: "absolute", left: space.sm, right: space.sm, bottom: space.sm, ...rtlRow, gap: space.xs, backgroundColor: color.scrim, borderRadius: radius.pill, paddingHorizontal: space.xs },
  track: { flex: 1, height: touch, justifyContent: "center" },
  trackLine: { height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.3)", overflow: "hidden", flexDirection: "row" },
  trackFill: { height: 4 },
  time: { fontVariant: ["tabular-nums"], minWidth: 72, textAlign: "center" },
}));
