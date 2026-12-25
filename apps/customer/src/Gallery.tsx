// A product's pictures and video: a row that follows the finger (the browser's own scrolling, so a swipe can be caught
// and turned back), a line of dots, and «تكبير» for the picture itself. The page shows the small copy the card already
// had; the original is asked for only when she opens it large.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, View, type LayoutChangeEvent } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Maximize2, Minus, Play, Plus, X } from "lucide-react-native";
import { curve } from "@naturecare/ui/src/motion";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { arDigits } from "./format";
import { useLayer } from "./history";
import { leaf, motion, round, type ViewNode } from "./identity";
import { smallOf, type Media } from "./model";
import { Photo } from "./Photo";
import { arrivePicture, hasPicture } from "./sharedPicture";
import { IconButton, Press, T, rtlRow } from "./ui";

const web = Platform.OS === "web";
const shows = (m: Media) => m.kind === "image" || m.kind === "panorama" || m.kind === "video" || m.kind === "spin360";
const originalOf = (m: Media) => (m.kind === "spin360" ? m.frames?.[0] : m.url);

export function Gallery({ id, media, name, frame }: { id: string; media: Media[]; name: string; /** The first picture's box, for the way back to its card. */ frame: React.RefObject<ViewNode | null> }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const items = media.filter(shows);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState<number | null>(null);
  const [large, setLarge] = useState(false);
  const row = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const poster = items.find((m) => m.kind === "image" || m.kind === "panorama");
  const still = (m: Media) => (m.kind === "video" ? m.thumb ?? (poster && smallOf(poster)) : m.kind === "spin360" ? m.frames?.[0] : smallOf(m));
  const first = items[0] && still(items[0]);
  useLayoutEffect(() => { if (hasPicture(id)) arrivePicture(id, frame.current, first, reduced); }, [id, first, reduced, frame]);
  const go = (i: number) => {
    const el = (row.current as unknown as { getScrollableNode?: () => HTMLElement } | null)?.getScrollableNode?.();
    // The element's own scrollTo: react-native-web puts its (x, y) version on the node.
    if (web && el) (Element.prototype.scrollTo as (this: Element, to: ScrollToOptions) => void).call(el, { left: -i * width, behavior: reduced ? "auto" : "smooth" }); else row.current?.scrollTo({ x: i * width, animated: !reduced });
  };
  const current = items[Math.min(at, items.length - 1)];
  return (
    <View testID="product-media" style={{ gap: 10 }}>
      <View ref={frame} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} style={{ width: "100%", aspectRatio: 1, overflow: "hidden", backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line, ...leaf(round.sheet) }}>
        {items.length < 2 || !width ? <Slide m={items[0]} uri={first} name={name} first playing={playing === 0} play={() => setPlaying(0)} />
          : <ScrollView ref={row} horizontal pagingEnabled showsHorizontalScrollIndicator={false} accessibilityLabel={`صور ${name}`} style={{ flex: 1, direction: "rtl", overscrollBehaviorX: "contain" } as never} contentContainerStyle={{ flexDirection: "row" }}
            scrollEventThrottle={32} onScroll={(e) => { const i = Math.round(Math.abs(e.nativeEvent.contentOffset.x) / width); if (i !== at) { setAt(i); setPlaying(null); } }}>
            {items.map((m, i) => <View key={`${m.url}-${i}`} style={{ width, height: "100%" }} aria-hidden={i !== at}>
              {/* The next one is ready before the finger asks; the rest wait for it. */}
              {Math.abs(i - at) <= 1 ? <Slide m={m} uri={still(m)} name={items.length > 1 ? `${name}، صورة ${i + 1} من ${items.length}` : name} first={i === 0} playing={playing === i} play={() => setPlaying(i)} /> : null}
            </View>)}
          </ScrollView>}
        {!!current && current.kind !== "video" && <View style={{ position: "absolute", left: 10, bottom: 10 }}>
          <IconButton tone="glass" label={`تكبير صورة ${name}`} onPress={() => setLarge(true)} testID="media-zoom"><Maximize2 size={19} color={theme.ink} /></IconButton>
        </View>}
      </View>
      {items.length > 1 && <View style={[rtlRow, { gap: 8, flexWrap: "wrap", justifyContent: "center" }]} accessibilityRole={"tablist" as never} accessibilityLabel="صور المنتج">
        {items.map((m, i) => <Pressable key={`${m.url}-${i}`} onPress={() => go(i)} accessibilityRole={"tab" as never} accessibilityLabel={m.kind === "video" ? "فيديو" : `صورة ${i + 1}`} accessibilityState={{ selected: i === at }} testID={`media-${i}`}
          style={{ width: 56, height: 56, overflow: "hidden", borderWidth: 2, borderColor: i === at ? theme.brand : theme.line, ...leaf(14) }}>
          <Photo uri={still(m)} style={{ width: "100%", height: "100%" }} />
          {m.kind === "video" && <Center><Play size={18} color={theme.brand} fill={theme.brand} /></Center>}
        </Pressable>)}
      </View>}
      <Zoom open={large} close={() => setLarge(false)} media={current && current.kind !== "video" ? current : poster} name={name} />
    </View>
  );
}
const Center = ({ children }: { children: React.ReactNode }) => <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>{children}</View>;

