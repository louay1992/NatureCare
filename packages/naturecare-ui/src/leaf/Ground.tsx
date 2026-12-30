// The green leaf as a place (the captain app's design, approved 29 December 2026). It holds what is in his hands now, fills the screen behind
// the page, and stays where it is while the pages change over it. Its colour says how the thing stands: stopped, waiting, on the way, out of
// his hands, done. What he touches on it is dew: dark glass with the leaf's own light at its foot.
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Image, Platform, StyleSheet, View, useWindowDimensions, type ImageSourcePropType, type ViewStyle } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion, useUITheme } from "../theme";
import { useLeaf, type LeafColors } from "./colors";

/** How what stands on the leaf is: "" is the leaf itself. */
export type GroundTone = "" | "stop" | "wait" | "free" | "off" | "done";

/** The pictures of the design, which the app brings with it (no other app pays for them). */
export type LeafArt = {
  /** The leaf, its blue twin, and one for every tone: `width` 936, `height` 2160. */
  ground: Record<"leaf" | "coast" | Exclude<GroundTone, "">, ImageSourcePropType>;
  /** The logo's flower with its leaves closed; the same, pale, for an empty place; its 24 lit leaves and where each stands in it (shares of its side). */
  closed: ImageSourcePropType; ghost: ImageSourcePropType;
  petals: readonly { image: ImageSourcePropType; box: readonly [number, number, number, number] }[];
};
const RATIO = 2160 / 936;

const DEEP: Record<Exclude<GroundTone, "">, string> = { stop: "#5E1224", wait: "#633904", free: "#0A3E4E", off: "#39443D", done: "#0F6A33" };
/** The colour under the picture, which also fills what the picture does not reach. */
export const groundOf = (c: LeafColors, tone: GroundTone) => (tone ? DEEP[tone] : c.leaf);

/** The dark of the glass and the light at its foot. */
const GLASS: Record<"leaf" | "coast" | Exclude<GroundTone, "">, readonly [string, string]> = {
  leaf: ["0,38,16", "200,255,150"], done: ["0,38,16", "200,255,150"], coast: ["0,28,40", "150,240,255"],
  stop: ["50,4,14", "255,176,160"], wait: ["54,28,0", "255,222,140"], free: ["0,30,42", "160,240,255"], off: ["18,26,22", "232,238,222"],
};

const Tone = createContext<GroundTone>("");
/** The tone of the leaf a part stands on. */
export const useGroundTone = () => useContext(Tone);
/** Says it to what stands on it. */
export const GroundToneProvider = Tone.Provider;

export type Dew = {
  /** What he can press: a round button, a small button. */
  round: ViewStyle; face: ViewStyle;
  /** What is chosen: the darkest glass, and the colour of a word and of a count in it. */
  well: ViewStyle; wellInk: string; wellCount: string;
  /** A quieter word on the leaf. */
  soft: string; gold: string;
  /** Under a finger. */
  lit: string;
};
// Android draws an inset shadow from its tenth version on: before it, a plain edge says the same.
const oldAndroid = Platform.OS === "android" && Number(Platform.Version) < 29;
const edge = (shadow: string, width: number, share: number): ViewStyle => (oldAndroid ? { borderWidth: width, borderColor: `rgba(255,255,255,${share})` } : { boxShadow: shadow });

