import React, { useEffect, useImperativeHandle, useRef, useState } from "react";
import { plates } from "./plates";
import { PixelRatio, Platform, Text, View } from "react-native";
import { Image } from "expo-image";
import { captureRef, releaseCapture } from "react-native-view-shot";
import { Asset, requestPermissionsAsync } from "expo-media-library";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { cardSaveRoute, cardSaveDenied } from "../storefront/cardSave";
import { scene, type Artwork } from "../../../../../packages/naturecare-ui/src/studio/design-art.js";

const scenes = require("../../../../../packages/naturecare-ui/src/studio/studio-scenes.webp");
export type Output = { browserFile?: () => globalThis.File | null; save: (share: boolean) => Promise<void> };
export type PosterProps = {
  art: Artwork;
  height: number;
  width: number;
  output?: React.Ref<Output>;
  onError?: () => void;
  onReady?: () => void;
};
// Full pixel density when exporting. The preview and file share all geometry.
export function Poster({ art, height, width, output, onError, onReady }: PosterProps) {
  const frame = useRef<React.ComponentRef<typeof View>>(null);
  const k = output ? 1 / PixelRatio.get() : width / 1080;
  const nodes = scene(art, height);
  const count = nodes.filter((n) => n.kind === "image").length;
  const [loaded, setLoaded] = useState<Set<number>>(() => new Set());
  const ready = useRef(false);
  const notify = React.useEffectEvent(() => onReady?.());
  useEffect(() => {
    ready.current = false;
    if (loaded.size !== count) return;
    const id = requestAnimationFrame(() => {
      ready.current = true;
      notify();
    });
    return () => cancelAnimationFrame(id);
  }, [loaded, count]);
  useImperativeHandle(output, () => ({
    async save(share) {
      if (!ready.current || !frame.current) throw Error("انتظري اكتمال تحميل صور المنتج والخلفية.");
      const uri = await captureRef(frame.current, { format: "png", width: 1080, height, result: "tmpfile" });
      try {
        if (share && (await Sharing.isAvailableAsync())) {
          await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "مشاركة التصميم" });
          return;
        }
        const name = "NatureCare-" + height + "-" + Date.now() + ".png";
        if (cardSaveRoute(Platform.OS, Platform.Version) === "gallery") {
          const permission = await requestPermissionsAsync(true);
          if (!permission.granted) throw Error(cardSaveDenied(permission.canAskAgain).message);
          const copy = new File(Paths.cache, name);
          try {
            new File(uri).copy(copy);
            await Asset.create(copy.uri);
          } finally {
            if (copy.exists) copy.delete();
          }
        } else {
          const folder = await Directory.pickDirectoryAsync();
          new File(uri).copy(new File(folder, name));
        }
      } finally {
        releaseCapture(uri);
      }
    },
  }));
  return (
    <View style={{ width, height: (width * height) / 1080, overflow: "hidden" }}>
      <View ref={frame} collapsable={false} style={{ width: 1080 * k, height: height * k, overflow: "hidden", direction: "ltr" }}>
        {nodes.map((n, i) => {
          const box = { position: "absolute" as const, left: n.x * k, top: n.y * k, width: n.w * k, height: n.h * k };
          if (n.kind === "panel")
            return (
              <View
                key={i}
                style={{
                  ...box,
                  borderRadius: n.r * k,
                  borderColor: n.color,
                  borderWidth: n.outline * k,
                  backgroundColor: n.outline ? "transparent" : n.color,
                }}
              />
            );
          if (n.kind === "image")
            return (
              <Image
                key={i}
                source={n.fit === "tile" ? scenes : n.src === "plate" ? plates[n.tile] : { uri: n.src }}
                style={n.fit === "tile" ? { ...box, left: -n.tile * 1080 * k, width: 3240 * k } : box}
                contentFit={n.fit === "tile" ? "fill" : n.fit}
                cachePolicy={n.src === art.logo ? "none" : "memory-disk"}
                transition={0}
                onLoad={() => setLoaded((x) => new Set(x).add(i))}
                onError={onError}
              />
            );
          return (
            <View key={i} style={{ ...box, justifyContent: "center" }}>
              <Text
                adjustsFontSizeToFit
                minimumFontScale={0.34}
                numberOfLines={1}
                allowFontScaling={false}
                style={{
                  textAlign: "center",
                  fontFamily: n.font,
                  fontSize: n.size * k,
                  color: n.color,
                  includeFontPadding: false,
                  textDecorationLine: n.strike ? "line-through" : "none",
                }}
              >
                {n.value}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}