function Slide({ m, uri, name, first, playing, play }: { m?: Media; uri?: string; name: string; first?: boolean; playing: boolean; play: () => void }) {
  const theme = useUITheme();
  if (m?.kind === "video" && playing && web) {
    return React.createElement("video", { src: m.url, controls: true, autoPlay: true, playsInline: true, poster: uri, style: { width: "100%", height: "100%", objectFit: "contain", background: "#000" }, "aria-label": `فيديو ${name}` });
  }
  return (
    <View style={{ width: "100%", height: "100%" }}>
      <Photo uri={uri} label={m?.alt ?? name} first={first} style={{ width: "100%", height: "100%" }} />
      {m?.kind === "video" && <Pressable onPress={play} accessibilityRole="button" accessibilityLabel={`تشغيل فيديو ${name}`} testID="media-play" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: 64, height: 64, backgroundColor: theme.brand, alignItems: "center", justifyContent: "center", ...leaf(22) }}><Play size={28} color={theme.onBrand} fill={theme.onBrand} /></View>
      </Pressable>}
    </View>
  );
}

const MOST = 4, settle = Easing.bezier(...curve.out);
/** The picture on its own: two fingers, a double tap or the two buttons; drag it to look around. The small copy stays
 *  under it until the original has arrived. */
function Zoom({ open, close, media, name }: { open: boolean; close: () => void; media?: Media; name: string }) {
  const theme = useUITheme();
  const insets = useSafeAreaInsets();
  useLayer(open, close);
  const scale = useSharedValue(1), x = useSharedValue(0), y = useSharedValue(0), size = useSharedValue(0);
  const start = useSharedValue({ s: 1, x: 0, y: 0 });
  const [level, setLevel] = useState(1);
  const to = (s: number) => {
    const next = Math.max(1, Math.min(MOST, s));
    setLevel(next);
    scale.set(withTiming(next, { duration: motion.state, easing: settle }));
    if (next === 1) { x.set(withTiming(0, { duration: motion.state, easing: settle })); y.set(withTiming(0, { duration: motion.state, easing: settle })); }
  };
  const [gesture] = useState(() => {
    const room = () => { "worklet"; return (size.get() * (scale.get() - 1)) / 2; };
    const back = () => {
      "worklet";
      const s = Math.max(1, Math.min(MOST, scale.get())), r = (size.get() * (s - 1)) / 2, ease = { duration: motion.state, easing: settle };
      scale.set(withTiming(s, ease)); x.set(withTiming(Math.max(-r, Math.min(r, x.get())), ease)); y.set(withTiming(Math.max(-r, Math.min(r, y.get())), ease));
    };
    const pinch = Gesture.Pinch().onStart(() => { start.set({ s: scale.get(), x: x.get(), y: y.get() }); }).onUpdate((e) => { scale.set(Math.max(0.8, Math.min(MOST * 1.2, start.get().s * e.scale))); }).onEnd(back);
    const pan = Gesture.Pan().averageTouches(true).onStart(() => { start.set({ s: scale.get(), x: x.get(), y: y.get() }); })
      .onUpdate((e) => {
        const r = room(), soft = (v: number) => { "worklet"; return Math.abs(v) <= r ? v : Math.sign(v) * (r + (Math.abs(v) - r) * 0.3); };
        x.set(soft(start.get().x + e.translationX)); y.set(soft(start.get().y + e.translationY));
      }).onEnd(back);
    const twice = Gesture.Tap().numberOfTaps(2).onEnd(() => {
      const s = scale.get() > 1.2 ? 1 : 2.5, ease = { duration: motion.state, easing: settle };
      scale.set(withTiming(s, ease));
      if (s === 1) { x.set(withTiming(0, ease)); y.set(withTiming(0, ease)); }
    });
    return Gesture.Simultaneous(pinch, pan, twice);
  });
  const look = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }] }));
  useEffect(() => {
    if (!open) return;
    scale.set(1); x.set(0); y.set(0);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    if (web) document.addEventListener("keydown", onKey);
    return () => { if (web) document.removeEventListener("keydown", onKey); };
  }, [open, close, scale, x, y]);
  if (!open || !media) return null;
  return (
    <View testID="zoom" accessibilityViewIsModal accessibilityRole={"dialog" as never} accessibilityLabel={`صورة ${name} مكبّرة`}
      style={{ position: web ? ("fixed" as never) : "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 45, backgroundColor: theme.surface }}>
      <GestureDetector gesture={gesture}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", overflow: "hidden", touchAction: "none" } as never}>
          <Animated.View onLayout={(e) => { size.set(e.nativeEvent.layout.width); }} style={[{ width: "100%", maxWidth: 900, aspectRatio: 1 }, look]}>
            <Photo uri={smallOf(media)} style={{ position: "absolute", width: "100%", height: "100%" }} />
            <Photo uri={originalOf(media)} label={name} style={{ width: "100%", height: "100%", backgroundColor: "transparent" }} />
          </Animated.View>
        </View>
      </GestureDetector>
      <View style={[rtlRow, { position: "absolute", top: 8 + insets.top, left: 12, right: 12, justifyContent: "space-between" }]}>
        <IconButton label="إغلاق الصورة" onPress={close} testID="zoom-close"><X size={22} color={theme.ink} /></IconButton>
      </View>
      <View style={[rtlRow, { position: "absolute", bottom: 20 + insets.bottom, alignSelf: "center", gap: 4, backgroundColor: theme.surfaceAlt, ...leaf(round.picture) }]}>
        <Press onPress={() => to(level + 1)} disabled={level >= MOST} label="تكبير" testID="zoom-in" style={{ width: 52, height: 48, alignItems: "center" }}><Plus size={20} color={theme.brand} /></Press>
        <T size={14} bold center style={{ minWidth: 40 }}>{arDigits(String(Math.round(level * 100)))}٪</T>
        <Press onPress={() => to(level - 1)} disabled={level <= 1} label="تصغير" testID="zoom-out" style={{ width: 52, height: 48, alignItems: "center" }}><Minus size={20} color={theme.brand} /></Press>
      </View>
    </View>
  );
}
