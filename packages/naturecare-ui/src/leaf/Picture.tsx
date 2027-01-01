// A picture that is read from the line does not always come: no connection, a link that died. What stands for its kind is drawn in its place, so
// a product is never an empty square.
import React, { useState } from "react";
import { type ImageProps, type ImageSourcePropType, type ImageURISource } from "react-native";
import { ViewportImage } from "../ImageWindow";

type Far = ImageURISource & { uri: string; instead: ImageSourcePropType };
/** A product's own picture, or the one of its kind where it has none or it does not come. */
export const pictureOr = (uri: string | null | undefined, kind: ImageSourcePropType): ImageSourcePropType => (uri ? { uri, instead: kind } as Far : kind);

/** `onError` is told only when nothing is left to draw. */
export function Picture({ source, onError, ...rest }: Omit<ImageProps, "source"> & { source: ImageSourcePropType }) {
  const [lost, setLost] = useState<string>(), { uri, instead } = source as Partial<Far>;
  return <ViewportImage {...rest} source={instead && uri ? (lost === uri ? instead : { uri }) : source} onError={(event) => { if (instead && uri && lost !== uri) setLost(uri); else onError?.(event); }} />;
}
