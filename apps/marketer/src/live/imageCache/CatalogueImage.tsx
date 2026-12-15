import React, { useEffect, useState, useSyncExternalStore } from "react";
import { View, type ViewStyle } from "react-native";
import { Image, type ImageProps } from "expo-image";
import { catalogueOrigin } from "../config";
import { allowed, type Options, type Size } from "./engine";
import { cached, dropImage, getOptions, sources, subscribe } from "./runtime";

type Props = ImageProps & { resolution?: Size };
export function CatalogueImage({ resolution = "detail", ...props }: Props) {
  const source = props.source;
  const uri =
    typeof source === "string" ? source : source && typeof source === "object" && "uri" in source ? source.uri : undefined;
  if (!uri || !allowed(catalogueOrigin, uri)) return <Image {...props} />;
  return <Managed key={uri + resolution} uri={uri} resolution={resolution} image={props} />;
}

function Managed({ uri, resolution, image }: { uri: string; resolution: Size; image: ImageProps }) {
  const options = useSyncExternalStore(subscribe, getOptions, getOptions);
  if (!options) return <View style={image.style as ViewStyle} />;
  return <Resolved key={JSON.stringify(options)} uri={uri} resolution={resolution} image={image} prefs={options} />;
}

function Resolved({ uri, resolution, image, prefs }: { uri: string; resolution: Size; image: ImageProps; prefs: Options }) {
  const [attempt, setAttempt] = useState(0);
  const [local, setLocal] = useState<{ attempt: number; key: string; url: string; more: boolean }>();
  useEffect(() => {
    // Existing WebP thumbnails have been registered by the workspace's layout effect.
    const choices = sources(uri, resolution, prefs);
    const key = choices[attempt] ?? choices[0];
    const controller = new AbortController();
    let blobUrl: string | undefined;
    async function resolve() {
      let url = key;
      if (prefs.enabled) {
        try {
          const value = await cached(key, controller.signal);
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
  }, [attempt, prefs, uri, resolution]);
  if (!local || local.attempt !== attempt) return <View style={image.style as ViewStyle} />;
  return (
    <Image
      {...image}
      source={local.url}
      cachePolicy={prefs.enabled ? "memory" : "none"}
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
