import { ImageSlot } from "@naturecare/ui/src/ImageWindow";
import React, { useEffect, useState, useSyncExternalStore } from "react";
import { View, type ViewStyle } from "react-native";
import { Image, type ImageProps } from "expo-image";
import { catalogueOrigin } from "../config";
import { allowed, type Options, type Size } from "./engine";
import { cached, dropImage, getOptions, sources, subscribe } from "./runtime";

type Props = ImageProps & { resolution?: Size; enhancement?: boolean };
export function CatalogueImage({ resolution = "detail", enhancement, ...props }: Props) {
  const source = props.source;
  const uri =
    typeof source === "string" ? source : source && typeof source === "object" && "uri" in source ? source.uri : undefined;
  const eager = props.loading === "eager" || resolution === "zoom" || enhancement;
  const image = uri && allowed(catalogueOrigin, uri)
    ? <Managed key={uri + resolution} uri={uri} resolution={resolution} image={enhancement ? { ...props, enhancement } : props} />
    : <Image {...props} />;
  // Check visibility before mounting Managed: its effect can fetch the file
  // before the browser ever sees an <img>. Keep local art and detail gestures instant.
  return eager ? image : <ImageSlot uri={uri} style={props.style as ViewStyle}>{image}</ImageSlot>;
}

function Managed({ uri, resolution, image }: { uri: string; resolution: Size; image: Props }) {
  const options = useSyncExternalStore(subscribe, getOptions, getOptions);
  if (!options) return <View style={image.style as ViewStyle} />;
  return <Resolved key={JSON.stringify(options)} uri={uri} resolution={resolution} image={image} prefs={options} />;
}

function Resolved({ uri, resolution, image: { enhancement, ...image }, prefs }: { uri: string; resolution: Size; image: Props; prefs: Options }) {
  const [attempt, setAttempt] = useState(0);
  const [local, setLocal] = useState<{ attempt: number; key: string; url: string; more: boolean }>();
  useEffect(() => {
    // Card sources already point to small files, even before indexing finishes.
    const choices = sources(uri, resolution, prefs);
    const key = choices[attempt] ?? choices[0];
    const controller = new AbortController();
    let blobUrl: string | undefined;
    async function resolve() {
      let url = key;
      if (prefs.enabled) {
        try {
          const value = await cached(key, controller.signal, enhancement, resolution);
          if (controller.signal.aborted) return;
          url = typeof value === "string" ? value : (blobUrl = URL.createObjectURL(value));
        } catch {
          // A revoked quota or a browser without CacheStorage still gets the normal image loader.
        }
      }
      return { attempt, key, url, more: attempt + 1 < choices.length };
    }
    void resolve().then((value) => {
      if (!controller.signal.aborted) setLocal(value);
    });
    return () => {
      controller.abort();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [attempt, prefs, uri, resolution, enhancement]);
  if (!local || local.attempt !== attempt) return <View style={image.style as ViewStyle} />;
  return (
    <Image
      {...image}
      source={local.url}
      allowDownscaling={image.allowDownscaling ?? true}
      recyclingKey={image.recyclingKey ?? uri}
      // The app already owns a bounded file cache. Release recycled grid bitmaps.
      cachePolicy={prefs.enabled && resolution === "detail" ? "memory" : "none"}
      onError={(event) => {
        if (local.url !== local.key) {
          void dropImage(local.key);
          setLocal({ ...local, url: local.key });
        } else if (local.more) setAttempt(attempt + 1);
        else image.onError?.(event);
      }}
    />
  );
}
