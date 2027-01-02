import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { catalogueOrigin as origin } from "../config";
import type { Product } from "../model";
import { CatalogueImage } from "./CatalogueImage";
import { allowed, cardVariant, previewPhoto } from "./engine";
import { cardPass } from "./idlePass";
import { canPrefetch, getOptions, subscribe } from "./runtime";
import { wifi } from "./store";

type Props = {
  product: Product;
  uri: string;
  visible: boolean;
  name: string;
  reduced: boolean;
  fit?: "cover" | "contain";
  onError: () => void;
  style: StyleProp<ViewStyle>;
};

export function CardPhoto({ product, uri, visible, name, reduced, onError, style, fit = "contain" }: Props) {
  // An approved transparent cover has its own framing and resolution. Never put
  // a different photograph or its background on top of it.
  const media = product.media.find((m) => m.kind === "image" && (uri === m.thumb || uri === m.url));
  const source = media?.url ?? "";
  const longest = Math.max(media?.width ?? 0, media?.height ?? 0);
  const preview = uri === source ? previewPhoto(origin, source, media?.thumb ?? undefined) : uri;
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const prefs = useSyncExternalStore(subscribe, getOptions, getOptions);
  const { width, height, scale } = useWindowDimensions();
  const [upgrade, setUpgrade] = useState<string>();
  const [drawn, setDrawn] = useState<string>();
  useEffect(() => {
    if (!visible || !prefs?.enabled || prefs.saver || longest <= 480 || !allowed(origin, source)) return;
    return cardPass.add((current) => {
      if (AppState.currentState === "background" || !canPrefetch()) return;
      ref.current?.measureInWindow((x, y, w, h) => {
        if (!current()) return;
        const inside = w > 0 && h > 0 && x < width && y < height && x + w > 0 && y + h > 0;
        const pixels = Math.ceil(Math.max(w, h) * scale * 1.2);
        const next = inside ? cardVariant(origin, source, longest, pixels, prefs, !prefs.wifiOnly || wifi()) : undefined;
        setUpgrade(next === preview ? undefined : next);
      });
    });
  }, [visible, prefs, source, longest, preview, width, height, scale]);

  const eligible = visible && prefs?.enabled && !prefs.saver;
  if (!eligible && upgrade) setUpgrade(undefined);
  const enhanced = eligible && upgrade;
  // A returning cell must show its thumbnail until the new native view draws.
  if (drawn && drawn !== enhanced) setDrawn(undefined);
  // Parking the grid stops enhancements. Keep unchanged previews mounted
  // without asking expo-image to measure every thumbnail again on the web.
  const hidden = !!enhanced && drawn === enhanced;
  const thumbnail = React.useMemo(() => (
    <CatalogueImage
      source={preview}
      accessible={false}
      resolution="thumb"
      contentFit={fit}
      transition={reduced ? 0 : 120}
      onError={onError}
      style={[StyleSheet.absoluteFill, hidden && styles.hidden]}
    />
  ), [preview, fit, reduced, onError, hidden]);
  return (
    <View ref={ref} collapsable={false} style={style} accessible accessibilityRole="image" accessibilityLabel={name}>
      {thumbnail}
      {!!enhanced && (
        <CatalogueImage
          key={enhanced}
          source={enhanced}
          accessible={false}
          resolution="thumb"
          enhancement
          contentFit={fit}
          transition={0}
          style={StyleSheet.absoluteFill}
          onDisplay={() => setDrawn(enhanced)}
          onError={() => setDrawn(undefined)}
        />
      )}
    </View>
  );
}
const styles = StyleSheet.create({ hidden: { opacity: 0 } });
