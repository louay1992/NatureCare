import React, { useId, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { Txt } from "../../design/kit";
import { useReducedMotionSetting } from "../../design/motion";
import { usePalette, useTextScale, useThemeName } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { GalleryPicture } from "../gallery/GalleryParts";
import { safeUrl } from "../parts";
import type { CardStanding } from "./gallery";
import { ProductMark, rtl, tabular } from "./parts";

/** The same offer surface for one product and a collective batch. The caller supplies already masked amounts.
 * A batch's unit profit is the whole unit's, never the projected profit of a single share. */
export function OfferCard({ title, subtitle, image, standing, inner, first, second, children }: {
  title: string; subtitle?: string | null; image?: string | null; standing: CardStanding; inner: number;
  first: [string, string]; second: [string, string]; children: ReactNode;
}) {
  const gradient = "offer" + useId().replace(/\W/g, "");
  const color = usePalette();
  const natural = useThemeName() === "nature";
  const base = natural ? "#003728" : color.heroFrom;
  const ring = natural ? "#f4dea133" : color.heroAccent + "33";
  const scale = useTextScale() * useWindowDimensions().fontScale;
  const reduced = useReducedMotionSetting();
  const closed = standing.tone === "warning" || standing.tone === "soft";
  const picture = Math.round(Math.min(130, inner * 0.39));
  const stacked = inner < Math.max(220, Math.max(first[1].length, second[1].length) * 23) * scale;
  return <View style={s.card}>
    <View style={[s.banner, { backgroundColor: base, borderColor: ring }]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
        <Svg width="100%" height="100%" viewBox="0 0 320 135" preserveAspectRatio="none" accessible={false}>
          <Defs>
            <RadialGradient id={gradient} cx="18%" cy="63%" r="77%">
              <Stop offset="0" stopColor={natural ? "#557863" : color.heroTo} />
              <Stop offset="0.54" stopColor={natural ? "#0a4637" : color.heroFrom} />
              <Stop offset="1" stopColor={base} />
            </RadialGradient>
          </Defs>
          <Rect width={320} height={135} fill={`url(#${gradient})`} />
          <Circle cx={53} cy={62} r={88} stroke={ring} fill="none" />
          <Circle cx={88} cy={115} r={88} stroke={ring} fill="none" />
        </Svg>
      </View>
      <View style={s.copy}>
        <View style={[s.badge, { backgroundColor: closed ? color.surfaceAlt : color.goldSoft }]}>
          <Txt kind="caption" tone={closed ? "soft" : "gold"} style={s.bold}>{standing.text}</Txt>
        </View>
        <Txt tone="onHero" style={s.name}>{title}</Txt>
        {!!subtitle && <Txt kind="caption" style={{ color: color.heroMuted }}>{subtitle}</Txt>}
      </View>
      <Animated.View style={reduced ? undefined : seal}>
        <GalleryPicture uri={safeUrl(image) ? image : null} inner={picture} tile="transparent" faded={closed}
          fallback={<ProductMark size={picture * 0.64} />} />
      </Animated.View>
    </View>
    <View style={[s.figures, !stacked && rtl]}>
      <View style={!stacked && s.figure}>
        <Txt kind="caption" tone="soft">{first[0]}</Txt>
        <Txt style={[s.bold, tabular]}>{first[1]}</Txt>
      </View>
      <View style={{ alignSelf: "stretch", backgroundColor: color.line, ...(stacked ? { height: 1 } : { width: 1 }) }} />
      <View style={!stacked && s.figure}>
        <Txt kind="caption" tone="soft">{second[0]}</Txt>
        <Txt style={[s.bold, tabular]}>{second[1]}</Txt>
      </View>
    </View>
    {children}
  </View>;
}

const seal = {
  animationName: { from: { opacity: 0, transform: [{ scale: 0.83 }] }, to: { opacity: 1, transform: [{ scale: 1 }] } },
  animationDuration: 340, animationTimingFunction: "ease-out",
} as const;
const s = StyleSheet.create({
  card: { alignSelf: "stretch", gap: 10 },
  banner: { ...rtl, alignItems: "center", borderRadius: 16, minHeight: 135, borderWidth: 1, overflow: "hidden" },
  copy: { flex: 1, gap: 5, paddingRight: 15, paddingVertical: 13, paddingLeft: 5, minWidth: 0 },
  badge: { alignSelf: "flex-end", borderRadius: 12, paddingVertical: 3, paddingHorizontal: space.sm, maxWidth: "100%" },
  bold: { fontFamily: font.bold },
  name: { fontSize: 17, lineHeight: 26, fontFamily: font.bold },
  figures: { gap: space.md, paddingHorizontal: 6 },
  figure: { flex: 1, minWidth: 0 },
});
