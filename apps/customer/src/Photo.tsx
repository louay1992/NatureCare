// A product's picture, whole (never cropped), in a box whose size is known before it loads. On the web it is a plain
// <img>: the browser decodes it off the main thread, and the lists mount only the rows near the screen (ProductGrid), so
// a picture that is not coming into view is never asked for.
import { forgetPhoto } from "./api";
import React, { useState } from "react";
import { Image, Platform, View, type ViewStyle } from "react-native";
import { NatureCareFlower } from "@naturecare/ui/src/Flower";
import { useUITheme } from "@naturecare/ui/src/theme";

/** The same small copy at another width: the storage's own render address carries it (…?width=480&height=480). */
export function pictureAt(uri: string | undefined, size: number) {
  return uri && /\/render\/image\//.test(uri) ? uri.replace(/([?&])width=\d+/, `$1width=${size}`).replace(/([?&])height=\d+/, `$1height=${size}`) : uri;
}

/** Pictures this visit has already shown: they are in the browser's memory and appear at once, with no fade. */
const seen = new Set<string>();

export function Photo({ uri, label = "", style, fit = "contain", first = false, lazy: defer = true, onReady }: {
  uri?: string; label?: string; style?: ViewStyle; fit?: "contain" | "cover";
  /** Among the first things on screen: asked for before the others. */
  first?: boolean;
  /** Inside a sideways rail: only what is near its window is asked for. */
  lazy?: boolean; onReady?: () => void;
}) {
  const theme = useUITheme();
  const lazy = !first && defer;
  const [ready, setReady] = useState(() => !!uri && seen.has(uri));
  const [failed, setFailed] = useState<string>();
  const show = uri && failed !== uri ? uri : undefined;
  const fail = () => { void forgetPhoto(show); setFailed(show); };
  const loaded = () => { if (show) seen.add(show); setReady(true); onReady?.(); };
  return (
    <View style={[{ backgroundColor: theme.surface, overflow: "hidden" }, style]}>
      {!show ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", opacity: 0.45, backgroundColor: theme.surfaceAlt }} testID="picture-placeholder">
          <NatureCareFlower size={36} side={false} label="" />
        </View>
      ) : Platform.OS === "web" ? React.createElement("img", {
        src: show, alt: label, decoding: "async", draggable: false, onLoad: loaded, onError: fail,
        ...(lazy ? { loading: "lazy" } : {}), ...(first ? { fetchPriority: "high" } : {}),
        style: { width: "100%", height: "100%", objectFit: fit, display: "block", opacity: ready ? 1 : 0, transition: "opacity 180ms ease-out", userSelect: "none" },
      }) : <Image source={{ uri: show }} resizeMode={fit} accessibilityLabel={label} onLoad={loaded} onError={fail} style={{ width: "100%", height: "100%" }} />}
    </View>
  );
}
