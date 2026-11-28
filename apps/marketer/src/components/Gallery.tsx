import { useAppearance } from "../theme/AppearanceProvider";
import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Image,
  ScrollView,
  Pressable,
  Modal,
  PanResponder,
  useWindowDimensions,
  ActivityIndicator,
  AppState,
  Platform,
} from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEvent } from "expo";
import { Asset } from "expo-asset";
import type { ProductMedia } from "../domain/media";
import { T, Row, Icon, Button } from "./ui";
import { Panorama } from "./Panorama";
class MediaBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
function PanoramaPreview({ source }: { source: number | { uri: string } }) {
  const { colors: C } = useAppearance();

  const [supported, setSupported] = useState<boolean | null>(
    Platform.OS === "web" ? null : true,
  );
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const frame = requestAnimationFrame(() => {
      try {
        const canvas = document.createElement("canvas");
        const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
        setSupported(!!gl);
        gl?.getExtension("WEBGL_lose_context")?.loseContext();
      } catch {
        setSupported(false);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const fallback = (
    <View style={{ flex: 1, backgroundColor: C.mint }}>
      <ScrollView horizontal>
        <Image
          source={source}
          style={{ width: 640, height: 260 }}
          resizeMode="cover"
        />
      </ScrollView>
      <T style={{ fontSize: 11, textAlign: "center", padding: 8 }}>
        معاينة مسطحة · العرض الكروي غير مدعوم بهذا المتصفح
      </T>
    </View>
  );
  if (supported === null) return <ActivityIndicator color={C.green} />;
  if (!supported) return fallback;
  return (
    <MediaBoundary fallback={fallback}>
      <Panorama source={source} />
    </MediaBoundary>
  );
}
function Film({ media }: { media: Extract<ProductMedia, { type: "video" }> }) {
  const player = useVideoPlayer(media.source, (p) => {
    p.loop = false;
  });
  const status = useEvent(player, "statusChange", {
    status: player.status,
    error: undefined,
  });
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") player.pause();
    });
    return () => {
      sub.remove();
    };
  }, [player]);
  return (
    <View style={{ flex: 1, backgroundColor: "#10281f" }}>
      <VideoView
        player={player}
        nativeControls
        contentFit="contain"
        fullscreenOptions={{ enable: true }}
        style={{ width: "100%", height: "100%" }}
      />
      {status.status === "loading" && (
        <ActivityIndicator
          color="white"
          style={{ position: "absolute", top: "48%", left: "48%" }}
        />
      )}
      {status.status === "error" && (
        <T
          style={{
            position: "absolute",
            bottom: 12,
            color: "white",
            padding: 15,
          }}
        >
          تعذر تشغيل الفيديو. اختاري وسيلة أخرى.
        </T>
      )}
    </View>
  );
}
function Spin({ media }: { media: Extract<ProductMedia, { type: "spin" }> }) {
  const [frame, setFrame] = useState(0),
    [error, setError] = useState(false),
    start = useRef(0),
    current = useRef(0);
  const count = media.frames.length;
  const go = (n: number) => {
    current.current = ((n % count) + count) % count;
    setFrame(current.current);
  };
  // PanResponder stores these callbacks; gesture refs are read only on input events.
  // eslint-disable-next-line react-hooks/refs
  const pan = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        start.current = current.current;
      },
      onPanResponderMove: (_, g) => go(start.current + Math.round(g.dx / 8)),
    }),
  )[0];
  useEffect(() => {
    media.frames.forEach((s) => {
      const uri =
        typeof s === "number"
          ? Asset.fromModule(s).uri
          : typeof s === "string"
            ? s
            : typeof s === "object" && s && "uri" in s
              ? s.uri
              : undefined;
      if (uri) Image.prefetch(uri).catch(() => {});
    });
  }, [media.frames]);
  if (count < 2) return <T>صور الدوران غير مكتملة</T>;
  return (
    <View style={{ flex: 1 }}>
      <View
        {...pan.panHandlers}
        accessibilityLabel="تدوير المنتج بالسحب"
        style={{ flex: 1 }}
      >
        <Image
          onError={() => setError(true)}
          source={media.frames[frame]}
          resizeMode="contain"
          style={{ width: "100%", height: "100%" }}
        />
      </View>
      <Row style={{ padding: 8, justifyContent: "center" }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="الزاوية السابقة"
          onPress={() => go(current.current - 1)}
          style={{ padding: 10 }}
        >
          <Icon name="minus" />
        </Pressable>
        <T style={{ fontSize: 12 }}>
          {error
            ? "تعذر تحميل إحدى الزوايا"
            : `اسحبي لتدوير العبوة · ${Math.round((frame / count) * 360)}°`}
        </T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="الزاوية التالية"
          onPress={() => go(current.current + 1)}
          style={{ padding: 10 }}
        >
          <Icon name="plus" />
        </Pressable>
      </Row>
    </View>
  );
}
function Photo({
  source,
  onPress,
}: {
  source: React.ComponentProps<typeof Image>["source"];
  onPress: () => void;
}) {
  const { colors: C } = useAppearance();
  const [error, setError] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="تكبير الصورة"
      onPress={onPress}
      style={{ flex: 1 }}
    >
      <Image
        source={source}
        onError={() => setError(true)}
        resizeMode="contain"
        style={{ width: "100%", height: "100%" }}
      />
      {error && (
        <T style={{ position: "absolute", bottom: 12, right: 16 }}>
          تعذر تحميل الصورة
        </T>
      )}
      <View
        style={{
          position: "absolute",
          bottom: 15,
          left: 15,
          padding: 8,
          backgroundColor: C.glass,
          borderRadius: 12,
        }}
      >
        <Icon name="search" size={18} />
      </View>
    </Pressable>
  );
}
function Zoom({
  source,
  onClose,
}: {
  source: React.ComponentProps<typeof Image>["source"];
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions(),
    [pose, setPose] = useState({ scale: 1, x: 0, y: 0 }),
    current = useRef(pose),
    start = useRef({ ...pose, distance: 0 });
  const update = (p: typeof pose) => {
    current.current = p;
    setPose(p);
  };
  // PanResponder stores these callbacks; gesture refs are read only on input events.
  // eslint-disable-next-line react-hooks/refs
  const pan = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        const t = e.nativeEvent.touches;
        start.current = {
          ...current.current,
          distance:
            t.length > 1
              ? Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY)
              : 0,
        };
      },
      onPanResponderMove: (e, g) => {
        const t = e.nativeEvent.touches;
        if (t.length > 1) {
          const d = Math.hypot(
            t[0].pageX - t[1].pageX,
            t[0].pageY - t[1].pageY,
          );
          if (!start.current.distance) start.current.distance = d;
          update({
            ...current.current,
            scale: Math.max(
              1,
              Math.min(4, (start.current.scale * d) / start.current.distance),
            ),
          });
        } else {
          const bound = (width * (current.current.scale - 1)) / 2;
          update({
            ...current.current,
            x: Math.max(-bound, Math.min(bound, start.current.x + g.dx)),
            y: Math.max(-bound, Math.min(bound, start.current.y + g.dy)),
          });
        }
      },
    }),
  )[0];
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: "#0b1b16fa",
          justifyContent: "center",
        }}
      >
        <View
          {...pan.panHandlers}
          style={{ height: height * 0.7, overflow: "hidden" }}
        >
          <Image
            source={source}
            resizeMode="contain"
            style={{
              width,
              height: height * 0.7,
              transform: [
                { translateX: pose.x },
                { translateY: pose.y },
                { scale: pose.scale },
              ],
            }}
          />
        </View>
        <Row style={{ justifyContent: "center", padding: 16 }}>
          <Button label="إغلاق" secondary onPress={onClose} />
          <Button
            label={pose.scale === 1 ? "تكبير ×2" : "الحجم الأصلي"}
            onPress={() =>
              update({ scale: pose.scale === 1 ? 2 : 1, x: 0, y: 0 })
            }
          />
        </Row>
        <T style={{ color: "white", textAlign: "center" }}>
          كبّري بإصبعين واسحبي لاستكشاف التفاصيل
        </T>
      </View>
    </Modal>
  );
}
export function Gallery({ items }: { items: ProductMedia[] }) {
  const { colors: C } = useAppearance();

  const [selected, setSelected] = useState(0),
    [width, setWidth] = useState(340),
    [zoom, setZoom] = useState<
      React.ComponentProps<typeof Image>["source"] | null
    >(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  if (!items.length) return <T>صور المنتج غير متاحة</T>;
  const select = (i: number) => {
    setSelected(i);
    scroll.current?.scrollTo({ x: i * width, animated: true });
  };
  return (
    <View style={{ gap: 12 }}>
      <View
        onLayout={(e) => {
          setWidth(e.nativeEvent.layout.width);
        }}
        style={{
          height: 320,
          borderRadius: 28,
          overflow: "hidden",
          backgroundColor: C.mint,
        }}
      >
        <ScrollView
          ref={scroll}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) =>
            setSelected(Math.round(e.nativeEvent.contentOffset.x / width))
          }
          scrollEnabled={
            items[selected]?.type === "image" ||
            items[selected]?.type === "video"
          }
        >
          {items.map((m, i) => (
            <View key={m.id} style={{ width, height: 320 }}>
              {Math.abs(i - selected) > 0 ? (
                <View style={{ flex: 1 }} />
              ) : m.type === "image" ? (
                <Photo source={m.source} onPress={() => setZoom(m.source)} />
              ) : m.type === "video" ? (
                <Film media={m} />
              ) : m.type === "spin" ? (
                <Spin media={m} />
              ) : (
                <PanoramaPreview source={m.source} />
              )}
            </View>
          ))}
        </ScrollView>
        <View
          style={{
            position: "absolute",
            top: 12,
            right: 14,
            backgroundColor: C.glass,
            paddingHorizontal: 10,
            paddingVertical: 2,
            borderRadius: 10,
          }}
        >
          <T style={{ fontSize: 12 }}>
            {selected + 1} / {items.length}
          </T>
        </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, flexDirection: "row" }}
      >
        {items.map((m, i) => (
          <Pressable
            key={m.id}
            accessibilityRole="button"
            accessibilityLabel={m.label}
            accessibilityState={{ selected: selected === i }}
            aria-selected={selected === i}
            onPress={() => select(i)}
            style={{
              width: 68,
              height: 68,
              borderRadius: 16,
              borderWidth: selected === i ? 2 : 1,
              borderColor: selected === i ? C.green : C.line,
              overflow: "hidden",
              backgroundColor: C.white,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            {m.type === "image" ? (
              <Image
                source={m.source}
                style={{ width: "100%", height: "100%" }}
              />
            ) : m.type === "video" ? (
              <>
                <Icon name="play" />
                <T style={{ fontSize: 10, lineHeight: 20 }}>فيديو</T>
              </>
            ) : (
              <>
                <Icon name="rotate" />
                <T style={{ fontSize: 10, lineHeight: 20 }}>
                  {m.type === "spin" ? "دوران 360°" : "بانوراما"}
                </T>
              </>
            )}
          </Pressable>
        ))}
      </ScrollView>
      {zoom && <Zoom source={zoom} onClose={() => setZoom(null)} />}
    </View>
  );
}