export function useDew(own?: GroundTone): Dew {
  const c = useLeaf(), on = useGroundTone(), tone = own ?? on;
  return useMemo(() => {
    // In full sun nothing is a gradient: the glass is one flat tone with a clear edge, and what is chosen is white.
    if (c.art === "flat")
      return { round: { backgroundColor: "rgba(255,255,255,0.14)", ...edge("inset 0px 0px 0px 1.5px rgba(255,255,255,0.7)", 1.5, 0.7) }, face: { backgroundColor: "rgba(255,255,255,0.14)", ...edge("inset 0px 0px 0px 1.5px rgba(255,255,255,0.7)", 1.5, 0.7) },
        well: { backgroundColor: "#FFFFFF" }, wellInk: c.navy, wellCount: c.navy, soft: "#FFFFFF", gold: tone === "stop" ? "#FFDCA8" : c.gold, lit: "rgba(255,255,255,0.12)" };
    const [dark, glow] = GLASS[tone || (c.art === "coast" ? "coast" : "leaf")];
    const rim = `inset 0px 0px 0px 1px rgba(255,255,255,0.3), inset 0px -7px 13px -7px rgba(${glow},0.5)`;
    return {
      round: { backgroundImage: `radial-gradient(circle at 32% 20%, rgba(255,255,255,0.46), rgba(255,255,255,0.06) 36%, rgba(255,255,255,0) 60%), linear-gradient(180deg, rgba(${dark},0.46), rgba(${dark},0.36) 55%, rgba(${glow},0.16))`,
        ...edge(`inset 0px 0px 0px 1px rgba(255,255,255,0.32), inset 0px -5px 10px -4px rgba(${glow},0.5), 0px 5px 12px -5px rgba(0,16,6,0.5)`, 1, 0.32) },
      face: { backgroundImage: `linear-gradient(180deg, rgba(${dark},0.46), rgba(${dark},0.34) 62%, rgba(${glow},0.16))`, ...edge(`${rim}, 0px 6px 14px -7px rgba(0,16,6,0.5)`, 1, 0.3) },
      well: { backgroundImage: `linear-gradient(180deg, rgba(${dark},0.52), rgba(${dark},0.42) 60%, rgba(${dark},0.34))`, ...edge(rim, 1, 0.3) },
      wellInk: "#FFFFFF", wellCount: "#FFF0C8", soft: "rgba(255,255,255,0.94)", gold: tone === "stop" ? "#FFDCA8" : c.gold, lit: "rgba(255,255,255,0.12)",
    };
  }, [c, tone]);
}

/** One picture of the leaf over its colour. */
function Sheet({ tone, across }: { tone: GroundTone; across?: number }) {
  const c = useLeaf(), { leafArt } = useUITheme(), { width } = useWindowDimensions();
  const [own, setWide] = useState(width), wide = across ?? own;
  const picture = c.art === "flat" ? undefined : leafArt?.ground[tone || (c.art === "coast" ? "coast" : "leaf")];
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: groundOf(c, tone), overflow: "hidden" }]} onLayout={(event) => setWide(event.nativeEvent.layout.width)}>
      {!!picture && <Image source={picture} fadeDuration={0} resizeMode="stretch" style={{ position: "absolute", left: 0, top: 0, width: wide, height: wide * RATIO }} />}
      {/* At night the leaf is the same one in less light. */}
      {!!picture && c.dark && <View style={[StyleSheet.absoluteFill, { backgroundColor: "#000000", opacity: tone ? 0.28 : 0.38 }]} />}
    </View>
  );
}

/** The leaf behind a page. When the thing on it changes how it stands, the new colour comes up over the old one. */
export function LeafGround({ tone = "", across }: { tone?: GroundTone; /** It is the left part of a leaf this wide. */ across?: number }) {
  const reduced = useReduceMotion(), over = useRef(new Animated.Value(1)).current;
  const [pair, setPair] = useState<{ under: GroundTone | null; top: GroundTone }>({ under: null, top: tone });
  if (pair.top !== tone) setPair({ under: pair.top, top: tone });
  const { under, top } = pair;
  useEffect(() => {
    if (under === null) return;
    const land = () => { over.setValue(1); setPair((was) => (was.top === top ? { under: null, top } : was)); };
    over.setValue(0);
    const ms = reduced ? 150 : 360;
    return landRun(Animated.timing(over, { toValue: 1, duration: ms, useNativeDriver: native, isInteraction: false }), land, ms);
  }, [under, top, reduced, over]);
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={StyleSheet.absoluteFill}>
      {under !== null && <Sheet tone={under} across={across} />}
      <Animated.View key={top} style={[StyleSheet.absoluteFill, { opacity: under === null ? 1 : over }]}><Sheet tone={top} across={across} /></Animated.View>
    </View>
  );
}
